/**
 * Plan item D16: deletes data past its retention period (PRIVACY_AND_DATA_RETENTION.md), in small batches so the
 * worker never holds a long delete. Audit events and the wallet ledger are kept: the policy keeps them as long as
 * account and payment disputes need them. Finished jobs are kept too, because the task board and the return report
 * count them over spans with no upper bound.
 */

export const RETENTION_INTERVAL_MS = 10 * 60_000;
export const RETENTION_BATCH = 1_000;
export const RETENTION_MAX_BATCHES = 5;

/** What is deleted, and after how long. Each rule names the table, its key and the age test. */
export const RETENTION_RULES = Object.freeze([
  // Expired sign-ins can never be used again.
  { table: 'sessions', key: 'id', where: 'expires_at < now()' },
  { table: 'game_events', key: 'id', where: "created_at < now() - interval '90 days'" },
  { table: 'npc_activity_events', key: 'id', where: "created_at < now() - interval '90 days'" },
  { table: 'player_notifications', key: 'id', where: "created_at < now() - interval '90 days'" },
  { table: 'moon_action_idempotency', key: 'id', where: "created_at < now() - interval '90 days'" },
  { table: 'moon_phalanx_scans', key: 'id', where: "created_at < now() - interval '90 days'" },
  // Every worker start writes a heartbeat row of its own; rows from processes gone a week are only clutter.
  { table: 'service_heartbeats', key: 'ctid', where: "updated_at < now() - interval '7 days'" }
]);

let lastRunAt = 0;

/** Whether this process should run the retention pass now; at most once per RETENTION_INTERVAL_MS. */
export function retentionDue(now = Date.now()) {
  if (now - lastRunAt < RETENTION_INTERVAL_MS) return false;
  lastRunAt = now;
  return true;
}

/** Deletes up to batch * maxBatches rows per rule and returns how many each rule removed. */
export async function pruneExpiredData(client, { batch = RETENTION_BATCH, maxBatches = RETENTION_MAX_BATCHES, rules = RETENTION_RULES } = {}) {
  const removed = {};
  for (const rule of rules) {
    removed[rule.table] = 0;
    for (let round = 0; round < maxBatches; round += 1) {
      const result = await client.query(
        `DELETE FROM ${rule.table} WHERE ${rule.key} IN (SELECT ${rule.key} FROM ${rule.table} WHERE ${rule.where} LIMIT $1)`, [batch]
      );
      removed[rule.table] += result.rowCount;
      if (result.rowCount < batch) break;
    }
  }
  return removed;
}
