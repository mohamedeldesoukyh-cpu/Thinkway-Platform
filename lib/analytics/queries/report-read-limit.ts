/** Bound expensive reporting reads across requests in this server instance.
 * This is backpressure, not a global database connection limit. No result or
 * authorization context is shared between callers.
 */
export function createReadLimiter(concurrency: number, maxQueued: number) {
  let active = 0;
  const queue: Array<() => void> = [];
  return async function run<T>(read: () => PromiseLike<T>): Promise<T> {
    if (active >= concurrency) {
      if (queue.length >= maxQueued) {
        throw new Error("Reporting is busy. Please try again shortly.");
      }
      await new Promise<void>(resolve => queue.push(resolve));
    } else {
      active++;
    }
    try {
      return await read();
    } finally {
      const next = queue.shift();
      if (next) next(); // Transfer the occupied slot directly to the next reader.
      else active--;
    }
  };
}

export const limitReportingRead = createReadLimiter(3, 64);
