# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- Primary users: Chess improvers, club players, and self-studiers (including the owner) practicing tactical pattern recognition via the Woodpecker Method, studying opening repertoires, endgames, and annotated master games directly in a web browser without downloading PGN readers or ChessBase.
- Usage contexts: Focused desktop training sessions, mobile/tablet browser study, and public visitors discovering the site on GitHub Pages.

## Product Purpose

Provide a free, zero-download, zero-latency browser chess training website and interactive study workspace that turns a large library of PGN books (tactics, calculation, endgames, opening repertoires, and annotated master games) into an immediately playable online experience. Success means visitors can browse the full library on the web, train tactical cycles with spaced-repetition timing, study annotated variations and repertoires with Stockfish analysis, and track progress locally without installing software or downloading files.

## Positioning

Unlike generic puzzle feeds or desktop-only PGN databases, the platform pairs authentic book-structured collections (Woodpecker cycles, CT-Art, Polgar endgames, GM opening repertoires, annotated master games) with client-side Stockfish analysis and zero-backend instant playback on static GitHub Pages.

## Operating Context

- Deployment: Static site built and deployed via GitHub Actions to GitHub Pages (`wasim-builds.github.io/chess_practice_WoodpeckerMethod-online`), with zero cloud spend or backend servers.
- Source content pipeline: Python PGN compiler (`parse_puzzles.py`) reads local PGN sources and emits lazy-loaded per-book JavaScript data modules under `data/` plus a metadata catalog (`data/books_list.js`).
- Local persistence: Browser `localStorage` stores training cycle timers, solved/failed puzzle states, preferences, and optional JSON progress export/import.

## Capabilities and Constraints

- Confirmed library scope: ~90+ unique public-safe PGN collections sourced from `/home/wasim/Documents/chess books` (excluding file duplicates such as `(1)`/`(2)` copies and excluding copyrighted PDF, EPUB, CBV, and `.exe` files from the public repository), organized by category (Woodpecker & Calculation, Tactics, Endgames, Opening Repertoires, Master Games).
- Interactive capabilities: Drag-and-drop and click-to-move board, promotion and en-passant rules, client-side Web Worker Stockfish engine, Woodpecker cycle timer & accuracy tracking, annotated PGN variation/comment study, repertoire drilling, and in-browser custom `.pgn` loading without server upload.
- Technical constraints: Vanilla HTML/CSS/JS with no required npm runtime or paid APIs; large book payloads must remain lazy-loaded per collection so initial landing and catalog browsing stay fast.

## Evidence on Hand

- Existing live web app and engine: `index.html`, `js/stockfish.js`, `parse_puzzles.py`, `validate_all.js`, `test_engine.js`, and 9 pre-parsed collections in `data/`.
- Local PGN source library at `/home/wasim/Documents/chess books` containing 119 `.pgn`/`.PGN` files (~44.2 MB raw, ~93+ unique titles before content-hash deduplication) spanning tactics, calculation, endgames, opening repertoires, and annotated games.

## Product Principles

1. Zero-download immediacy: Every collection and study tool works directly in the browser on first visit.
2. Authentic book fidelity: Preserve puzzle ordering, annotations, variations, and board markings from source PGNs rather than flattening everything into anonymous positions.
3. Instant responsiveness: Lazy-load book payloads on demand and keep board interactions, audio feedback, and Stockfish analysis lag-free.
4. Study-first clarity: Separate public discovery and library browsing from distraction-free board training and analysis.
