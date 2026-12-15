# ORVANTA Visual Foundation — VO-001

## Scope and baseline

This document records the first visual-foundation pass on `visual-overhaul/phase-1-design-system`. It intentionally avoids changes to gameplay logic, server APIs, persistence, economy, combat, or NPC behavior.

The current interface uses a dark navy foundation with cyan, blue and gold accents. Existing layout primitives include `.shell`, `.top`, `.layout`, `.side`, `.panel`, `.resource`, `.card`, `.planet-hero` and `.nav`.

## Semantic token map

| Token | Current mapping | Intended use |
|---|---|---|
| `--color-bg` | `--bg` | App background |
| `--color-surface` | `--panel` | Main surface |
| `--color-surface-raised` | `--panel2` | Raised surface |
| `--color-border` | `--line` | Borders and separators |
| `--color-text-primary` | `--text` | Primary text |
| `--color-text-secondary` | `#a9bfd4` | Supporting text |
| `--color-text-muted` | `--muted` | Metadata and hints |
| `--color-accent` | `--cyan` | Interactive accent |
| `--color-accent-strong` | `--blue` | Strong accent |
| `--color-economy` | `--gold` | Economy and premium emphasis |
| `--color-success` | `--green` | Success state |
| `--color-danger` | `--red` | Error/destructive state |
| `--color-warning` | `#e8bd70` | Warning state |

## Layout and shape scale

| Token | Value | Intended use |
|---|---:|---|
| `--space-1` | 4px | Micro spacing |
| `--space-2` | 8px | Compact spacing |
| `--space-3` | 12px | Component spacing |
| `--space-4` | 16px | Standard spacing |
| `--space-5` | 20px | Section spacing |
| `--radius-control` | 9px | Form controls |
| `--radius-card` | 11px | Cards |
| `--radius-panel` | 14px | Panels |
| `--shadow-panel` | `0 14px 36px #0004` | Elevated surfaces |

## Interaction and accessibility foundation

- Keyboard focus is visible on buttons, inputs, selects, links, role buttons and tabindex elements.
- Focus uses a cyan outline with offset and a restrained ring.
- Inputs and selects use the accent color for native controls.
- Button hover/active transitions are short and limited to visual properties.
- Reduced-motion preferences disable nonessential transitions and animations.
- Narrow screens (480px and below) receive tighter shell/panel spacing and resource-card sizing.
- Existing coarse-pointer minimum control sizing remains in place.

## Existing responsive behavior retained

- At 820px and below, the layout becomes one column, navigation becomes horizontally scrollable, and top-level rows can wrap.
- Coarse pointer controls retain a 44px minimum height.
- The first pass does not change navigation structure, screen markup, IDs, or JavaScript hooks.

## Known limitations / next audit items

- A real browser screenshot baseline and after-captures are still required at 1440×1000, 1024×768, 768×1024, 390×844 and 360×800.
- Contrast should be measured on actual rendered combinations, not inferred from token values alone.
- Existing inline styles in `public/index.html` should be inventoried and migrated selectively in later screen-specific work.
- Existing text glyph navigation icons are still placeholders; replacing them requires a reviewed icon family and per-screen QA.
- No Lighthouse, keyboard-only browser session, or mobile device QA is claimed by this commit.

## Verification status

The repository's static verifier was inspected. It checks JavaScript syntax, loaded client scripts, duplicate IDs, accessible form labels and literal DOM lookups. This visual-only patch has not yet been run through the full project test suite in a local runtime; CI results should be reviewed after the branch push/PR.
