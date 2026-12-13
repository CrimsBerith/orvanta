/**
 * Plan item Y2: the alliance charter. When a member earns Empire points on the path that matches their alliance
 * duty, the same amount counts toward the alliance's charter (and the member's contribution). It adds nothing to
 * the member's own points. Each charter stage raises a banner and tells every member once.
 */
import { CHARTER_STAGES, allianceDuty, charterProgress } from './diplomacy-engine.js';

export async function addCharterPoints(client, { empireId, path, points }) {
  const amount = Math.max(0, Math.floor(Number(points) || 0));
  if (!amount) return null;
  const duty = await client.query(
    `SELECT d.alliance_id,d.duty,d.user_id FROM empires e
       JOIN alliance_duties d ON d.user_id=e.user_id
       JOIN alliance_members am ON am.user_id=d.user_id AND am.alliance_id=d.alliance_id
      WHERE e.id=$1 AND e.owner_type='player'`, [empireId]
  );
  const row = duty.rows[0];
  if (!row || allianceDuty(row.duty)?.path !== path) return null;
  await client.query('UPDATE alliance_members SET contribution_points=contribution_points+$3 WHERE alliance_id=$1 AND user_id=$2', [row.alliance_id, row.user_id, amount]);
  const charter = await client.query(
    `INSERT INTO alliance_charters(alliance_id,points) VALUES($1,$2)
     ON CONFLICT(alliance_id) DO UPDATE SET points=alliance_charters.points+EXCLUDED.points,updated_at=now()
     RETURNING points,stage`, [row.alliance_id, amount]
  );
  const before = Number(charter.rows[0].stage);
  const progress = charterProgress(charter.rows[0].points);
  if (progress.stage > before) {
    await client.query('UPDATE alliance_charters SET stage=$2 WHERE alliance_id=$1', [row.alliance_id, progress.stage]);
    const stage = CHARTER_STAGES[progress.stage - 1];
    await client.query(
      `INSERT INTO player_notifications(user_id,notification_type,title,body,metadata)
       SELECT am.user_id,'alliance_charter_stage',$2,$3,$4::jsonb FROM alliance_members am WHERE am.alliance_id=$1`,
      [row.alliance_id, `Charter stage ${stage.stage}`, `Your alliance raised the ${stage.name}.`, JSON.stringify({ allianceId: row.alliance_id, stage: stage.stage, banner: stage.banner })]
    );
  }
  return { allianceId: row.alliance_id, points: amount, charter: progress };
}

