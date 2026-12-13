# ORVANTA v1.0.0-rc.4 — Release Candidate & Staging Automation

ORVANTA is a web-based, 2D-first persistent space strategy game prototype. The responsive browser client can be installed as an online-only PWA on supported mobile devices; it is not an App Store or Google Play native app. The visual direction remains deep navy space, cyan/turquoise highlights and restrained gold. The client is a presentation layer; economy, queues, missions, combat and strategic outcomes are server-authoritative.

> **Release status:** v1.0.0-rc.4 is a staging candidate only. The latest PostgreSQL-backed GitHub Actions run passed the 132-test suite, migrations, API/worker readiness, two-account smoke, authenticated load baseline, core Chromium browser smoke, PostgreSQL backup/restore parity and Docker build. This is CI evidence on an ephemeral runner, not a deployed persistent staging environment or production approval. Do not use it for public production.

## Game scope carried forward from v0.9.0

- Haven Reach is divided into nine persistent strategic sectors covering the 27×27 starter-system grid.
- Players can launch two scripted strategic operation types: Patrol and Survey.
- Sector operations reserve ships, charge round-trip plasma fuel, use server-calculated travel time and resolve through the background worker.
- Alliance influence is awarded only if the launching player is still a member of the original alliance when the operation resolves. Solo operations still grant personal seasonal score but do not create alliance territory influence.
- Sector control requires at least 1,000 influence and a 20% lead over the next alliance. A new controller receives a 12-hour control lock.
- Alliances controlling a sector can start one project of each megastructure type in that sector: Galactic Gate, Orbital Shipyard or Research Array.
- Megastructure contributions are transactional, idempotent and capped at the remaining project requirement. Donated resources are held in project funding; the project automatically enters construction when fully funded.
- Operational Galactic Gates reduce allied sector-operation travel by 20%. Orbital Shipyards reduce allied ship production time by 10% for planets in the sector. Research Arrays reduce allied research time by 10% for planets in the sector.
- A 90-day seasonal score cycle records player operation and contribution points plus alliance activity. Sector influence, control and completed megastructures persist between seasons.
- Galactic Chronicle records sector captures, megastructure milestones and season transitions.
- Exactly three fixed scripted starter NPCs remain: Asterion Compact, Helion Exchange and Veyra Survey Union. No external AI, LLM or autonomous NPC planner is connected.

## Runtime and security foundation (introduced in RC2)

- API and worker are separate processes by default. `RUN_WORKER_IN_API=false` is the default and is mandatory in production.
- Worker cycles are guarded by a PostgreSQL transaction-scoped advisory lock and write a service heartbeat after successful completion.
- Migration execution is serialized by a PostgreSQL session advisory lock.
- `GET /api/health/live` is a process liveness probe. `GET /api/health/ready` (and the legacy `/api/health`) returns 200 only when the newest migration shipped with the build is applied and a successful worker heartbeat is less than 30 seconds old.
- Production runtime validation requires PostgreSQL, an HTTPS `APP_ORIGIN`, secure cookies, a separate worker and disabled payments. Simulated payments cannot run in production.
- Production state-changing requests require an exact matching `Origin` header.
- The browser client is `public/index.html` plus `public/css/app.css` and classic scripts in `public/js/` (one file per screen, loaded from the same origin), so no inline script is needed; `unsafe-eval` is not allowed.
- Dockerfile runs as the non-root `node` user. Docker Compose includes separate API and worker services.
- Database readiness/backup, load testing and public-release gates are documented in `DEPLOYMENT_RUNBOOK.md`, `RELEASE_CHECKLIST_v1.0_RC4.md`, `THREAT_MODEL.md` and `LOAD_TEST_PLAN.md`.

## Requirements

- Node.js 22+
- PostgreSQL 15+
- Docker Compose plugin (optional for local PostgreSQL)

See [CONTRIBUTING.md](CONTRIBUTING.md) for the macOS setup, reproducible
dependency installation, Git/PR workflow, and native iOS/Android tooling
prerequisites.

On supported browsers, use the browser's install/add-to-home-screen action to
install the web client. The app still requires a network connection; private
game data is not cached for offline use. Store-distributed iOS/Android apps are
not part of this PWA release.

## Run locally with Docker Compose

```bash
npm ci
docker compose up -d
```

Open `http://localhost:3000`. The one-shot `migrate` service applies every migration in lexical order before the API and worker start. Back up any shared/staging database before applying migrations. The migration runner serializes executions using an advisory lock and records applied versions in `schema_migrations`.

## Run locally without the application containers

Start PostgreSQL locally, then:

```bash
cp .env.example .env
npm ci
npm run db:migrate
npm run dev       # terminal 1: API
npm run worker    # terminal 2: game worker
```

## Run tests

```bash
npm test
```

The current automated suite includes the full v0.9 regression coverage plus v1.0 runtime/release checks. Run `npm run verify` for static checks and unit tests. The `.github/workflows/ci.yml` pipeline adds PostgreSQL-backed migrations, API/worker readiness, a two-account HTTP smoke journey, a short authenticated load baseline, Chromium browser smoke, an isolated backup/restore drill with six-table row-count parity, and a Docker image build.

The latest full CI run on 2026-12-11 is [run 48836438349](https://github.com/CrimsBerith/orvanta/actions/runs/48836438349). It passed 132/132 unit tests and every configured CI step. The Chromium smoke passed 11/11 checks across a 1440×1000 desktop viewport and a 390×844 mobile viewport, including registration, empire creation, five key navigation panels, session refresh/logout and zero horizontal overflow. The [CI evidence artifact](https://github.com/CrimsBerith/orvanta/actions/runs/48836438349/artifacts/16550827652) includes the browser JSON report and screenshot.

The run used an ephemeral CI environment. A persistent deployed staging environment, full gameplay browser E2E, extended cross-account concurrency and worker-restart testing, larger load and soak tests remain mandatory before public release.

## Economy simulation

```bash
npm run sim:economy                 # 14 game days, seed 1
npm run sim:economy -- --days 7 --seed 3 --json
```

Seven bots play: one for each of the six paths (warrior, architect, explorer, trader, diplomat, scientist) and a passive player who logs in twice a day. They play the real formulas from `src/economy.js`, the catalog, the NPC contract catalog and the combat engine, with no database. The report shows each bot's score curve, the longest online wait for its next upgrade, end-of-day stock and the plan's balance targets, including that all six path bots end within 15% of each other on Empire Level. The targets are a CI gate (see Balance gate below). Runs are deterministic for a given seed, so a balance change shows up as a different report.

A bot that has nothing it can build (every next level is locked or larger than storage) counts as waiting, so a storage wall shows up as a long wait instead of hiding as zero.

## Balance gate

```bash
npm run sim:gate                    # economy on seeds 1–3 plus the combat matrix
npm run sim:gate -- --seeds 5
```

CI runs this after the unit suite and turns red when a balance change breaks a target: a wait over 30 minutes in the first week, path bots more than 15% apart, an Empire unlock a play style never reaches, stock outside storage, too little storage, nanite past hive capacity, a broken role triangle or a ship that beats every other. Two targets are printed as TRACK and do not fail CI yet, because they miss today and need a balance decision first: first-week build and research timers under 30 minutes, and the passive player at 40–60% of active pace. `TRACKED_ONLY` in `src/economy-sim.js` gives the reason for each, and a unit test fails once one of them passes, so it moves back to the gate.

## Combat matrix

```bash
npm run sim:combat                  # 200 battles per pairing, 26000 KE per side
npm run sim:combat -- --trials 500 --budget 50000 --seed 2 --json
```

Every ship fights every other ship with fleets of equal value (1 metal = 1, nanite 1.5, plasma 2) through the real combat engine. The report gives the attacker's win rate and the value exchange for each of the 25 pairings, checks the planned role triangle (Falcon > Lance, Lance > Bastion, Bastion > Falcon, at 60% or more) and names any ship that beats all others. Each warship has a role and hits its prey 50% harder: Falcon (skirmisher) hunts Lances, Lance (breaker) hunts Bastions and Bastion (line ship) hunts Falcons. The unit tests fail if the triangle breaks or one ship type beats every other.

## Balance metrics

```bash
npm run metrics                     # last 7 days, reads DATABASE_URL
npm run metrics -- --days 30 --json
```

The server writes the events these metrics need to `game_events`: every sign-in (with whether the player had nothing to do: no construction, research or fleet running and no unlocked building affordable), every attack a player receives (with when their protection ended) and guide steps. The report shows next-day and day-7 return, sign-ins with nothing to do, attacks per player-day in the first week after protection, the share of power held by the top 10% and guide completion, each against the plan's target. A metric with no data shows a dash. Recording a sign-in never blocks the sign-in itself.

## Resource mechanics

- **Energy grid:** the Energy Core is the only source. Deep Bore, Nanite Hive, Star Siphon and Memory Core draw 4, 5, 3 and 2 energy per level. Each planet keeps a priority order (`POST /api/planets/:id/energy-priority` with `{"order": [...]}`, default deep_bore, nanite_hive, star_siphon, memory_core). When power is short, buildings stop from the bottom of the order until the rest fit; every powered building runs at full output. Energy is not stored.
- **Nanite:** the hive gives base output, and stock grows 4% per hour on top of it, slowing to nothing at hive capacity (80 hours of the hive's base output). Growth never carries stock past hive capacity and stock never passes storage; base output keeps running at zero stock.
- **Plasma:** yield scales with orbit (about 1.5x in slot 1 down to 0.6x in slot 8) and star class (O 1.4, B 1.3, A 1.2, F 1.1, G 1.0, K 0.85, M 0.7). Slots 6 to 8 get 5% more metal per slot past 5.
- **Data:** the Memory Core gives only 2 per level per hour; battles, exploration and missions are the main source.
- **Early curve:** level-1 producers make 320 metal, 320 nanite and 80 plasma per hour (before bonuses). Building costs grow 1.30 per level up to level 12 and 1.48 after; research 1.35, then 1.55. Build and research timers grow 35% per level and stay within 30 minutes below level 12, then grow 30% (research 40%) per level. Every new planet starts with a level-1 Star Siphon, so a player who spends all their plasma can always make more.
- **Storage Sphere:** each level multiplies the storage of every resource by 1.6 (from 10,000 metal, 8,000 nanite, 6,000 plasma and 5,000 data). The worker raises storage when a level finishes and never lowers storage that is already larger. The aim is storage for 16 hours of production, so a night offline loses nothing; the client shows an upgrade button when storage fills in less than that. "Storage full" errors point to the Storage Sphere.
- **Construction queue:** each planet queues up to 3 building jobs (5 from Empire Level 10), paid when queued, that run one after another, or on two lines at once from Empire Level 5; a job that needs another (a higher level of the same building, or a requirement) waits for it. Cancelling a job refunds its full cost, and later jobs that depend on it (a higher level of the same building, or a building that needs it) are cancelled and refunded with it; a refund that does not fit in storage is refused. When a job finishes, the next one starts from that moment, so a worker that was down loses no time and keeps the order. Settling a planet's economy never moves its clock backwards, so a late job cannot produce the same hours twice.
- **Colonies:** a Seed Ark (Slipway level 2; 8,000 metal, 6,000 nanite, 2,500 plasma) flies to a free slot (1–8) in a known star system and founds a colony there with the starting buildings. An empire holds one colony besides its home planet, and two from Empire Level 7; an ark in flight counts against that right. The flight costs plasma like any fleet and takes at most 30 minutes in an account's first week. The slot's coordinate fixes the planet type. If the slot is taken before the ark lands, the ark comes home. The Seed Ark is a civilian ship: it never joins a fleet or a battle.
- **Colony roles:** each colony has a role. Mining gives ×1.3 metal and nanites and ×0.5 data; Research gives ×2.5 data and ×0.85 metal; Shipyard gives ×1.2 plasma, ×0.8 data and builds ships 25% faster; Trade gives ×1.1 of everything. The home planet has no role. A role change lands after 30 minutes in the first week and 12 hours after that, and the colony produces under its old role until then.
- **Population and planet drawbacks:** population grows toward a cap of 1,000 plus 150 per building level, closing 4% of the gap each hour, and a planet at its cap produces 6% more of everything. Terran planets house 8% more people; volcanic and glacial planets are costly to live on and house 8% fewer; arid planets grow 5% slower; oceanic and exotic planets give up 5% metal. The overview shows population, its cap and the workforce bonus.
- **Research tree:** seven technologies in five branches, each helping one way to play. Industry: Alloy Science (+2% metal and 1% faster building per level) and Plasma Containment (+2% plasma and 4% less expedition fuel). Quantum: Quantum Mind (5% faster research and +2% data). Military: Drydock Doctrine (ships build 3% faster). Exploration: Star Atlas (expeditions 3% shorter) and Far Listening (4% bigger expedition rewards). Artificial Intelligence: Overseer AI (+1% to every resource). Every effect has a ceiling, listed in `src/research-tree.js`.
- **Task board:** three to six ready tasks of mixed kinds (building, fleet, exploration, trade, diplomacy, science) stand on the overview at any time. A task counts real finished work from the moment it reached the board, and pays 1.5 to 3 hours of the chosen planet's output when claimed; the reward must fit in storage. Tasks never expire and there is no daily streak: a new task arrives every six hours while the board has room, so time away fills the board instead of costing anything. In an empire's first two days the board offers one taster task each for trade, diplomacy and science, two at most at once (`src/task-board.js`).
- **First ten minutes:** a new empire gets a skippable four-step guide as the top card of the task board: upgrade the Deep Bore, send a Spark on its first expedition, run a first research and a first escort contract side by side, then try one path (a combat contract, a trade, or a recovery or survey contract). While a step is open it shortens the timer it asks for, so all five success moments fit in about eight and a half minutes, and each step's fixed reward pays for the next one (`src/guide.js`).
- **Return report:** a player who comes back after fifteen minutes or more finds one card on the overview: what each resource gained or lost, the buildings, research, ships, expeditions, contracts and colonies that finished, battles and their results, and the rewards and tasks waiting to be claimed. It stays until they press Got it; a player who keeps visiting never sees it (`src/return-report.js`).
- **Discovery chains:** seven short stories, two from each starter NPC plus one that a science finding opens, of three to five steps. Each step sends one Spark or Wayfarer out on a leg; when it returns, the step's event is drawn from the chain's hidden seed and the player answers carefully (the step's reward as it stands) or boldly (more or less, by a second hidden draw, with the odds shown). The last step pays double and names an artifact. The early chains are open from the start and the later ones from Empire level 4; two can run at once, and every step earns quest points (`src/discovery-chains.js`).
- **Artifacts:** each finished chain finds an artifact with a small passive bonus: buildings or research 5% faster, expeditions 5% sooner or 5% richer, 10% less expedition plasma, or NPC market prices 3% lower (on top of the reputation discount). Up to three are equipped at once, and only equipped ones count (`src/artifacts.js`).
- **Rewards tied to production:** an expedition or a contract pays 1.5 to 3 times what the planet makes over the time the work takes (the expedition's flight, the contract's time at the site), in the mix of its catalog reward. The catalog amount is the floor, so a new planet is paid as before and rewards stay meaningful late in the game (`src/production-rewards.js`).
- **Pirate nests:** five nests near each home system, from Scrap Den to Dread Citadel, grow with the player's fleet and come back some hours after they are cleared. A raid is PvE, so a newcomer can raid while protected; the risk label comes from the same battle engine that fights the raid (`src/pirate-nests.js`, `src/pirate-raids.js`).
- **Trade routes:** four NPC markets (Helion Bazaar, Asterion Foundry Ring, Veyra Survey Outpost, Drift Free Port) trade five goods. A convoy buys at one market and sells at another; every trade moves the shared price, prices drift back every four hours with a seeded wobble, and no price leaves its floor (half its usual price) or ceiling (twice). Long, profitable routes draw pirates who take part of the cargo; an escort or standing with the buying NPC lowers the risk. Trade contracts pay a 30% bonus, standing and Empire points, and trade has its own Empire path, merchant titles and an extra player-market listing from Guild Factor (`src/trade-engine.js`, `src/trade.js`).
- **Diplomacy:** envoys to the three starter NPCs bring goodwill or a treaty offer to bargain over: Quiet Lanes halves convoy risk, Tariff Concord takes 5% off that NPC's prices and Shared Survey adds standing each day. Breaking a treaty costs a fixed 8 standing and a 24-hour cooldown. Envoy titles add treaty slots, and alliance duties (commander, merchant, architect, explorer) feed a shared alliance charter with four banners (`src/diplomacy-engine.js`, `src/diplomacy.js`).
- **Science:** an anomaly station studies faint, stable and volatile anomalies from scans and exploration. Each experiment spends data, stops once for a protocol choice and resolves from a hidden server seed. Findings go into a shared galaxy atlas under the first finder's name and open the Hollow Star chain, give a pirate nest weakness or give a side technology that trades one stat for another (`src/science-engine.js`, `src/science.js`).
- **Newcomer protection:** 7 days, or until the power score reaches 12,000, and it ends early if the player launches a PvP attack. The week after is a soft period with half the incoming attack limit and half the plunder (`src/protection.js`).
- **Battle aftermath:** the defender keeps 30% of the PvP wreckage nobody salvaged, up to free storage, and earns combat points for any attacking ship it destroys. The battle report ends with a summary for the side that lost: units and value lost, the enemy's strength, the cause (outnumbered, countered or close) and one thing to try (`src/battle-aftermath.js`).
- **Commander rank and fleet templates:** combat points earn a title from Ensign to Admiral. Each rank opens one more saved fleet template (1 to 6) for the attack form, and nothing else: rank adds no combat strength (`src/commander-rank.js`, `src/fleet-templates.js`).
- **Peace mode:** after newcomer protection a player can step out of PvP. In peace mode the empire launches no attacks, cannot be attacked, and stays out of sector operations and the season player ranking. Leaving is instant; entering again needs 24 hours (`src/peace-mode.js`, `src/peace.js`).
- **NPC standing:** every starter NPC keeps one standing score per player and five tiers: Stranger, Contact (score 10, market 3% off), Partner (35, 6% off and that NPC's tier-3 contract), Trusted (60, 9% off and one more daily run of its contracts) and Sworn ally (85, 12% off and the NPC's ship-module plan). Contracts, contact and discovery chain steps raise it; a failed contract lowers it by one. Reaching a tier for the first time earns quest points and a notice once; the plan stays after a fall. Building the module is not part of this stage (`src/npc-reputation.js`).
- **Screens and languages:** the client is split by screen into `public/js/` (core, empire, explore, NPC contracts, defense, combat, galaxy and store, sectors, community, start-up), with the styles in `public/css/app.css`. `public/js/i18n.js` holds the English and Turkish texts; page text marked with `data-i18n` follows the language picker in the top bar, which starts from the saved choice or the browser's language and is remembered on the device.
- **Empire Level:** one level, filled from three paths so no play style holds another's key. Building points come from finished buildings, research and new colonies; combat points from won battles, attacking or defending; quest points from NPC contracts and expeditions (combat contracts count as combat). Points are measured in hours of the empire's own output (a building that cost three hours of output is worth as much as a contract worth three hours), so they mean the same early and late; each source pays once, and battles pay at most 10 times a day. Level 5 opens a second build line, level 7 a second colony right, level 8 a sixth combat fleet and level 10 five queue slots. The simulator checks that the three active bots stay within 15% of each other and that each reaches every unlock on its own (`src/empire-level.js`).
- **Resource sinks (from the second week):** nothing is charged in an empire's first seven days. After that, every docked ship costs plasma each hour (its build cost divided by 2,500, so a Lance costs 0.42 plasma an hour), each colony beyond the home world keeps 5% of every planet's metal, nanite and plasma output for administration (at most 25%), and the selling market keeps a 5% commission on convoy sales. Plasma stock drains to zero and stops there; ships are never lost to upkeep. Boosts raise output, never upkeep, and rewards stay sized on output before upkeep. NPC empires pay nothing. The planet header shows the upkeep and resource cards show output after it; the convoy quote shows the commission (`src/upkeep.js`).

`npm run sim:economy` also checks that nanite growth stays within hive capacity, that stored stock grows by at most 40% of the value produced from day 8 on (when the sinks start), and that storage holds 16 hours of output on average and never less than 12 at the end of a simulated day. Bots upgrade the Storage Sphere first whenever storage falls under 16 hours or a wanted building no longer fits.

## World invariants

`src/invariants.js` lists the facts every worker cycle must leave true: no negative or over-capacity stock, no negative ship counts, a returning fleet never larger than what it sent, battle losses plus survivors equal to the ships sent, wallets equal to their ledger and never negative, closed reward claims fully paid out (so nothing is paid twice) and no negative wreckage. With `ORVANTA_CHECK_INVARIANTS=true` the worker checks them after each cycle and fails the cycle, rolling it back, when one breaks. The PostgreSQL test suites turn this on, so a bug that breaks the world fails the test that caused it. Production leaves it off.

## Strategic API routes

### Sectors

- `GET /api/sectors` — lists the nine sectors, home coordinates, sector bounds, system/colony counts, controller and influence leaders.
- `GET /api/sectors/:sectorKey` — sector details, systems, influence leaders and megaprojects. Valid keys: `haven-nw`, `haven-n`, `haven-ne`, `haven-w`, `haven-core`, `haven-e`, `haven-sw`, `haven-s`, `haven-se`.
- `GET /api/sectors/operations?limit=30` — current player's recent sector operations.
- `POST /api/sectors/operations` — requires `Idempotency-Key`; body:

```json
{
  "originPlanetId": "<owned-planet-uuid>",
  "sectorKey": "haven-core",
  "operationType": "patrol",
  "ships": { "lance": 4, "bastion": 1 }
}
```

`operationType` is `patrol` or `survey`. Patrol requires at least one Lance, Bastion or Falcon. Survey requires at least one Spark or Wayfarer. The empire can maintain at most two active sector operations. The destination must be within 40 Manhattan coordinate steps of the sector center. Round-trip fuel is charged at launch; ships return when the worker resolves the operation. Patrol and Survey use fixed server-side operation durations of 300 and 420 seconds respectively, in addition to outbound and return travel.

### Sector influence and control

- Patrol influence: `min(240, 45 + floor(totalAttack / 12) + shipCount × 2)`.
- Survey influence: `min(180, 55 + explorers × 24 + scouts × 8 + floor(shipCount / 2))`.
- Only an alliance member who remains in the same original alliance at mission completion contributes alliance influence. A player who leaves or changes alliance receives personal seasonal points but cannot grant delayed influence to a former/new alliance.
- A sector is captured at 1,000 or more influence if the leading alliance has at least a 20% lead over the runner-up. A successful capture starts a 12-hour control lock.
- Solo players can perform Patrol and Survey and appear on the personal season leaderboard; territory control is alliance-based.

### Megastructures

- `GET /api/megastructures?sectorKey=haven-core` — lists project status and contribution counts; omit `sectorKey` to list all sectors.
- `POST /api/megastructures` — alliance founder/officer only; body `{ "sectorKey": "haven-core", "projectType": "galactic_gate" }`. The alliance must control the selected sector.
- `POST /api/megastructures/:projectId/contributions` — requires `Idempotency-Key`; body:

```json
{
  "planetId": "<owned-planet-uuid>",
  "resources": { "metal": 10000, "nanite": 5000, "plasma": 1000, "data": 100 }
}
```

Only members of the project's alliance can contribute. Resource requests must be non-negative integers and cannot exceed the remaining requirement. All four resource requirements must be funded before construction starts. Funding is transactional and resource balances are debited from the selected owned planet.

Project catalog:

| Project | Requirements (Metal / Nanite / Plasma / Data) | Build time | Effect |
|---|---:|---:|---|
| Galactic Gate | 250,000 / 180,000 / 90,000 / 4,000 | 48 h | 20% faster allied sector-operation travel |
| Orbital Shipyard | 180,000 / 100,000 / 60,000 / 2,500 | 24 h | 10% faster allied ship construction in the sector |
| Research Array | 120,000 / 180,000 / 35,000 / 6,000 | 36 h | 10% faster allied research in the sector |

Projects are unique per sector and project type. Contributions are not currently refundable after funding; this must be clearly communicated in the UI before contribution.

### Seasons

- `GET /api/seasons/current` — active season and remaining time.
- `GET /api/seasons/leaderboard?category=players&limit=50` — player standings.
- `GET /api/seasons/leaderboard?category=alliances&limit=50` — alliance standings.

Season length is 90 days. Player and alliance score tables rotate; sector influence, control and operational megastructures persist. Sector operation influence contributes to personal score and, when eligible, alliance score. Megastructure resource contribution grants one point for each accumulated 1,000 units of contributed resources over the season, counted cumulatively per player to avoid splitting contributions into smaller requests for extra points.

## Operations and safety

- PostgreSQL is authoritative for player resources, ships, queues, mission outcomes, sector influence and megastructure escrow.
- `startWorker()` runs in the separate `npm run worker` process by default. API embedding is disabled; production validation rejects `RUN_WORKER_IN_API=true`. Transaction-scoped advisory locking serializes global worker cycles across accidental duplicate instances. Do not scale workers horizontally until job-family concurrency and queue throughput are tested.
- Use HTTPS, `COOKIE_SECURE=true`, high-entropy opaque session tokens, least-privilege database credentials, structured logs, metrics and rate limiting.
- Do not accept client-provided operation results, sector influence, project funding or season scores.
- Sector operation and project contribution POST requests require idempotency keys. All resource and ship changes occur transactionally.
- NPCs remain visibly marked as scripted. Exactly three starter NPCs remain; no external AI integration exists.
- Store/payment layer remains simulation-only unless a real provider and verified webhook flow are separately implemented and tested.

## Version

- Package version: `1.0.0-rc.4`
- Latest migration: see `migrations/` (readiness requires the newest file)
- Strategic sectors: 9
- Operation types: Patrol, Survey
- Megastructures: 3
- Season length: 90 days
- NPCs: exactly three fixed scripted neighbors; no external AI
- Live PostgreSQL / HTTP and core Chromium onboarding smoke: passed in GitHub Actions run 48836438349; full gameplay browser E2E remains open; v1.0 release candidate is staging-only
- UI: responsive browser SPA; 2D-first dark-galaxy theme
- NPCs: exactly three fixed scripted neighbors; no external AI/LLM
- Production payments: disabled until verified payment provider adapter exists

## v1.0.0-rc.4 staging automation

- `.github/workflows/ci.yml` — PostgreSQL 16 migrations, API/worker readiness, two-account smoke, authenticated read-load baseline, guarded backup/restore with row-count parity, and Docker image build.
- `scripts/wait-for-ready.mjs` — waits for database, migration and worker readiness.
- `scripts/staging-smoke.mjs` — creates two disposable accounts and exercises social, alliance and trade flows.
- `scripts/staging-load.mjs` — authenticated API load: a read baseline, a short mixed run and, in CI, a 200-player mixed run against the plan's p95 targets (see `LOAD_TEST_PLAN.md`); not a substitute for soak tests.
- `scripts/browser-e2e.mjs` — Chromium journey on desktop and a 390px phone (plan item F2): registration, empire creation, the first-ten-minutes guide with its rewards, a build, an expedition, a discovery chain, a NEW PATH task, a science scan, a goodwill envoy, a trade convoy, a Seed Ark colony, an attack, the return report and session refresh/logout. With `E2E_DATABASE_URL` set it skips timers and places test ships in the disposable database; it emits a JSON report and screenshot.

The smoke/load scripts create disposable accounts and do not delete them. Use only an isolated staging database.

## Closed alpha readiness kit

Before inviting testers, complete the live PostgreSQL, browser E2E, concurrency, backup/restore and operational gates in `RELEASE_CHECKLIST_v1.0_RC4.md`.

- `CLOSED_ALPHA_PLAN.md` — invited cohort and staged test plan.
- `ALPHA_TEST_CASES.md` — 46 end-to-end and operational scenarios.
- `MODERATION_AND_PLAYER_SUPPORT.md` — reporting, sanctions, appeals and support.
- `PRIVACY_AND_DATA_RETENTION.md` — data inventory and proposed retention policy; legal review required.
- `PLAYER_FEEDBACK_TEMPLATE.md` — standard feedback form.
- `STAGING_PREFLIGHT.sql` — read-only staging database checks.
- `ORVANTA_Master_Game_Design_Document_TR_v24.md` — current GDD and release governance chapter.
- `scripts/verify-static.mjs` — dependency-free static JavaScript and browser DOM checks.

Run `npm run verify` for static checks plus the automated test suite. This does not replace PostgreSQL or browser E2E testing.
- `ALPHA_READINESS_REPORT.md` — verified checks versus outstanding staging blockers.
- `STAGING_GO_NO_GO.md` — owner/evidence-based staging and release gate.

## v1.0.0-rc.4 operational addition

- `scripts/backup-restore-drill.sh` performs a guarded custom-format `pg_dump`, restores into a separately named disposable database, and runs post-restore invariant assertions.
- `scripts/restore-invariants.sql` fails the drill if the required runtime migration is absent, resource or wallet balances are negative, or the heartbeat table is missing.
- After restore, row counts for `schema_migrations`, `users`, `empires`, `planets`, `wallets` and `wallet_ledger` must match the source database.
- GitHub Actions now provisions a separate disposable PostgreSQL restore database and runs the real dump/restore/parity drill after the two-account smoke and read-load baseline. The report is attached to CI evidence; the dump remains in the ephemeral runner temp directory.
- The current verification suite passes 132/132 tests, including focused backup/restore guard coverage. GitHub Actions run [48827778462](https://github.com/CrimsBerith/orvanta/actions/runs/48827778462) passed migrations, readiness, two-account smoke, short load, PostgreSQL 16 backup/restore parity and Docker build. This closes the RC4 CI evidence gate only; it does not constitute a persistent staging deployment or public-release approval.
- The drill requires `ORVANTA_SOURCE_IS_STAGING=YES` and `ORVANTA_BACKUP_RESTORE_CONFIRM=YES`; source and restore database names must differ. The restore target is destructively cleaned by `pg_restore --clean`, so it must be disposable and must never be production.
- Backups are created with restrictive local file permissions. Disk encryption, off-site replication, retention, key management and restore access controls remain infrastructure responsibilities.

Run only against isolated staging databases:

```bash
ORVANTA_SOURCE_IS_STAGING=YES \
ORVANTA_BACKUP_RESTORE_CONFIRM=YES \
DATABASE_URL='postgres://.../orvanta_staging' \
RESTORE_DATABASE_URL='postgres://.../orvanta_restore_drill' \
npm run test:backup-restore
```
