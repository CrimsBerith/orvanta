# ORVANTA v1.0 — Load & Soak Test Plan

## Targets for the first staging baseline

These are test goals, not measured performance claims:

| Profile | Concurrent authenticated users | Duration | Primary goal |
|---|---:|---:|---|
| Smoke | 10 | 10 min | Validate all core API flows |
| Alpha | 50 | 30 min | Find slow queries and lock contention |
| Beta | 200 | 60 min | Validate worker backlog and connection pools |
| Soak | 100 | 6 h | Detect memory leaks, stale locks and queue drift |
| Burst | 500 | 5 min | Verify graceful overload and rate limits |

## Required journeys

- Login / logout and session expiry.
- Read empire snapshot and galaxy map.
- Start building, research and ship jobs.
- Launch and complete NPC PvE missions.
- Create/accept/cancel player trade offers.
- Join/leave an alliance and deploy/recall alliance defense.
- Launch PvP missions and resolve battle reports.
- Start salvage missions and claim overflow.
- Run sector operations and megastructure contributions.
- Open rankings and seasonal leaderboards.

## Invariants to assert during load

- No resource balance becomes negative.
- No ship is simultaneously available and reserved in a mission.
- One idempotency key produces one result.
- A mission resolves at most once.
- Wallet balance equals the sum of ledger deltas for the account.
- Escrow assets are either reserved, transferred or refundable exactly once.
- Alliance benefits are granted only while eligibility rules are met.
- All due jobs eventually resolve after load subsides.

## Measurements

Capture p50/p95/p99 latency, 4xx/5xx rate, pool wait time, query duration, DB CPU/IO, lock waits, worker cycle duration, oldest due job age, heartbeat freshness, memory, event-loop lag and database storage growth.

## Pass gates

- No lost/duplicated assets in invariant checks.
- No unhandled 5xx under expected alpha load.
- p95 under 750 ms for read APIs and under 1.5 s for transactional writes at 50 concurrent users (staging target).
- Due jobs have less than 30 seconds resolution lag at 50 concurrent users.
- Worker heartbeat remains fresh and no duplicate resolution occurs.
- Soak test shows no monotonic memory growth or unbounded table/index growth.

## Running the alpha profile

`scripts/staging-load.mjs` with `SCENARIO=mixed` spreads virtual users over `ACCOUNTS` disposable players,
sends `WRITE_SHARE` (default 20%) of requests as real writes (building, research, trade offer then cancel),
samples how long due jobs stay unresolved, waits for them to drain after the run, and, when
`INVARIANT_DATABASE_URL` is set, checks negative stock or ships, wallet-versus-ledger totals and overdue jobs.
409 and 429 answers are the game refusing a move (busy queue, short on resources, rate limit) and are counted
as `refusedCount`, not as errors. Any 5xx fails the run.

```
BASE_URL=https://staging.example ORVANTA_STAGING_LOAD_CONFIRM=YES SCENARIO=mixed VUS=50 ACCOUNTS=10 \
DURATION_SECONDS=1800 MAX_READ_P95_MS=750 MAX_WRITE_P95_MS=1500 MAX_JOB_LAG_SECONDS=30 \
INVARIANT_DATABASE_URL=postgres://... REPORT_PATH=artifacts/load-alpha.json npm run test:load
```

CI runs the same scenario for 20 seconds with 5 users on every push.
