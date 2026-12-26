const pending: Promise<unknown>[] = [];

/** Stand-in for Next's `after()`, which needs a live request scope. */
export function after(task: () => unknown): void {
  pending.push(Promise.resolve().then(task));
}

/** Wait for everything routes scheduled to run after the response. */
export async function flushAfter(): Promise<void> {
  while (pending.length > 0) {
    await Promise.allSettled(pending.splice(0));
  }
}
