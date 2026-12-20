BEGIN;

-- Preserve purchase and ledger history, but make all legacy one-battle charges unusable.
UPDATE entitlements
   SET quantity=0,
       expires_at=now()
 WHERE entitlement_key='combat_protocol_charge';

-- An outbound fleet may have been launched with the retired bonus before this release.
-- Remove that bonus before the worker resolves the mission; historical completed missions remain untouched.
UPDATE fleet_missions
   SET attack_bonus=0,
       combat_entitlement_id=NULL
 WHERE status IN ('outbound','returning')
   AND (attack_bonus<>0 OR combat_entitlement_id IS NOT NULL);

COMMIT;
