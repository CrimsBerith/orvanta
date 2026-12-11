# ORVANTA v1.0 — Threat Model (Initial)

## Assets to protect

- Player credentials and session tokens.
- Resource balances, ship inventory, queues and mission outcomes.
- ORBITS wallet and purchase/entitlement ledger.
- Player messages, profiles, blocks and reports.
- Alliance treasuries, sector influence and megastructure contributions.
- Admin operations and moderation actions.

## Trust boundaries

1. Browser client is untrusted; all costs, requirements, combat, timers and awards are server-derived.
2. API process authenticates sessions and authorizes each player-owned resource.
3. Worker process resolves time-based jobs and must be single-cycle serialized.
4. PostgreSQL is the source of truth; direct access is restricted to application roles and migration operator.
5. Reverse proxy is trusted only when explicitly configured; arbitrary forwarded headers are not trusted.
6. Payment provider is not connected; no live payment claim or crediting flow is enabled.

## Main threats and controls

| Threat | Required control |
|---|---|
| Client forges resources or results | Server-authoritative validation and DB transactions |
| Replay/double spend | Idempotency keys, unique constraints, ledger rows and row locks |
| Duplicate worker cycles | Transaction advisory lock plus idempotent job resolution |
| CSRF | SameSite cookie, exact Origin check on mutations, HTTPS |
| XSS | Escaped dynamic HTML, CSP nonce for inline app script, no unsafe-eval |
| Password hash denial of service | Bound scrypt parameters before verification |
| Account enumeration/brute force | Generic credential error and rate limit; add shared edge rate limit |
| Alliance/trade collusion | Escrow, membership revalidation, audit trail and abuse analytics |
| Payment forgery | Payment disabled until signed webhooks and provider reconciliation exist |
| DB compromise | Least privilege, private network, encrypted backups and rotation |
| Worker outage | Heartbeat and readiness probe; alert on stale completion |
| Content/report abuse | Blocking exists; moderation queue and response SLA required before public launch |

## Known residual risks

- Rate limiting is process-local and not sufficient for horizontally scaled public traffic.
- Current UI allows inline styles under CSP; inline script is nonce-protected.
- Real payment provider, signed webhooks, chargeback processing and fraud review are not implemented.
- Live DB transaction/concurrency/E2E security tests remain a staging requirement.
