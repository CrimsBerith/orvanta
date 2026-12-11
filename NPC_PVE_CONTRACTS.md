# ORVANTA — NPC PvE Contract Rules (v0.7.1)

## Product rule

NPCs exist to make the first sector feel inhabited and to provide safe, understandable progression. Keep exactly three starter NPCs. They are authored characters, not simulated human players. No external AI, LLM, model endpoint or autonomous empire planner is used.

## Providers

| NPC | Function | Contract family |
|---|---|---|
| Asterion Compact | Industrial neighbor | Logistics escort and starter pirate clearance |
| Helion Exchange | Merchant neighbor | Cargo recovery and merchant-route protection |
| Veyra Survey Union | Exploration neighbor | Missing vessel and precursor-site survey |

## Contract catalog

| Contract | Type | Minimum fleet | Opponent | Design intent |
|---|---|---|---|---|
| Convoy Escort | Escort | 1 Scout | None | First low-risk contract; teaches sending and return timers |
| Pirate Checkpoint | Combat | 2 Fighter | 2 Scout + 1 Fighter | Introductory PvE combat |
| Lost Cargo Recovery | Recovery | 1 Scout | None | Teaches non-combat recovery |
| Raider Interception | Combat | 1 Scout + 2 Fighter | 2 Scout + 1 Fighter | First multi-ship combat preparation |
| Missing Research Vessel | Survey | 1 Scout + 1 Explorer | None | Research/data progression |
| Ancient Ruins Survey | Survey | 1 Explorer | None | Higher-risk data and discovery progression |

The catalog is authored in `src/npc-contract-catalog.js`. The server selects a seed at launch. Non-combat outcome weights and combat randomness are deterministic from the stored seed, so the same mission inputs can be reproduced during support review.

## Fleet and timing rules

- Mission fleet maximum: 100 ships.
- The ship manifest is validated by the same shared fleet validator used elsewhere.
- Ships and round-trip Isotope are removed in the launch transaction.
- A mission occupies the ships until it resolves; the same ships cannot be dispatched to PvP or another mission meanwhile.
- The total timer includes outbound trip + operation duration + return trip.
- Two active NPC contracts per empire.
- Each contract key: three launches per rolling 24 hours.
- NPC missions do not create real player targets, social accounts or ranking identities.

## Mission resolution

- A single worker claims due missions with `FOR UPDATE ... SKIP LOCKED`.
- Combat contracts call the shared server-side deterministic combat simulator.
- Non-combat contracts use weighted, authored outcomes.
- Survivor ships return to the origin inventory; losses are recorded in the outcome JSON.
- NPC relationship points change only according to the authored success/failure rule and are bounded from -100 to +100.
- A player notification, NPC activity entry and audit event are written with the result.
- Completion, reward insertion and survivor restoration happen in one database transaction.

## Reward storage overflow

- Rewards are first granted to the origin planet up to its storage capacity.
- Any excess is inserted into `npc_pve_reward_claims`, unique by mission.
- The player can claim the amount to any owned planet.
- Partial claims preserve the remainder; if no resource fits, the transaction returns `STORAGE_FULL` without mutating the claim.

## Balance telemetry

For each contract, closed alpha should measure: launch rate, completion rate, average ship losses, reward-to-fuel value, retry frequency and first-week progression impact. Target initial design bands are: easy non-combat completion >=85%; starter combat win rate >=75%; mid-starter combat win rate >=60% with the minimum fleet. These are test targets, not guaranteed live outcomes.

Current seeded 1,000-run sample results for the authored minimum fleets are recorded in `TEST_REPORT_v0.7.1.md`. Raider Interception now requires 1 Scout + 2 Fighters: the previous 1 Scout + 1 Fighter baseline lost all 1,000 sample fights. Re-run after any combat stat or NPC enemy change. Any reward overflow is persisted in a claim row and is never discarded.
