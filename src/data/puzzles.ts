import { analyzePuzzle, isValidFen } from "../lib/chess";
import { difficultyOf, themeLabel } from "../lib/format";
import type {
  Difficulty,
  OpeningFilter,
  OpeningId,
  OpeningMeta,
  Puzzle,
  PuzzlePlan,
  RawPuzzle,
} from "../types";

export const OPENINGS: Record<OpeningId, OpeningMeta> = {
  caro: {
    id: "caro",
    name: "Caro-Kann Defense",
    shortName: "Caro-Kann",
    parentTag: "Caro-Kann_Defense",
    monogram: "CK",
    moves: "1... c6",
    tagline: "Solid, strategic, quietly lethal.",
    description:
      "A rock-solid answer to 1.e4. Learn the structures, piece placements and tactical motifs that make the Caro-Kann so difficult to crack.",
  },
  colle: {
    id: "colle",
    name: "Colle System",
    shortName: "Colle",
    parentTag: "Queens_Pawn_Game_Colle_System",
    monogram: "CS",
    moves: "1.d4 d5 2.Nf3 Nf6 3.e3",
    tagline: "A patient build-up with a hidden attack.",
    description:
      "A sound, easy-to-learn system for White: build the pyramid, develop naturally, then unleash the e3–e4 break and tactical finishes.",
  },
};

export const OPENING_LIST: OpeningMeta[] = [OPENINGS.caro, OPENINGS.colle];

export function formatVariationName(tag: string, opening: OpeningId): string {
  const prefix = OPENINGS[opening].parentTag;
  if (!tag.startsWith(`${prefix}_`)) {
    return OPENINGS[opening].name;
  }
  const suffix = tag
    .slice(prefix.length + 1)
    .replace(/_/g, " ")
    .replace(/\bOther variations\b/, "Other Variations");
  return `${OPENINGS[opening].name}: ${suffix}`;
}

export function shortVariationName(variationName: string): string {
  const colon = variationName.indexOf(":");
  return colon === -1 ? variationName : variationName.slice(colon + 1).trim();
}

function detectOpening(tags: string[]): OpeningId | null {
  const lowered = tags.map((tag) => tag.toLowerCase());
  if (lowered.some((tag) => tag.includes("caro-kann"))) return "caro";
  if (lowered.some((tag) => tag.includes("colle"))) return "colle";
  return null;
}

function pickVariationTag(tags: string[], opening: OpeningId): string {
  const parent = OPENINGS[opening].parentTag;
  const needle = opening === "caro" ? "caro-kann" : "colle";
  const matches = tags.filter((tag) => tag.toLowerCase().includes(needle));
  const exact = matches.find((tag) => tag === parent);
  const deeper = matches.find((tag) => tag !== exact);
  return deeper ?? exact ?? parent;
}

export function normalizePuzzle(raw: RawPuzzle): Puzzle | null {
  const tags = (raw.OpeningTags ?? []).filter(Boolean);
  const opening = detectOpening(tags);
  if (!opening) return null;

  const moves = raw.Moves.trim().split(/\s+/).filter(Boolean);

  // Cheap structural checks only. Replaying every solution line with chess.js
  // for the whole dataset costs seconds of main-thread time at startup, so
  // full analysis is deferred until a puzzle is actually opened
  // (see getPuzzlePlan). Lichess solution lines always have >= 2 plies and
  // end on the solver's move.
  if (moves.length < 2 || moves.length % 2 !== 0 || !isValidFen(raw.FEN)) {
    console.warn(`Skipping malformed puzzle ${raw.PuzzleId}`);
    return null;
  }

  const variationTag = pickVariationTag(tags, opening);
  const variationName = formatVariationName(variationTag, opening);

  return {
    id: raw.PuzzleId,
    gameId: raw.GameId,
    fen: raw.FEN,
    moves,
    rating: raw.Rating,
    ratingDeviation: raw.RatingDeviation,
    popularity: raw.Popularity,
    plays: raw.NbPlays,
    themes: raw.Themes ?? [],
    openingTags: tags,
    opening,
    variationTag,
    variationName,
    url: `https://lichess.org/training/${raw.PuzzleId}`,
  };
}

/**
 * Compute (once) and cache the chess.js solution plan for a puzzle.
 * Throws if the stored solution line is illegal — callers should treat
 * that as an unloadable puzzle.
 */
export function getPuzzlePlan(puzzle: Puzzle): PuzzlePlan {
  if (!puzzle.plan) {
    puzzle.plan = analyzePuzzle(puzzle.fen, puzzle.moves);
  }
  return puzzle.plan;
}

export interface ThemeOption {
  theme: string;
  label: string;
  count: number;
}

export interface PuzzleDataset {
  puzzles: Puzzle[];
  byId: Map<string, Puzzle>;
  openingCounts: Record<OpeningId, number>;
  difficultyCounts: Record<Exclude<Difficulty, "all">, number>;
  themeOptions: ThemeOption[];
}

function buildThemeOptions(puzzles: Puzzle[]): ThemeOption[] {
  const counts = new Map<string, number>();
  for (const puzzle of puzzles) {
    for (const theme of puzzle.themes) {
      counts.set(theme, (counts.get(theme) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([theme, count]) => ({ theme, label: themeLabel(theme), count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

function buildDataset(data: unknown): PuzzleDataset {
  const rows = Array.isArray(data) ? (data as RawPuzzle[]) : [];
  const seen = new Set<string>();
  const parsed: Puzzle[] = [];

  for (const row of rows) {
    const puzzle = normalizePuzzle(row);
    if (!puzzle || seen.has(puzzle.id)) continue;
    seen.add(puzzle.id);
    parsed.push(puzzle);
  }

  // The exporter orders by rating; keep that stable, friendly progression.
  const puzzles = parsed.sort((a, b) => a.rating - b.rating || a.id.localeCompare(b.id));

  const openingCounts: Record<OpeningId, number> = { caro: 0, colle: 0 };
  const difficultyCounts: Record<Exclude<Difficulty, "all">, number> = {
    easy: 0,
    medium: 0,
    hard: 0,
  };
  for (const puzzle of puzzles) {
    openingCounts[puzzle.opening] += 1;
    difficultyCounts[difficultyOf(puzzle.rating)] += 1;
  }

  return {
    puzzles,
    byId: new Map(puzzles.map((puzzle) => [puzzle.id, puzzle])),
    openingCounts,
    difficultyCounts,
    themeOptions: buildThemeOptions(puzzles),
  };
}

let datasetPromise: Promise<PuzzleDataset> | null = null;

/**
 * Load `public/puzzles.json` once and cache both the request and the parsed
 * dataset. Keeping the puzzles out of the JS bundle means the app shell can
 * paint (and the data download can start via the preload hint) before the
 * comparatively large JSON payload is parsed.
 */
export function loadPuzzleDataset(): Promise<PuzzleDataset> {
  if (!datasetPromise) {
    const url = `${import.meta.env.BASE_URL}puzzles.json`;
    datasetPromise = fetch(url)
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Failed to load puzzles (${response.status} ${response.statusText})`);
        }
        return buildDataset(await response.json());
      })
      .catch((error: unknown) => {
        // Allow a retry from the error screen instead of caching the failure.
        datasetPromise = null;
        throw error;
      });
  }
  return datasetPromise;
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle<T>(items: T[], seed: number): T[] {
  const result = [...items];
  const random = seededRandom(seed);
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export interface QueueOptions {
  opening: OpeningFilter;
  difficulty: Difficulty;
  seed: number;
  /** Puzzles already opened; excluded so training never repeats one. */
  excludeIds?: ReadonlySet<string>;
}

export interface QueueResult {
  queue: Puzzle[];
  /** Pool puzzle IDs whose seen history this builder reset (pool exhausted). */
  resetPoolIds: string[];
}

/**
 * Shuffled queue for the current filter. Seen puzzles are excluded — when
 * the filtered pool is fully exhausted, its seen history is reported via
 * `resetPoolIds` so the caller can clear it, and the full pool is reshuffled.
 */
export function buildQueue(
  puzzles: Puzzle[],
  { opening, difficulty, seed, excludeIds }: QueueOptions,
): QueueResult {
  const matches = puzzles.filter((puzzle) => {
    if (opening !== "all" && puzzle.opening !== opening) return false;
    if (difficulty === "all") return true;
    return difficultyOf(puzzle.rating) === difficulty;
  });

  if (matches.length === 0 || !excludeIds || excludeIds.size === 0) {
    return { queue: seededShuffle(matches, seed), resetPoolIds: [] };
  }

  const seenInPool = matches.filter((puzzle) => excludeIds.has(puzzle.id));
  if (seenInPool.length === 0) {
    return { queue: seededShuffle(matches, seed), resetPoolIds: [] };
  }

  const fresh = matches.filter((puzzle) => !excludeIds.has(puzzle.id));
  if (fresh.length === 0) {
    return {
      queue: seededShuffle(matches, seed),
      resetPoolIds: seenInPool.map((puzzle) => puzzle.id),
    };
  }

  return { queue: seededShuffle(fresh, seed), resetPoolIds: [] };
}
