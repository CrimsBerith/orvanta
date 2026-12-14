// Shared builders for the PostgreSQL integration suites. Every helper takes the pool of the throwaway
// database the suite created, so suites never touch each other's rows.
import { randomBytes } from 'node:crypto';

let counter = 0;

function uniqueTag(prefix) {
  counter += 1;
  return `${prefix}${randomBytes(3).toString('hex')}${counter}`;
}

/** Insert a bare user row (no password sign-in) and return its id and a unique tag. */
export async function createUser(pool, prefix = 'u') {
  const tag = uniqueTag(prefix);
  const user = await pool.query(
    "INSERT INTO users(email,username,password_hash) VALUES($1,$2,'unused') RETURNING id", [`${tag}@example.test`, tag]
  );
  return { userId: user.rows[0].id, tag };
}

/** A user with an empire and its home planet, created through the real createEmpire path. */
export async function createPlayer(pool, { prefix = 'p', planetType = 'terran' } = {}) {
  const { createEmpire } = await import('../../src/game.js');
  const { userId, tag } = await createUser(pool, prefix);
  const { empire, planet } = await createEmpire(userId, { name: `Emp${tag}`.slice(0, 24), planetType });
  return { userId, empireId: empire.id, planetId: planet.id, tag };
}

/** Backdate an account so it passes the player-trade age gate (24 hours, finding O2). */
export async function ageAccount(pool, userId, hours = 48) {
  await pool.query(`UPDATE users SET created_at=now()-make_interval(hours => $2::int) WHERE id=$1`, [userId, hours]);
}

/** Set a planet's stock and stop production from accruing during the test. */
export async function setResources(pool, planetId, { metal = 0, nanite = 0, plasma = 0, data = 0 } = {}) {
  await pool.query(
    `UPDATE planets SET metal=$2,nanite=$3,plasma=$4,data=$5,production_remainders='{}'::jsonb,last_economy_at=now() WHERE id=$1`,
    [planetId, metal, nanite, plasma, data]
  );
}

export async function setShips(pool, player, ships) {
  for (const [shipKey, quantity] of Object.entries(ships)) {
    await pool.query(
      `INSERT INTO ship_inventory(empire_id,planet_id,ship_key,quantity) VALUES($1,$2,$3,$4)
       ON CONFLICT(empire_id,planet_id,ship_key) DO UPDATE SET quantity=EXCLUDED.quantity`,
      [player.empireId, player.planetId, shipKey, quantity]
    );
  }
}

export async function shipInventory(pool, player) {
  const rows = await pool.query(
    'SELECT ship_key,quantity FROM ship_inventory WHERE empire_id=$1 AND planet_id=$2 AND quantity>0', [player.empireId, player.planetId]
  );
  return Object.fromEntries(rows.rows.map((row) => [row.ship_key, Number(row.quantity)]));
}

export async function planetRow(pool, planetId) {
  return (await pool.query('SELECT * FROM planets WHERE id=$1', [planetId])).rows[0];
}

/** A key that satisfies the 8–120 character Idempotency-Key rule. */
export function idemKey(label = 'k') {
  return `${label}-${randomBytes(8).toString('hex')}`;
}

export const quietLogger = { error() {}, warn() {}, info() {}, log() {} };
