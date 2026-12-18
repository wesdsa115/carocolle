import { useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import type { Key } from "chessground/types";
import {
  ArrowRight,
  ArrowUpDown,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  Eye,
  Lightbulb,
  Loader2,
  RotateCcw,
  Shuffle,
  SkipForward,
  Sparkles,
  Target,
  XCircle,
} from "lucide-react";
import { DIFFICULTY_OPTIONS, themeLabel } from "../lib/format";
import {
  colorFromTurn,
  getDests,
  getMaterialBalance,
  isPromotionMove,
  oppositeColor,
} from "../lib/chess";
import type { SolveMeta } from "../lib/progress";
import { OPENINGS, getPuzzlePlan, shortVariationName } from "../data/puzzles";
import type {
  AttemptOutcome,
  BoardColor,
  BoardTheme,
  Difficulty,
  HintShape,
  OpeningFilter,
  OpeningId,
  PieceSetId,
  ProgressState,
  PromotionPiece,
  PromotionRequest,
  Puzzle,
  PuzzlePhase,
  PuzzlePlan,
} from "../types";
import { PuzzleBoard } from "./PuzzleBoard";

interface TrainerProps {
  puzzle: Puzzle;
  queue: Puzzle[];
  queueIndex: number;
  allPuzzles: Puzzle[];
  openingCounts: Record<OpeningId, number>;
  openingFilter: OpeningFilter;
  difficulty: Difficulty;
  progress: ProgressState;
  onOpeningChange: (opening: OpeningFilter) => void;
  onDifficultyChange: (difficulty: Difficulty) => void;
  onReshuffle: () => void;
  onSelectPuzzle: (id: string) => void;
  onPrev: () => void;
  onNext: () => void;
  onAttempt: (puzzleId: string, outcome: AttemptOutcome, meta?: SolveMeta) => void;
  onOpenLibrary: () => void;
}

interface TrainerInnerProps extends TrainerProps {
  plan: PuzzlePlan;
}

const BOARD_THEME_KEY = "carocolle.boardTheme";
const BOARD_THEMES: BoardTheme[] = ["forest", "walnut", "slate"];

function loadBoardTheme(): BoardTheme {
  try {
    const value = window.localStorage.getItem(BOARD_THEME_KEY);
    if (value === "forest" || value === "walnut" || value === "slate") return value;
  } catch {
    // ignore storage errors
  }
  return "forest";
}

const PIECE_SET_KEY = "carocolle.pieceSet";

const PIECE_SETS: ReadonlyArray<{ id: PieceSetId; label: string }> = [
  { id: "cburnett", label: "Cburnett" },
  { id: "merida", label: "Merida" },
  { id: "alpha", label: "Alpha" },
  { id: "dubrovny", label: "Dubrovny" },
];

function loadPieceSet(): PieceSetId {
  try {
    const value = window.localStorage.getItem(PIECE_SET_KEY);
    if (value === "merida" || value === "alpha" || value === "dubrovny") return value;
  } catch {
    // ignore storage errors
  }
  return "cburnett";
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function buildFeedback(
  phase: PuzzlePhase,
  hintLevel: number,
  cleanSolve: boolean,
): { eyebrow: string; title: string; text: string; tone: string } {
  switch (phase) {
    case "loading":
      return {
        eyebrow: "Get ready",
        title: "The opponent is moving…",
        text: "Watch the board. Your challenge begins in a moment.",
        tone: "neutral",
      };
    case "promoting":
      return {
        eyebrow: "Your move",
        title: "Choose your promotion piece",
        text: "Pick the piece that finishes the combination.",
        tone: "accent",
      };
    case "waiting":
      return {
        eyebrow: "Good move",
        title: "Opponent is replying…",
        text: "Stay sharp — the forced line continues.",
        tone: "neutral",
      };
    case "solved":
      return cleanSolve
        ? {
            eyebrow: "Puzzle complete",
            title: "Brilliant — you found it.",
            text: "A clean solve. Every move in the line was forced.",
            tone: "success",
          }
        : {
            eyebrow: "Puzzle complete",
            title: "Solved — nicely fought.",
            text: "You found the finish after a nudge. Try the next one unaided.",
            tone: "success",
          };
    case "failed":
      return {
        eyebrow: "Not quite",
        title: "That isn't the winning move.",
        text: "Reset the position and look again. Every move in a puzzle is the only move.",
        tone: "danger",
      };
    case "revealed":
      return {
        eyebrow: "Solution revealed",
        title: "Here's how the line runs.",
        text: "Step through the moves on the board, then take on a fresh puzzle.",
        tone: "revealed",
      };
    case "solving":
    default:
      if (hintLevel === 1) {
        return {
          eyebrow: "Hint 1 of 2",
          title: "Look at the highlighted piece",
          text: "It has the key move in this position.",
          tone: "hint",
        };
      }
      if (hintLevel >= 2) {
        return {
          eyebrow: "Hint 2 of 2",
          title: "Follow the arrow",
          text: "The winning move is drawn on the board.",
          tone: "hint",
        };
      }
      return {
        eyebrow: "Your move",
        title: "Find the only winning move",
        text: "Look for checks, captures and threats. There is no rush.",
        tone: "accent",
      };
  }
}

function TrainerInner({
  puzzle,
  plan,
  queue,
  queueIndex,
  allPuzzles,
  openingCounts,
  openingFilter,
  difficulty,
  progress,
  onOpeningChange,
  onDifficultyChange,
  onReshuffle,
  onSelectPuzzle,
  onPrev,
  onNext,
  onAttempt,
  onOpenLibrary,
}: TrainerInnerProps) {

  // Refs keep chessground callbacks and delayed opponent replies on fresh state.
  const chessRef = useRef<Chess>(new Chess(puzzle.fen));
  const phaseRef = useRef<PuzzlePhase>("loading");
  const cursorRef = useRef(0);
  const timersRef = useRef<number[]>([]);
  const hintsUsedRef = useRef(0);
  const assistedRef = useRef(false);

  const [phase, setPhaseState] = useState<PuzzlePhase>("loading");
  const [fen, setFen] = useState(puzzle.fen);
  const [lastMove, setLastMove] = useState<[Key, Key] | null>(null);
  const [check, setCheck] = useState(false);
  const [cursor, setCursorState] = useState(0);
  const [hintLevel, setHintLevel] = useState(0);
  const [mistake, setMistake] = useState(false);
  const [promotion, setPromotion] = useState<PromotionRequest | null>(null);
  const [resetNonce, setResetNonce] = useState(0);
  const [orientation, setOrientation] = useState<BoardColor>(plan.playerColor);
  const [boardTheme, setBoardTheme] = useState<BoardTheme>(loadBoardTheme);
  const [pieceSet, setPieceSet] = useState<PieceSetId>(loadPieceSet);

  function setPhase(next: PuzzlePhase) {
    phaseRef.current = next;
    setPhaseState(next);
  }

  function setCursor(next: number) {
    cursorRef.current = next;
    setCursorState(next);
  }

  function clearTimers() {
    for (const timer of timersRef.current) window.clearTimeout(timer);
    timersRef.current = [];
  }

  function schedule(callback: () => void, delay: number) {
    const timer = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((id) => id !== timer);
      callback();
    }, delay);
    timersRef.current.push(timer);
  }

  /** Reset to the puzzle FEN, then let the opponent play the forced first ply. */
  function beginPuzzle(delay = 420) {
    clearTimers();
    const chess = new Chess(puzzle.fen);
    chessRef.current = chess;
    setCursor(0);
    setFen(chess.fen());
    setLastMove(null);
    setCheck(false);
    setHintLevel(0);
    hintsUsedRef.current = 0;
    assistedRef.current = false;
    setMistake(false);
    setPromotion(null);
    setResetNonce((value) => value + 1);
    setPhase("loading");

    schedule(() => {
      const first = plan.moves[0];
      if (!first) {
        setPhase("solving");
        return;
      }
      try {
        chess.move(first.uci);
      } catch {
        setPhase("solving");
        return;
      }
      setFen(chess.fen());
      setLastMove([first.from, first.to]);
      setCheck(chess.inCheck());
      setPhase("solving");
    }, delay);
  }

  useEffect(() => {
    beginPuzzle(420);
    return () => clearTimers();
    // The parent remounts Trainer with a key when the puzzle changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [puzzle.id]);

  useEffect(() => {
    try {
      window.localStorage.setItem(BOARD_THEME_KEY, boardTheme);
    } catch {
      // ignore
    }
  }, [boardTheme]);

  useEffect(() => {
    try {
      window.localStorage.setItem(PIECE_SET_KEY, pieceSet);
    } catch {
      // ignore
    }
  }, [pieceSet]);

  function attemptMove(from: Key, to: Key, promotionPiece?: PromotionPiece) {
    const chess = chessRef.current;
    let move;
    try {
      move = chess.move({ from, to, promotion: promotionPiece });
    } catch {
      setResetNonce((value) => value + 1);
      return;
    }

    const nextIndex = cursorRef.current + 1;
    const expected = plan.moves[nextIndex];
    const playedUci = `${move.from}${move.to}${move.promotion ?? ""}`;
    const alternateMate = Boolean(expected?.isMate && chess.isCheckmate());
    const correct = Boolean(expected && (playedUci === expected.uci || alternateMate));

    setPromotion(null);
    setHintLevel(0);
    setFen(chess.fen());
    setLastMove([from, to]);
    setCheck(chess.inCheck());

    if (!correct) {
      assistedRef.current = true;
      setMistake(true);
      setPhase("failed");
      onAttempt(puzzle.id, "failed", { clean: false, hintsUsed: hintsUsedRef.current });
      return;
    }

    setCursor(nextIndex);

    // Final solver move: the puzzle is complete.
    if (nextIndex >= plan.moves.length - 1) {
      setPhase("solved");
      onAttempt(puzzle.id, "solved", {
        clean: !assistedRef.current && hintsUsedRef.current === 0,
        hintsUsed: hintsUsedRef.current,
      });
      return;
    }

    // Otherwise the opponent answers with the next forced ply.
    setPhase("waiting");
    schedule(() => {
      const reply = plan.moves[nextIndex + 1];
      if (!reply) {
        setPhase("solved");
        return;
      }
      try {
        chess.move(reply.uci);
      } catch {
        setPhase("solving");
        return;
      }
      setCursor(nextIndex + 1);
      setFen(chess.fen());
      setLastMove([reply.from, reply.to]);
      setCheck(chess.inCheck());
      setPhase("solving");
    }, 560);
  }

  function handleBoardMove(from: Key, to: Key) {
    if (phaseRef.current !== "solving") return;

    if (isPromotionMove(chessRef.current.fen(), from, to)) {
      setPromotion({ from, to, color: plan.playerColor });
      setPhase("promoting");
      return;
    }
    attemptMove(from, to);
  }

  function handlePromote(piece: PromotionPiece) {
    if (!promotion) return;
    const pending = promotion;
    setPromotion(null);
    setPhase("solving");
    attemptMove(pending.from, pending.to, piece);
  }

  function handleCancelPromotion() {
    setPromotion(null);
    setResetNonce((value) => value + 1);
    setPhase("solving");
  }

  function handleRetry() {
    if (phaseRef.current === "loading") return;
    beginPuzzle(360);
  }

  function handleHint() {
    if (phaseRef.current !== "solving") return;
    const next = Math.min(hintLevel + 1, 2);
    if (next === hintLevel) return;
    if (next === 1) hintsUsedRef.current += 1;
    setHintLevel(next);
  }

  function handleReveal() {
    const current = phaseRef.current;
    if (current === "solved" || current === "revealed" || current === "loading") return;

    clearTimers();
    const chess = new Chess(puzzle.fen);
    for (const move of plan.moves) {
      try {
        chess.move(move.uci);
      } catch {
        break;
      }
    }
    chessRef.current = chess;
    const lastIndex = plan.moves.length - 1;
    const last = plan.moves[lastIndex];
    setCursor(lastIndex);
    setFen(chess.fen());
    setLastMove([last.from, last.to]);
    setCheck(chess.inCheck());
    setHintLevel(0);
    setMistake(false);
    setPromotion(null);
    assistedRef.current = true;
    setPhase("revealed");
    onAttempt(puzzle.id, "revealed", { clean: false, hintsUsed: hintsUsedRef.current });
  }

  const dests = useMemo(
    () => (phase === "solving" ? getDests(fen) : new Map<Key, Key[]>()),
    [fen, phase],
  );

  const hintShape: HintShape | null = useMemo(() => {
    if (phase !== "solving" || hintLevel === 0) return null;
    const expected = plan.moves[cursor + 1];
    if (!expected) return null;
    return hintLevel === 1
      ? { orig: expected.from }
      : { orig: expected.from, dest: expected.to };
  }, [phase, hintLevel, cursor, plan.moves]);

  const turnColor = useMemo(() => colorFromTurn(fen.split(" ")[1] === "w" ? "w" : "b"), [fen]);
  const material = useMemo(() => getMaterialBalance(fen), [fen]);
  const cleanSolve = !assistedRef.current && hintsUsedRef.current === 0;
  const feedback = buildFeedback(phase, hintLevel, cleanSolve);

  const visibleThrough =
    phase === "solved" || phase === "revealed"
      ? plan.moves.length - 1
      : phase === "loading"
        ? -1
        : cursor;

  const movableColor = phase === "solving" ? plan.playerColor : undefined;
  const orientationColor: BoardColor = orientation;
  const topColor = oppositeColor(orientationColor);
  const bottomColor = orientationColor;

  const showTurnIndicator =
    phase === "loading" || phase === "solving" || phase === "promoting" || phase === "waiting";
  const activeColor = showTurnIndicator ? turnColor : null;

  const queueLength = queue.length;
  const positionLabel = `${queueIndex + 1} / ${queueLength}`;

  const upNext = useMemo(() => {
    if (queue.length <= 1) return [];
    return Array.from({ length: Math.min(3, queue.length - 1) }, (_, offset) => {
      const itemIndex = (queueIndex + 1 + offset) % queue.length;
      return { puzzle: queue[itemIndex], index: itemIndex };
    });
  }, [queue, queueIndex]);

  const solvedByOpening = useMemo(() => {
    const result: Record<OpeningFilter, number> = { all: 0, caro: 0, colle: 0 };
    for (const item of allPuzzles) {
      if (progress.attempts[item.id]?.solved) {
        result.all += 1;
        result[item.opening] += 1;
      }
    }
    return result;
  }, [allPuzzles, progress.attempts]);

  const repertoireOptions: ReadonlyArray<{
    id: OpeningFilter;
    name: string;
    sub: string;
    monogram: string;
    total: number;
  }> = [
    {
      id: "all",
      name: "Mixed session",
      sub: "Both openings, interleaved",
      monogram: "∞",
      total: openingCounts.caro + openingCounts.colle,
    },
    {
      id: "caro",
      name: OPENINGS.caro.name,
      sub: OPENINGS.caro.moves,
      monogram: OPENINGS.caro.monogram,
      total: openingCounts.caro,
    },
    {
      id: "colle",
      name: OPENINGS.colle.name,
      sub: OPENINGS.colle.moves,
      monogram: OPENINGS.colle.monogram,
      total: openingCounts.colle,
    },
  ];

  const lineStatus =
    phase === "solved" || phase === "revealed"
      ? "Complete"
      : phase === "loading"
        ? "Get ready"
        : `${Math.max(0, cursor + 1)} of ${plan.moves.length} plies`;

  const playerBar = (color: BoardColor) => {
    const isPlayer = color === plan.playerColor;
    const advantage = color === "white" ? material : -material;
    const isActive = activeColor === color;
    return (
      <div className={`player-strip${isActive ? " is-active" : ""}`}>
        <div className={`player-avatar ${isPlayer ? "is-player" : "is-opponent"}`}>
          {isPlayer ? "YOU" : "LK"}
        </div>
        <div className="player-info">
          <div className="player-name-row">
            <span className="player-name">{isPlayer ? "You" : "Opponent"}</span>
            {isActive && (
              <span className={`turn-dot ${color}`} title={`${capitalize(color)} to move`} />
            )}
            {advantage > 0 && <span className="material-badge">+{advantage}</span>}
          </div>
          <span className="player-sub">
            {isPlayer ? `Playing ${capitalize(color)}` : `Lichess puzzle · ${puzzle.rating}`}
          </span>
        </div>
        <span className={`side-swatch ${color}`} aria-label={capitalize(color)} />
      </div>
    );
  };

  // The board column places the side at the bottom of the current orientation on top.
  // (topColor / bottomColor computed above)

  return (
    <div className="train-layout">
      <aside className="train-side train-side-left" aria-label="Session setup">
        <section className="panel repertoire-panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Your repertoire</span>
              <h2 className="panel-title">Pick your opening</h2>
            </div>
            <button type="button" className="text-link" onClick={onOpenLibrary}>
              Browse
            </button>
          </div>

          <div className="repertoire-list">
            {repertoireOptions.map((option) => {
              const active = openingFilter === option.id;
              const solved = solvedByOpening[option.id];
              const percent = option.total > 0 ? (solved / option.total) * 100 : 0;
              return (
                <button
                  key={option.id}
                  type="button"
                  className={`repertoire-item${active ? " is-active" : ""}${
                    option.id === "all" ? " is-mixed" : ""
                  }`}
                  onClick={() => onOpeningChange(option.id)}
                  aria-pressed={active}
                >
                  <span className={`repertoire-mark opening-mark-${option.id}`}>
                    {option.monogram}
                  </span>
                  <span className="repertoire-body">
                    <span className="repertoire-name">{option.name}</span>
                    <span className="repertoire-sub">{option.sub}</span>
                    {option.id !== "all" && (
                      <>
                        <span className="repertoire-progress" aria-hidden="true">
                          <span style={{ width: `${percent}%` }} />
                        </span>
                        <span className="repertoire-count">
                          {solved} solved · {option.total} puzzles
                        </span>
                      </>
                    )}
                    {option.id === "all" && (
                      <span className="repertoire-count">
                        {solved} solved · {option.total} puzzles
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="panel focus-panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Session focus</span>
              <h2 className="panel-title">Choose a difficulty</h2>
            </div>
          </div>
          <div className="difficulty-grid" role="group" aria-label="Puzzle difficulty">
            {DIFFICULTY_OPTIONS.map((option) => {
              const active = difficulty === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  className={`difficulty-option${active ? " is-active" : ""}`}
                  onClick={() => onDifficultyChange(option.id)}
                  aria-pressed={active}
                  title={option.hint}
                >
                  <span className="difficulty-label">{option.label}</span>
                  <span className="difficulty-range">{option.range}</span>
                </button>
              );
            })}
          </div>
          <div className="queue-footer">
            <span className="queue-count">
              <strong>{queueLength}</strong> in this queue
            </span>
            <button type="button" className="reshuffle-btn" onClick={onReshuffle}>
              <Shuffle size={14} aria-hidden="true" />
              Reshuffle
            </button>
          </div>
        </section>

        <div className="tip-card">
          <span className="tip-kicker">
            <Sparkles size={14} aria-hidden="true" />
            Trainer's note
          </span>
          <p>
            Every move in a Lichess puzzle is the <strong>only move</strong>. Check forcing
            moves first, then let the pattern come to you.
          </p>
        </div>
      </aside>

      <main className="train-center">
        <div className="board-column">
          {playerBar(topColor)}
          <PuzzleBoard
            fen={fen}
            orientation={orientation}
            turnColor={turnColor}
            check={check}
            lastMove={lastMove}
            movableColor={movableColor}
            dests={dests}
            hint={hintShape}
            resetNonce={resetNonce}
            theme={boardTheme}
            pieceSet={pieceSet}
            mistake={mistake}
            promotion={promotion}
            onMove={handleBoardMove}
            onPromote={handlePromote}
            onCancelPromotion={handleCancelPromotion}
          />
          {playerBar(bottomColor)}

          <div className="board-toolbar" role="toolbar" aria-label="Board controls">
            <div className="toolbar-group">
              <button
                type="button"
                className="tool-btn"
                onClick={handleRetry}
                disabled={phase === "loading"}
                title="Reset this puzzle"
              >
                <RotateCcw size={16} aria-hidden="true" />
                <span>Reset</span>
              </button>
              <button
                type="button"
                className={`tool-btn${hintLevel > 0 ? " is-lit" : ""}`}
                onClick={handleHint}
                disabled={phase !== "solving" || hintLevel >= 2}
                title="Highlight the key piece, then the winning move"
              >
                <Lightbulb size={16} aria-hidden="true" />
                <span>{hintLevel === 0 ? "Hint" : `Hint ${hintLevel}/2`}</span>
              </button>
              <button
                type="button"
                className="tool-btn"
                onClick={handleReveal}
                disabled={phase === "solved" || phase === "revealed" || phase === "loading"}
                title="Show the full solution"
              >
                <Eye size={16} aria-hidden="true" />
                <span>Solution</span>
              </button>
            </div>

            <div className="toolbar-group">
              <div className="piece-picker" role="group" aria-label="Piece set">
                {PIECE_SETS.map((set) => (
                  <button
                    key={set.id}
                    type="button"
                    className={`piece-dot${pieceSet === set.id ? " is-active" : ""}`}
                    onClick={() => setPieceSet(set.id)}
                    aria-label={`${set.label} pieces`}
                    aria-pressed={pieceSet === set.id}
                    title={`${set.label} pieces`}
                  >
                    <img
                      src={`${import.meta.env.BASE_URL}pieces/${set.id}/wN.svg`}
                      alt=""
                      width="20"
                      height="20"
                      draggable={false}
                    />
                  </button>
                ))}
              </div>
              <div className="theme-picker" role="group" aria-label="Board theme">
                {BOARD_THEMES.map((themeName) => (
                  <button
                    key={themeName}
                    type="button"
                    className={`theme-dot theme-dot-${themeName}${
                      boardTheme === themeName ? " is-active" : ""
                    }`}
                    onClick={() => setBoardTheme(themeName)}
                    aria-label={`${capitalize(themeName)} board theme`}
                    aria-pressed={boardTheme === themeName}
                    title={`${capitalize(themeName)} board`}
                  />
                ))}
              </div>
              <span className="toolbar-divider" aria-hidden="true" />
              <button
                type="button"
                className="tool-btn icon-only"
                onClick={() => setOrientation((value) => oppositeColor(value))}
                title="Flip board"
                aria-label="Flip board"
              >
                <ArrowUpDown size={17} aria-hidden="true" />
              </button>
              <a
                className="tool-btn icon-only"
                href={puzzle.url}
                target="_blank"
                rel="noreferrer"
                title="Open this puzzle on Lichess"
                aria-label="Open this puzzle on Lichess"
              >
                <ExternalLink size={16} aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="board-meta-line">
            <span className="board-puzzle-id">Puzzle #{puzzle.id}</span>
            <span className="board-meta-dot" aria-hidden="true" />
            <span>{OPENINGS[puzzle.opening].name}</span>
            <span className="board-meta-spacer" />
            <button type="button" className="board-nav-btn" onClick={onPrev} title="Previous puzzle">
              Prev
            </button>
            <button type="button" className="board-nav-btn" onClick={onNext} title="Next puzzle">
              Next
            </button>
          </div>
        </div>
      </main>

      <aside className="train-side train-side-right" aria-label="Puzzle details">
        <section className="panel puzzle-panel">
          <div className="puzzle-topline">
            <span className="opening-chip">
              <span className={`opening-mark opening-mark-${puzzle.opening}`}>
                {OPENINGS[puzzle.opening].monogram}
              </span>
              {OPENINGS[puzzle.opening].shortName}
            </span>
            <span className="puzzle-position" title="Position in the current queue">
              {positionLabel}
            </span>
          </div>

          <h1 className="puzzle-title">{puzzle.variationName}</h1>

          <div className="puzzle-meta">
            <span className="meta-pill rating-pill" title="Lichess puzzle rating">
              <span className="rating-dot" aria-hidden="true" />
              {puzzle.rating}
            </span>
            {puzzle.themes.slice(0, 4).map((theme) => (
              <span
                key={theme}
                className={`meta-pill${
                  /^mateIn\d+$/.test(theme) || theme === "mate" ? " is-accent" : ""
                }`}
                title={themeLabel(theme)}
              >
                {themeLabel(theme)}
              </span>
            ))}
            {puzzle.themes.length > 4 && (
              <span className="meta-pill is-more" title={puzzle.themes.slice(4).map(themeLabel).join(", ")}>
                +{puzzle.themes.length - 4}
              </span>
            )}
          </div>

          <div className={`feedback-card tone-${feedback.tone}`} role="status" aria-live="polite">
            <div className="feedback-icon" aria-hidden="true">
              {phase === "solved" ? (
                <CheckCircle2 size={22} />
              ) : phase === "failed" ? (
                <XCircle size={22} />
              ) : hintLevel > 0 && phase === "solving" ? (
                <Lightbulb size={22} />
              ) : phase === "loading" || phase === "waiting" ? (
                <Loader2 size={22} className="spin" />
              ) : (
                <Target size={22} />
              )}
            </div>
            <div className="feedback-copy">
              <span className="eyebrow">{feedback.eyebrow}</span>
              <h2>{feedback.title}</h2>
              <p>{feedback.text}</p>
            </div>
          </div>

          <div className="line-card">
            <div className="line-header">
              <span className="eyebrow">Solution line</span>
              <span className="line-status">{lineStatus}</span>
            </div>
            <div className="move-line" aria-label="Puzzle moves">
              {plan.moves.map((move) => {
                const revealed = move.index <= visibleThrough;
                const isNext = phase === "solving" && move.index === cursor + 1;
                return (
                  <span
                    key={move.index}
                    className={`move-token ${move.byPlayer ? "by-player" : "by-opponent"}${
                      revealed ? " is-revealed" : " is-hidden"
                    }${isNext ? " is-next" : ""}`}
                  >
                    <span className="move-number">{move.label}</span>
                    <span className="move-san">{revealed ? move.san : "•••"}</span>
                  </span>
                );
              })}
            </div>
          </div>

          <div className="panel-actions">
            {phase === "solved" ? (
              <button type="button" className="btn btn-primary btn-grow" onClick={onNext}>
                Next puzzle
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            ) : phase === "revealed" ? (
              <>
                <button type="button" className="btn btn-primary btn-grow" onClick={onNext}>
                  Next puzzle
                  <ArrowRight size={17} aria-hidden="true" />
                </button>
                <button type="button" className="btn btn-outline" onClick={handleRetry}>
                  <RotateCcw size={16} aria-hidden="true" />
                  Try again
                </button>
              </>
            ) : phase === "failed" ? (
              <>
                <button type="button" className="btn btn-primary btn-grow" onClick={handleRetry}>
                  <RotateCcw size={16} aria-hidden="true" />
                  Try again
                </button>
                <button type="button" className="btn btn-outline" onClick={handleReveal}>
                  Show solution
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-outline btn-grow"
                  onClick={handleReveal}
                  disabled={phase === "loading"}
                >
                  <Eye size={16} aria-hidden="true" />
                  Reveal solution
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-square"
                  onClick={onNext}
                  title="Skip to next puzzle"
                  aria-label="Skip to next puzzle"
                >
                  <SkipForward size={17} aria-hidden="true" />
                </button>
              </>
            )}
          </div>

          <div className="puzzle-footer">
            <span className="puzzle-id-label">
              Puzzle <strong>#{puzzle.id}</strong>
            </span>
            <a href={puzzle.url} target="_blank" rel="noreferrer" className="text-link">
              View on Lichess
              <ExternalLink size={13} aria-hidden="true" />
            </a>
          </div>
        </section>

        <section className="panel upnext-panel">
          <div className="upnext-header">
            <div>
              <span className="eyebrow">Keep going</span>
              <h2 className="panel-title">Up next</h2>
            </div>
            <span className="upnext-count">{Math.max(0, queueLength - 1)} left</span>
          </div>
          {upNext.length > 0 ? (
            <div className="upnext-list">
              {upNext.map(({ puzzle: nextPuzzle }, offset) => {
                const solved = Boolean(progress.attempts[nextPuzzle.id]?.solved);
                return (
                  <button
                    key={nextPuzzle.id}
                    type="button"
                    className="upnext-item"
                    onClick={() => onSelectPuzzle(nextPuzzle.id)}
                  >
                    <span className="upnext-number">{String(offset + 1).padStart(2, "0")}</span>
                    <span className="upnext-main">
                      <span className="upnext-title">
                        {shortVariationName(nextPuzzle.variationName)}
                      </span>
                      <span className="upnext-sub">
                        {OPENINGS[nextPuzzle.opening].shortName} · {nextPuzzle.rating}
                      </span>
                    </span>
                    {solved ? (
                      <CheckCircle2 size={18} className="upnext-solved" aria-label="Solved" />
                    ) : (
                      <ChevronRight size={18} className="upnext-arrow" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="empty-note">
              This queue has just one puzzle. Try another opening or difficulty for more.
            </p>
          )}
        </section>
      </aside>
    </div>
  );
}

/**
 * Computes the puzzle's chess.js solution plan on first open (cached on the
 * puzzle object afterwards). Doing this here — instead of for the whole
 * dataset at startup — keeps the board from waiting on ~1,700 replays.
 */
export function Trainer(props: TrainerProps) {
  let plan: PuzzlePlan;
  try {
    plan = getPuzzlePlan(props.puzzle);
  } catch (error) {
    console.warn(`Puzzle ${props.puzzle.id} could not be loaded:`, error);
    return (
      <div className="empty-queue panel" role="alert">
        <h1>This puzzle couldn’t be loaded</h1>
        <p>Its saved solution line is invalid. Skip ahead — the next puzzle is ready.</p>
        <button type="button" className="btn btn-primary" onClick={props.onNext}>
          Next puzzle
          <ArrowRight size={17} aria-hidden="true" />
        </button>
      </div>
    );
  }
  return <TrainerInner {...props} plan={plan} />;
}
