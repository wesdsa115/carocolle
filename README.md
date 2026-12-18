# CaroColle — Opening Lab

A focused chess puzzle web app for the **Caro-Kann Defense** and the **Colle System**.
It is built with React + Vite, uses **Chessground** for the board and **chess.js** for
move legality / puzzle lines, and trains with real Lichess puzzles.

## Run the app

```bash
npm install
npm run dev
```

Open the Vite URL (default `http://localhost:5173`). For a production build:

```bash
npm run build
npx serve dist
```

Progress (solves, streaks, hints, attempts) is saved in your browser's `localStorage`.

## Refresh the puzzle dataset

`scripts/fetch-puzzles.ts` queries the Lichess puzzle dataset on Hugging Face
(`hf://datasets/Lichess/chess-puzzles/**/*.parquet`) with DuckDB and exports JSON.

Install dependencies first (`npm install` installs `tsx` and `@duckdb/node-api`), then:

```bash
npm run fetch:puzzles
# equivalent to: npx tsx scripts/fetch-puzzles.ts
```

Defaults at the top of `scripts/fetch-puzzles.ts`:

- `targetOpenings`: `["Caro-Kann_Defense", "Queens_Pawn_Game_Colle_System"]`
  — matched as a case-insensitive substring against any `OpeningTags` entry, so the full
  Caro-Kann family and the Colle System inside Queen's Pawn Game are captured.
- `minRating` / `maxRating`: `800` / `1900`
- `requiredThemes`: `[]`
- `limit`: `500`
- `jsonFormat`: `"array"` (use `"jsonl"` for newline-delimited JSON)

Useful overrides:

```bash
npx tsx scripts/fetch-puzzles.ts --out puzzles.json --limit 500 --format jsonl
npx tsx scripts/fetch-puzzles.ts --targets Caro-Kann_Defense --limit 300 --out .tmp/caro.json
npx tsx scripts/fetch-puzzles.ts --targets Queens_Pawn_Game_Colle_System --limit 300 --out .tmp/colle.json
npx tsx scripts/fetch-puzzles.ts --source C:/data/chess-puzzles.parquet --out puzzles.json
```

The exporter prints a summary count grouped by each matched `OpeningTags` variation.
The app loads its dataset from `public/puzzles.json` at runtime (kept out of the JS bundle
for a faster first paint; the exporter defaults to that path), containing 1,677 puzzles
(836 Caro-Kann, 841 Colle), including 600 Sharp-level (1601+) puzzles per opening.
