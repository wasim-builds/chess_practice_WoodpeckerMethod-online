# Design System

## Visual World

**Grandmaster Study Room & Tournament Scorebook** — Obsidian study desk (`#0b1017`) paired with warm bone-ivory ink (`#f3efe6`), tournament-felt emerald (`#10b981`) for active/solved states, brass-gold (`#eab308`) for cycle pacing, and a warm archival rag-paper light mode (`#f6f2e9`).

## Tokens (`css/tokens.css`)

- **Typography**:
  - Display (`--font-display`): `Bricolage Grotesque`, `system-ui`, sans-serif (`-0.03em` to `-0.02em` tracking, `text-wrap: balance`)
  - Body & UI (`--font-body`): `Manrope`, `system-ui`, sans-serif (`1.55` line height)
  - Data / Coordinates / Moves (`--font-mono`): `JetBrains Mono`, `ui-monospace`, monospace (`font-variant-numeric: tabular-nums`)
- **Surfaces (Dark Default)**:
  - `--bg`: `#0b1017`
  - `--bg-elevated`: `#111822`
  - `--bg-surface`: `#182230`
  - `--bg-inset`: `#0d131c`
- **Surfaces (Light Paper Mode `[data-theme="light"]`)**:
  - `--bg`: `#f6f2e9`
  - `--bg-elevated`: `#fffdf8`
  - `--bg-surface`: `#ece5d5`
  - `--bg-inset`: `#f0eadc`
- **Accents**:
  - Primary / Solved (`--accent`): `#10b981` (dark) / `#15803d` (light), text `#03150e` (dark) / `#ffffff` (light)
  - Cycle Gold (`--gold`): `#eab308` (dark) / `#b45309` (light)
  - Danger (`--danger`): `#ef4444` (dark) / `#dc2626` (light)
- **Board Themes**:
  - Walnut (`default`): `#edd6b0` / `#b88762`
  - Emerald (`[data-board="emerald"]`): `#ebecd0` / `#739552`
  - Slate (`[data-board="slate"]`): `#dee3e6` / `#768a9e`

## Layout & Component Conventions (`css/layout.css`)

- **Navigation**: Single sticky topbar (`min-block-size: 64px`) linking `#/` (Landing), `#/library` (102-Book Catalog), `#/train` (Interactive Workspace), `#/play` (Play Stockfish), and native `<dialog>` triggers (`Open PGN`, `Backup`).
- **Landing Surface (`#view-home`)**: Immediate asymmetric hero pairing value proposition and CTAs directly beside a live playable Woodpecker tactical board, followed by 5 horizontal study shelf rows and a local-only `.pgn` dropzone.
- **Trainer Surface (`#view-trainer`)**: Responsive 2-column grid (`minmax(290px, 560px) minmax(320px, 1fr)`) anchoring the square chessboard (`aspect-ratio: 1 / 1`) with optional vertical Stockfish eval bar beside the chronograph cycle strip, action grid, and clickable PGN variation/commentary scorebook.
- **Overlays & Borders**: Native `<dialog class="app-dialog" closedby="any">` with `overscroll-behavior: contain`; bespoke inline SVG icons (`17px–18px`); Staunton SVG chess pieces in `css/pieces.css`.
