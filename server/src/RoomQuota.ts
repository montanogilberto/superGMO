import { isIPv6 } from 'node:net';

/**
 * Who a request counts as. An IPv6 visitor usually owns a whole /64 and could change address at will,
 * so the network counts, not the address. Also drops the port that Azure's proxy adds ("ip:port").
 */
export function visitorKey(raw: string | undefined): string {
  const ip = (raw ?? 'unknown').replace(/^::ffff:(?=\d+\.)/i, '').replace(/^(\d+(?:\.\d+){3}):\d+$/, '$1');
  if (!isIPv6(ip)) return ip;
  const [head = '', tail] = ip.split('%')[0]!.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':')}::/64`;
}

/** Counts the rooms each visitor keeps open, so one of them can't take every room on the server. */
export class RoomQuota {
  private readonly owners = new Map<string, string>();
  private readonly creating = new Map<string, number>();

  /** Creates a room for `visitor`, or returns null when they already have `max` open. */
  async open<T extends { roomId: string }>(visitor: string, max: number, create: () => Promise<T>): Promise<T | null> {
    let used = this.creating.get(visitor) ?? 0;
    for (const owner of this.owners.values()) if (owner === visitor) used++;
    if (used >= max) return null;
    // Counted before waiting, so simultaneous requests can't slip past the limit.
    this.creating.set(visitor, (this.creating.get(visitor) ?? 0) + 1);
    try {
      const room = await create();
      this.owners.set(room.roomId, visitor);
      return room;
    } finally {
      const left = this.creating.get(visitor)! - 1;
      if (left > 0) this.creating.set(visitor, left); else this.creating.delete(visitor);
    }
  }

  /** The room is gone. */
  close(roomId: string): void { this.owners.delete(roomId); }
}
