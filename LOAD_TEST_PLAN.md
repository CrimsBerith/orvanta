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

## The 200-player profile in CI (plan item F3)

CI also runs the mixed scenario with 200 players for 60 seconds on every push, with the staging targets
as hard limits: read p95 under 750 ms, write p95 under 1.5 s, under 1% errors, no 5xx, due jobs resolved
within 30 seconds and every invariant clean. Each virtual user waits `THINK_MS` (1.5 s, randomised
between half and one and a half times that) between requests, the way a player reads the screen, so the
run sends roughly 130 requests a second rather than an unrealistic back-to-back stream. The report adds
`routeP95Ms` and `routeSampleCounts` for each endpoint template. UUID path segments are normalized to `:id`
(e.g. `/api/planets/:id/buildings`) so requests for different players' planets are measured together rather
than appearing as many one-sample routes. Query strings remain part of the route key.

Sign-up allows 6 accounts a minute per address. For this local run only, `LOAD_SPREAD_CLIENT_IPS=YES`
gives each account its own `X-Forwarded-For` address in the 198.18.0.0/15 benchmark range, and the CI API
is started with `TRUSTED_PROXY_IPS=127.0.0.1` so it honours that header from the loopback peer. The script
refuses the option for any target other than `localhost` or `127.0.0.1`; against real staging, register
the accounts ahead of time or raise the limit there instead.

The queries that grew with the player count were reworked for this profile: one `empire_power_score()`
SQL function (migration 034) replaces three copies of the score query, the target list scores only the
nearest planets it returns, and the rankings aggregate each table once instead of running three
subqueries per empire. On a local database with 3,000 seeded empires the rankings query went from 68 ms
to 18 ms and the target list takes about 10 ms.
