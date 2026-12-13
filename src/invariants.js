// World invariants (plan step A6): facts every worker cycle must leave true. In test mode the worker
// runs these after each cycle and fails the cycle on a violation, so a bug that breaks the economy
// shows up in the test that caused it instead of in a player's account.

const CLAIM_TABLES = Object.freeze([
  ['expedition_reward_claims', 'metal + nanite + plasma + data'],
  ['npc_pve_reward_claims', 'metal + nanite + plasma + data'],
  ['pirate_raid_reward_claims', 'metal + nanite + plasma + data'],
  ['trade_reward_claims', 'metal + nanite + plasma + data'],
  ['fleet_cargo_claims', 'metal + nanite + plasma + data'],
  ['wreckage_salvage_claims', 'metal + nanite + plasma']
]);

export const WORLD_INVARIANTS = Object.freeze([
  {
    key: 'planet_resources_not_negative',
    description: 'No planet holds a negative resource.',
    sql: 'SELECT id FROM planets WHERE LEAST(metal,nanite,plasma,data) < 0'
  },
  {
    key: 'planet_resources_within_capacity',
    description: 'No planet holds more of a resource than its storage.',
    sql: `SELECT id FROM planets
           WHERE metal > metal_capacity OR nanite > nanite_capacity OR plasma > plasma_capacity OR data > data_capacity`
  },
  {
    key: 'ship_counts_not_negative',
    description: 'No ship count is negative.',
    sql: "SELECT empire_id::text || ':' || ship_key AS id FROM ship_inventory WHERE quantity < 0"
  },
  {
    key: 'returning_fleet_not_larger_than_sent',
    description: 'A returning fleet never holds more ships of a type than it sent.',
    sql: `SELECT DISTINCT fm.id FROM fleet_missions fm
            CROSS JOIN LATERAL jsonb_each_text(fm.survivor_manifest) AS s(ship_key, quantity)
           WHERE fm.status = 'returning'
             AND s.quantity::bigint > COALESCE((fm.ship_manifest->>s.ship_key)::bigint, 0)`
  },
  {
    key: 'battle_losses_plus_survivors_equal_sent',
    description: 'In every battle the attacker lost plus the attacker kept equals what it sent.',
    sql: `SELECT DISTINCT br.id FROM battle_reports br
            JOIN fleet_missions fm ON fm.id = br.mission_id
            CROSS JOIN LATERAL jsonb_each_text(fm.ship_manifest) AS s(ship_key, quantity)
           WHERE s.quantity::bigint <> COALESCE((br.attacker_losses->>s.ship_key)::bigint, 0)
                                     + COALESCE((br.attacker_survivors->>s.ship_key)::bigint, 0)`
  },
  {
    key: 'wallet_not_negative',
    description: 'No wallet balance is negative.',
    sql: 'SELECT user_id AS id FROM wallets WHERE balance < 0'
  },
  {
    key: 'wallet_matches_ledger',
    description: 'Every wallet balance equals the sum of its ledger.',
    sql: `SELECT w.user_id AS id FROM wallets w
            LEFT JOIN (SELECT user_id, sum(delta)::bigint AS total FROM wallet_ledger GROUP BY user_id) l ON l.user_id = w.user_id
           WHERE w.balance <> COALESCE(l.total, 0)`
  },
  {
    key: 'closed_claims_are_empty',
    description: 'A reward claim is closed only once all of it was paid out, so it cannot be paid twice.',
    sql: CLAIM_TABLES.map(([table, total]) =>
      `SELECT '${table}:' || id::text AS id FROM ${table} WHERE claimed_at IS NOT NULL AND ${total} <> 0`).join(' UNION ALL ')
  },
  {
    key: 'wreckage_not_negative',
    description: 'No wreckage field holds or reserves a negative amount.',
    sql: `SELECT id FROM wreckage_fields
           WHERE LEAST(metal_remaining, nanite_remaining, plasma_remaining, reserved_metal, reserved_nanite, reserved_plasma) < 0`
  }
]);

export class InvariantViolationError extends Error {
  constructor(violations) {
    super(`World invariants broken: ${violations.map((v) => `${v.key} (${v.ids.join(', ')})`).join('; ')}`.slice(0, 2000));
    this.name = 'InvariantViolationError';
    this.violations = violations;
  }
}

/** Runs every check and returns the broken ones, each with up to five offending ids. */
export async function checkWorldInvariants(client, { invariants = WORLD_INVARIANTS } = {}) {
  const violations = [];
  for (const invariant of invariants) {
    const result = await client.query(`SELECT id::text AS id FROM (${invariant.sql}) AS broken LIMIT 5`);
    if (result.rowCount) violations.push({ key: invariant.key, description: invariant.description, ids: result.rows.map((row) => row.id) });
  }
  return violations;
}

export async function assertWorldInvariants(client, options) {
  const violations = await checkWorldInvariants(client, options);
  if (violations.length) throw new InvariantViolationError(violations);
}

/** Test mode: on in the PostgreSQL test suites, or wherever ORVANTA_CHECK_INVARIANTS=true. */
export function invariantChecksEnabled(env = process.env) {
  return String(env.ORVANTA_CHECK_INVARIANTS || '').toLowerCase() === 'true';
}
