import type { Key } from "chessground/types";

export type OpeningId = "caro" | "colle";
export type OpeningFilter = "all" | OpeningId;
export type Difficulty = "all" | "easy" | "medium" | "hard";
export type View = "train" | "library" | "progress";
export type BoardColor = "white" | "black";
export type BoardTheme = "forest" | "walnut" | "slate";
export type PieceSetId = "cburnett" | "merida" | "alpha" | "dubrovny";

export type PuzzlePhase =
  | "loading"
  | "solving"
  | "promoting"
  | "waiting"
  | "solved"
  | "failed"
  | "revealed";

export type AttemptOutcome = "solved" | "failed" | "revealed";

/** Row shape returned by DuckDB `COPY ... TO 'puzzles.json' (FORMAT JSON, ARRAY true)`. */
export interface RawPuzzle {
  PuzzleId: string;
  GameId: string;
  FEN: string;
  Moves: string;
  Rating: number;
  RatingDeviation: number;
  Popularity: number;
  NbPlays: number;
  Themes: string[] | null;
  OpeningTags: string[] | null;
}

export interface MoveView {
  index: number;
  uci: string;
  san: string;
  from: Key;
  to: Key;
  promotion?: string;
  color: BoardColor;
  moveNumber: number;
  label: string;
  byPlayer: boolean;
  isCheck: boolean;
  isMate: boolean;
}

export interface PuzzlePlan {
  playerColor: BoardColor;
  opponentColor: BoardColor;
  playerTurn: "w" | "b";
  /** Position after the opponent's forced first move. */
  startFen: string;
  startLastMove: [Key, Key];
  moves: MoveView[];
}

export interface Puzzle {
  id: string;
  gameId: string;
  fen: string;
  moves: string[];
  rating: number;
  ratingDeviation: number;
  popularity: number;
  plays: number;
  themes: string[];
  openingTags: string[];
  opening: OpeningId;
  variationTag: string;
  variationName: string;
  url: string;
  /** Solution line, computed lazily on first open (see getPuzzlePlan). */
  plan?: PuzzlePlan;
}

export interface AttemptRecord {
  attempts: number;
  solved: boolean;
  clean: boolean;
  revealed: boolean;
  failedOnce: boolean;
  hintsUsed: number;
  lastPlayedAt: number;
  solvedAt?: number;
}

export interface ProgressState {
  attempts: Record<string, AttemptRecord>;
  streak: number;
  bestStreak: number;
  /** Puzzle IDs already opened in training (persisted; drives no-repeat queues). */
  seenPuzzleIds: string[];
}

export interface OpeningMeta {
  id: OpeningId;
  name: string;
  shortName: string;
  parentTag: string;
  monogram: string;
  moves: string;
  tagline: string;
  description: string;
}

export interface HintShape {
  orig: Key;
  dest?: Key;
}

export interface PromotionRequest {
  from: Key;
  to: Key;
  color: BoardColor;
}

export type PromotionPiece = "q" | "r" | "b" | "n";
