let savepointCounter = 0;

/**
 * Runs `fn` inside a SAVEPOINT on an already-open transaction. When `fn` throws, only the work done
 * inside the savepoint is rolled back and the error is returned instead of thrown, so one bad row
 * cannot abort (and endlessly retry) every other item processed in the same transaction.
 * If the savepoint itself cannot be rolled back (for example the connection is gone), that error is
 * thrown, because the surrounding transaction is no longer usable.
 */
export async function withSavepoint(client, fn) {
  savepointCounter = (savepointCounter + 1) % 1_000_000;
  const name = `orvanta_sp_${savepointCounter}`;
  await client.query(`SAVEPOINT ${name}`);
  try {
    const value = await fn();
    await client.query(`RELEASE SAVEPOINT ${name}`);
    return { ok: true, value };
  } catch (error) {
    await client.query(`ROLLBACK TO SAVEPOINT ${name}`);
    await client.query(`RELEASE SAVEPOINT ${name}`);
    return { ok: false, error };
  }
}

/** Collects isolated failures for a worker cycle without stopping the remaining work. */
export function createFailureCollector(logger = console) {
  const failures = [];
  return {
    failures,
    record(scope, error) {
      const message = String(error?.message || error || 'Unknown error').slice(0, 300);
      failures.push({ scope, message });
      logger.error?.(`[worker] ${scope} failed:`, message);
    },
    async run(client, scope, fn) {
      const result = await withSavepoint(client, fn);
      if (!result.ok) this.record(scope, result.error);
      return result;
    }
  };
}

/**
 * Runs one worker item in its own savepoint (plan item Y3). With a failure collector the failure is recorded for the
 * cycle's heartbeat; otherwise it is logged. Either way the item's work is rolled back and the caller goes on.
 */
export async function runIsolated(client, scope, fn, { guard, logger = console } = {}) {
  if (guard) return guard.run(client, scope, fn);
  const result = await withSavepoint(client, fn);
  if (!result.ok) logger.error?.(`[worker] ${scope} failed:`, String(result.error?.message || result.error || 'Unknown error').slice(0, 300));
  return result;
}
