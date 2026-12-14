import { withTransaction, pool } from './db.js';
import { STORE_PRODUCTS, TOPUP_PACKAGES } from './catalog.js';
import { applyResourceGrant } from './economy.js';
import { rescheduleConstructionQueue, settlePlanetEconomy } from './game.js';
import { config } from './config.js';
import { HttpError } from './errors.js';
import { uuidField } from './validation.js';

const PLANET_EFFECTS = new Set(['resources', 'build_reduction']);

export async function purchaseStoreProduct(userId, input) {
  const product = Object.hasOwn(STORE_PRODUCTS, String(input.productId)) ? STORE_PRODUCTS[input.productId] : null;
  if (!product) throw new HttpError(404, 'PRODUCT_NOT_FOUND', 'Store product not found.');
  const idempotencyKey = String(input.idempotencyKey || '').trim();
  if (idempotencyKey.length < 8 || idempotencyKey.length > 120) throw new HttpError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'A valid Idempotency-Key header is required.');
  const planetId = PLANET_EFFECTS.has(product.effect.type) ? uuidField(input.planetId, 'planetId') : null;

  return withTransaction(async (client) => {
    const walletResult = await client.query('SELECT * FROM wallets WHERE user_id=$1 FOR UPDATE', [userId]);
    if (!walletResult.rowCount) throw new HttpError(409, 'WALLET_NOT_READY', 'Wallet has not been initialized.');
    const wallet = walletResult.rows[0];
    // Lock the wallet first: concurrent purchases from one account serialize before idempotency is checked.
    const previous = await client.query('SELECT * FROM store_purchases WHERE user_id=$1 AND idempotency_key=$2 FOR UPDATE', [userId, idempotencyKey]);
    if (previous.rowCount) return { replayed: true, purchase: previous.rows[0] };
    if (Number(wallet.balance) < product.priceOrbits) throw new HttpError(409, 'INSUFFICIENT_ORBITS', 'Not enough Orbits.', { priceOrbits: product.priceOrbits, balance: Number(wallet.balance) });

    const purchaseResult = await client.query(
      `INSERT INTO store_purchases(user_id,product_id,product_version,price_orbits,status,idempotency_key)
       VALUES($1,$2,1,$3,'created',$4) RETURNING *`,
      [userId, input.productId, product.priceOrbits, idempotencyKey]
    );
    const purchase = purchaseResult.rows[0];
    const effect = product.effect;
    let result = { productId: input.productId, effect: effect.type };

    if (effect.type === 'resources') {
      const planetResult = await client.query(
        `SELECT p.* FROM planets p JOIN empires e ON e.id=p.empire_id WHERE p.id=$1 AND e.user_id=$2 FOR UPDATE OF p`,
        [planetId, userId]
      );
      if (!planetResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Choose one of your planets for this resource delivery.');
      // Settle production first so the storage check uses current stock.
      const planet = (await settlePlanetEconomy(client, planetResult.rows[0])).planet;
      const applied = applyResourceGrant(planet, effect);
      const overflowTotal = Object.values(applied.overflow).reduce((sum, value) => sum + value, 0);
      if (overflowTotal > 0) throw new HttpError(409, 'STORAGE_CAPACITY', 'The resource package does not fit in this planet storage. Upgrade the Storage Sphere or choose another planet.', { overflow: applied.overflow });
      await client.query(
        `UPDATE planets SET metal=$2,nanite=$3,plasma=$4,data=$5 WHERE id=$1`,
        [planetId, applied.resources.metal, applied.resources.nanite, applied.resources.plasma, applied.resources.data]
      );
      result = { ...result, planetId, granted: effect };
    } else if (effect.type === 'build_reduction') {
      const job = await client.query(
        `SELECT bj.id,bj.completes_at FROM building_jobs bj JOIN planets p ON p.id=bj.planet_id JOIN empires e ON e.id=p.empire_id
          WHERE p.id=$1 AND e.user_id=$2 AND bj.status='active' ORDER BY bj.completes_at LIMIT 1 FOR UPDATE OF bj`, [planetId, userId]
      );
      if (!job.rowCount) throw new HttpError(409, 'NO_ACTIVE_BUILD', 'There is no active construction job on this planet.');
      const updated = await client.query(
        `UPDATE building_jobs SET completes_at=GREATEST(now(),completes_at-($2 * interval '1 second')) WHERE id=$1 RETURNING completes_at`,
        [job.rows[0].id, effect.seconds]
      );
      // Jobs queued behind it move up with it.
      await rescheduleConstructionQueue(client, planetId);
      result = { ...result, jobId: job.rows[0].id, completesAt: updated.rows[0].completes_at };
    } else if (effect.type === 'research_reduction') {
      const job = await client.query(
        `SELECT rj.id,rj.completes_at FROM research_jobs rj JOIN empires e ON e.id=rj.empire_id
          WHERE e.user_id=$1 AND rj.status='active' FOR UPDATE OF rj`, [userId]
      );
      if (!job.rowCount) throw new HttpError(409, 'NO_ACTIVE_RESEARCH', 'There is no active research job.');
      const updated = await client.query(
        `UPDATE research_jobs SET completes_at=GREATEST(now(),completes_at-($2 * interval '1 second')) WHERE id=$1 RETURNING completes_at`,
        [job.rows[0].id, effect.seconds]
      );
      result = { ...result, jobId: job.rows[0].id, completesAt: updated.rows[0].completes_at };
    } else if (effect.type === 'combat_charge') {
      await client.query(
        `INSERT INTO entitlements(user_id,entitlement_key,source_purchase_id,quantity,starts_at,expires_at,metadata)
         VALUES($1,'combat_protocol_charge',$2,1,now(),now()+($3 * interval '1 second'),$4::jsonb)`,
        [userId, purchase.id, effect.validitySeconds, JSON.stringify({ attackBonus: Math.min(0.05, effect.attackBonus), scope: 'one_battle', nonStacking: true })]
      );
      result = { ...result, entitlement: 'combat_protocol_charge', attackBonus: Math.min(0.05, effect.attackBonus), chargesGranted: 1, validitySeconds: effect.validitySeconds };
    } else if (effect.type === 'production_bonus' || effect.type === 'membership') {
      const key = effect.type === 'membership' ? 'frontier_membership' : 'industrial_overdrive';
      const active = await client.query(
        `SELECT max(expires_at) AS max_expiry FROM entitlements WHERE user_id=$1 AND entitlement_key=$2 AND expires_at>now()`,
        [userId, key]
      );
      const startsAt = active.rows[0].max_expiry ? new Date(active.rows[0].max_expiry) : new Date();
      const expiresAt = new Date(startsAt.getTime() + effect.seconds * 1000);
      await client.query(
        `INSERT INTO entitlements(user_id,entitlement_key,source_purchase_id,quantity,starts_at,expires_at,metadata)
         VALUES($1,$2,$3,1,$4,$5,$6)`,
        [userId, key, purchase.id, startsAt, expiresAt, JSON.stringify({ percent: effect.percent })]
      );
      result = { ...result, entitlement: key, startsAt, expiresAt, percent: effect.percent };
    } else {
      throw new HttpError(400, 'UNSUPPORTED_PRODUCT', 'This product effect is not implemented in v0.6.');
    }

    const newBalance = Number(wallet.balance) - product.priceOrbits;
    await client.query('UPDATE wallets SET balance=$2,updated_at=now() WHERE user_id=$1', [userId, newBalance]);
    await client.query(
      `INSERT INTO wallet_ledger(user_id,delta,balance_after,entry_type,reference_type,reference_id,idempotency_key,metadata)
       VALUES($1,$2,$3,'purchase','store_purchase',$4,$5,$6)`,
      [userId, -product.priceOrbits, newBalance, purchase.id, `purchase:${idempotencyKey}`, JSON.stringify({ productId: input.productId })]
    );
    const finalPurchase = await client.query(
      `UPDATE store_purchases SET status='granted',result=$2 WHERE id=$1 RETURNING *`,
      [purchase.id, JSON.stringify(result)]
    );
    await client.query(
      `INSERT INTO audit_events(user_id,event_type,entity_type,entity_id,metadata) VALUES($1,'store.purchase.granted','store_purchase',$2,$3)`,
      [userId, purchase.id, JSON.stringify(result)]
    );
    return { replayed: false, purchase: finalPurchase.rows[0], walletBalance: newBalance };
  });
}

export async function simulateTopup(userId, packageId, idempotencyKey) {
  if (!config.simulatedPayments) throw new HttpError(404, 'NOT_AVAILABLE', 'Simulated top-ups are disabled.');
  const pack = Object.hasOwn(TOPUP_PACKAGES, String(packageId)) ? TOPUP_PACKAGES[packageId] : null;
  if (!pack) throw new HttpError(404, 'TOPUP_NOT_FOUND', 'Top-up package not found.');
  const key = String(idempotencyKey || '').trim();
  if (key.length < 8 || key.length > 120) throw new HttpError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'A valid Idempotency-Key header is required.');
  return withTransaction(async (client) => {
    const walletResult = await client.query('SELECT * FROM wallets WHERE user_id=$1 FOR UPDATE', [userId]);
    if (!walletResult.rowCount || walletResult.rows[0].mode !== 'DEMO') throw new HttpError(409, 'DEMO_WALLET_REQUIRED', 'This endpoint only works with a demo wallet.');
    const existing = await client.query('SELECT * FROM wallet_ledger WHERE user_id=$1 AND idempotency_key=$2', [userId, `topup:${key}`]);
    if (existing.rowCount) return { replayed: true, balance: Number(existing.rows[0].balance_after), credited: Number(existing.rows[0].delta), mode: 'DEMO' };
    const balance = Number(walletResult.rows[0].balance) + pack.orbits;
    await client.query('UPDATE wallets SET balance=$2,updated_at=now() WHERE user_id=$1', [userId, balance]);
    await client.query(
      `INSERT INTO wallet_ledger(user_id,delta,balance_after,entry_type,reference_type,reference_id,idempotency_key,metadata)
       VALUES($1,$2,$3,'demo_topup','demo_package',$4,$5,$6)`,
      [userId, pack.orbits, balance, packageId, `topup:${key}`, JSON.stringify({ warning: 'Simulated demo credit. No payment was collected.' })]
    );
    return { replayed: false, balance, credited: pack.orbits, mode: 'DEMO', notice: 'No real payment was collected.' };
  });
}

export async function createCheckoutOrder() {
  throw new HttpError(503, 'PAYMENT_PROVIDER_NOT_CONFIGURED', 'A real payment provider is not configured. No payment has been taken.');
}

export async function loadWalletSummary(userId) {
  const result = await pool.query('SELECT balance,mode,updated_at FROM wallets WHERE user_id=$1', [userId]);
  return result.rows[0] || { balance: 0, mode: 'LIVE' };
}
