import type { RealtimeEvent } from "@apm/contracts";

export type Listener = (event: RealtimeEvent) => void;

/**
 * Minimal internal domain-event emitter used to decouple REST services from the
 * realtime gateway. No external event-bus framework is introduced.
 */
export class DomainEventEmitter {
  private readonly listeners = new Map<string, Set<Listener>>();

  on(eventName: string, listener: Listener): () => void {
    let set = this.listeners.get(eventName);
    if (!set) {
      set = new Set();
      this.listeners.set(eventName, set);
    }
    set.add(listener);
    return () => {
      set.delete(listener);
    };
  }

  emit(event: RealtimeEvent): void {
    const set = this.listeners.get(event.type);
    if (!set) {
      return;
    }
    for (const listener of [...set]) {
      listener(event);
    }
  }
}

export const domainEvents = new DomainEventEmitter();
