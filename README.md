# Woodpecker Chess — Online Tactics, Repertoires & Master Games

[![Vercel](https://img.shields.io/badge/Deploy-Vercel-black?style=flat-square&logo=vercel)](https://vercel.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)

A zero-download web platform and interactive chess trainer featuring **102 curated chess collections** (**28,248 positions, tactics, repertoire lines, and annotated master games** with **677,534 verified moves**), built for high-repetition **Woodpecker Method** training, opening repertoire drilling, and client-side Stockfish analysis.

🌐 **Live Website**: [**your-project.vercel.app**](https://vercel.com)

---

## Deploy to Vercel

### Option 1: CLI (Recommended)
```bash
cd chess_practice_WoodpeckerMethod-online
npm i -g vercel
vercel
```

### Option 2: Git Integration
1. Push your code to GitHub
2. Go to [vercel.com](https://vercel.com) and import the repository
3. Vercel auto-detects static site - click **Deploy**

### Option 3: Drag & Drop
1. Go to [vercel.com/drop](https://vercel.com/drop)
2. Drag the `chess_practice_WoodpeckerMethod-online` folder
3. Deploy

---

## Features

- **Public Landing & 102-Book Online Library**: Browse all 5 study shelves (*Woodpecker & Calculation*, *Tactics & Attacking Patterns*, *Endgames*, *Opening Repertoires*, *Annotated Master Games*) and start solving in-browser with zero downloads.
- **Interactive Hero Tactic**: Try a tactical puzzle directly on the landing chessboard before opening the full trainer.
- **Woodpecker Cycle Chronograph**: Per-book cycle counters, cycle timers, accuracy tracking, *Resume Unsolved*, and JSON backup/restore via `localStorage`.
- **Repertoire & Annotated Study Mode**: Clickable scorebook move tree with nested variations (`(...)`), NAGs (`!`, `?`, `!!`, `±`), inline PGN commentary, and `[%cal]` / `[%csl]` board arrows & square highlights.
- **Verified FIDE Chess Rules**: Pure JS engine supporting en-passant, castling rights, underpromotion picker (Q/R/B/N), check/mate/stalemate detection, and zero-latency Web Audio synthesis.
- **Built-In Stockfish Web Worker**: On-demand vertical evaluation bar, candidate move readout, and *Play vs AI* mode with adjustable strength.
- **Local Custom PGN Import**: Drop or paste any `.pgn` file to study and solve locally in your browser without uploading anything.

---

## Tech Stack

- **Frontend**: Vanilla HTML5, modular CSS ([`css/tokens.css`](css/tokens.css), [`css/pieces.css`](css/pieces.css), [`css/layout.css`](css/layout.css)), and ES modules ([`js/chess-engine.js`](js/chess-engine.js), [`js/storage.js`](js/storage.js), [`js/board-ui.js`](js/board-ui.js), [`js/app.js`](js/app.js)).
- **Engine**: [`js/stockfish.js`](js/stockfish.js) running in a Web Worker.
- **Data Compiler**: [`parse_puzzles.py`](parse_puzzles.py) compiles deduplicated PGN collections into lazy-loaded `data/*.js` bundles and `data/books_list.js`.
- **Verification**: [`test_engine.js`](test_engine.js) and [`validate_all.js`](validate_all.js) verify every FEN and move in the JS engine.
- **Deployment**: Automated GitHub Pages build via [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).

---

## Running Locally

```bash
git clone https://github.com/wasim-builds/chess_practice_WoodpeckerMethod-online.git
cd chess_practice_WoodpeckerMethod-online
python3 -m http.server 8080
```

Open [http://localhost:8080](http://localhost:8080) in your browser.

To run the engine and full-library move validation tests:

```bash
node test_engine.js
node validate_all.js
```

---

## License

MIT © [Mohammed Wasim Khan (wasim-builds)](https://github.com/wasim-builds)
