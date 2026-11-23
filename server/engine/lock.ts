/**
 * Per-key async mutex. Serialises all mutations of one game session inside this process so
 * transactions never fight over the same session row. The database row lock
 * (SELECT … FOR UPDATE on game_sessions) remains the real guarantee, even across processes.
 */
export class KeyedMutex {
  private tails = new Map<string, Promise<unknown>>();

  run<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.tails.get(key) ?? Promise.resolve();
    const next = prev.catch(() => undefined).then(fn);
    const tail = next.catch(() => undefined);
    this.tails.set(key, tail);
    tail.then(() => { if (this.tails.get(key) === tail) this.tails.delete(key); });
    return next;
  }
}
