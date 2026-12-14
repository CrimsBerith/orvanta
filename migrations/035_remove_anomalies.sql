BEGIN;

-- Anomalies leave the game. The science path is now research: the anomaly station, its scans, experiments and the
-- galaxy atlas are dropped. This removes their rows for good; nothing else reads them. Charted nest weaknesses and
-- side-technology switches stay, because research now gives them.
DROP TABLE IF EXISTS science_atlas;
DROP TABLE IF EXISTS science_experiments;
DROP TABLE IF EXISTS science_scans;
DROP TABLE IF EXISTS science_anomalies;

-- The home signal is gone, and research levels now decide whether the science chain is open.
ALTER TABLE empire_science DROP COLUMN IF EXISTS home_signal_given;
ALTER TABLE empire_science DROP COLUMN IF EXISTS science_chain_open;

-- The anomaly research expedition is gone. One still under way finishes as a deep space exploration.
UPDATE expeditions SET mission_type='deep_space_exploration' WHERE mission_type='anomaly_research' AND status='active';

-- Open tasks for scans and experiments can no longer be done; the board refills itself.
DELETE FROM empire_tasks WHERE status='open' AND task_key IN ('finish_scan','finish_experiment');

-- Notices about scans, calibrations and experiment results point at work that no longer exists.
DELETE FROM player_notifications WHERE notification_type IN ('science_scan_done','science_decision','science_result');

-- NPC explorers no longer plan anomaly research.
UPDATE npc_profiles
   SET behavior_config = jsonb_set(
         behavior_config, '{mission_priority}',
         COALESCE((SELECT jsonb_agg(item) FROM jsonb_array_elements(behavior_config->'mission_priority') AS item
                    WHERE item <> to_jsonb('anomaly_research'::text)), '[]'::jsonb))
 WHERE behavior_config->'mission_priority' @> to_jsonb(ARRAY['anomaly_research']);
UPDATE npc_profiles
   SET bio='An NPC cartography guild that surveys neighboring systems and maps uncharted routes.'
 WHERE handle='eon_cartographers' AND bio LIKE '%anomalies%';

COMMIT;
