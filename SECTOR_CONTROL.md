# ORVANTA — Sector Control Rules

## Sector map

Haven Reach is divided into nine 9×9 coordinate sectors over the 27×27 starter grid. Sector keys are stable API identifiers (`haven-nw` through `haven-se`). The center coordinates are seeded in migration 010.

## Operations

A player launches a Patrol or Survey from an owned planet. The server:

1. Locks the empire row to serialize active-operation checks.
2. Checks the idempotency key and payload hash.
3. Validates the owned origin planet and distance to sector center.
4. Validates ship classes and inventory.
5. Calculates travel time using the fleet's slowest ship and charges round-trip isotope.
6. Reserves ships and creates a timed operation.
7. Resolves completion in the worker and returns ships to the origin inventory.

Maximum: two active sector operations per empire. Maximum coordinate distance: 40.

Patrol must include Fighter, Frigate or Interceptor. Survey must include Scout or Explorer.

## Influence

Patrol: `min(240, 45 + floor(totalAttack / 12) + shipCount × 2)`.

Survey: `min(180, 55 + explorers × 24 + scouts × 8 + floor(shipCount / 2))`.

Influence is granted only to the alliance saved at launch if the player is still a member of that exact alliance at completion. If not, the operation still resolves and may add personal lifetime universe points, but no alliance influence.

## Control

- Required influence: 1,000.
- Required lead: at least 20% over the runner-up.
- Capture lock: 12 hours.
- Control is persistent for the lifetime of the universe; there is no season-end reset.

Sector control is not a personal ownership mechanic. It is a shared alliance objective.


## Persistent universe and all-time rankings

Each ORVANTA server database is one persistent universe. Its age is measured from the oldest existing empire when the universe metadata is first created, so upgrading an established server does not reset its age.

- The worker never closes or rotates a universe.
- Player and alliance scores are lifetime totals; there is no 90-day score reset.
- Historical scores from the legacy season tables are summed into the permanent universe leaderboards by migration 038. The old tables remain as archival data.
- Megaproject contribution points use lifetime contribution totals, not a seasonal window.
- Weekly operations, monthly story chapters or temporary galactic events may add content, but none resets empires, rankings, sector influence, alliances, research, discoveries or the universe clock.
- An 800-day-old universe remains the same universe on day 801. Long-running worlds should be validated with 90-, 180-, 365- and 800-day simulations.
