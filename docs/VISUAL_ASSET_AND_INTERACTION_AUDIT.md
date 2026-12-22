# ORVANTA — Visual Assets & Interaction Audit

**Work package:** VO-009 — original vector art and contextual interaction visuals
**Working branch:** `visual-overhaul/phase-1-design-system`
**Pull request:** [#54](https://github.com/CrimsBerith/orvanta/pull/54)

## Implemented

- Added one local SVG symbol sprite at `public/icons/orvanta-sprite.svg` containing 17 navigation, 5 resource, 9 building and 6 ship symbols.
- Added six original scalable planet illustrations under `public/icons/planet-*.svg` for Terran, Volcanic, Oceanic, Glacial, Arid and Exotic worlds.
- Replaced all 17 primary navigation glyph placeholders with the shared SVG icon system.
- Added a live planet selection preview to empire creation; the Overview planet art updates to match the selected planet.
- Added contextual SVG icons to resource, building, research, ship inventory and ship production cards, plus planet thumbnails to colony cards.
- Styled existing asynchronous button busy states and retry/error panels without changing their request handlers.
- Added `tests/visual-assets.test.js` to guard symbol availability, planet files and key client rendering hooks.

## Compatibility guardrails

- No game balance, economy, combat, fleet calculations, colony rules, NPC decision logic, server APIs, persistence, database migrations or worker scheduling were changed as part of VO-009.
- The work uses local SVG files and existing browser APIs; no runtime dependency or third-party asset host was introduced.
- Existing route names, navigation `data-tab` keys, element IDs used by gameplay code and button handlers were preserved.
- Artwork is decorative and marked as hidden from assistive technology where the surrounding text already supplies the information.

## Verification status

- Automated asset checks are included in the Node test suite; their result must be confirmed by the GitHub Actions run for the latest branch head.
- The previous PR #54 audit recorded passing staging/E2E runs for an earlier head. Those results are not proof that this VO-009 follow-up has passed CI.
- Browser-rendered screenshot review, image network-load checks, all-screen desktop/mobile visual review, keyboard-only testing, real-device touch checks, rendered WCAG contrast checks and Lighthouse remain open.
- The three new SonarQube Cloud findings documented in the PR #54 audit still require exact issue triage.


## VO-012 — PWA shell and asset registry follow-up

The stacked follow-up branch `chatgpt/orvanta-pwa-visual-consistency` adds:

- A versioned local asset registry at `public/icons/asset-manifest.json` for 37 shared SVG symbols and six planet illustrations.
- Stable IDs, category, local path, dimensions, decorative accessibility semantics, fallback guidance and provenance for each entry.
- A 12 KiB budget for the shared symbol sprite and an 8 KiB budget for each 512×512 planet illustration.
- Automated checks for complete symbol/planet coverage, unique IDs, local-only asset paths, referenced SVG symbols and byte budgets.
- Browser `theme-color`, PWA `theme_color` and `background_color` aligned with the effective Obsidian Aurora `--surface-base` value (`#070b12`).

The new checks are committed on the follow-up branch; they are **not yet claimed CI-passed**. Browser-rendered Lighthouse, all-screen manual review, real-device touch review, manual keyboard review, rendered contrast review, and final human sign-off remain open.

## VO-013 — Fleet spacecraft illustrations

The stacked branch `chatgpt/orvanta-fleet-illustration-pass` adds six original, separately stored 512×512 SVG spacecraft illustrations:

- Spark — compact scout craft.
- Falcon — wide-wing interceptor.
- Lance — long-range strike craft.
- Bastion — armored heavy ship.
- Wayfarer — twin-pod cargo hauler.
- Seed Ark — ring-framed colony vessel.

The Fleet inventory and ship-production cards now use their matching illustrations. The shared sprite symbol remains as a local fallback if an artwork file fails to load. Responsive art frames use the Obsidian Aurora palette, restrained hover elevation and reduced-motion handling. Each illustration is registered with an 8 KiB file budget, decorative semantics and a fallback reference.

This work changes presentation and asset loading only. Ship statistics, prices, production times, combat behavior, API payloads and server-side calculations are unchanged. Full push and PR CI runs #843 and #844 passed, including desktop/mobile browser onboarding, 200-player load invariants, PostgreSQL backup/restore and restored-database smoke. The desktop and mobile Fleet screenshots from CI evidence were inspected; all six ship illustrations load in their expected cards. Manual all-screen QA, rendered contrast, keyboard/touch review, Lighthouse and final sign-off remain open.

## VO-014 — Original building illustrations

The stacked branch `chatgpt/orvanta-building-art-pass` adds nine original 512×512 local SVG illustrations for Deep Bore, Nanite Hive, Star Siphon, Energy Core, Codex, Slipway, Memory Core, Storage Sphere and Orbital Ring.

- Each building has a distinct structural silhouette and a restrained accent hue within the Obsidian Aurora palette.
- The building upgrade cards use the matching art instead of the generic sprite glyph.
- The shared building icon symbol is retained as a fallback if the local SVG fails to load.
- Art frames use responsive sizing, restrained hover feedback and reduced-motion handling.
- The manifest registers each illustration with an 8 KiB size budget, decorative semantics, provenance, display name and sprite fallback.
- Automated tests validate all nine files, unique SVG IDs and labels, local SVG references, manifest coverage and renderer/fallback wiring.

No building costs, levels, output rates, queue rules, upgrade times, API payloads or server-side game calculations are changed. Push and PR CI runs #50690147855 and #50690152513 both passed all 31 steps on head `536c0d64bf2f35fe20c259acf63d29d33adbf51a`. The evidence artifact `orvanta-ci-evidence-866` contains desktop and mobile Building panel screenshots; both were inspected and show all nine building illustrations correctly loaded with responsive cards. Static SVG integrity checks, migrations, PostgreSQL regression, API/worker smoke, load invariants, desktop/mobile browser E2E, 200-player load and backup/restore parity all passed. Manual all-screen QA, rendered contrast, keyboard/touch review, Lighthouse and final sign-off remain open.


## VO-015 — Original research technology illustrations

The stacked branch `chatgpt/orvanta-research-art-pass` adds seven original 512×512 local SVG illustrations for Alloy Science, Plasma Containment, Quantum Mind, Drydock Doctrine, Star Atlas, Far Listening and Overseer AI.

- Each technology now has an individual conceptual visual: alloy lattice, plasma torus, neural crystal, ship blueprint, navigation sphere, radio observatory and intelligence processor.
- Repeated generic research glyphs are replaced in the corresponding research cards.
- The shared research sprite icon remains as a local image-load fallback.
- Responsive art frames use restrained accent hues, subtle hover feedback and reduced-motion handling.
- The asset registry records all seven illustrations with local paths, decorative semantics, provenance, display names, fallback references and 8 KiB budgets.
- Automated tests cover file structure, unique SVG IDs and labels, local references, manifest completeness, renderer wiring and fallback behavior.

No technology costs, unlock conditions, research times, level effects, bonus calculations, API payloads or server-side game logic are changed. Push run #50798550630 and PR run #50798557952 both passed all 31 steps on the final research-art head; desktop/mobile Research screenshots in `orvanta-ci-evidence-894` were inspected. All seven technology illustrations load in the expected cards and the mobile layout remains a readable single column. Manual all-screen QA, rendered contrast, keyboard/touch review, Lighthouse and final sign-off remain open.


## VO-016 — Coordinate-based nearby galaxy map

The stacked branch `chatgpt/orvanta-galaxy-map-pass` adds a 2D star map above the existing occupied-system cards in the Galaxy panel.

- Positions are calculated from the real `x` and `y` fields already returned by `/api/galaxy/nearby`; no coordinates or connections are invented.
- The selected planet's system, player empires, scripted NPCs and unoccupied systems use distinct markers.
- The selected system receives a coordinate-aligned reticle; axis ranges and a bilingual legend explain the display.
- A single inline SVG holds the plotted systems and a restrained background grid/nebula; no map SDK, external image host or runtime package is added.
- Existing occupied-system and planet cards, player directory, NPC interactions, NPC market and feed remain in place below the map.
- Automated checks cover map render wiring, coordinate use, marker states, responsive styles and English/Turkish labels.

This pass uses the existing nearby-galaxy read response only. It does not change system generation, coordinates, sector rules, travel, combat, NPC behavior, persistence or any server-side calculations. Push run #50813770984 and PR run #50813778121 both passed all 31 workflow steps on head `2d13550f91cfb6734fcb5357581dca4fad731f48`. The CI artifact `orvanta-ci-evidence-916` includes map-focused `desktop-galaxy-map.png` and `mobile-galaxy-map.png` captures; both were inspected. The desktop view shows the 625-system coordinate grid, selected-system reticle and distinct player/NPC/empty markers. The mobile view shows the complete map within the viewport width with a wrapped legend and no horizontal overflow. The extra E2E assertions verify that at least one coordinate point renders and that the map width remains usable.


## VO-017 — Haven Reach sector control atlas

The stacked branch `chatgpt/orvanta-sector-atlas-pass` adds a 3×3 strategic control atlas above the existing sector cards.

- The layout maps the nine fixed sector keys `haven-nw`, `haven-n`, `haven-ne`, `haven-w`, `haven-core`, `haven-e`, `haven-sw`, `haven-s` and `haven-se` to their corresponding grid positions.
- Cell state is derived from the current server fields: `isControlledByMyAlliance` and `controller_tag`. The map separates our alliance, another alliance and unclaimed sectors.
- Each cell shows its controller tag, system/colony counts and the leading influence record when one exists.
- English/Turkish translations, responsive 3×3 mobile sizing, restrained hover elevation and reduced-motion behavior are included.
- Existing sector cards, operation selectors and launch actions, megastructure funding and seasonal rankings remain intact below the atlas.
- Automated tests verify all nine sector keys, live controller-state mapping, locale coverage and CSS. Browser E2E checks all nine cells and captures scrolled desktop/mobile atlas screenshots.

The atlas reads the existing `/api/sectors` response only. No sector influence, control threshold, lock timing, operation, combat, funding, mega-project, season score or server-side game calculation is changed. Push run #50815593771 and PR run #50815690009 both passed all 31 workflow steps on head `0ddb234ff7ddc202daa4a0bde17b51e81d093578`. The evidence artifact `orvanta-ci-evidence-938` includes `desktop-sector-atlas.png` and `mobile-sector-atlas.png`; both were inspected. The desktop view shows the full 3×3 Haven Reach control grid, current counts and legend. The mobile view preserves all nine cells in three columns, wraps the legend cleanly and has no horizontal overflow. Browser E2E asserts exactly nine cells and a usable grid width in both viewports.


## VO-018 — Scripted NPC faction emblems

The stacked branch `chatgpt/orvanta-npc-faction-art-pass` adds three original 512×512 local SVG faction emblems for the authored starter NPCs:

- Asterion Compact — a heavy industrial forge and alloy core.
- Helion Exchange — linked orbital trade rings and exchange paths.
- Veyra Survey Union — a navigation compass and long-range survey marker.

The Galaxy NPC directory uses the emblem that matches each existing NPC handle. The shared sprite retains a local fallback if a faction SVG fails to load. Each card keeps its existing name, scripted-NPC label, tagline, archetype, homeworld, coordinates, relation status and four interaction buttons.

The local asset registry now covers 68 entries. Each NPC emblem has a local path, decorative semantics, provenance, display name, sprite fallback and 8 KiB file budget. Automated tests verify SVG structure, unique IDs and labels, asset registry coverage, renderer wiring and fallback behavior. Browser E2E verifies that all three original images load and captures separate desktop/mobile NPC faction screenshots.

No NPC scripts, decision rules, schedules, economy, dialogue/action handlers, API contracts or server-side game behavior are changed. Push run #50816914469 and PR run #50816923642 both passed all 31 workflow steps on head `1c32d8d37f268531b8b56cbd52f2e34656fdf46a`. CI evidence artifact `orvanta-ci-evidence-962` includes `panels/desktop-npc-factions.png` and `panels/mobile-npc-factions.png`; both were inspected. All three emblems load correctly, and the mobile directory stacks the faction cards without horizontal overflow. Manual all-screen QA, rendered contrast, keyboard/touch review, Lighthouse and final sign-off remain open.

## VO-019 — Interactive galaxy map navigation

The stacked branch `chatgpt/orvanta-galaxy-navigation-pass` makes populated points on the nearby galaxy map navigable to their matching system detail cards.

- Only systems in the existing occupied-card list (the first 30 occupied systems, matching the list beneath the map) receive interactive markers. Empty systems and populated systems without a visible detail card remain decorative, preventing dead-end click targets.
- Interactive points expose button semantics and descriptive English/Turkish labels. Pointer click and keyboard Enter/Space both activate the same behavior.
- On coarse-pointer screens, only spatially separated markers receive transparent SVG hit circles sized above 44×44 CSS pixels. Touch targets are spaced along both X and Y axes so their rectangular hit boxes do not overlap; dense marker clusters remain visible and their system details stay in the occupied-system list below. A translated hint explains this behavior.
- Navigation uses the exact X/Y coordinate pair to find the corresponding `.system-card`, scrolls that card into view and briefly highlights it.
- No active planet selection changes and no fleet, expedition or travel action is triggered. Reduced-motion users receive immediate scrolling without the animated highlight.
- Existing galaxy coordinates, markers, player/NPC distinctions, system-card details and NPC/player actions remain unchanged.
- Automated source tests cover card-to-point coordinate wiring, keyboard semantics, localization and styling. Browser E2E clicks a real populated map marker on desktop and mobile, waits for smooth scrolling to finish, then verifies that the matching card is actually inside the viewport.

This is client-side navigation only. It does not add API calls, change the galaxy response, modify system coordinates, or alter travel, combat, NPC, economy or persistence rules. Push run #50827253785 and PR run #50827261205 both passed all 31 workflow steps on head `c136f4e64492425fa7b445c72c8250e8e29f2b22`. The evidence artifact `orvanta-ci-evidence-1017` contains `panels/desktop-galaxy-map.png` and `panels/mobile-galaxy-map.png`; both were inspected. Browser E2E verified the map-point-to-card navigation, mobile coarse-pointer hit boxes of at least 44×44 CSS pixels, and no overlap between touch targets. The mobile map includes a localized touch hint; desktop keeps every card-backed marker directly interactive.


## VO-020 — Sector atlas navigation

The stacked branch `chatgpt/orvanta-sector-atlas-navigation-pass` adds a direct path from every available 3×3 Haven Reach atlas cell to its corresponding detailed sector card.

- Each fixed `haven-*` sector cell receives a native `button` carrying the exact `data-sector-jump` key. Missing sectors remain non-interactive.
- The matching detailed card is labelled with `data-sector-detail`. Client navigation compares the exact sector key, scrolls the corresponding card into view and briefly highlights it.
- Buttons have a minimum 44×44 CSS-pixel hit area, descriptive English/Turkish labels and native Enter/Space keyboard behavior. They remain clear at the narrow mobile three-column atlas width.
- `prefers-reduced-motion` users receive immediate scrolling without the highlight animation.
- Existing sector control state, influence, operations, megastructure contributions, seasonal scores and server rules remain untouched.
- Browser E2E verifies nine atlas cells, nine detail controls, their physical dimensions and navigation to the matching sector detail card in both desktop and mobile viewports.

This is client-side navigation only. It does not change sector control, influence, operations, combat, resource funding, season scoring, API contracts or persistence. Push run #50831015510 and PR run #50831024599 both passed all 31 workflow steps on head `6c6029f15e9817c1b3469c2c8447d22ec1dc83a2`. The CI evidence artifact `orvanta-ci-evidence-1058` contains `panels/desktop-sector-atlas.png` and `panels/mobile-sector-atlas.png`; both were inspected. Browser E2E verified all nine detail buttons, each button's 44×44 CSS-pixel minimum hit area and navigation to its matching sector detail card in desktop and mobile viewports.


## VO-021 — NPC trade-market visual identity

The stacked branch `chatgpt/orvanta-market-visuals-pass` upgrades the Trade Routes market board using only the market data already returned by the API.

- The four markets use their existing NPC faction handles as presentation accents: Helion teal, Asterion gold, Veyra lavender and Free Port silver-blue. Locked markets remain visually dimmed and retain their Empire-level requirement.
- Market specialization is derived directly from `produces` and `demands`. The card shows the supply and demand lists and labels every good row SUPPLY, DEMAND or NEUTRAL using the same existing key arrays.
- Each current `price` remains the displayed value, with an explicit KE-per-unit label. The market's existing distance from the home system remains visible.
- The route diagram uses the API's existing `offset.x` and `offset.y` values, with the home marker, concentric reference rings and one spoke per market. These spokes are spatial guides from home to the market markers; they do not depict a selected convoy or promise a travel route.
- EN/TR labels and responsive cards keep the distinction legible at desktop and mobile sizes.
- Browser E2E verifies four market cards, 20 goods/price rows, supply and demand states, four map nodes and spokes, then captures the trade route map and market cards separately at desktop/mobile sizes.

This is a presentation-only pass. It does not change market prices, supply/demand multipliers, floors/ceilings, market depth, price drift, convoy routes or duration, pirate risk, escort, contracts, commission, reputation, payments, stock, cargo or any server-side trade calculation.

**Verification on current code/test HEAD** `820c5634d6fae62cc2da7eb33ccc002f399a4cde`:
- Push workflow run [#50946599486](https://github.com/CrimsBerith/orvanta/actions/runs/50946599486) and PR workflow run [#50946605135](https://github.com/CrimsBerith/orvanta/actions/runs/50946605135) both passed all 31 workflow steps (31/31 each).
- Both runs include static checks and unit tests, the economy balance simulation gate, PostgreSQL migrations/regression, API and worker smoke journeys, desktop/mobile browser E2E, 200-player load invariants, PostgreSQL backup/restore parity and smoke testing against the restored database.
- The PR evidence artifact [`orvanta-ci-evidence-1134`](https://github.com/CrimsBerith/orvanta/actions/runs/50946605135/artifacts/17501545353) contains the full panel screenshot set plus `panels/desktop-trade-route-map.png`, `panels/mobile-trade-route-map.png`, `panels/desktop-trade-markets.png` and `panels/mobile-trade-markets.png`. The four trade screenshots were inspected: desktop market cards form a three-plus-one layout; mobile cards stack vertically; supply/demand/neutral labels and KE-per-unit prices remain legible; the route map shows the home marker and all four market markers, with the locked Free Port visually dimmed.
- Test-hardening commit `3642df0d936efb8e0277b085a8503dc3a8761e87` removes duplicate static assertions and adds runtime market-card rendering/escaping/lock-state tests and route-map coordinate/accessibility tests. Follow-up commit `820c5634d6fae62cc2da7eb33ccc002f399a4cde` makes supply/demand/neutral label selection explicit without changing behavior.
- The latest SonarCloud bot report on the verified code/test head (22 Dec 2026, 01:56 UTC) reports Quality Gate passed, 1 new issue, 0 accepted issues and 0 Security Hotspots; new-code coverage remains 0.0%. The remaining issue's rule/file/line details have not yet been confirmed, so it remains open for triage rather than being treated as fixed.



A further code-quality and visual-readability follow-up is on candidate head `1641d47eca08425bb67f3f5eccfdd2f155c7ab50`: market-flow and NPC standing labels use explicit branches instead of nested conditional expressions, and runtime tests assert the locked Free Port / no-standing state. The standing, distance and per-unit price labels use a brighter muted foreground; a regression test computes WCAG contrast against all four faction tints and the locked Free Port surface, enforcing at least 4.5:1. The locked market no longer applies group opacity to its text; its accent and background are muted instead. Full CI and fresh SonarCloud analysis for this candidate are pending.

This remains a presentation-only pass: no trade-engine, server-side calculation or economy rule was changed. PR #88 remains open and draft, stacked on PR #87, and is not merged. Manual all-screen QA, rendered WCAG contrast review, broader keyboard/touch review, Lighthouse measurements and final release sign-off remain open.

The follow-up documentation sync commit `4bd62398a28d625aba8a9f74780a68d175d38ba5` also passed both complete 31/31-step runs: push [#50948877231](https://github.com/CrimsBerith/orvanta/actions/runs/50948877231) and PR [#50948880679](https://github.com/CrimsBerith/orvanta/actions/runs/50948880679).

## Release decision

VO-009 is implemented on the existing draft PR branch. Fleet, building, research and galaxy visual follow-ups have passed their full CI suites and desktop/mobile screenshot verification. PR #83 Sector Atlas, PR #85 NPC faction emblems, PR #86 interactive galaxy navigation and PR #87 sector atlas navigation have full CI and desktop/mobile screenshot verification. None of these draft PRs is release-approved. Do not merge or deploy until all-screen manual QA, Sonar triage, rendered WCAG contrast, keyboard/touch review, Lighthouse measurements and final sign-off are closed.