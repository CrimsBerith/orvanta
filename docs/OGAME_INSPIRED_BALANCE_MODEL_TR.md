# ORVANTA — OGame-inspired mathematical balance model

Status: design contract for implementation and simulation. This document does not claim that the target model is already live.

## 1. Design intent

ORVANTA should feel like a persistent browser strategy universe: plan an economy, invest in infrastructure, research, specialize planets, build fleets, make alliances, explore, and compete over territory. The same small set of mathematical rules must explain the cost, time, output, energy demand, travel fuel, combat value and strategic payoff of every choice.

OGame is the mechanical reference for consistency, not a source of copied names, art or exact content. ORVANTA retains its own resource identities (metal, nanite, plasma, data), planet archetypes, NPC factions, discovery chains, sectors, alliances and permanent no-season universe.

## 2. The current implementation baseline

The current implementation branch has:
- 11 buildings, 7 technologies, 5 combat ships plus the Seed Ark, 6 planet archetypes and 4 defense structures.
- A production curve of base × level × 1.10^(level−1), with planet, population, research and role multipliers applied once.
- Explicit per-item geometric costs: core extractors 1.25, Energy Core 1.30, Memory Core 1.60, Storage Sphere 1.60, and most utility facilities/research 2.00.
- Construction, research and ship-production durations derived from the resource-equivalent value of their actual costs and their controlling facilities.
- Proportional energy allocation: the final facility in priority order can receive partial power instead of an all-or-nothing shutdown.
- Storage capacity defaults and existing planet buffers expanded by 20% in migration 039, without changing stored resource balances.
- Passive ship upkeep and colony administration deductions.
- PvP protection, power-range checks, limited incoming attacks, a six-round battle engine, ship-role counters, wreckage and alliance defense.

This is the current implementation baseline for the staged balance work; it is not a claim that every simulator target has passed.

## 3. Canonical economic vocabulary

Use one resource-equivalent unit (KE) where cross-resource comparisons are required:
- Metal = 1 KE
- Nanite = 1.5 KE
- Plasma = 2 KE
- Data = 3 KE

Resource-specific production and requirements remain visible in their native units. KE is used for payback reports, score accounting, rewards and construction-time calculations; it must not hide the actual resource bundle a player must pay.

Every user-facing upgrade should be explainable with five numbers: next-level cost, expected duration, hourly output change, energy demand change and estimated payback time.

## 4. Cost and production curves

### 4.1 Costs

Remove the hidden level-12 breakpoint. Each catalog entry declares an explicit costGrowth value, and the next-level cost is:

    Cost(resource, targetLevel) = ceil(BaseCost(resource) × costGrowth^(targetLevel − 1))

Initial calibrated factors:
- Core resource extractors use a near-matched geometric curve of 1.25. Deep Bore's level-one base cost is calibrated 5% lower (475 Metal / 190 Nanite rather than 500 / 200) to resolve the first-week wait without flattening the long-term geometric curve. The 30-minute gate remains unchanged.
- Energy Core: 1.30 geometric growth, so energy infrastructure grows at the same early resource cadence.
- Data production (Memory Core): 1.60, reflecting its higher KE value and specialist role.
- Storage capacity and storage cost each grow by 1.60 per Storage Sphere level; migration 039 expands the starting and existing capacity buffers by 20% without changing stock.
- Robotics Bay, Nanite Foundry, storage, shipyard and other utility facilities: 2.00, with exceptions documented per building.
- Research: explicit per-technology growth; current technologies use 2.00 in this first pass.

These are tuning starting points, not hard-coded values to merge without simulation. Each item must declare its factor in the catalog. No global magic multiplier may silently change after a particular level.

### 4.2 Production

Use one readable producer curve:

    GrossOutput(resource) = baseOutput(resource) × level × outputGrowth^(level − 1)

Initial candidate outputGrowth is 1.10. Apply planet type, star class, orbit, colony role, population/workforce and research as named multipliers. Apply each multiplier once. The output must never be multiplied twice by the same effect through the API, worker and settlement paths.

The four resources need deliberately different base outputs and costs; equal level does not imply equal economic value. Data remains more specialized and can continue to come mainly from exploration, combat and missions rather than becoming a fourth unlimited mine.

### 4.3 Energy

Energy production and mine energy consumption must follow compatible growth curves. A higher-level mine must not become almost free to power solely because its demand grows linearly while its production grows exponentially.

Candidate model:

    EnergyDemand(building) = baseDemand(building) × level × 1.10^(level − 1)
    EnergyOutput(core) = baseEnergy × level × 1.10^(level − 1)

When demand exceeds supply, the saved priority order is honored and the marginal facility receives a proportional efficiency ratio; no facility is shut down merely because demand exceeds supply by a small amount:

    facilityEfficiency = suppliedEnergyForFacility / requestedEnergyForFacility
    ActualOutput(facility) = GrossOutput(facility) × facilityEfficiency

Do not abruptly stop an entire mine because of a one-unit energy shortfall. The saved priority order remains an explicit ORVANTA strategy: earlier facilities get power first, and only the marginal facility receives partial power. The UI shows its exact percentage.

## 5. Time must be derived from cost and infrastructure

Construction, research and ship production must not have independent exponential timer curves unrelated to the resource cost.

Use the KE value of the actual next-level cost and a named facility factor. OGame's familiar principle is resource cost divided by a work-rate constant, then accelerated by the appropriate facility level and universe speed. ORVANTA should follow this principle with its own calibrated constants.

Implemented first-pass formulas (PR #68):

    BuildSeconds = CostKE / (2500 × UniverseSpeed10 × (1 + RoboticsBayLevel) × 2^NaniteFoundryLevel) × 3600
    ResearchSeconds = CostKE / (2500 × UniverseSpeed10 × (1 + CodexLevel)) × 3600 × researchModifiers
    ShipSeconds = CostKE / (2500 × UniverseSpeed10 × (1 + SlipwayLevel) × 2^NaniteFoundryLevel) × 3600 × shipModifiers

- Robotics Bay is the construction/robotics facility.
- Codex is the research-lab level.
- Slipway is the shipyard level and still controls concurrent ship-production lanes.
- Nanite Foundry doubles construction and ship-production speed per level.
- CostKE uses the canonical resource weights in section 3.
- Technology, artifact, colony-role and mega-project modifiers apply after the base duration, with existing per-effect caps preserved.
- Universe Speed is an explicit shared speed factor of 10 for construction, research, ship production and defensive structures; it changes time only, never costs, output or combat strength.
- Durations have an explicit 15-second lower bound.

The initial rate constants are calibration candidates and must be validated by bot profiles and 90/180/365/800-day simulations. They are not copied raw from OGame; the shared KE weights and ORVANTA starting stock require their own calibration.

## 5.1 Implemented timer infrastructure in the first pass

Two facilities now exist in the catalog:
- **Robotics Bay**: reduces construction time through the (1 + level) work-rate multiplier.
- **Nanite Foundry**: halves construction and ship-production duration per level; requires Robotics Bay level 5 and Codex level 4.

These are real game catalog entries, not just a specification. Their impact still requires CI and long-horizon validation before the PR can be treated as balanced.

## 6. Resource sinks and fleet costs

Make every drain visible and strategically motivated.

- Fleet plasma is consumed when a fleet launches; travel distance, fleet composition and drive research determine the amount.
- Parked ships should not silently drain resources unless ORVANTA deliberately adopts a maintenance mechanic and exposes the rate before construction.
- Additional colonies should not pay an opaque percentage tax by default. Their actual opportunity costs are colonization ships, expansion logistics, buildings, energy and fleet protection.
- Trade commissions and explicit market costs can remain as visible economic sinks.
- A resource must never be deducted by both the action and the worker for the same event.

This is a design decision to test against the post-day-7 stock-growth target; it is not a pre-authorized change to live player balances.

## 7. Research, specialization and progression

Research must unlock meaningful choices, not merely add a percentage that reaches its cap and then becomes a resource sink.

- Separate output, energy, construction, research, shipyard, drive, combat and exploration research.
- Show both the immediate effect and the next milestone.
- Every capped effect must have a useful post-cap choice (alternate branch, module, mastery, unlock or specialization).
- Planet archetypes should create trade-offs. No archetype should dominate every resource/every role.
- Colony roles should make specialization valuable without making a single role optimal for every account.
- Empire Level 10–30 needs meaningful unlocks; levels beyond 30 need a mastery/prestige plan if the cap is raised.
- Maintain an active, low-frequency and passive play path. Passive progression should be balanced for a sustainable 40–60% of the active reference pace, without requiring constant logins.

## 8. Combat and competition

Keep ORVANTA's six-round battles and server-owned stats, but make the balance test representative:
- Equal-KE single-type ship matchups.
- Mixed fleet compositions with support, cargo and specialist ships.
- Planetary defenses and allied defense fleets.
- Counter effectiveness, exchange ratio, surviving KE and fuel/flight time.
- Multiple deterministic seeds and enough trials to avoid tuning to a lucky sample.
- PvP target power bands, newcomer protection, attack cooldowns, daily incoming limits and plunder must be reviewed together.

No paid attack damage, paid shield, paid rare-drop chance or paid extra combat fleet slot. Any paid economic officer bonus must be temporary, capped, auditable, and earnable through gameplay; free and paid market exchange rates remain identical.

## 9. Persistent-universe rules

- No seasons, no wipes, no scheduled ranking resets.
- Day 800 continues into day 801 in the same universe.
- Lifetime leaderboards retain historical progress.
- Catch-up must come from mechanics (new content, exploration, specialization, alliance projects and carefully capped assistance), not wiping the world.
- Long-term content must give established players meaningful goals without making a new player's first month hopeless.

## 10. Validation gates

A feature is not balanced because its formula looks plausible. It is balanced only when the exact production code is tested.

1. Unit tests for cost, output, energy efficiency, time, upkeep, travel fuel, reward and score formulas.
2. Property tests for monotonicity, non-negative values, capacity bounds and resource conservation.
3. Economy simulations for builder, researcher, explorer, warrior, trader, diplomat, scientist and passive profiles.
4. Combat matrix with equal-KE mixed fleets and multiple seeds.
5. 90, 180, 365 and 800-day checkpoints: Empire Level, buildings, research, fleet strength, output, stock, queue wait, energy efficiency, spend and payback.
6. PostgreSQL migrations/regressions, two-account staging journey, browser E2E, load and backup/restore.
7. Report misses as misses. Do not silently downgrade a failed balance target to informational-only.

## 11. External mechanic references

- OGame mine costs use geometric per-level growth; common examples are 1.5× for Metal Mine and 1.6× for Crystal Mine.
- OGame mine output follows a level × roughly 1.1^level curve.
- OGame construction time is derived from resource cost and reduced by Robotics/Nanite infrastructure and universe speed.
- OGame research time is tied to research cost and Research Lab level.

These principles are described in OGame mechanics references and a current calculator; OGame values vary by building, research and universe configuration. ORVANTA's own values must be calibrated to its KE weights and progression targets.
