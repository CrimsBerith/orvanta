# ORVANTA Visual Overhaul — Verification & QA Audit

**Audit date:** 2026-12-15  
**Branch:** `visual-overhaul/phase-1-design-system`  
**Pull request:** [#54](https://github.com/CrimsBerith/orvanta/pull/54)  
**Latest verified code/test HEAD:** `5513c0e48ff0517ac39ba844208c9fc37645e536`  
**CSS implementation:** `e723c5caa84d57343f004e84121ba3cd6888c2c5`  
**Footer contrast fix:** `b5a65f63f1bb9638b6b637e92333167992c24420`  
**Base:** `main` at `6c897d43110f4911dc6f2e2260abc20402baee3a`  
**Audit scope:** Historical VO-001—VO-008 baseline, not a complete description of the later VO-009 follow-up. Current SVG artwork and interaction changes are documented in [`VISUAL_ASSET_AND_INTERACTION_AUDIT.md`](./VISUAL_ASSET_AND_INTERACTION_AUDIT.md).

## Executive result

The CSS presentation pass VO-001 through VO-008 is implemented on the feature branch. The latest code/test HEAD passed both GitHub Actions workflows: push run [#325](https://github.com/CrimsBerith/orvanta/actions/runs/49635506796) and pull-request run [#326](https://github.com/CrimsBerith/orvanta/actions/runs/49635520512). Each `verify-postgres-staging` job completed all 31 reported steps successfully.

The latest browser E2E evidence reports **PASS, 40/40 steps, no browser errors**. It checks the Overview at five target viewport sizes and all 16 other navigation panels at 360px for horizontal overflow. Separate desktop and mobile screenshots were generated and visually inspected as representative samples. This is not a full manual screen-by-screen review.

The current PR diff contains seven files:
- `public/css/app.css` — presentation styling and the footer contrast correction.
- `scripts/browser-e2e.mjs` — test-only viewport and screenshot coverage.
- `.github/workflows/ci.yml` — desktop screenshot artifact path.
- `tests/code-quality-guards.test.js` — guard assertion updated for the shared screenshot saver.
- Three visual-overhaul documentation files.

No production `public/js/` modules, HTML, server, API, database, worker, or gameplay files were changed in the VO-001—VO-008 CSS-only pass described by this historical audit. VO-009 subsequently updated `public/index.html`, `public/js/app.js` and `public/js/empire.js` to render local artwork; it did not change gameplay rules or server contracts. The JavaScript-related changes are confined to browser test tooling and its code-quality guard.

## Implemented visual work packages

| Package | Scope |
|---|---|
| VO-001 | Semantic visual tokens, focus-visible states, reduced-motion behavior, responsive foundation |
| VO-002 | Overview command deck, planet hero, resource cards, empire progress and task/status panels |
| VO-003 | Galaxy atlas, sector control, operations, signals, mega-projects and rankings |
| VO-004 | Fleet hangar, combat command and planetary defense |
| VO-005 | Buildings and research |
| VO-006 | Exploration, discovery chains and artifacts |
| VO-007 | Scripted NPC contracts, reputation, pirate nests, raids and diplomacy |
| VO-008 | Trade routes, markets, convoys, wreckage salvage, community, player exchange and simulated ORBIT commerce |

These screen work packages are presentation-only CSS changes. Existing HTML structure, routes, element IDs, production JavaScript hooks and server behavior were preserved.

## Static consistency and contrast checks

| Check | Result |
|---|---|
| CSS braces | PASS — 471 opening and 471 closing braces in the audited implementation |
| CSS ID selectors grounded in HTML/client JS | PASS — 106 unique ID selectors, no missing targets |
| CSS custom-property references | PASS — no unresolved `var(--...)` references |
| Reduced-motion rule present | PASS |
| Visible keyboard focus rule present | PASS |
| Responsive media queries present | PASS — 820px, 560px, 480px and coarse-pointer rules |
| Footer text contrast | IMPROVED — `#829db8` against `#050b14` calculates to 7.01:1 |
| Additional direct-color sweep | No foreground hex color below 4.5:1 against the sampled dark surfaces |

The footer color changed from `#607b96` (4.48:1 against `#050b14`) to `#829db8` (7.01:1 against `#050b14`). Calculated ratios against two other sampled dark surfaces are 5.19:1 on `#10294a` and 5.56:1 on `#10243d`.

These are static color-pair calculations. They do not replace rendered WCAG contrast testing of every text, overlay, gradient, state, and control combination.

## Browser and responsive verification

Latest PR run: [#326](https://github.com/CrimsBerith/orvanta/actions/runs/49635520512)

- Browser E2E result: **PASS — 40 steps, 0 errors**.
- Overview viewport checks: 1440×1000, 1024×768, 768×1024, 390×844 and 360×800.
- At 360×800, all 16 other navigation panels were opened and checked for horizontal overflow.
- Desktop and mobile screenshots were generated after dismissing transient toast notifications.
- Representative desktop and mobile screenshots were visually inspected; the overview layout is legible, the mobile navigation is horizontally scrollable, and the captured mobile page has no horizontal overflow.

The automated suite verifies navigation, onboarding, and viewport overflow. It does not establish that every individual screen has received a full manual visual review at every viewport, nor does it replace keyboard-only, touch-device, or rendered accessibility testing.

## CI and staging verification

Verified code/test HEAD: `5513c0e48ff0517ac39ba844208c9fc37645e536`

| Event | Workflow run | Result |
|---|---:|---|
| push | [#325](https://github.com/CrimsBerith/orvanta/actions/runs/49635506796) | PASS |
| pull_request | [#326](https://github.com/CrimsBerith/orvanta/actions/runs/49635520512) | PASS |

Both runs completed the `verify-postgres-staging` job with all 31 reported steps successful, including:
- Static checks, unit suite, balance simulation gate, PostgreSQL migrations and regression tests.
- API and separate game-worker startup/readiness.
- Two-account staging smoke journey.
- Read-load and mixed read/write load with invariants.
- Desktop and mobile browser onboarding journey.
- 200-player load with invariants.
- PostgreSQL backup, restore, data-parity and restored-database smoke checks.
- Immutable application image build and verification-evidence upload.

### Load evidence from the latest PR artifact

| Scenario | Requests | Error count | p95 | p99 | Invariant failures |
|---|---:|---:|---:|---:|---:|
| Read baseline, 5 VU / 15s | 6,897 | 0 | 33.4 ms | 41.1 ms | — |
| Mixed, 5 VU / 20s | 10,994 | 0 | 30.8 ms | 37.9 ms | 0 |
| Mixed, 200 VU / 60s | 8,029 | 0 | 22.6 ms | 398.6 ms | 0 |

For the 200-VU scenario, maximum observed request latency was 790.5 ms, worst due-job lag was 5.4 seconds, and drain time was 21.1 seconds. The load harness classifies expected 409/429 admission responses separately from errors; the reported error and server-error counts were zero.

### Backup and restore

The latest backup/restore drill passed:
- 37 migrations represented in the restored database.
- 209 users, 221 empires and 222 planets in the reported verification snapshot.
- Row-count parity checks passed for the checked tables, including wallets and wallet ledger.
- The restored-database smoke journey passed.

These are isolated staging/test-environment results, not production traffic or production recovery evidence.

## SonarQube Cloud

The latest SonarQube Cloud check completed successfully with **Quality Gate passed** and **0 Security Hotspots**. It still reports **3 new issues**. The quality gate passing does not mean those issues are absent.

The GitHub check reports three annotations, but their payload and exact source lines were not retrievable through the connected GitHub interface during this audit. Their descriptions, severity and affected lines therefore remain unverified. They must be inspected and triaged before the PR is considered release-ready.

Sonar reports 0.0% coverage on new code. This CSS/test-tooling/docs change does not add application logic coverage, so this number is not presented as a coverage improvement or application test-coverage claim.

Issue list: [SonarCloud new issues](https://sonarcloud.io/project/issues?id=CrimsBerith_orvanta&pullRequest=54&issueStatuses=OPEN,CONFIRMED&sinceLeakPeriod=true)

## Remaining release gates

The following are **not claimed complete**:
1. Inspect and triage the three SonarQube Cloud issues using their exact rule, file and line details.
2. Full manual screenshot comparison for all player-facing screens and the five target viewport sizes.
3. Rendered WCAG AA contrast checks for real text/background pairs, overlays, gradients, controls and states.
4. Lighthouse or equivalent measurements for performance, accessibility, best practices and SEO.
5. Full keyboard-only navigation, focus order, text zoom/reflow, and real-device touch-target review.
6. Final review/approval and merge of PR #54.
7. Production deployment and post-deployment verification.

The browser CI screenshots provide representative visual evidence, while the broader manual release QA remains open.

## Guardrail confirmation

- No game rules, economy, combat calculations, API contracts, persistence, database migrations, worker scheduling or NPC behavior were intentionally changed.
- The three starter NPC factions remain scripted; no AI/LLM NPC integration was added.
- No merge to `main` or production deployment was performed.

## Next action

Inspect and triage the three SonarQube Cloud findings, then complete the remaining rendered accessibility, keyboard/touch, all-screen visual and Lighthouse checks. PR review, merge and production deployment remain separate release decisions.
