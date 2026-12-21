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

No technology costs, unlock conditions, research times, level effects, bonus calculations, API payloads or server-side game logic are changed. Desktop/mobile screenshot review and full CI for PR #79 remain pending.


## VO-016 — Coordinate-based nearby galaxy map

The stacked branch `chatgpt/orvanta-galaxy-map-pass` adds a 2D star map above the existing occupied-system cards in the Galaxy panel.

- Positions are calculated from the real `x` and `y` fields already returned by `/api/galaxy/nearby`; no coordinates or connections are invented.
- The selected planet's system, player empires, scripted NPCs and unoccupied systems use distinct markers.
- The selected system receives a coordinate-aligned reticle; axis ranges and a bilingual legend explain the display.
- A single inline SVG holds the plotted systems and a restrained background grid/nebula; no map SDK, external image host or runtime package is added.
- Existing occupied-system and planet cards, player directory, NPC interactions, NPC market and feed remain in place below the map.
- Automated checks cover map render wiring, coordinate use, marker states, responsive styles and English/Turkish labels.

This pass uses the existing nearby-galaxy read response only. It does not change system generation, coordinates, sector rules, travel, combat, NPC behavior, persistence or any server-side calculations. Full CI and desktop/mobile Galaxy screenshot review for PR #82 remain pending.


## Release decision

VO-009 is implemented on the existing draft PR branch. It is not release-approved. Latest full CI for the fleet artwork passed (push #843 and PR #844). Do not merge or deploy until manual QA, Sonar triage and final review gates are closed; the building-art follow-up must also pass its own CI and browser review.