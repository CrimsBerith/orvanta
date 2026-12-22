# ORVANTA Visual Overhaul — Master Plan

> Status: VO-001—VO-021 are implemented across stacked draft PRs #54, #76, #77, #78, #81, #82, #83, #85, #86, #87 and #88; the local SVG registry covers 68 assets. PR #88 verified code/test HEAD `d1a606869e27506718c42fb1fa34cdc8b695246d` passed push/PR CI 33/33, desktop/mobile E2E, 200-player load, backup/restore and restored-database smoke. Combined Node/browser V8 coverage is 87.28% across 111 JS files and CI enforces four passing source-area coverage floors (85/90/80/90%). SonarCloud still fails D Reliability Rating on New Code; issue triage, project-owner CI-based analysis setup, manual QA and release gates remain open.
> Target release: v1.0.0-rc.5 visual polish track  
> Base: `main` at `6c897d43110f4911dc6f2e2260abc20402baee3a`  
> Working branch: `visual-overhaul/phase-1-design-system`  
> Latest fully verified code/test HEAD: `d1a606869e27506718c42fb1fa34cdc8b695246d` (push and PR CI both passed 33/33; combined Node/browser LCOV and coverage floors passed)

> **Implementation note:** The existing-screen CSS styling pass VO-001—VO-008 is implemented. Browser E2E evidence now covers five overview viewport sizes, all 16 additional navigation panels at 360px, and separate desktop/mobile screenshots. This does **not** close the original asset-production scope, all-screen manual visual review, rendered accessibility checks, Lighthouse measurements, or release approval.

## 1. Vision

Evolve ORVANTA into a premium, readable, cinematic space-strategy experience without changing its game rules, server authority, economy, combat calculations, NPC behavior, API contracts, or persistence model.

Visual identity:
- Deep-space navy foundation.
- Restrained cyan/turquoise energy accents.
- Gold reserved for premium/economy emphasis.
- Clear neutral text hierarchy and accessible contrast.
- Precise, technical surfaces; avoid excessive glow, noisy gradients, and decorative clutter.
- Original visual assets with a consistent art direction.

The game remains a 2D-first browser/PWA strategy game. This initiative is not a native-app rewrite and does not introduce AI/LLM NPCs.

## 2. Current implementation baseline

The current client is served from:
- `public/index.html`
- `public/css/app.css`
- Screen modules in `public/js/` (including empire, galaxy-store, explore, fleet/combat, science, diplomacy, sectors, trade, community and NPC contracts).
- PWA icons and manifest in `public/icons/` and `public/manifest.webmanifest`.

The existing CSS already defines a dark navy/cyan/gold palette, panel/card primitives, responsive navigation, and 44px coarse-pointer control sizing. The overhaul should consolidate and extend these foundations rather than replace the frontend architecture.

## 3. Non-negotiable guardrails

1. No gameplay logic changes in visual-only commits.
2. No changes to server-authoritative calculations, API payloads, database schema, migrations, worker scheduling, or NPC decision logic.
3. No external AI/LLM integration.
4. Preserve English and Turkish localization; never hard-code user-facing copy into screen modules when translation keys are appropriate.
5. Keep existing routes, element IDs, data attributes, and event hooks stable unless a reviewed compatibility change is necessary.
6. Respect the current CSP; do not introduce inline scripts, `unsafe-eval`, or unreviewed third-party runtime dependencies.
7. Every visual change must work at desktop, tablet, and narrow mobile widths.
8. Use progressive enhancement and provide fallbacks for missing or slow-loading assets.

## 4. Design system deliverables

### 4.1 Tokens
Create a documented token layer for:
- Backgrounds: app, elevated surface, overlay, selected surface.
- Text: primary, secondary, muted, inverse, disabled.
- Semantic states: success, warning, danger, info.
- Accent: cyan, blue, gold.
- Borders, separators, focus rings, shadows, and restrained glow.
- Spacing scale, typography scale, radii, control heights, and motion durations.

All reusable components should consume tokens rather than introduce one-off hex values.

### 4.2 Components
Standardize:
- Primary, secondary, quiet, danger, and icon buttons.
- Inputs, selects, toggles, tabs, navigation items.
- Panels, cards, resource tiles, status chips, tooltips.
- Progress bars, timers, queue rows, empty states, loading states.
- Toasts, notices, confirmation dialogs, and responsive overlays.

Define default, hover, focus-visible, active, disabled, loading, success, and error states where relevant.

### 4.3 Typography and readability
- Use a compact, legible UI type scale with consistent weights and line heights.
- Keep numeric resource values tabular and easy to scan.
- Avoid tiny low-contrast metadata.
- Check Turkish glyph coverage and line wrapping.
- Do not communicate state by color alone; pair color with labels/icons.

## 5. Screen-by-screen work packages

### P0 — Core experience
- [ ] Overview: planetary hero, empire progression, resource hierarchy, task board, active queues, return report, NPC inbox.
- [ ] Global shell: header, account/language controls, navigation, responsive layout.
- [ ] Galaxy: star/system visual language, selection, zoom/pan behavior, routes and fleet markers.
- [ ] Sector control: ownership, influence, project progress, alliance overlays and legend.
- [ ] Fleet and combat: ship identity, fleet composition, travel states, battle summaries and readable reports.

### P1 — Progression and social systems
- [ ] Buildings: consistent building art, level/progress/cost hierarchy, locked/available/upgrading states.
- [ ] Research: technology tree visual hierarchy, prerequisites, active research and completion states.
- [ ] Exploration and missions: mission cards, destination markers, rewards, timers and result states.
- [ ] NPC and diplomacy: three distinct scripted NPC identities, faction colors/emblems, message and contract layouts.
- [ ] Mega structures: dedicated visual treatments for Galactic Gate, Orbital Shipyard and Research Array.

### P2 — Supporting screens
- [ ] Trade routes and market.
- [ ] Community, player profiles, alliance pages and rankings.
- [ ] Defenses, pirate nests, wreckage and chronicle.
- [ ] ORBIT Store and account/support states.
- [ ] Authentication, registration, empire creation and first-session guidance.

## 6. Asset production specification

Create a central asset manifest before bulk production. Each asset entry must include a stable ID, path, dimensions, format, intended screen, alt text, fallback, and license/source note.

Initial asset families:
- Ships: one distinct silhouette per ship class; consistent camera, lighting and background treatment.
- Planets: variants for each supported planet type; readable at small card sizes.
- Buildings: a coherent building icon/illustration family.
- NPC portraits: three original fictional portraits matching the existing scripted factions.
- Mega structures: three signature illustrations.
- Research and resource icons: one consistent icon grammar.
- Galaxy map: stars, system markers, sector ownership, route lines and map legend.
- UI icons: one coherent family; do not mix emoji, unrelated icon sets and bespoke glyphs.

Technical rules:
- Prefer SVG for simple interface icons; use WebP/AVIF for raster art where browser support and build tooling permit.
- Supply appropriate responsive sizes; avoid shipping oversized source art to small cards.
- Lazy-load below-the-fold artwork and reserve dimensions to prevent layout shift.
- Strip unnecessary metadata from raster exports.
- Add descriptive alt text for meaningful art; mark purely decorative art as decorative.
- Provide CSS/vector fallbacks for critical UI states.

## 7. Motion and interaction

Motion should explain state, not decorate every surface:
- Short, reduced-motion-aware transitions for navigation and panel changes.
- Clear progress animation for construction, research and fleet travel.
- Subtle selection feedback on map objects.
- No perpetual high-intensity pulsing or flashing.
- Respect `prefers-reduced-motion`.
- Keep animations transform/opacity-based where possible and avoid expensive layout/repaint loops.

## 8. Responsive and accessibility acceptance

Test at minimum:
- 1440×1000 desktop.
- 1024×768 tablet landscape.
- 768×1024 tablet portrait.
- 390×844 mobile.
- 360×800 narrow mobile.

Acceptance:
- No horizontal overflow.
- No clipped primary actions or dialogs.
- Touch targets at least 44×44 CSS px where practical.
- Visible keyboard focus and logical tab order.
- WCAG AA contrast for normal text and controls.
- Text zoom/reflow remains usable.
- Color is never the sole status indicator.
- English and Turkish strings fit without overlap or truncation of essential information.

**Automated evidence now available:** Latest PR CI reports browser E2E PASS (40/40 steps). Overview overflow is checked at all five viewport sizes; each of the 16 other navigation panels is checked at 360px. Desktop and mobile screenshots are retained as CI artifacts. These automated checks do not replace the manual acceptance items above.

## 9. Performance budgets

Proposed budgets to validate against the current baseline:
- No new heavy frontend framework or runtime dependency.
- Keep initial critical UI assets lean; defer nonessential artwork.
- Avoid layout shift by setting image dimensions/aspect ratios.
- Prefer optimized vector icons over multiple raster icon files.
- No long-running animation loops when a screen is hidden.
- Record before/after Lighthouse or equivalent browser measurements for performance, accessibility, best practices and SEO.
- Do not trade interaction responsiveness for visual effects.

**Latest staging/load evidence:** At 200 virtual users over 60 seconds, the latest verified CI report recorded 8,029 requests, zero reported errors, zero invariant failures, 22.6 ms p95, 398.6 ms p99, and 790.5 ms maximum latency. This is staging load evidence, not a Lighthouse measurement or production performance SLA.

## 10. Execution sequence and review gates

1. **Audit:** capture current screenshots and inventory every screen, component, icon and image.
2. **Foundation:** implement tokens, typography, focus states, component variants and reduced-motion support.
3. **Core shell:** polish header, navigation, overview and responsive layout.
4. **Signature visuals:** galaxy/sector map, ships/fleet/combat, planets/buildings.
5. **Progression/social:** research, NPC, diplomacy, trade and remaining screens.
6. **Asset pass:** replace inconsistent placeholders and establish manifest/fallbacks.
7. **QA:** screenshot comparison, keyboard/touch review, localization, accessibility and performance.
8. **Release candidate:** run the full existing verification and browser E2E suite; inspect screenshots at all target viewports.

Each work package should be a small PR with:
- Before/after screenshots.
- Explicit list of files changed.
- Confirmation that no game rules/API/database behavior changed.
- Desktop and mobile test evidence.
- Existing test/CI results.

## 11. Definition of done

The visual overhaul is complete only when:
- Every player-facing screen follows the same design system.
- Core screens use original, coherent visual assets rather than mixed placeholder glyphs.
- All interaction states are designed and implemented.
- English and Turkish layouts are verified.
- Desktop and mobile screenshots pass the acceptance matrix.
- Accessibility and performance checks show no regressions.
- Existing gameplay tests, simulations, API/worker checks and browser smoke tests remain green.
- The final PR is reviewed and merged separately; deployment is a separate release decision.

## 12. First implementation ticket

**VO-001 — Visual audit and token foundation**

Scope:
- Capture baseline screenshots for all existing screens at desktop and mobile sizes.
- Inventory CSS colors, spacing, radii, typography, shadows, icons and ad-hoc inline styles.
- Define semantic CSS custom properties in `public/css/app.css`.
- Introduce consistent focus-visible and reduced-motion rules.
- Do not redesign individual gameplay screens in this ticket.

Exit criteria:
- Token table documented.
- No visual regression in existing navigation and core flows.
- No horizontal overflow at the target viewports.
- Existing verification and browser smoke tests pass.
- Before/after screenshots attached to the PR.

### VO-013 — Fleet ship illustration pass

- [x] Add six separate original 512×512 spacecraft SVG illustrations for Spark, Falcon, Lance, Bastion, Wayfarer and Seed Ark.
- [x] Replace the generic ship glyph in inventory and production cards with the matching local illustration.
- [x] Preserve a local SVG-sprite fallback when an illustration fails to load.
- [x] Add responsive art-frame treatments, restrained hover feedback and reduced-motion support.
- [x] Register all six assets with 8 KiB budgets and add automated integrity/rendering tests.
- [x] Inspect desktop/mobile Fleet screenshots and pass full push/PR CI runs #843 and #844 (including 200-player load and backup/restore parity).

### VO-014 — Building illustration pass

- [x] Add nine original 512×512 SVG illustrations for Deep Bore, Nanite Hive, Star Siphon, Energy Core, Codex, Slipway, Memory Core, Storage Sphere and Orbital Ring.
- [x] Replace generic building glyphs in upgrade cards with structure-specific local artwork.
- [x] Preserve the existing building-symbol sprite as a safe image-load fallback.
- [x] Add per-building Obsidian Aurora accent framing, responsive sizing and reduced-motion behavior.
- [x] Register all nine assets with decorative semantics, provenance, fallback references and 8 KiB budgets.
- [x] Add automated integrity, manifest-coverage, renderer-wiring and fallback checks.
- [x] Inspect desktop/mobile Building screenshots and pass full push/PR CI runs #50690147855 and #50690152513 (31/31 steps each).

### VO-015 — Research technology illustrations

- [x] Add seven original 512×512 SVG illustrations for Alloy Science, Plasma Containment, Quantum Mind, Drydock Doctrine, Star Atlas, Far Listening and Overseer AI.
- [x] Replace the repeated generic research glyph in each technology card with its matching local artwork.
- [x] Preserve the shared research symbol as a fallback if a technology illustration fails to load.
- [x] Add responsive art framing, restrained hover feedback, technology-specific accent hues and reduced-motion support.
- [x] Register all seven assets with decorative semantics, provenance, fallback references and 8 KiB budgets.
- [x] Add automated SVG structure, unique ID/label, local reference, manifest coverage, renderer and fallback checks.
- [x] Inspect desktop/mobile Research screenshots and pass full push/PR CI runs #50798550630 and #50798557952 (31/31 steps each).

### VO-016 — Nearby galaxy star map

- [x] Render the existing nearby-system response as a coordinate-based SVG star map using each system's real X/Y coordinates.
- [x] Show the selected planet's system, player empires, scripted NPCs and unoccupied systems with distinct markers and a bilingual legend.
- [x] Include coordinate ranges, an accessible SVG title/description and responsive desktop/mobile presentation.
- [x] Preserve the existing occupied-system cards, planet chips, player directory, NPC actions, market offers and feed below the map.
- [x] Reuse the existing galaxy API response; add no API calls, runtime dependencies, backend logic or persistent data.
- [x] Add automated checks for coordinate wiring, localized labels and map styles.
- [x] Verify desktop/mobile map-focused screenshots and pass push/PR CI runs #50813770984 and #50813778121 (31/31 steps each); inspect `desktop-galaxy-map.png` and `mobile-galaxy-map.png` from evidence artifact `orvanta-ci-evidence-916`.

### VO-017 — Haven Reach sector control atlas

- [x] Render all nine fixed Haven Reach sector keys in their correct 3×3 north/west/core/east/south positions from the existing sector overview response.
- [x] Distinguish sectors controlled by the player's alliance, held by another alliance and unclaimed using live control fields.
- [x] Show the controller tag, system and colony counts, and leading influence score when available.
- [x] Preserve existing sector cards, operation selectors, launch actions, megaproject funding and seasonal rankings below the atlas.
- [x] Add bilingual labels, responsive mobile 3×3 styling, restrained hover feedback and reduced-motion support.
- [x] Add automated tests for the nine fixed keys, live control-state mapping, translation coverage and desktop/mobile E2E screenshot checks.
- [x] Inspect desktop/mobile Sector Atlas screenshots and pass push/PR CI runs #50815593771 and #50815690009 (31/31 steps each); inspect `desktop-sector-atlas.png` and `mobile-sector-atlas.png` from evidence artifact `orvanta-ci-evidence-938`.

### VO-018 — Scripted NPC faction identity

- [x] Add three original 512×512 SVG faction emblems for Asterion Compact, Helion Exchange and Veyra Survey Union.
- [x] Integrate the matching emblem into each scripted NPC directory card without changing names, taglines, roles, relations or actions.
- [x] Preserve a local SVG sprite fallback for failed image loads.
- [x] Use separate industrial, trade and exploration visual accents with responsive sizing, restrained hover feedback and reduced-motion support.
- [x] Register all three emblems in the local asset manifest with 8 KiB budgets, decorative semantics, provenance and fallback references.
- [x] Add automated SVG structure, unique ID/label, manifest, renderer/fallback and desktop/mobile browser screenshot checks.
- [x] Inspect desktop/mobile NPC faction screenshots and pass full push/PR CI runs #50816914469 and #50816923642 (31/31 steps each); verify all three faction images load.

### VO-019 — Interactive galaxy map navigation

- [x] Make only populated star-map points with an existing detail card interactive; unoccupied points remain decorative.
- [x] Add accessible button semantics, descriptive EN/TR labels, keyboard Enter/Space support and pointer interaction; coarse-pointer devices use spaced 50px+ hit areas without overlap, while dense marker clusters remain accessible in the system list.
- [x] Navigate to the matching system card using its exact X/Y coordinate pair; do not change the current planet or trigger travel.
- [x] Briefly highlight the destination card, respecting the user's reduced-motion preference.
- [x] Preserve the existing coordinate map, player/NPC/empty markers, system cards and galaxy actions.
- [x] Extend unit/source tests and desktop/mobile browser E2E to click a populated map point and verify its matching card enters the viewport.
- [x] Verify desktop/mobile map navigation and pass push/PR CI runs #50827253785 and #50827261205 (31/31 steps each); inspect `desktop-galaxy-map.png` and `mobile-galaxy-map.png` from evidence artifact `orvanta-ci-evidence-1017`, including 46px+ touch hit-box measurements and non-overlap assertions.

### VO-020 — Sector atlas navigation

- [x] Add a clear, native button to each available Haven Reach atlas cell, keyed to its fixed sector key.
- [x] Keep each button at least 44×44 CSS pixels on desktop and mobile.
- [x] Navigate to the matching detailed sector card using the exact sector key; do not launch operations or change sector control.
- [x] Briefly highlight the destination card and respect reduced-motion preferences.
- [x] Add accessible English/Turkish labels and native keyboard activation.
- [x] Extend source tests and desktop/mobile E2E to verify all nine buttons, target dimensions and matching-card navigation.
- [x] Verify desktop/mobile sector-atlas navigation and pass push/PR CI runs #50831015510 and #50831024599 (31/31 steps each); inspect `desktop-sector-atlas.png` and `mobile-sector-atlas.png` from evidence artifact `orvanta-ci-evidence-1058`.

### VO-021 — NPC trade-market visual identity

- [x] Give the four NPC markets distinct faction identity using their existing faction handles: Helion teal, Asterion gold, Veyra lavender and Free Port silver-blue.
- [x] Show existing \`produces\` and \`demands\` as market focus plus per-good SUPPLY / DEMAND / NEUTRAL badges; preserve KE prices, per-unit labels, home distance and lock state.
- [x] Build the market route map from API offsets with orbit guides, four spokes and a dimmed Free Port; retain EN/TR and responsive cards.
- [x] Add runtime renderer, escaping, coordinate, lock-state, contrast, touch-target and path-traversal tests.
- [x] Add Node V8 + Chromium precise coverage, preserving browser snapshots across page reload and merging them into \`artifacts/coverage/lcov.info\`.
- [x] Enforce coverage regression floors: overall ≥85%, \`public/js/\` ≥90%, \`src/\` ≥80%, \`scripts/\` ≥90%; all pass on the latest verified HEAD.
- [x] Limit browser V8 URL mapping to loopback \`public/js/\` files and constrain LCOV writes to the repository root.
- [x] Full verification on HEAD \`d1a606869e27506718c42fb1fa34cdc8b695246d\`: push [#51084220819](https://github.com/CrimsBerith/orvanta/actions/runs/51084220819) and PR [#51084243270](https://github.com/CrimsBerith/orvanta/actions/runs/51084243270) both passed 33/33.
- [x] Evidence [\`orvanta-ci-evidence-1186\`](https://github.com/CrimsBerith/orvanta/actions/runs/51084243270/artifacts/17557878990): 52 browser E2E steps, 44 panel screenshots, 16 browser scripts and combined LCOV report.
- [x] Aggregate V8 coverage: 111 files, 16,455 executable lines, 14,362 hit (87.28%); client 93.10%, server 83.23%, scripts 93.89%.
- [x] 200-player load: 8,087 requests / 60 sec, 134.78 req/s, 0 server errors, p95 12.4ms, no DB invariant failures; backup/restore parity 37 migrations, 209 users, 221 empires and 222 planets.
- [ ] Triage SonarCloud D Reliability Rating on New Code (required A; annotation details need access). Enable CI-based scan and LCOV import only after the project owner disables Automatic Analysis and configures \`SONAR_TOKEN\`, \`SONAR_ORGANIZATION\` and \`SONAR_CI_ENABLED=true\`.
- [ ] Complete manual all-screen QA, repository-wide rendered contrast, extended keyboard/touch review, Lighthouse and final release sign-off.
### VO-012 — PWA shell and asset registry

- [x] Align browser theme-color, PWA theme_color and launch background_color with the effective `--surface-base` token.
- [x] Register all 37 shared SVG symbols and six planet illustrations in `public/icons/asset-manifest.json`.
- [x] Define local-only paths, decorative accessibility behavior, fallbacks, provenance and per-file byte budgets.
- [x] Add automated checks for registry completeness, unique IDs, local paths, SVG symbol references and size budgets.
- [ ] Confirm the follow-up branch through the complete GitHub Actions suite before integration.

### VO-009 — Original art and interaction feedback

- [x] Six original scalable planet illustrations: Terran, Volcanic, Oceanic, Glacial, Arid and Exotic.
- [x] Shared SVG symbol sprite: 17 primary navigation icons, five resource icons, nine building icons and six ship icons.
- [x] Live planet-type artwork preview during empire creation; active planet artwork follows the selected planet.
- [x] Contextual artwork integrated into resource, building, research, ship inventory, ship construction and colony cards.
- [x] Existing `aria-busy` behavior now has consistent visual progress feedback; retry/error blocks receive matching styling.
- [x] Automated Node tests guard sprite symbols, planet assets and rendering hooks.
- [ ] Run the full CI suite against the updated head and verify rendered screenshots, keyboard navigation, touch behavior, contrast and Lighthouse.

## 13. Current release status

- [x] VO-001—VO-008 presentation-only CSS implementation is committed to PR #54.
- [x] Footer text contrast issue found during static review was corrected.
- [x] Latest push and PR staging CI passed (runs #325 and #326).
- [x] Browser E2E and automated responsive matrix passed.
- [x] CI generates combined Node/browser LCOV and enforces overall/client/server/scripts coverage floors; current aggregate V8 coverage is 87.28%.
- [ ] Resolve SonarCloud D Reliability Rating on New Code (required A) after identifying the exact issue; CI-based analysis remains opt-in until the project owner disables Automatic Analysis and configures SONAR_TOKEN/SONAR_ORGANIZATION/SONAR_CI_ENABLED.
- [ ] Complete full manual all-screen screenshot review, rendered contrast, keyboard/touch and Lighthouse checks.
- [x] Produce six original planet illustrations and one reusable SVG icon sprite; add automated asset-integrity tests.
- [x] Publish a versioned asset manifest covering all registered SVG artwork and align the installed PWA/browser shell with the Obsidian Aurora base surface.
- [ ] Verify browser rendering and network loading at desktop/mobile sizes; capture before/after screenshots and complete manual keyboard/touch/contrast review.
- [ ] Final review and merge; production deployment remains a separate decision.
