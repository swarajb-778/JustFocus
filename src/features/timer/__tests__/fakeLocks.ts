type Release = () => void;

interface Waiter {
  start: () => void;
  isAborted: () => boolean;
}

/**
 * Exclusive-only Web Locks for jsdom, which has none. One instance stands for the
 * whole browser, so locks taken by one simulated tab block all the others.
 */
export class FakeLocks {
  private held = new Set<string>();
  private queues = new Map<string, Waiter[]>();

  /** Takes a lock the way another open tab would, until `release` is called. */
  holdFromAnotherTab(name: string): Release {
    let release: Release = () => {};
    void this.request(
      name,
      () => new Promise<void>((resolve) => (release = resolve))
    );
    return () => release();
  }

  request(
    name: string,
    optionsOrCallback: { signal?: AbortSignal } | (() => unknown),
    maybeCallback?: () => unknown
  ): Promise<unknown> {
    const callback = (maybeCallback ?? optionsOrCallback) as () => unknown;
    const signal =
      typeof optionsOrCallback === "function"
        ? undefined
        : optionsOrCallback.signal;

    return new Promise((resolve, reject) => {
      signal?.addEventListener("abort", () => reject(signal.reason));
      const start = () => {
        this.held.add(name);
        void Promise.resolve()
          .then(callback)
          .then(resolve, reject)
          .finally(() => this.release(name));
      };
      if (this.held.has(name)) {
        const queue = this.queues.get(name) ?? [];
        this.queues.set(name, [
          ...queue,
          { start, isAborted: () => signal?.aborted ?? false },
        ]);
      } else {
        start();
      }
    });
  }

  private release(name: string): void {
    this.held.delete(name);
    const queue = this.queues.get(name) ?? [];
    const next = queue.findIndex((waiter) => !waiter.isAborted());
    this.queues.set(name, next === -1 ? [] : queue.slice(next + 1));
    if (next !== -1) queue[next].start();
  }
}
