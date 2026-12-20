# ORVANTA — OGame Planet, Colony and Moon Parity Contract

Status: implementation contract. This document defines the complete gameplay surface requested for planets, building fields, colonies and moons. A section is not complete merely because a table or UI card exists: every rule must be enforced by the API, worker and database, surfaced in the UI, and covered by deterministic tests.

## 1. Non-negotiable design rules

- The universe remains persistent. No seasons, resets or wipes are introduced.
- Every planet has a physical diameter, a derived field capacity, an orbital position and a temperature.
- All planet types use the same building-field accounting. Main planets and colonies do not have a hidden field-capacity exception.
- Every construction start is validated server-side against completed levels and already queued field reservations. Client-side numbers are informative only.
- A planet can have at most one moon. A moon is a separate celestial body at the same system coordinates and has its own buildings, storage and stationed fleet.
- Moon creation is a combat outcome, not a free colony action.
- Moon-specific rules are enforced in the database/API, not only by hiding buttons.
- Moon destruction, Phalanx information visibility and Jump Gate cooldowns are deterministic, auditable server events.
- OGame numerical values that depend on universe settings are configuration inputs. ORVANTA must not hard-code event bonuses, debris percentages or future class bonuses into client code.

## 2. Solar systems and planet positions

OGame systems have 15 orbital positions. ORVANTA currently has 8; the intended compatible range is 1–15.

Astrophysics position access:
- Level 1: positions 4–12.
- Level 4: positions 3–13.
- Level 6: positions 2–14.
- Level 8: positions 1–15.

Astrophysics colony capacity (colonies excluding the homeworld):
- Level 0: 0.
- Level 1–2: 1.
- Level 3–4: 2.
- Level 5–6: 3.
- Continue by one additional colony every two research levels.

ORVANTA's existing Empire Level unlock may grant an additional ORVANTA colony-right bonus, but it must never allow colonization without the Astrophysics minimum or a forbidden orbital position. Existing rights and technology rights are separate values and both are displayed to the player.

Position size / temperature ranges use the OGame community's published colonization table as a configurable baseline. Universe modifiers may adjust the range. The current baseline is:

| Slot | Minimum fields | Maximum fields | Temperature min–max |
|---:|---:|---:|---:|
| 1 | 96 | 172 | 220–260 °C |
| 2 | 104 | 176 | 170–210 °C |
| 3 | 112 | 182 | 120–160 °C |
| 4 | 118 | 208 | 70–110 °C |
| 5 | 133 | 232 | 60–100 °C |
| 6 | 146 | 242 | 50–90 °C |
| 7 | 152 | 248 | 40–80 °C |
| 8 | 156 | 252 | 30–70 °C |
| 9 | 150 | 246 | 20–60 °C |
| 10 | 142 | 232 | 10–50 °C |
| 11 | 136 | 210 | 0–40 °C |
| 12 | 125 | 186 | -10–30 °C |
| 13 | 114 | 172 | -50–-10 °C |
| 14 | 100 | 168 | -90–-50 °C |
| 15 | 90 | 164 | -130–-90 °C |

Planet diameter is the primary stored physical property. Base fields are derived using:

`baseFields = floor((diameterKm / 1000)^2)`

Slot specializations must affect the correct resource family: inner slots favour Nanite (the ORVANTA analogue to Crystal), middle/outer-middle slots favour Metal, and cold outer slots favour Plasma (the ORVANTA analogue to Deuterium). Temperature, not just the numeric slot, is retained so the production model remains explainable.

## 3. Planet building fields

A normal building level occupies one planet field. A queued building level also reserves one field immediately; this prevents several queued jobs from overbooking the planet.

`availableFields = baseFields + terraformerBonus + configuredBonusFields - fieldsUsed`

Terraformer expansion:
`terraformerBonus(level) = 5 * level + floor(level / 2)`

Important queue rule: a Terraformer does not grant its new fields until its own job completes. A later queued build may reserve those fields only when its queue position follows the Terraformer and the queue scheduler proves that order.

Defence units, ships, fleet missions, storage stock and research do not consume planet building fields. A Terraformer itself consumes one normal field. Cancelling/refunding a queued job releases its reservation. Demolition (if later introduced) releases fields only when the demolition completes.

The limit is shared by the homeworld and every colony. A level-100 per-building ceiling does not replace the aggregate field limit.

## 4. Moon creation

A moon can form only after a battle at a planet that does not already have a moon. Each battle is an independent roll.

Baseline debris chance:
`chancePercent = min(20, floor((metalDebris + naniteDebris) / 100000))`

The debris threshold is based on destroyed ships and eligible defences, not the winner of the battle. A battle below 100,000 debris gives no moon roll. The normal cap is 20%. Event, class or lifeform bonuses are configurable modifiers and must be logged with the battle seed; they must not silently alter the base formula.

Moon diameter uses the tested OGame size relationship:
- `p0 = min(debris / 100000, 20) / 100`
- draw an integer `X` uniformly from 0 through 10
- `diameterKm = floor(1000 * sqrt(10 + X + 300 * p0))`

For reproducibility, the battle seed determines the chance roll and the size roll. The moon result is added to the battle report and the galaxy view. The debris field remains independently salvageable.

There is exactly one moon per planet. A failed roll does not create a placeholder moon. A successful moon begins with no stored resources, no ships and no buildings, and one available starting field.

## 5. Moon fields and building restrictions

Moon field capacity is controlled only by Lunar Base:
`moonFields = 1 + 3 * lunarBaseLevel`

A newly formed moon starts with one field. Each Lunar Base level opens three additional fields, and the Lunar Base itself occupies one field. Moon diameter does not impose a separate field ceiling; it affects Moon Destruction probabilities, not construction capacity. Lunar Base cannot be demolished.

Moon structures supported by the OGame model:
- Lunar Base: moon-only; opens 3 fields per level; cannot be demolished.
- Robotics Factory: shortens moon construction.
- Shipyard: constructs ships stationed at the moon.
- Sensor Phalanx: moon-only surveillance facility.
- Jump Gate: moon-only fleet teleport network.
- Permitted planetary defence structures may be stationed/built without consuming building fields.

Forbidden on moons:
- Resource mines / resource production facilities.
- Research Lab and empire research.
- Nanite Factory.
- Terraformer.
- Missile Silo.

The UI must show field usage/capacity and mark structures as unavailable with the exact reason. API attempts to build forbidden structures must return a typed error.

## 6. Moon resources and fleets

A moon is not a free extension of its parent planet's inventory. It has separate metal, Nanite, Plasma and Data stock, storage capacities, ship inventory, build queue and defence inventory.

A real transport operation is required to move cargo and ships between a planet and its moon. A mission may be ship-only with zero resource cargo; fuel is always charged separately. Launch reserves cargo and ships. Arrival credits only what fits; overflow follows the same claimable-resource rules used elsewhere. Return travel restores surviving transport ships. Moon stock cannot be spent from the planet's balance, and planet stock cannot be spent directly on a moon build. If moon destruction makes both endpoints resolve to the parent planet, the transport is completed locally: its carrier ships return to the parent and any cargo still in transit is credited there (with overflow claimable). Cargo already delivered to a destroyed moon is removed with that moon.

A moon can be selected as an origin or destination for supported fleet operations. The moon and its parent share coordinates but are distinct targets. Moon-target combat uses moon fleets/defences, not the parent's planet defence inventory.

Transport capacity is the sum of the selected ships' catalog cargo holds. The combined Metal, Nanite, Plasma and Data cargo cannot exceed that capacity; launch fuel is charged separately and does not occupy the cargo hold. The server enforces this rule even when a request bypasses the UI.

## 7. Sensor Phalanx

Baseline range:
- Level 1: the same solar system only (range 0 systems in either direction).
- Level 2 and above: `level^2 - 1` systems in each direction, clipped to the current galaxy.

A scan consumes 5,000 Plasma (ORVANTA's Deuterium analogue) from the scanning moon. It returns only movements visible to the Phalanx. It never shows cargo.

Visibility rules to enforce and test:
- A moon cannot be scanned.
- A debris field cannot be scanned.
- A fleet travelling moon-to-moon is invisible.
- Moon Destruction flights are visible at their target planet while outbound and at their origin planet while returning; the Phalanx reveals ship manifests and timing, never the mission seed or internal outcome.
- Planet-to-moon flights are visible from the planet side.
- Normal attack/transport/espionage/hold journeys are visible on the applicable origin or target planet.
- A recalled deployment is invisible after recall.
- A deployment is visible on its destination side, not its origin side.
- Returning mission details follow the origin-side visibility rules.
- The scanned player receives no scan notification.
- API payloads must not expose secret cargo, seed, idempotency or internal combat values.

Every scan is logged for abuse/audit controls and charged atomically.

## 8. Jump Gate

A Jump Gate is useful only when the player owns two moons and both moons have a completed Gate.

Requirements:
- Lunar Base level 1 on each moon.
- Hyperspace Technology level 7 (ORVANTA's equivalent technology).
- Both origin and destination gates ready.

Baseline behaviour:
- Instantaneous ship transfer between the player's moons.
- No Plasma/fuel cost.
- No resource transfer.
- Both gates enter cooldown after a successful jump.
- Level 1 cooldown: 60 minutes. The published/observed 1× fleet-speed schedule is 60, 53, 47, 41, 36, 31, 27, 23, 19, 17, 14, 13, 12, 11 and 10 minutes for Levels 1–15. ORVANTA currently keeps fleet travel and Jump Gate cooldowns at 1×; its separate Universe Speed 10 factor accelerates construction, research and ship production only.
- A failed or invalid jump does not consume cooldown.
- The operation is atomic: ships must be removed from the origin and credited to the destination exactly once.
- Gate cooldown is stored on each moon and survives worker restarts.

## 9. Moon destruction

Only ORVANTA's dedicated moon-breaker ship may initiate a Moon Destruction mission. It must first win the normal battle against ships and permitted defences stationed on that moon. Only after victory are the destruction and fleet-loss rolls made.

OGame baseline probabilities, where `S` is moon diameter in km and `D` is the number of moon-breaker ships:
- Moon destroyed: `clamp((100 - sqrt(S)) * sqrt(D), 0, 100)%`.
- Attacking fleet lost (the surviving moon-breakers and all accompanying ships): `clamp(sqrt(S) / 2, 0, 100)%`.

A destroyed moon and its buildings, stock, ship inventory and Gate are removed consistently. Fleets that were returning to the destroyed moon are redirected to the parent planet, and the return movement becomes visible to the applicable Phalanx. A failed destruction attempt leaves the moon intact. The destruction and fleet-loss rolls are independent, so all four outcomes are possible: moon+fleet survive, moon destroyed+fleet survives, moon survives+fleet lost, or both are lost. If the fleet-loss roll triggers, every surviving ship in the attacking fleet is lost (including escorts), not only the moon-breaker. Both rolls and the battle seed are recorded in the report.

ORVANTA launch and protection rules:
- A Moon Destruction target must be within 40 Manhattan coordinate steps of the origin planet. Both target discovery and mission launch enforce the limit on the server.
- Moon Destruction and ordinary PvP use the same per-attacker/defender 30-minute cooldown and the same combined 24-hour incoming-attack limit.
- Both mission types consume the same active combat-fleet slots. A moon mission cannot be used to bypass the fleet-slot cap.
- Attack launches against the same defender share one transactional PostgreSQL lock so concurrent requests cannot race the cooldown or daily limit.

## 10. Relocation and lifecycle integrity

If ORVANTA later supports planet relocation:
- The planet and its moon move together.
- Planet diameter/base fields and moon diameter remain unchanged.
- Slot temperature/specialization is recalculated for the new position.
- The relocation is blocked while incompatible build, research, fleet or mission activity is active.
- Jump Gates are disabled for the same relocation cooldown window.
- Galaxy, Phalanx, rankings, mission targets and all coordinate caches update in one transaction.

Abandoning a planet must have an explicit moon policy; it must never orphan a moon, its stock or its stationed ships.

## 11. Delivery and acceptance gates

A feature is not considered complete until all of the following pass:

1. Database migration/backfill tests for existing planets and moon uniqueness.
2. Pure formula tests for all 15 slot bands, planet diameter/fields, Terraformer, Astrophysics, moon chance/size/fields, Phalanx range, Gate cooldown and destruction probabilities.
3. API tests for main planets and colonies, including invalid slots, wrong research levels, full fields, queued Terraformer reservations and concurrent attempts.
4. PostgreSQL tests for Moon creation, one-moon-per-planet, moon stock/buildings/ships, field limits and cascade-safe destruction.
5. End-to-end tests for moon transport, phalanx visibility, Jump Gate atomic transfer/cooldown and Moon Destruction.
6. UI tests for 15 orbital positions, planet field bars, colony-size preview, moon indicators, moon switcher and action error states.
7. Economy simulation and long-horizon tests; no balance thresholds are weakened to make this feature pass.
8. Security tests proving a player cannot scan, build on, transfer to or destroy another player's moon without the intended mission rules.

## 12. Reference notes

- OGame US official forum, Colonisation guide (position access, position size/temperature table, class modifiers): https://board.us.ogame.gameforge.com/index.php?thread/101991-colonization/
- OGame US official forum, current Colonisation Guide (2026) (planet diameter, 15 positions, relocation): https://board.us.ogame.gameforge.com/index.php?thread/108135-colonisation-guide/
- OGame Formula Thread v3 (planet fields, Terraformer fields, Moon fields, Phalanx range, Moon Destruction): https://board.en.ogame.gameforge.com/index.php?thread/548906-formula-thread-v3/
- OGame community Moon Guide (Nov 2026) (moon chance, facilities, Phalanx, Jump Gate, destruction): https://ogame.life/ogame/blog/ogame-moon-guide-how-to-get-a-moon-sensor-phalanx-and-jump-gate
- OGame Moon diameter research (Apr 2025, observed size distribution): https://board.en.ogame.gameforge.com/index.php?thread/850762-moons-the-theory-of-space-oddity-6969km/

Numerical values that depend on a universe setting (debris ratio, field bonuses, event chance) remain configurable. The ORVANTA resource analogues are metal=metal, nanite=crystal and plasma=deuterium; these aliases are only used to explain formula parity, never persisted as legacy resource keys.
