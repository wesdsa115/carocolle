import type { Difficulty } from "../types";

export const EASY_MAX = 1200;
export const MEDIUM_MAX = 1600;

export const DIFFICULTY_OPTIONS: ReadonlyArray<{
  id: Difficulty;
  label: string;
  range: string;
  hint: string;
}> = [
  { id: "all", label: "Any level", range: "All ratings", hint: "Everything in the repertoire" },
  { id: "easy", label: "Foundations", range: "Under 1200", hint: "Build pattern recognition" },
  { id: "medium", label: "Club", range: "1200–1600", hint: "Sharpen your calculation" },
  { id: "hard", label: "Sharp", range: "1600+", hint: "Test deeper combinations" },
];

export function difficultyOf(rating: number): Exclude<Difficulty, "all"> {
  if (rating <= EASY_MAX) return "easy";
  if (rating <= MEDIUM_MAX) return "medium";
  return "hard";
}

export function difficultyLabel(rating: number): string {
  const id = difficultyOf(rating);
  return DIFFICULTY_OPTIONS.find((option) => option.id === id)?.label ?? "Club";
}

export function matchesDifficulty(rating: number, difficulty: Difficulty): boolean {
  if (difficulty === "all") return true;
  return difficultyOf(rating) === difficulty;
}

const THEME_LABELS: Record<string, string> = {
  advancedPawn: "Advanced pawn",
  advantage: "Advantage",
  anastasiaMate: "Anastasia's mate",
  arabianMate: "Arabian mate",
  attraction: "Attraction",
  backRankMate: "Back-rank mate",
  bishopEndgame: "Bishop endgame",
  bodenMate: "Boden's mate",
  capturingDefender: "Capturing defender",
  clearance: "Clearance",
  cornerMate: "Corner mate",
  crushing: "Crushing",
  defensiveMove: "Defensive move",
  deflection: "Deflection",
  discoveredAttack: "Discovered attack",
  doubleBishopMate: "Double bishop mate",
  doubleCheck: "Double check",
  dovetailMate: "Dovetail mate",
  enPassant: "En passant",
  endgame: "Endgame",
  exposedKing: "Exposed king",
  fork: "Fork",
  hangingPiece: "Hanging piece",
  hookMate: "Hook mate",
  interference: "Interference",
  intermezzo: "Intermezzo",
  kingsideAttack: "Kingside attack",
  knightEndgame: "Knight endgame",
  long: "Long",
  mate: "Mate",
  middlegame: "Middlegame",
  morphysMate: "Morphy's mate",
  oneMove: "One move",
  opening: "Opening",
  operaMate: "Opera mate",
  pawnEndgame: "Pawn endgame",
  pin: "Pin",
  promotion: "Promotion",
  queenEndgame: "Queen endgame",
  queenRookEndgame: "Queen + rook endgame",
  queensideAttack: "Queenside attack",
  quietMove: "Quiet move",
  rookEndgame: "Rook endgame",
  sacrifice: "Sacrifice",
  short: "Short",
  skewer: "Skewer",
  smotheredMate: "Smothered mate",
  trappedPiece: "Trapped piece",
  underPromotion: "Underpromotion",
  veryLong: "Very long",
  xRayAttack: "X-ray attack",
  zugzwang: "Zugzwang",
};

export function themeLabel(theme: string): string {
  const mateMatch = /^mateIn(\d+)$/.exec(theme);
  if (mateMatch) return `Mate in ${mateMatch[1]}`;
  if (THEME_LABELS[theme]) return THEME_LABELS[theme];
  const spaced = theme.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/_/g, " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** Mate / tactical tags get the accent treatment in the UI. */
export function isHighlightTheme(theme: string): boolean {
  return /^mateIn\d+$/.test(theme) || theme === "mate" || theme === "sacrifice";
}

export function formatRelativeTime(timestamp: number, now: number = Date.now()): string {
  const diff = Math.max(0, now - timestamp);
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "yesterday";
  if (days < 14) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function formatPercent(value: number, digits = 0): string {
  if (!Number.isFinite(value)) return "0%";
  return `${value.toFixed(digits)}%`;
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return `${count} ${count === 1 ? singular : plural ?? `${singular}s`}`;
}
