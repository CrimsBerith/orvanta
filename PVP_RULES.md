# ORVANTA — PvP, Defense & Wreckage Rules v0.8.0

This file is the player-facing and QA reference for the first PvP implementation.

## 1. Who can be attacked?

- Only public planets belonging to active, real player accounts are valid targets.
- Scripted NPCs cannot be attacked in v0.6.
- A player cannot attack their own empire or any member of their own alliance.
- Both empires must be within the 3:1 power-score band.
- Targets more than 40 Manhattan coordinate steps away are out of range.

## 2. New-player protection

- An empire receives 72 hours of PvP protection from empire creation.
- A protected empire cannot be attacked.
- A protected empire also cannot launch attacks.
- If a target becomes protected, joins the attacker's alliance, hides its profile/empire or becomes inactive while a fleet is travelling, the attack is aborted on arrival and the surviving fleet returns. An unexpired Combat Protocol charge is refunded.

## 3. Attack limits

| Rule | Limit |
|---|---:|
| Active attack fleets per player | 5 |
| Ships per fleet | 1,000 |
| Ships per type per fleet | 500 |
| Defenders deployed to one battle | 1,000 |
| Same attacker → defender cooldown | 30 minutes |
| Incoming attack launches per defender | 12 per rolling 24 hours |
| Attack range | 40 coordinate steps |

The daily defender limit counts launch attempts, including fleets still travelling. A per-defender PostgreSQL advisory transaction lock serializes the cap check without taking reciprocal empire row locks.

## 4. Travel and recall

- Fleet speed is based on the slowest selected ship.
- Isotope fuel is calculated and reserved at launch.
- Fuel is not refunded after recall.
- A fleet can be recalled only while outbound and before the arrival event is due.
- Return time after recall is based on elapsed outbound travel time.
- A one-battle Combat Protocol charge is returned if the fleet is recalled or the target becomes unavailable before combat because of protection, alliance, visibility or account-status changes, provided the charge remains unexpired.

## 5. Battle resolution

- The server resolves battles from a stored random seed.
- Both sides fire from the same round-start snapshot; no first-side processing advantage is intended.
- Maximum battle length is six rounds.
- Defender ships above the deployment cap remain in reserve and are not destroyed by the battle.
- The battle report records losses, survivors, rounds, outcome, plunder, wreckage and salvage.

## 6. Loot and salvage

- Only an attacker victory grants plunder.
- Maximum plunder is 10% of each stored resource, also limited by surviving fleet cargo capacity.
- Destroyed ship and static-defense build value contributes 20% metal/crystal value to persistent wreckage fields. Fields remain available for salvage for up to 30 days, subject to active reservations.
- A salvage mission must contain at least one Explorer. The v0.8 salvage mission limit is 100 ships, with two active salvage missions per empire; recovered material is limited by cargo capacity and field reservations.
- Cargo that cannot fit into the origin planet's storage is moved into a claimable cargo record, not silently deleted.

## 7. Pay-to-win combat product

- `combat_protocol_charge` grants at most +5% attacker damage for one battle.
- A charge does not stack beyond +5%.
- It is consumed transactionally when an attack launches.
- It is refunded if no battle occurs because the fleet is recalled or the target becomes protected/allied before arrival, provided its original entitlement has not expired.
- This is a deliberately limited P2W advantage; it does not bypass target eligibility, new-player protection, alliance protection or fleet limits.

## 8. Pre-launch QA requirements

Before enabling public PvP:

1. Apply migration 006 to a clean PostgreSQL database and a copy of a v0.5.1 database.
2. Test attacker/defender accounts with all five ship types.
3. Test simultaneous incoming attacks against one target.
4. Test recall at early, middle and near-arrival points.
5. Test target protection and alliance changes during travel.
6. Test cargo overflow and partial claim.
7. Verify battle idempotency and worker restart recovery.
8. Load-test the maximum 1,000 vs 1,000 battle and due-mission worker batch.
9. Confirm P2W charge consumption and refund behavior.


## 9. Planetary defense (v0.8)

- Four static structure types exist: Missile Battery, Orbital Turret, Shield Generator and Drone Swarm.
- Structures are planet-bound. They cannot be moved, sent on fleet missions or counted as mobile ships.
- One active defense construction job is allowed per planet. Costs are charged when the job starts; structures enter inventory only when the worker completes the job.
- Shield Generators contribute shield capacity but no outgoing attack.
- Structure losses are included in the battle report and can create persistent wreckage.

## 10. Alliance defense support (v0.8)

- A player may station a fleet at another member's planet only while both are members of the same alliance.
- A donor may maintain at most three active deployments; each deployment is capped at 100 ships and 40 coordinate steps.
- Ships remain owned by the donor. While the deployment is active and both players remain in the alliance, the fleet contributes to the host planet's defense and power score.
- If either member leaves the alliance, the support fleet begins an automatic return trip on the worker's next cycle.
- In combat, local and allied ship survivors are split deterministically by contributed ship counts. No ship can be duplicated; losses are attributed to the contributing owner.
- The host's PvP power score includes stationed allied ships only while both donor and host still belong to the deployment's alliance.

## 11. v0.8 staging requirements

Before public release, run migration 009 against PostgreSQL 15+, then validate concurrent salvage reservations, two simultaneous attacks against a planet with allied support, support recall after membership changes, reward overflow claims, worker restart/retry behavior and full browser E2E with at least two player accounts.
