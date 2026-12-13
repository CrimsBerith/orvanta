BEGIN;

-- Plan item E3: newcomer protection lasts 7 days instead of 72 hours. It also ends early when the empire's
-- power score passes the threshold or when the player launches a PvP attack (both handled in src/combat.js).
ALTER TABLE empires ALTER COLUMN pvp_protection_until SET DEFAULT (now() + interval '7 days');

-- Players still inside the old 72-hour window get the full 7 days from when their empire was founded.
UPDATE empires
   SET pvp_protection_until = created_at + interval '7 days'
 WHERE owner_type = 'player'
   AND pvp_protection_until > now()
   AND pvp_protection_until < created_at + interval '7 days';

COMMIT;
