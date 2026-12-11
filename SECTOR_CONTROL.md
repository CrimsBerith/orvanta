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

Influence is granted only to the alliance saved at launch if the player is still a member of that exact alliance at completion. If not, the operation still resolves and gives personal season points, but no alliance influence.

## Control

- Required influence: 1,000.
- Required lead: at least 20% over the runner-up.
- Capture lock: 12 hours.
- Control is persistent between seasons.

Sector control is not a personal ownership mechanic. It is a shared alliance objective.
