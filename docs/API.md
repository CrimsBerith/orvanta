# ORVANTA v1.0.0-rc.4 API Reference

All JSON routes are same-origin. Authentication uses the `orvanta_session` HttpOnly cookie. Mutating requests with an Origin header must match `APP_ORIGIN`. Public account data never includes email, password hashes, session tokens or wallet internals.

## Public routes

- `GET /api/health/live` — process liveness probe.
- `GET /api/health/ready` — database/schema/worker readiness probe; expects the newest migration shipped with the build and a worker heartbeat within 30 seconds.
- `GET /api/health` — backward-compatible readiness probe.
- `POST /api/auth/register` — `{ email, username, password }`, password minimum 12 characters. Creates a public profile row using the username as the initial display name.
- `POST /api/auth/login` — `{ email, password }`. Ten failed attempts for one email from one client address lock that pair for 15 minutes: `429 ACCOUNT_LOCKED` with `details.retryAfterSeconds`. Unknown emails lock the same way, so the answer does not reveal whether an account exists. Registration is limited to 3 accounts per hour per client address.
- `POST /api/auth/logout`.

## Empire and gameplay routes

- `GET /api/me`.
- `POST /api/empire` — `{ name, planetType }`; one empire per account.
- `GET /api/empire` — settles and returns owned empire state. `empireProgress` holds the Empire Level: `level`, `xp`, `levelStartXp`, `nextLevelXp` (null at the top level), points per path in `byPath` (`combat`, `build`, `quest`), `unlocked`, `next` and the current `buildLines`, `queueSlots`, `colonyRights` and `attackFleetSlots`. Each planet has `buildLines` and `buildQueueSlots`. `returnReport` is the card for a player coming back after 15 minutes or more: `show`, `since`, `awayMinutes`, `resources` (the change in each resource across all planets) and `lines` (each `{kind, text}`, where `kind` is `work`, `explore`, `build`, `battle` or `ready`). While the player keeps visiting, `show` stays false.
- `POST /api/return-report/seen` — marks the return report as read; the next one starts from now. Returns `{seenAt, resources}`.
- `POST /api/planets/:planetId/buildings` — `{ buildingKey }`. Adds the next level to the planet's construction queue (3 jobs, 5 from Empire Level 10) and pays for it now. Jobs run one after another, on two lines at once from Empire Level 5; a full queue answers `409 BUILD_QUEUE_FULL` with `details.slots`. The empire snapshot lists each planet's `buildQueue`.
- `POST /api/planets/:planetId/building-jobs/:jobId/cancel` — cancels an active or queued job and refunds all it cost. Later jobs that depend on it are cancelled and refunded too. If the refund does not fit in storage the answer is `409 REFUND_STORAGE_FULL` and nothing changes.
- `GET /api/tasks` — the task board: `tasks` (each with `id`, `key`, `kind`, `title`, `target`, `progress`, `ready`, `rewardHours`, `createdAt`, `taster`), `max`, `nextTaskAt` and `guide` (see below). The board always holds 3–6 tasks across six kinds (`build`, `fleet`, `explore`, `trade`, `diplomacy`, `science`); in the first two days `taster` marks the one easy task given for each newer path; the empire snapshot carries the same object as `taskBoard`.
- `POST /api/tasks/:taskId/claim` — body `{planetId}`. Pays a finished task into one of your planets and refills the board. Errors: `404 TASK_NOT_FOUND`, `409 TASK_NOT_DONE` (with `progress` and `target`), `404 PLANET_NOT_FOUND`, `409 STORAGE_CAPACITY` (nothing changes).
- `GET /api/guide` — the first-ten-minutes guide: `{guide}`, where `guide` is null for an empire created before the guide existed, otherwise `{status, step, total, current}`. `status` is `open`, `done` or `skipped`; while it is open, `current` has `key`, `title`, `hint`, `target`, `progress`, `ready` and `reward`. While a step is open it shortens the timer it asks for: the Deep Bore build to 60 s, an expedition to 60 s, a research and an escort contract to 110 s, and a combat, recovery or survey contract to 120 s.
- `POST /api/guide/claim` — body `{planetId}`. Pays the finished step's fixed reward into one of your planets and opens the next step; the last claim marks the guide `done`. Errors: `404 GUIDE_NOT_OPEN`, `409 GUIDE_STEP_NOT_DONE` (with `progress` and `target`), `404 PLANET_NOT_FOUND`, `409 STORAGE_CAPACITY` (nothing changes).
- `POST /api/guide/skip` — closes the guide for good; claimed rewards stay. Error: `404 GUIDE_NOT_OPEN`.
- `GET /api/chains` — the discovery chains: `{chains, active, activeLimit}`. Each chain has `key`, `npc`, `tier`, `title`, `intro`, `totalSteps`, `unlockLevel`, `unlocked`, `fuel`, `artifact` (`key`, `name`, `effect`), `status` (`available`, `active` or `done`), `step`, `phase` (`ready`, `traveling`, `deciding`) and `history` (each answered step's `title`, `eventText`, `choice`, `success`, `text` and `reward`). An active chain has `current` with `title`, `briefing` and `seconds`; while the scout is out it adds `completesAt` and `secondsLeft`, and once it is back `eventText` and `choices` (`careful.label`, `bold.label`, `bold.chance`). A done chain has `artifactKey`. The seed and any draw not yet revealed are never sent.
- `POST /api/chains/:key/start` — opens a chain (201). Errors: `404 CHAIN_NOT_FOUND`, `409 CHAIN_LOCKED` (Empire level too low), `409 CHAIN_LIMIT` (two chains already active), `409 CHAIN_ALREADY_STARTED`.
- `POST /api/chains/:key/dispatch` — body `{planetId, shipKey}` (`spark` or `wayfarer`). Sends one scout on the current step's leg and burns the tier's plasma. Errors: `404 CHAIN_NOT_ACTIVE`, `409 CHAIN_STEP_BUSY`, `400 INVALID_CHAIN_SHIP`, `409 INSUFFICIENT_SHIPS`, `409 INSUFFICIENT_FUEL`, `404 PLANET_NOT_FOUND`.
- `POST /api/chains/:key/choose` — body `{choice, planetId}` (`careful` or `bold`). Answers a step whose scout is back: the reward goes into the planet and the next step opens; the last step closes the chain and names its artifact. Each step earns one hour of quest points and the whole chain three more. Errors: `400 INVALID_CHAIN_CHOICE`, `404 CHAIN_NOT_ACTIVE`, `409 CHAIN_NOT_DECIDING`, `404 PLANET_NOT_FOUND`, `409 STORAGE_CAPACITY` (nothing changes).
- `GET /api/artifacts` — the artifacts found at the end of discovery chains: `{maxEquipped, equippedCount, bonuses, artifacts}`. `bonuses` sums the equipped artifacts by type (`building_time`, `research_time`, `expedition_time`, `expedition_fuel`, `expedition_reward`, `market_price`, each a share such as `0.05`). Each artifact has `key`, `name`, `effect`, `bonus` (`type`, `value`), `chainKey`, `chainTitle`, `npc`, `found`, `equipped` and `foundAt`.
- `POST /api/artifacts/:key/equip` and `POST /api/artifacts/:key/unequip` — equip or take off a found artifact; returns the same view. At most three are equipped. Errors: `404 ARTIFACT_NOT_FOUND`, `409 ARTIFACT_NOT_FOUND_YET` (its chain is not finished), `409 ARTIFACT_SLOTS_FULL`.
- `POST /api/colonies` — body `{originPlanetId, systemX, systemY, slot, name, role}`. Sends a Seed Ark from the origin planet to found a colony. Errors: `409 COLONY_LIMIT_REACHED`, `404 SYSTEM_NOT_FOUND`, `409 SLOT_TAKEN`, `409 SEED_ARK_REQUIRED`, `409 INSUFFICIENT_FUEL`, `400 INVALID_COLONY_ROLE`. The empire snapshot lists `colonyMissions` and `colonyRights`, and each planet has `isHome`, `colony_role`, `pending_role` and `role_change_at`.
### Moons, Moon transport and Moon Destruction

All routes in this section require an authenticated session and enforce moon/planet ownership on the server. Every mutating `POST` route in this section also requires an `Idempotency-Key` header (8–120 safe characters). A retry with the same key and same action payload returns the original response for 90 days without charging resources or moving ships again; reusing the key for another action or payload returns `409 IDEMPOTENCY_CONFLICT`.

- `GET /api/moons/:moonId` — owner-only moon snapshot. Returns `moon` (identity, parent planet, coordinates, diameter, resources, capacities and `jumpGateReadyAt`), `buildings`, `fields` (`used`, `capacity`, `available`), active building/ship/defense jobs, stationed `ships` and `defenses`, `transportClaims`, `activeTransports`, `phalanxRange`, `phalanxTargets` and empire `technologies`.
- `POST /api/moons/:moonId/buildings` — body `{ "buildingKey": "lunar_base" }`. Allowed keys: `lunar_base`, `robotics_factory`, `slipway`, `sensor_phalanx`, `jump_gate`. Returns `201 { job, costs, durationSeconds, fields }`. Other planet structures are forbidden on moons. A moon has one active building job at a time; Lunar Base opens three more fields per completed level, and the Lunar Base itself occupies a field. Errors include `MOON_BUILDING_FORBIDDEN`, `MOON_CONSTRUCTION_BUSY`, `MOON_FIELDS_FULL`, `PREREQUISITE_MISSING` and `INSUFFICIENT_RESOURCES`.
- `POST /api/moons/:moonId/ships` — body `{ "shipKey": "spark", "quantity": 2 }`. Requires a completed Slipway; quantity is 1–100 and the Slipway level sets the number of active shipyard lanes. Returns `201 { job, costs, durationSeconds, lanes }`. Errors include `MOON_SHIPYARD_REQUIRED`, `MOON_SHIPYARD_BUSY`, `PREREQUISITE_MISSING` and `INSUFFICIENT_RESOURCES`.
- `POST /api/moons/:moonId/defenses` — body `{ "defenseKey": "thorn_battery", "quantity": 5 }`. Requires Lunar Base and Slipway, allows one active defense job per moon, and enforces each defense's per-moon cap. Returns `201 { job, costs, durationSeconds }`. Errors include `DEFENSE_NOT_FOUND`, `MOON_SHIPYARD_REQUIRED`, `MOON_DEFENSE_QUEUE_BUSY`, `DEFENSE_CAP_REACHED` and `INSUFFICIENT_RESOURCES`.
- `POST /api/moons/:moonId/phalanx-scans` — body `{ "targetPlanetId": "<planet-uuid>" }`. Returns `{ target, distance, range, scanCost, movements }`. Requires Sensor Phalanx level 1 and a visible planet inside its Manhattan range; a scan costs 5,000 Plasma. The endpoint does not scan moons or debris fields. Movement results may include visible ship manifests, but never cargo. Outbound Moon Destruction missions are visible from their target planet; returning missions are visible from their origin planet.
- `POST /api/moons/:moonId/jump-gate` — body `{ "destinationMoonId": "<moon-uuid>", "ships": { "spark": 2 } }`. Both moons must belong to the same empire, have completed Lunar Base level 1 and Jump Gate, be off cooldown, and the empire must have Hyperspace Technology level 7. Returns `{ transferred, instantaneous, fuelCost, resourceCargo, cooldownSeconds }`; this transfers stationed ships only, costs no fuel, carries no resources, and starts cooldowns on both gates.
- `POST /api/moon-transports` — sends ships and optional resources between two endpoints owned by the same empire. Supply exactly one origin (`originPlanetId` or `originMoonId`) and exactly one destination (`targetPlanetId` or `targetMoonId`), plus `ships` and `cargo` (resource amounts; an empty cargo object is valid for ship-only transport). The selected fleet must have enough cargo capacity; Plasma fuel is charged separately. Ships, cargo and fuel are reserved transactionally. Returns `201 { mission, distance, flightSeconds, fuelCost }`. If destroying a moon collapses a transport's origin and destination to the same parent planet, the mission is closed locally, carriers return to that planet, and outbound cargo that has not yet arrived is returned there.
- `POST /api/moon-transport-claims/:claimId/claim` — body `{ "planetId": "<owned-planet-uuid>" }`. Moves the full unclaimed overflow from a completed transport into the selected planet. Returns `{ claimed, planetId }`; if the planet cannot fit the entire claim, `409 CLAIM_STORAGE_FULL` is returned and the claim remains unclaimed.
- `GET /api/moon-destruction/targets?originPlanetId=<owned-planet-uuid>` — returns `{ targets }`, visible enemy player moons within 40 Manhattan coordinate steps of the selected origin planet.
- `POST /api/moon-destruction` — body `{ "originPlanetId": "<owned-planet-uuid>", "moonId": "<enemy-moon-uuid>", "ships": { "singularity_engine": 1 } }`. Requires at least one Singularity Engine and follows normal PvP protection, peace, alliance, shared defender cooldown, incoming-attack and active-fleet limits. The target must be a visible player moon within 40 Manhattan steps. Returns `201 { mission, distance, flightSeconds, fuelCost, dailyIncomingLimit }`. The deterministic seed remains server-side and is never returned.
- `GET /api/moon-destruction/missions?limit=10` — the current player's recent and active missions; `limit` is 5–30. Each entry includes mission status, origin/target names, `targetMoonDestroyed`, `attackerFleetDestroyed`, both loss chances, battle outcome, returning ship count and event timestamps. These fields report the two independent arrival rolls; a fleet-loss result means every surviving attacking ship, including escorts, was lost.

- `POST /api/planets/:planetId/role` — body `{role}` (`mining`, `research`, `shipyard`, `trade`). The change lands after the wait in `changeSeconds`. Errors: `409 HOME_PLANET_HAS_NO_ROLE`, `409 ROLE_CHANGE_PENDING`, `400 ROLE_UNCHANGED`.
- `POST /api/planets/:planetId/ship-jobs` — `{ shipKey, quantity }`.
- `POST /api/planets/:planetId/energy-priority` — `{ order }`: the energy grid order, a list of grid buildings (deep_bore, nanite_hive, star_siphon, memory_core). Buildings left out follow in default order. When power is short, the lowest ones stop.
- `POST /api/research` — `{ planetId, technologyKey }`. Keys: `alloy_science`, `plasma_containment`, `quantum_mind`, `drydock_doctrine`, `star_atlas`, `far_listening`, `overseer_ai`; their branches and effects are in `src/research-tree.js`.
- `POST /api/expeditions` — `{ planetId, missionType, destinationCode, shipKey?, shipCount? }`. The outcome's reward is 1.5 to 3 times the planet's output over the flight time, never below the catalog reward.
- `GET /api/galaxy/nearby?radius=12` — visible player empires and the three starter NPC neighbors.
- `GET /api/galaxy/players` — nearby public player empires; includes username and display name, never account credentials.
- `GET /api/galaxy/npcs` — the three visible fixed scripted NPC neighbors only.
- `GET /api/galaxy/feed?limit=25` — local public activity feed for the simple NPC neighborhood.

## Player profiles and friends

- `GET /api/social/me` — current player profile and empire summary.
- `PATCH /api/social/me` — `{ displayName, bio, avatarKey, isPublic }`. Avatar keys: `wanderer`, `pioneer`, `engineer`, `scientist`, `commander`, `merchant`, `explorer`.
- `GET /api/social/profile/:username` — public profile; hidden profiles are visible only to their owner or accepted friends.
- `GET /api/social/friends` — `{ friends, incomingRequests, outgoingRequests }`.
- `POST /api/social/friends/requests` — `{ username }`.
- `POST /api/social/friends/respond` — `{ username, action: "accept" | "decline" }`.
- `DELETE /api/social/friends/:username` — remove an accepted friendship.
- `GET /api/social/blocks` — list players blocked by the current user.
- `POST /api/social/blocks` — `{ username }`; blocks friend requests and messages.
- `DELETE /api/social/blocks/:username` — unblock a player.

## Direct messages

- `GET /api/social/inbox` — conversation summaries and unread counts.
- `GET /api/social/messages/:username?limit=50` — conversation history; accepted friendship is required.
- `POST /api/social/messages` — `{ toUsername, body }`; requires `Idempotency-Key`, accepted friendship and a 1–2,000 character body.
- `POST /api/social/messages/:username` — marks messages received from that friend as read.

Messages are player-to-player only. NPC dialogue remains fixed, scripted and separate. There is no LLM or external AI integration.

## Alliances

- `GET /api/alliances?limit=50` — public alliance directory.
- `POST /api/alliances` — `{ name, tag, description }`; founder automatically becomes `founder`.
- `GET /api/alliances/me` — current player's alliance, if any.
- `GET /api/alliances/:allianceId` — public alliance details and member roster.
- `GET /api/alliances/invitations` — pending invitations for the current player.
- `POST /api/alliances/:allianceId/invites` — `{ username }`; founders/officers only.
- `POST /api/alliances/invitations/:inviteId/respond` — `{ action: "accept" | "decline" }`.
- `POST /api/alliances/leave` — leave current alliance. If the founder leaves, leadership passes to the oldest officer, otherwise the oldest member; an empty alliance is disbanded. Returns `{ left, allianceDisbanded, rejoinAvailableAt }`.
- `POST /api/alliances/:allianceId/join` — join an open alliance. `409 ALLIANCE_INVITE_ONLY` when the alliance takes applications only.
- `PATCH /api/alliances/:allianceId` — founder only; `{ "joinPolicy": "open" | "invite_only" }` → `{ allianceId, joinPolicy }`. Opening an alliance expires its pending applications. Errors: `400 INVALID_JOIN_POLICY`, `403 ALLIANCE_PERMISSION_DENIED`, `404 ALLIANCE_NOT_FOUND`.
- `POST /api/alliances/:allianceId/applications` — `{ "message"?: string ≤ 280 }`; apply to an invite-only alliance → `201 { application: { id, alliance_id, message, status, created_at, expires_at } }`. Applications expire after 7 days; at most 5 can be pending. Errors: `409 ALREADY_IN_ALLIANCE`, `404 PUBLIC_ALLIANCE_NOT_FOUND`, `409 ALLIANCE_IS_OPEN`, `409 ALLIANCE_REJOIN_COOLDOWN`, `409 ALLIANCE_FULL`, `409 APPLICATION_ALREADY_PENDING`, `409 APPLICATION_LIMIT`.
- `GET /api/alliances/applications/mine` — `{ applications: [{ id, alliance_id, name, tag, message, status, created_at, expires_at }] }`, the player's pending applications.
- `DELETE /api/alliances/applications/:applicationId` — withdraw a pending application → `{ withdrawn: true, applicationId }`; `404 APPLICATION_NOT_FOUND`.
- `GET /api/alliances/:allianceId/applications` — founder/officer only → `{ applications: [{ id, username, display_name, avatar_key, empire_name, message, created_at, expires_at }] }`.
- `POST /api/alliances/:allianceId/applications/:applicationId/respond` — founder/officer only; `{ "action": "accept" | "decline" }` → `{ status: "accepted" | "declined" | "expired", applicationId }`. Errors: `400 INVALID_ACTION`, `404 APPLICATION_NOT_FOUND`, `409 APPLICANT_IN_ALLIANCE`, `409 APPLICANT_REJOIN_COOLDOWN`, `409 ALLIANCE_FULL`.
- `POST /api/alliances/:allianceId/members/kick` — `{ username }` → `{ removed: true, username }`. The founder removes officers and members; officers remove members only; nobody removes the founder (`403 ALLIANCE_PERMISSION_DENIED`). `400 CANNOT_KICK_SELF`, `404 ALLIANCE_MEMBER_NOT_FOUND`.
- `POST /api/alliances/:allianceId/members/role` — founder only; `{ username, "role": "officer" | "member" }` → `{ username, role }`. `400 INVALID_ROLE`, `409 CANNOT_CHANGE_FOUNDER_ROLE`.

A player can belong to one alliance at a time. Starter member limit is 30. An alliance is `open` (anyone joins directly) or `invite_only` (invitations and applications). After leaving or being removed from an alliance a player waits 24 hours before joining another (`409 ALLIANCE_REJOIN_COOLDOWN` with `details.availableAt`). Alliance details (`GET /api/alliances/:allianceId`, `GET /api/alliances/me`) include `join_policy`, each member's `role`, `can_manage`, and `pending_applications` (an array for founders and officers, otherwise `null`); `/me` adds `myRole` and `joinedAt`. A fleet already launched is not called off when its target joins the attacker's alliance after launch.

## Player-to-player market

- `GET /api/market/player-offers?limit=50` — open offers from other players.
- `POST /api/market/player-offers` — `{ planetId, giveResource, giveAmount, wantResource, wantAmount, expiresHours }`; requires `Idempotency-Key`. Allowed resources: `metal`, `nanite`, `plasma`, `data`. Offered resources are removed from the seller's planet and held in escrow. The value given must be between 1/3 and 3 times the value asked at reference values (metal 1, nanite 1.5, plasma 2, data 3), else `400 TRADE_RATIO_OUT_OF_BAND`. Posting and accepting player offers needs an account at least 24 hours old or Empire Level 3 (`403 TRADE_NOT_ELIGIBLE`).
- `POST /api/market/player-offers/:offerId/accept` — `{ planetId }`; requires `Idempotency-Key`. The selected planet must belong to the buyer. Both sides' resources and storage capacity are checked in one database transaction.
- `POST /api/market/player-offers/:offerId/cancel` — seller only; creates a refund claim.
- `POST /api/market/npc-offers/:offerId/accept` — `{ quantity, planetId? }` (quantity 1–5); requires `Idempotency-Key`. Buys an NPC market lot. The resources are paid from and delivered to `planetId`, which must belong to the buyer (`400 INVALID_PLANET` for a malformed id, `404 PLANET_NOT_FOUND` for another player's planet); without it the home planet is used. The response includes `planetId`.
- `GET /api/market/player-refunds` — pending refund claims.
- `POST /api/market/player-refunds/:refundId/claim` — `{ planetId }`; claims as much as the selected owned planet can currently store. Any remainder stays claimable.

Expired/cancelled escrow is never silently discarded. The worker creates a refund claim; if storage is full, the player can free capacity and claim it later.

## Rankings

- `GET /api/rankings?category=empire|colonies|research|industry&limit=50` — public empire rankings. The current score is a prototype formula: prestige + colonies × 250 + building levels × 20 + research levels × 50. It is not a monetization ranking and is subject to balance changes.

## Store routes

- `GET /api/store/catalog`.
- `GET /api/wallet`.
- `POST /api/store/purchases` — requires `Idempotency-Key`; body `{ productId, planetId }`.
- `POST /api/dev/topups/:packageId` — development-only DEMO wallet.
- `POST /api/checkout/session` — unavailable until a real payment provider and webhook verification are implemented.

## Idempotency and concurrency

Mutating message and trade operations require an `Idempotency-Key` between 8 and 120 safe characters. The server returns the original result for a repeated key with the same payload, and returns `409 IDEMPOTENCY_CONFLICT` if the key is reused for a different payload. Trade acceptance, offer escrow and receipt creation are transactional. PostgreSQL row locks serialize competing acceptances of the same offer. PvP target launch limits use a target-scoped advisory transaction lock; attacker empire rows serialize the attacker's active fleet limit.


## PvP Combat

All combat state is server-authoritative. Ship counts, fuel, target eligibility, travel timestamps, battle outcomes and loot are calculated by the API/worker, not accepted from the browser.

- `GET /api/combat/targets?limit=60` — public real-player planets near the player's homeworld, with distance, power score, protection and `canAttack`/`reason` fields.
- `GET /api/combat/fleets?limit=30` — active and recent combat fleet missions owned by the current player.
- `POST /api/combat/attacks` — requires `Idempotency-Key`; body:

```json
{
  "originPlanetId": "<owned-planet-uuid>",
  "targetPlanetId": "<public-player-planet-uuid>",
  "ships": { "spark": 2, "falcon": 0, "lance": 3, "bastion": 0, "wayfarer": 0 },
  "useCombatBoost": false
}
```

  A valid `useCombatBoost: true` consumes one unexpired `combat_protocol_charge` and adds at most +5% attack for that one battle. If the fleet is recalled or the target becomes unavailable before battle because of protection, alliance, visibility or account-status changes, the charge is refunded while the entitlement remains valid. Reusing the same idempotency key with a different payload returns `409 IDEMPOTENCY_CONFLICT`.
- `GET /api/combat/peace` — peace mode status: `{ inPeace, peaceSince, canEnter, blockedReason, availableAt, reentryHours }`.
- `POST /api/combat/peace/enter` — enters peace mode. Needs newcomer protection ended, no attack of yours in flight and none heading for you (`FLEETS_IN_FLIGHT`), no active sector operation, and 24 hours since you last left (`PEACE_COOLDOWN`). In peace mode attacks from you return `ATTACKER_IN_PEACE`, attacks on you return `TARGET_IN_PEACE`, sector operations return `PEACE_MODE`, and you earn no personal season points and leave the season player ranking.
- `POST /api/combat/peace/leave` — leaves peace mode at once.
- `GET /api/combat/fleet-templates` — the commander rank (`{ key, title, templateSlots, points, next }`) and the saved fleet templates.
- `POST /api/combat/fleet-templates` — body `{ "name": "Raiders", "ships": { "falcon": 4 } }`; saves a template, replacing one with the same name. Ships are checked like an attack fleet. Returns `409 TEMPLATE_SLOTS_FULL` when the rank's slots are used: Ensign 1, Lieutenant 2, Commander 3, Captain 4, Commodore 5, Admiral 6. The rank comes from combat points and adds no combat strength.
- `DELETE /api/combat/fleet-templates/:templateId` — deletes one of your templates.
- `POST /api/combat/fleets/:missionId/recall` — recalls an outbound fleet before arrival; fuel is not refunded.
- `GET /api/combat/reports?limit=30` — list battle reports in which the current player participated.
- `GET /api/combat/reports/:reportId` — view a report accessible to the attacker or defender. `summary.defenderShare` is the wreckage the defender kept (30% of what was not salvaged, up to free storage); `summary.defeat` is `null` after a draw or mutual destruction, otherwise `{ side, lostUnits, lostValue, strengthRatio, cause, yourShip, theirShip, advice }`, plus `plunderLost` and `wreckageKept` when the defender lost.
- `GET /api/combat/cargo-claims` — list unclaimed fleet cargo overflow.
- `POST /api/combat/cargo-claims/:claimId/claim` — body `{ "planetId": "<owned-planet-uuid>" }`; claims what fits and preserves the remainder.
- `GET /api/combat/notifications?limit=30` — incoming attack, battle and fleet-return notifications.
- `POST /api/combat/notifications/:notificationId/read` — marks one notification read.

### Combat eligibility and limits

- Only public real player empires are valid targets; NPCs cannot be attacked. A private player profile hides the display name only; it does not protect the empire from attacks.
- Newcomer protection lasts 7 days, or until the empire's power score reaches 12,000, whichever comes first. A protected target cannot be attacked (`NEW_PLAYER_PROTECTION`).
- A protected player may attack, but launching ends their own protection. Without `"endProtection": true` in the body the launch returns `409 ATTACKER_PROTECTED`; target rows carry `endsYourProtection` so the client can ask first. The player gets a `protection_ended` notification.
- For 7 days after protection ends (the soft period, `softPeriod: true` on target rows) the empire can receive 6 attack launches per 24 hours instead of 12, and a won battle plunders 5% of each stored resource instead of 10%.
- Empire power scores must be within a 3:1 ratio.
- Members of the same alliance cannot attack each other.
- Same attacker/defender pair cooldown is 30 minutes.
- A defender can receive up to 12 incoming attack launches in a rolling 24-hour window (6 in the soft period), including fleets still in transit. A target-scoped PostgreSQL advisory transaction lock serializes this limit.
- Empire power score includes ships in outbound/returning combat missions, so a dispatched fleet does not temporarily lower the owner's power score.
- Public empire visibility, active account status, new-player protection, alliance status and the current power band are checked again when the fleet arrives. If the target is no longer eligible, surviving ships return without battle and an unexpired Combat Protocol charge is refunded.
- An attacker can have five active combat fleets, six from Empire Level 8 (`409 ACTIVE_FLEET_LIMIT` with `details.slots`).
- Fleet size is 1–1,000 ships, maximum 500 of one type. Defender deployment is capped at 1,000, with excess ships held in reserve.

### Main combat error codes

`ATTACKER_PROTECTED`, `TARGET_NOT_FOUND`, `PLAYER_TARGET_REQUIRED`, `SELF_TARGET`, `ALLIED_TARGET`, `NEW_PLAYER_PROTECTION`, `TARGET_TOO_WEAK`, `TARGET_TOO_STRONG`, `TARGET_OUT_OF_RANGE`, `TARGET_COOLDOWN`, `DEFENDER_DAILY_LIMIT`, `ACTIVE_FLEET_LIMIT`, `INSUFFICIENT_SHIPS`, `INSUFFICIENT_FUEL`, `COMBAT_CHARGE_REQUIRED`, `FLEET_NOT_RECALLABLE`, `IDEMPOTENCY_CONFLICT`.

## NPC policy

Exactly three visible starter NPCs remain enabled: Asterion Compact, Helion Exchange and Veyra Survey Union. They are fixed scripted entities with authored messages and a small market board. They do not autonomously construct, research, expand, wage war or simulate human players. No external AI/LLM service is called.

## Planetary defense

- `GET /api/defense/catalog` — static defense structure definitions, costs, build times and per-planet limits.
- `GET /api/defense/planet?planetId=<uuid>` — the authenticated player's structure inventory and active construction job for one owned planet.
- `POST /api/defense/build` — `{ "planetId": "<owned-planet-uuid>", "defenseKey": "thorn_battery|sentinel|aegis_dome|swarm_drones", "quantity": 1 }`; costs are charged server-side and one defense construction job may run per planet.

Static defense structures are not mobile ships. They join the defender side during PvP combat and are resolved by the same deterministic combat engine. Shield generators absorb damage but have no attack value. Destroyed structures contribute to wreckage.

## Persistent wreckage and salvage

- `GET /api/wreckage?radius=20` — nearby active debris fields, up to a 40-coordinate-step radius.
- `GET /api/wreckage/missions?limit=30` — the current player's active and recent salvage missions.
- `POST /api/wreckage/salvage` — requires `Idempotency-Key`; body `{ "wreckageId": "<field-uuid>", "originPlanetId": "<owned-planet-uuid>", "ships": { "wayfarer": 1, "bastion": 1 } }`.
- `GET /api/wreckage/claims` — unclaimed resource overflow from completed salvage operations.
- `POST /api/wreckage/claims/:claimId/claim` — `{ "planetId": "<owned-planet-uuid>" }`; claims as much as fits and retains the remainder.

Only a Wayfarer-enabled fleet may salvage. A maximum of 100 ships can join one salvage mission, and an empire can maintain two active salvage missions. Resources are reserved from the field at launch, ships and round-trip plasma are reserved transactionally, and the server worker returns surviving ships and awards recovered materials. Excess rewards enter a partial-claim escrow rather than disappearing. Fields expire after 30 days only when no salvage reservation is active.

Wreckage is created after PvP battles and selected scripted PvE encounters. It is stored at the battle/encounter coordinates and may be discovered by other players. The field is shared; reservations prevent two players from collecting the same material.

## Alliance defense support

Alliance defense deployments let alliance members temporarily station their own ships at another member's planet.

- `GET /api/alliances/defense-eligible-planets` — planets owned by other members of the current player's alliance.
- `GET /api/alliances/defense-deployments` — deployments where the current player is donor or host.
- `POST /api/alliances/defense-deployments` — requires `Idempotency-Key`; body `{ "originPlanetId": "<owned-planet-uuid>", "hostPlanetId": "<ally-planet-uuid>", "ships": { "lance": 5, "bastion": 1 } }`.
- `POST /api/alliances/defense-deployments/:deploymentId/recall` — donor only; an arrived active fleet begins its return trip.

A player can keep at most three active support deployments and send at most 100 ships per deployment. The support fleet remains owned by the donor, but while stationed it contributes to the host planet's combat defense and power score. Both players must remain in the same alliance. If either leaves or changes alliance, the worker automatically recalls the support fleet. Battle survivors and losses are split between the locally defending fleet and allied support sources without duplicating ships.

## v0.8 operational notes

- Migration `009_wreckage_defense.sql` adds static defenses, persistent wreckage fields, salvage escrow and alliance support deployments.
- The worker resolves defense construction, salvage missions, wreckage expiry and support fleet arrivals/returns.
- The UI adds Planetary Defense and Wreckage panels using the same dark navy/cyan 2D-first design.
- This release has unit and static integration tests, but PostgreSQL migration execution, concurrent multi-account database tests and browser E2E must be performed in a provisioned staging environment before public launch.

## Current limits

- v0.6 adds the first server-resolved PvP loop, timed fleets, battle reports, plunder, salvage, recall and cargo claims on top of the v0.5.1 community systems.
- This is a first combat implementation, not a production-ready global war simulation. Staging validation, concurrent two-account tests, PostgreSQL migration verification and browser E2E are still required.
- PostgreSQL migration/API integration and browser E2E must still be run in a provisioned local/staging database. The automated tests in this package are unit/static tests and do not claim live database validation.
- The development worker currently runs in the API process. Before horizontal API scaling, move it to a singleton/leased worker deployment.


## NPC PvE Fleet Contracts

NPC PvE contracts are authored, repeatable missions offered by exactly three starter NPCs: Asterion Compact, Helion Exchange and Veyra Survey Union. They are fixed scripts and server-side deterministic rules. No external AI, LLM or autonomous NPC planner is connected.

- `GET /api/npc/contracts` — returns the nine contract definitions (each with `minTier`, `tierLocked`, `requiredTierName`, `rewardHours`, and `rewards` estimated from the home planet's production), enabled NPC status, travel estimate, remaining daily launches, active count, recent missions and `reputation` (one entry per starter NPC).
- `GET /api/npc/reputation` — `{ tiers, npcs }`: the five tiers and, per starter NPC, `score`, `tier`, `tierName`, `nextTier`, `progress` (0–1), `marketDiscount`, `extraDailyRuns` and `modulePlan` (`unlocked` once tier 5 was reached). A launch below the contract's tier fails with `403 NPC_TIER_LOCKED`; NPC market lots list `yourPrice` after the discount, which is what an accepted lot charges.
- `POST /api/npc/contracts/:contractKey/launch` — requires `Idempotency-Key`; body:

```json
{
  "originPlanetId": "<owned-planet-uuid>",
  "ships": { "spark": 1, "lance": 2 }
}
```

  The server validates the contract's minimum fleet and the 100-ship PvE cap, reserves ships from the origin planet, charges round-trip plasma fuel, stores a server seed and schedules the mission. The full-success reward is fixed at launch from the origin planet's production (`rewardHours` times its output over the contract's operation time, never below the catalog reward) and returned as `rewards`. A repeated idempotency key with the same payload returns the original mission; a different payload returns `409 IDEMPOTENCY_CONFLICT`.
- `GET /api/npc/contracts/missions?limit=30` — active and recent missions belonging to the player.
- `GET /api/npc/contracts/missions/:missionId` — one mission belonging to the current player.
- `GET /api/npc/contracts/reward-claims` — reward overflow awaiting collection.
- `POST /api/npc/contracts/reward-claims/:claimId/claim` — body `{ "planetId": "<owned-planet-uuid>" }`; transfers as much as fits and retains the remainder for a later claim.

Limits: at most two active contracts per empire, and at most three launches of each contract per rolling 24 hours. Contracts include escort, recovery, survey and combat. NPC combat uses the shared seeded combat simulator. Ships return to the origin planet after resolution; destroyed ships are removed and surviving ships are restored. The mission duration includes outbound travel, scripted operation time and return travel.

Reward overflow is never discarded. The resolver inserts one unique claim per mission in the same transaction as mission completion. Claiming is transactional, ownership-checked and capacity-aware.

## Trade routes

Four NPC markets sit around each home system: Helion Bazaar and Asterion Foundry Ring open at Empire level 1, Veyra Survey Outpost at 2 and Drift Free Port at 4. They trade five goods (Ore Concentrate, Nanite Gel, Plasma Cells, Data Cores, Void Silk); a market sells what it makes for 0.8 times the usual price and pays 1.3 times for what it wants. Prices are shared by every player: a trade moves its market (a 10,000 KE order moves it by about a fifth), every four hours a price drifts a quarter of the way back with a seeded wobble, and no price leaves half to twice its usual level. Purchases and proceeds are paid in resource equivalent (KE): half metal, three tenths nanite and a fifth plasma by value.

- `GET /api/trade` — `{ maxActiveConvoys, activeConvoys, merchant, markets, routes, contracts, convoys }`. `merchant` holds the trade points, the title (`peddler`, `chandler`, `factor`, `consul`, `magnate`) and `extraListings`. Each market has `key`, `name`, `npcHandle`, `distance`, `offset`, `open`, `minEmpireLevel`, `produces`, `demands`, `standing` and `goods` with the current `price`. Each contract has `key`, `marketKey`, `goodKey`, `quantity`, `expiresAt`, `delivered` and `inTransit`.
- `POST /api/trade/quote` — the convoy body below without `Idempotency-Key`; returns the buy cost, payment, sale estimate, profit estimate, `risk`, `riskLabel`, `distance`, `durationSeconds` and `fuelCost` without sending anything.
- `POST /api/trade/convoys` — requires `Idempotency-Key`; body `{ "originPlanetId": "<owned-planet-uuid>", "fromMarket": "helion_bazaar", "toMarket": "asterion_foundry", "goodKey": "nanite_gel", "quantity": 400, "ships": { "wayfarer": 2 }, "contractKey": null }`. One unit takes one unit of cargo space. Pays for the cargo and the fuel, reserves the ships, moves the buying market's price and returns `201 { convoy, payment, fuelCost, durationSeconds, risk, riskLabel, sellEstimate }`. Errors: `400 TRADE_MARKET_NOT_FOUND`, `400 TRADE_ROUTE_INVALID`, `400 TRADE_GOOD_NOT_FOUND`, `400 INVALID_TRADE_QUANTITY`, `403 TRADE_MARKET_LOCKED`, `409 CARGO_TOO_SMALL`, `409 TRADE_CONVOY_LIMIT` (two convoys under way), `409 INSUFFICIENT_RESOURCES`, `409 INSUFFICIENT_SHIPS`, and for a contract `404 TRADE_CONTRACT_NOT_FOUND`, `400 TRADE_CONTRACT_MISMATCH`, `400 TRADE_CONTRACT_SHORT`, `409 TRADE_CONTRACT_DELIVERED`, `409 TRADE_CONTRACT_IN_TRANSIT`.
- `GET /api/trade/reward-claims` — proceeds that did not fit in storage.
- `POST /api/trade/reward-claims/:claimId/claim` — body `{ "planetId": "<owned-planet-uuid>" }`; moves as much as fits.

The risk of a pirate raid grows with the route's length and expected profit, up to 35%; an escort's attack and each standing tier above Stranger with the buying NPC lower it. Pirates who catch a convoy take 40% of its cargo; the ships always come home. The worker sells what arrives at the market's price on arrival and pays trade points for the hours out. A contract delivered in full before it closes pays 30% on top of the sale, 3 standing with its NPC and Empire points; each contract is delivered once. Three contracts arrive every eight hours and stay open for sixteen.

## Diplomacy and the alliance charter

Envoys go to the three starter NPCs (Helion Exchange, Asterion Compact, Veyra Survey Union); a round trip takes 20 to 30 minutes and at most two envoys are out at once. A goodwill envoy carries a 600 KE gift and brings back 2 standing. A treaty envoy brings back a counter-offer: the tribute the NPC asks for the treaty. The player can bargain twice (each round may take 15% off or, if it fails, add 5% and cost 1 standing), accept, decline, or let it lapse after 24 hours. Three treaties run for 3 or 7 days:

- **Quiet Lanes Accord** (non-aggression, standing tier 1): convoys to or from that NPC's market carry half the pirate risk.
- **Tariff Concord** (trade, tier 2): 5% off what that NPC's market and NPC shop charge.
- **Shared Survey Compact** (research, tier 2): 1 standing a day while it runs.

Signing pays the tribute from one planet, adds 2 standing and earns diplomacy points; only one treaty per NPC runs at a time. Envoy titles grow with treaties signed (Attaché 0, Envoy 3, Ambassador 8, Plenipotentiary 15) and give 1, 2 or 3 treaty slots. Breaking a treaty always costs 8 standing, refunds nothing and blocks a new treaty with that NPC for 24 hours.

- `GET /api/diplomacy` — `{ maxActiveEnvoys, activeEnvoys, goodwillGift, goodwillReputation, treatyTypes, treatyDays, penalty, title, treatySlots, activeTreaties, npcs, envoys, treaties, alliance }`. Each NPC lists its standing, `envoySeconds`, `activeTreaty`, `cooldownUntil` and each treaty type with `open` and a tribute range per length. An envoy with an offer shows `tribute`, `bargain_rounds` and `nextBargainChance`.
- `POST /api/diplomacy/envoys` — requires `Idempotency-Key`; body `{ "originPlanetId": "<owned-planet-uuid>", "npcHandle": "helion_exchange", "kind": "goodwill" | "treaty", "treatyType": "quiet_lanes", "days": 3 }`. Returns `201 { envoy, gift, durationSeconds }`. Errors: `400 ENVOY_TARGET_NOT_FOUND`, `400 INVALID_ENVOY_KIND`, `400 TREATY_TYPE_NOT_FOUND`, `400 INVALID_TREATY_DAYS`, `403 TREATY_TIER_LOCKED`, `409 ENVOY_LIMIT`, `409 TREATY_ALREADY_ACTIVE`, `409 TREATY_COOLDOWN`, `409 TREATY_TALKS_OPEN`, `409 TREATY_SLOTS_FULL`, `409 INSUFFICIENT_RESOURCES`.
- `POST /api/diplomacy/offers/:envoyId/bargain` — one bargaining round; `409 BARGAIN_EXHAUSTED` after two, `409 OFFER_CLOSED` when no offer is open.
- `POST /api/diplomacy/offers/:envoyId/accept` — body `{ "planetId": "<owned-planet-uuid>" }`; pays the tribute and returns `{ treaty, payment, empirePoints, title }`.
- `POST /api/diplomacy/offers/:envoyId/decline`
- `POST /api/diplomacy/treaties/:treatyId/break` — returns the penalty; `409 TREATY_NOT_ACTIVE` for a treaty that already ended.
- `GET /api/alliances/charter` — the member's duty, contribution, the alliance's duty roster and charter progress.
- `POST /api/alliances/duty` — body `{ "duty": "commander" | "merchant" | "architect" | "explorer" }`; a duty can change once every 24 hours (`409 ALLIANCE_DUTY_COOLDOWN`).

Each duty matches one Empire path (commander: combat, merchant: trade, architect: build, explorer: quest). Points a member earns on that path also count toward the alliance charter, which raises four banners at 400, 1,200, 3,000 and 6,000 points and tells every member. The member's own points do not change. NPC treaties need no alliance.

## Science

The science path is the research tree (plan item Y3). There is no anomaly station.

- `GET /api/science` — the science title (from total research levels), pirate nest weakness charges, whether the
  Hollow Star chain is open (it needs Star Atlas research level 2) and the three side technologies with the research
  each one needs.
- `POST /api/science/side-techs/:key` — body `{ active: true | false }`. Side technologies trade one stat for another
  (Ember Drive, after Plasma Containment 2: expeditions burn 20% less plasma, take 25% longer; Patient Foundry, after
  Alloy Science 3: buildings cost 10% less, take 12% longer; Ballast Holds, after Far Listening 1: convoys draw 20%
  less risk, fly 25% longer). Errors: `SIDE_TECH_NOT_FOUND`, `SIDE_TECH_LOCKED` (details name the research needed),
  `INVALID_SIDE_TECH_STATE`.

Every finished research level adds Empire points on the science path and charts one pirate nest weakness (at most
three). A raid sent with `useWeakness: true` fights the nest at 80% strength, or fails with `NO_NEST_WEAKNESS`.

## Pirate nests

Five pirate nests sit near each player's home system, one per tier, from Scrap Den (tier 1) to Dread Citadel (tier 5). Tiers 1–2 open at Empire level 1, tier 3 at 3, tier 4 at 5 and tier 5 at 8. A nest's pirates and loot grow with the player's fleet when it spawns, between 1 and 2.5 times its base. A raid is PvE: it works while the player has newcomer protection and does not end it.

- `GET /api/pirates?originPlanetId=<owned-planet-uuid>` — `{ maxActiveRaids, activeRaids, originPlanetId, nests, raids }`. `originPlanetId` is optional and defaults to the home planet; distances, loot, win chance, risk and durations are computed from it (`400 INVALID_PLANET`, `404 PLANET_NOT_FOUND` when it is not the player's). Each nest has `tier`, `name`, `status` (`active`, `engaged` or `cleared`), `locked`, `minEmpireLevel`, `distance`, `systemX`, `systemY`, `scale`, `enemyShips`, `rewards` (loot on a win, priced from the origin planet's production), `respawnsAt`, `clearedCount`, `winChance` and `risk` (`low`, `medium`, `high` or `extreme`, from the origin planet's warships) and `estimatedDurationSeconds`. Missing nests are created and cleared nests whose time has come respawn when the board is read.
- `POST /api/pirates/:tier/raid` — requires `Idempotency-Key`; body `{ "originPlanetId": "<owned-planet-uuid>", "ships": { "bastion": 4 } }`. Reserves the ships and round-trip plasma, fixes the loot from the origin planet's production and returns `201 { raid, durationSeconds, fuelCost, rewards }`. Errors: `403 PIRATE_NEST_LOCKED`, `409 PIRATE_NEST_UNAVAILABLE` (a raid is on its way or the nest is empty), `409 PIRATE_RAID_LIMIT` (three raids under way), `409 INSUFFICIENT_SHIPS`, `409 INSUFFICIENT_FUEL`. A repeated key with the same payload returns the original raid with `200`.
- `GET /api/pirates/reward-claims` — loot that did not fit in storage.
- `POST /api/pirates/reward-claims/:claimId/claim` — body `{ "planetId": "<owned-planet-uuid>" }`; moves as much as fits.

The worker fights the raid with the shared battle engine. A win pays the full loot, clears the nest until it respawns (2 to 12 hours by tier) and counts as a won battle for Empire points. A draw pays half and leaves the surviving pirates in the nest. A loss pays nothing. Survivors return home, and destroyed ships leave a wreckage field.

## v0.9 — Sector control, megastructures and seasons

All routes below require an authenticated player session.

### Strategic sectors

- `GET /api/sectors` — returns sector definitions, control, influence leaders, counts and the current player's home coordinates.
- `GET /api/sectors/:sectorKey` — returns the sector, systems, influence ranking and projects.
- `GET /api/sectors/operations?limit=30` — returns the current player's recent sector operations.
- `POST /api/sectors/operations` — requires `Idempotency-Key`; request body:

```json
{
  "originPlanetId": "<owned-planet-uuid>",
  "sectorKey": "haven-core",
  "operationType": "survey",
  "ships": { "spark": 2, "wayfarer": 1 }
}
```

`patrol` requires at least one Falcon, Lance or Bastion. `survey` requires at least one Spark or Wayfarer. A player may have at most two active sector operations per empire. Maximum distance is 40 Manhattan steps to the selected sector center. The server reserves ships, charges round-trip plasma and schedules the operation. Ships return when the operation resolves.

### Megastructures

- `GET /api/megastructures?sectorKey=haven-core` — lists projects and contribution counts.
- `POST /api/megastructures` — founder/officer only; alliance must control the target sector. Body: `{ "sectorKey": "haven-core", "projectType": "research_array" }`.
- `POST /api/megastructures/:projectId/contributions` — requires `Idempotency-Key`; body:

```json
{
  "planetId": "<owned-planet-uuid>",
  "resources": { "metal": 10000, "nanite": 5000, "plasma": 1000, "data": 100 }
}
```

Only members of the project alliance can contribute. Resource amounts are integer and cannot exceed the outstanding project requirement. The project enters construction automatically when fully funded.

### Seasons

- `GET /api/seasons/current`
- `GET /api/seasons/leaderboard?category=players&limit=50`
- `GET /api/seasons/leaderboard?category=alliances&limit=50`

Seasons last 90 days. Seasonal scores rotate; sector influence and operational megastructures persist. A sector operation started by a player who leaves their original alliance before completion does not award influence to that former alliance.

## Runtime operations

- Run API: `npm start`
- Run worker: `npm run worker`
- Apply migrations: `npm run db:migrate`
- Run tests: `npm test`

The API must not run the game worker in production. The worker uses a transaction-scoped PostgreSQL advisory lock and updates `service_heartbeats` on successful cycles. The migration runner holds a separate session advisory lock.

Production state-changing requests require an `Origin` header exactly matching `APP_ORIGIN`. Production configuration requires HTTPS, secure cookies, a separate worker and disabled payments. Simulated Orbits top-ups are development-only.
