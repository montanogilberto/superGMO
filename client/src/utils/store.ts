import { useSyncExternalStore } from 'react';

/** Minimal observable value, readable outside React (engine, network) and inside it. */
export class Store<T> {
  private readonly listeners = new Set<() => void>();
  private value: T;
  constructor(value: T) { this.value = value; }
  get = (): T => this.value;
  set(next: T): void { if (Object.is(next, this.value)) return; this.value = next; this.listeners.forEach((l) => l()); }
  subscribe = (l: () => void): (() => void) => { this.listeners.add(l); return () => { this.listeners.delete(l); }; };
}
export function useStore<T>(store: Store<T>): T { return useSyncExternalStore(store.subscribe, store.get); }
