/** Who a player looks like. Only the appearance changes; both play the same. */
export const CHARACTERS = ['gael', 'gilbertito', 'grom', 'zul'] as const;
export type CharacterId = (typeof CHARACTERS)[number];

/** Checks a choice coming from the network. Without a valid one, each seat gets a different character. */
export function characterOf(raw: unknown, slot: number): CharacterId {
  return CHARACTERS.find((c) => c === raw) ?? CHARACTERS[slot % CHARACTERS.length]!;
}
