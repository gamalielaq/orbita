---
name: "Órbita — Warm Graphite Spatial Workspace"
description: "Sophisticated dark-and-light spatial desktop operating environment built on warm graphite and charcoal surfaces, restrained stone/ochre accents, and precision typography."
---

## Overview

Órbita is a next-generation personal operating environment combining spatial workspaces, project management, multi-session terminals, AI assistants, autonomous agents, and visual automations. Its visual language rejects conventional IDEs, enterprise dashboards, and dominant blue/purple SaaS aesthetics in favor of warm graphite and charcoal surfaces, architectural hairline borders, and calm, expansive negative space.

The central spatial canvas is always the visual protagonist. Chrome stays minimal: a native-feeling top bar, a compact contextual navigation rail (with collapsed, floating, and pinned states), an expandable bottom-center Órbita Assistant, and discreet contextual status metadata.

## Colors

The palette is anchored in **warm charcoal and graphite** (`#12140F`, `#1A1C16`, `#1E201A`) for dark mode and **warm architectural paper** (`#F9FAF0`, `#F3F4EA`) for light mode, paired with neutral stone foregrounds (`#E2E3D9` / `#1A1C16`) and a restrained warm ochre `accent` (`#D48C46`) used sparingly for active focus, agent presence, and workflow triggers.

- **Surfaces:** Warm charcoal grounds recede naturally; floating panels (`surface-container`) and canvas windows (`surface-container-low`) separate through subtle tonal stepping and 1px `outline-variant` borders.
- **Accents:** `accent` (`#D48C46`) and `secondary` (`#C6C7BE`) provide quiet warmth without neon saturation or blue/purple dominance.
- **Status Signals:** `success`, `warning`, and `error` communicate process health, git diffs, and automation runs, always paired with text or icons.

```yaml
colors:
  accent: "#D48C46"
  on-accent: "#1F1306"
  success: "#6EE7B7"
  on-success: "#062E22"
  warning: "#FCD34D"
  on-warning: "#3B2600"
  light:
    primary: "#000000"
    on-primary: "#FFFFFF"
    primary-container: "#1A1C1D"
    on-primary-container: "#838485"
    secondary: "#5D5F58"
    on-secondary: "#FFFFFF"
    secondary-container: "#DFE1D7"
    on-secondary-container: "#61645C"
    tertiary: "#000000"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#1F1B19"
    on-tertiary-container: "#8A827F"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#F9FAF0"
    on-background: "#1A1C16"
    surface: "#F9FAF0"
    surface-dim: "#D9DBD1"
    surface-bright: "#F9FAF0"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F3F4EA"
    surface-container: "#EDEFE5"
    surface-container-high: "#E8E9DF"
    surface-container-highest: "#E2E3D9"
    on-surface: "#1A1C16"
    surface-variant: "#E0E3E5"
    on-surface-variant: "#444749"
    outline: "#747779"
    outline-variant: "#C4C7C9"
    inverse-surface: "#2F312B"
    inverse-on-surface: "#F0F2E7"
    inverse-primary: "#C6C6C7"
    shadow: "#000000"
    scrim: "#000000"
  dark:
    primary: "#C6C6C7"
    on-primary: "#2F3132"
    primary-container: "#111314"
    on-primary-container: "#7D7E7F"
    secondary: "#C6C7BE"
    on-secondary: "#2F312B"
    secondary-container: "#454840"
    on-secondary-container: "#B4B6AD"
    tertiary: "#CEC5C1"
    on-tertiary: "#342F2D"
    tertiary-container: "#161210"
    on-tertiary-container: "#847C79"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#12140F"
    on-background: "#E2E3D9"
    surface: "#12140F"
    surface-dim: "#12140F"
    surface-bright: "#373A33"
    surface-container-lowest: "#0C0F0A"
    surface-container-low: "#1A1C16"
    surface-container: "#1E201A"
    surface-container-high: "#282B24"
    surface-container-highest: "#33362F"
    on-surface: "#E2E3D9"
    surface-variant: "#444749"
    on-surface-variant: "#C4C7C9"
    outline: "#8E9193"
    outline-variant: "#444749"
    inverse-surface: "#E2E3D9"
    inverse-on-surface: "#2F312B"
    inverse-primary: "#5D5E60"
    shadow: "#000000"
    scrim: "#000000"
```

## Typography

Órbita pairs **Sora** for geometric workspace titles, **Geist** for crisp desktop UI chrome and prose, and **Geist Mono** for terminal sessions, directory breadcrumbs, code editors, keyboard shortcuts, and git metadata.

```yaml
typography:
  display-md:
    fontFamily: "Sora"
    fontSize: 36px
    fontWeight: 600
    lineHeight: 42px
    letterSpacing: -0.5px
  display-md-mobile:
    fontFamily: "Sora"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Sora"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Sora"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.15px
  title-md:
    fontFamily: "Geist"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  title-sm:
    fontFamily: "Geist"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  body-md:
    fontFamily: "Geist"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Geist"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Geist"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Geist"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0.2px
  mono-md:
    fontFamily: "Geist Mono"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Geist Mono"
    fontSize: 11px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

Designed for a `1440 × 900` desktop viewport. A 40px minimal top bar houses native window controls, Órbita identity, workspace selector, project switcher, global command palette, and user avatar. A 44px compact icon-only rail sits on the left, supporting collapsed, floating, and pinned panel states without crowding the spatial canvas.

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  rail: 44px
  topbar: 40px
```

## Elevation & Depth

Hierarchy relies on tonal stepping and crisp 1px `outline-variant` borders. Canvas windows sit flat with minimal hairline separation; floating popovers, dialogs, and the expanded Órbita Assistant use restrained, low-opacity shadows to signal elevation without heavy drop-shadow clutter.

## Shapes

Architectural, disciplined corner radii—sharp enough to feel like precision native desktop hardware, never bubbly or pill-dominated.

```yaml
rounded:
  xs: 2px
  sm: 4px
  DEFAULT: 6px
  md: 8px
  lg: 10px
  full: 9999px
```

## Motion & Micro-interaction

State transitions resolve in 100ms; floating panels and the bottom Órbita Assistant expand in 180ms with an ease-out curve. Nothing pulses or loops idly.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  panel-enter:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.16, 1, 0.3, 1)
  panel-exit:
    duration: 120ms
    delay: 0ms
    timingFunction: cubic-bezier(0.4, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Calm, technical, and direct.
- **Capitalization:** Sentence case for UI labels, headings, and actions; exact casing for paths, branches, and commands.
- **Actions:** Verb-first (`Create workspace`, `Add project`, `Pin panel`, `Approve action`).
- **Metadata:** Monospace `tabular-nums` for timestamps, line numbers, token counts, and node coordinates.

## Components

- `components/button.html`: `button-primary`, `button-primary-disabled`, `button-secondary`, `button-icon`, `button-with-icon`
- `components/typography.html`: `typography-display`, `typography-body`, `typography-label`, `typography-mono`
- `components/card.html`: `card-elevated`, `card-outlined`, `card-interactive-2`
- `components/badge.html`: `badge-numeric`, `badge-status`, `badge-dot`
