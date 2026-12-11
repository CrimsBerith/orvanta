BEGIN;

-- ORVANTA Lite NPC model: three visible, scripted starter neighbors only.
-- No LLM, external AI service, fake user accounts, or autonomous empire planner.
ALTER TABLE npc_profiles
  ADD COLUMN IF NOT EXISTS behavior_mode TEXT NOT NULL DEFAULT 'scripted';
ALTER TABLE npc_profiles
  ADD COLUMN IF NOT EXISTS is_starter_npc BOOLEAN NOT NULL DEFAULT FALSE;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='npc_profiles_behavior_mode_check') THEN
    ALTER TABLE npc_profiles ADD CONSTRAINT npc_profiles_behavior_mode_check
      CHECK (behavior_mode IN ('scripted'));
  END IF;
END $$;

-- All NPCs use fixed, authored dialogue. Only these three remain visible in the starter sector.
UPDATE npc_profiles
   SET enabled=FALSE, is_starter_npc=FALSE, behavior_mode='scripted'
 WHERE enabled IS DISTINCT FROM FALSE
    OR is_starter_npc IS DISTINCT FROM FALSE
    OR behavior_mode IS DISTINCT FROM 'scripted';

UPDATE npc_profiles
   SET enabled=TRUE,
       is_starter_npc=TRUE,
       behavior_mode='scripted',
       decision_interval_seconds=3600,
       next_action_at='infinity'::timestamptz,
       behavior_config='{}'::jsonb
 WHERE handle IN ('asterion_compact','helion_exchange','veyra_survey_union');

UPDATE npc_profiles SET
  tagline='A quiet neighbor helping new colonies find their footing.',
  bio='A simple, scripted starter neighbor. Asterion shares practical building and energy tips. It does not run an autonomous strategy simulation.'
 WHERE handle='asterion_compact';

UPDATE npc_profiles SET
  tagline='A small, reliable exchange desk for the frontier.',
  bio='A simple, scripted merchant NPC. Helion publishes a small number of fixed, clearly priced resource lots. It does not negotiate with generated text.'
 WHERE handle='helion_exchange';

UPDATE npc_profiles SET
  tagline='A friendly survey beacon from the nearby frontier.',
  bio='A simple, scripted exploration NPC. Veyra shares fixed survey clues and beginner exploration guidance. It does not run an autonomous strategy simulation.'
 WHERE handle='veyra_survey_union';

-- Hide legacy NPC empires from the map without deleting records referenced by old inboxes/trades.
UPDATE empires e
   SET public_visibility=EXISTS (
     SELECT 1 FROM npc_profiles np
      WHERE np.empire_id=e.id AND np.enabled=TRUE AND np.is_starter_npc=TRUE
   )
 WHERE e.owner_type='npc';

-- Keep only the Helion starter exchange active. Preserve old escrow rows for audit/history;
-- they are not exposed or replenished for disabled NPCs.
UPDATE npc_market_offers o
   SET active=FALSE, stock_remaining=0
  FROM npc_profiles np
 WHERE np.empire_id=o.npc_empire_id
   AND np.handle <> 'helion_exchange';

-- Starter exchange stays intentionally small: two visible lots, finite stock, no dynamic pricing.
UPDATE npc_market_offers o
   SET active=TRUE
  FROM npc_profiles np
 WHERE np.empire_id=o.npc_empire_id
   AND np.handle='helion_exchange';

COMMIT;
