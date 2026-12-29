export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

export const REAL_CLOCK: Clock = {
  now: () => performance.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

/** 逐一執行，前一個完成後才開始下一個，而且兩次開始至少相隔 gapMs。輪到時已取消的不執行，也不佔用間隔。 */
export function createRequestQueue(gapMs: number, clock = REAL_CLOCK) {
  let tail: Promise<unknown> = Promise.resolve();
  let lastStart = -Infinity;
  return function enqueue<T>(task: () => Promise<T>, signal: AbortSignal): Promise<T> {
    const run = tail.then(async () => {
      signal.throwIfAborted();
      const wait = lastStart + gapMs - clock.now();
      if (wait > 0) await clock.sleep(wait);
      signal.throwIfAborted();
      lastStart = clock.now();
      return task();
    });
    tail = run.catch(() => undefined);
    return run;
  };
}
