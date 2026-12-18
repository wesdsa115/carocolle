import { useMemo } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  Flame,
  Play,
  RotateCcw,
  Sparkles,
  Target,
  Trash2,
  Trophy,
  XCircle,
} from "lucide-react";
import {
  DIFFICULTY_OPTIONS,
  difficultyOf,
  formatPercent,
  formatRelativeTime,
} from "../lib/format";
import { OPENING_LIST, OPENINGS } from "../data/puzzles";
import type {
  AttemptRecord,
  OpeningFilter,
  OpeningId,
  ProgressState,
  Puzzle,
} from "../types";

interface ProgressViewProps {
  puzzles: Puzzle[];
  puzzlesById: Map<string, Puzzle>;
  progress: ProgressState;
  onOpenPuzzle: (puzzleId: string) => void;
  onPracticeOpening: (opening: OpeningFilter) => void;
  onStartTraining: () => void;
  onResetProgress: () => void;
}

interface OpeningStat {
  total: number;
  solved: number;
  attempted: number;
  accuracy: number;
  mastery: number;
}

interface ActivityItem {
  puzzle: Puzzle;
  record: AttemptRecord;
}

function statusOf(record: AttemptRecord): {
  label: string;
  icon: "solved" | "revealed" | "failed";
} {
  if (record.solved) return { label: record.clean ? "Solved" : "Solved · assisted", icon: "solved" };
  if (record.revealed) return { label: "Solution revealed", icon: "revealed" };
  return { label: "Needs another look", icon: "failed" };
}

export function ProgressView({
  puzzles,
  puzzlesById,
  progress,
  onOpenPuzzle,
  onPracticeOpening,
  onStartTraining,
  onResetProgress,
}: ProgressViewProps) {
  const stats = useMemo(() => {
    const total = puzzles.length;
    let solved = 0;
    let cleanSolved = 0;
    let attempted = 0;

    for (const puzzle of puzzles) {
      const record = progress.attempts[puzzle.id];
      if (!record) continue;
      attempted += 1;
      if (record.solved) {
        solved += 1;
        if (record.clean) cleanSolved += 1;
      }
    }

    const accuracy = attempted > 0 ? (solved / attempted) * 100 : 0;
    const firstTryRate = solved > 0 ? (cleanSolved / solved) * 100 : 0;
    const mastery = total > 0 ? (solved / total) * 100 : 0;

    const openingStats: Record<OpeningId, OpeningStat> = {
      caro: { total: 0, solved: 0, attempted: 0, accuracy: 0, mastery: 0 },
      colle: { total: 0, solved: 0, attempted: 0, accuracy: 0, mastery: 0 },
    };

    const levelStats = {
      easy: { total: 0, solved: 0 },
      medium: { total: 0, solved: 0 },
      hard: { total: 0, solved: 0 },
    };

    for (const puzzle of puzzles) {
      const record = progress.attempts[puzzle.id];
      const opening = openingStats[puzzle.opening];
      opening.total += 1;
      if (record) opening.attempted += 1;
      if (record?.solved) opening.solved += 1;

      const level = difficultyOf(puzzle.rating);
      levelStats[level].total += 1;
      if (record?.solved) levelStats[level].solved += 1;
    }

    for (const opening of OPENING_LIST) {
      const entry = openingStats[opening.id];
      entry.accuracy = entry.attempted > 0 ? (entry.solved / entry.attempted) * 100 : 0;
      entry.mastery = entry.total > 0 ? (entry.solved / entry.total) * 100 : 0;
    }

    return {
      total,
      solved,
      cleanSolved,
      attempted,
      accuracy,
      firstTryRate,
      mastery,
      openingStats,
      levelStats,
    };
  }, [puzzles, progress.attempts]);

  const recentActivity: ActivityItem[] = useMemo(() => {
    return Object.entries(progress.attempts)
      .map(([id, record]) => {
        const puzzle = puzzlesById.get(id);
        return puzzle ? { puzzle, record } : null;
      })
      .filter((item): item is ActivityItem => item !== null)
      .sort((a, b) => b.record.lastPlayedAt - a.record.lastPlayedAt)
      .slice(0, 6);
  }, [progress.attempts, puzzlesById]);

  const hasActivity = stats.attempted > 0;

  return (
    <div className="page progress-page">
      <div className="page-heading progress-heading">
        <div>
          <span className="eyebrow">Your training log</span>
          <h1>
            Small steps, <em>sharp patterns.</em>
          </h1>
          <p>
            Your progress is saved locally in this browser. Every clean solve builds your streak;
            every mistake is a pattern waiting to be learned.
          </p>
        </div>
        {hasActivity && (
          <button
            type="button"
            className="btn btn-quiet-danger"
            onClick={() => {
              if (window.confirm("Reset all of your CaroColle progress? This cannot be undone.")) {
                onResetProgress();
              }
            }}
          >
            <Trash2 size={15} aria-hidden="true" />
            Reset progress
          </button>
        )}
      </div>

      <div className="stat-grid">
        <section className="stat-card stat-card-hero">
          <div className="stat-copy">
            <span className="eyebrow">Puzzles solved</span>
            <div className="stat-value">
              {stats.solved}
              <span> / {stats.total}</span>
            </div>
            <p>{formatPercent(stats.mastery)} of your repertoire mastered</p>
          </div>
          <div
            className="progress-ring"
            style={{
              background: `conic-gradient(var(--accent) ${stats.mastery * 3.6}deg, rgba(255, 255, 255, 0.14) 0deg)`,
            }}
            aria-hidden="true"
          >
            <div className="progress-ring-inner">
              <Trophy size={18} />
              <span>{Math.round(stats.mastery)}%</span>
            </div>
          </div>
        </section>

        <section className="stat-card">
          <div className="stat-icon stat-icon-green">
            <Target size={19} aria-hidden="true" />
          </div>
          <span className="eyebrow">Accuracy</span>
          <div className="stat-value">{formatPercent(stats.accuracy)}</div>
          <p>
            {stats.solved} solved of {stats.attempted} attempted
          </p>
        </section>

        <section className="stat-card">
          <div className="stat-icon stat-icon-orange">
            <Flame size={19} aria-hidden="true" />
          </div>
          <span className="eyebrow">Solve streak</span>
          <div className="stat-value">{progress.streak}</div>
          <p>Best run: {progress.bestStreak} clean solves</p>
        </section>

        <section className="stat-card">
          <div className="stat-icon stat-icon-gold">
            <Sparkles size={19} aria-hidden="true" />
          </div>
          <span className="eyebrow">First-try rate</span>
          <div className="stat-value">{formatPercent(stats.firstTryRate)}</div>
          <p>
            {stats.cleanSolved} clean {stats.cleanSolved === 1 ? "solve" : "solves"} · no hints
          </p>
        </section>
      </div>

      <div className="progress-breakdown-grid">
        <section className="panel breakdown-panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Repertoire</span>
              <h2 className="panel-title">Progress by opening</h2>
            </div>
            <span className="panel-note">Solved / total</span>
          </div>

          <div className="opening-stat-list">
            {OPENING_LIST.map((opening) => {
              const entry = stats.openingStats[opening.id];
              return (
                <div className="opening-stat" key={opening.id}>
                  <div className="opening-stat-head">
                    <span className={`opening-mark opening-mark-${opening.id} is-large`}>
                      {opening.monogram}
                    </span>
                    <div className="opening-stat-title">
                      <h3>{opening.name}</h3>
                      <p>{opening.tagline}</p>
                    </div>
                    <div className="opening-stat-percent">
                      <strong>{Math.round(entry.mastery)}%</strong>
                      <span>
                        {entry.solved} of {entry.total}
                      </span>
                    </div>
                  </div>
                  <div
                    className="progress-bar"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={entry.total}
                    aria-valuenow={entry.solved}
                    aria-label={`${opening.name} solved`}
                  >
                    <span style={{ width: `${entry.mastery}%` }} />
                  </div>
                  <div className="opening-stat-foot">
                    <span>
                      <strong>{entry.solved}</strong> solved
                    </span>
                    <span>
                      <strong>{entry.attempted}</strong> attempted
                    </span>
                    <span>
                      <strong>{Math.round(entry.accuracy)}%</strong> accuracy
                    </span>
                    <button
                      type="button"
                      className="text-link opening-practice-link"
                      onClick={() => onPracticeOpening(opening.id)}
                    >
                      Practice
                      <ArrowRight size={13} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="panel breakdown-panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Difficulty</span>
              <h2 className="panel-title">Progress by rating band</h2>
            </div>
            <span className="panel-note">Solved / total</span>
          </div>

          <div className="level-stat-list">
            {DIFFICULTY_OPTIONS.filter((option) => option.id !== "all").map((option) => {
              const id = option.id as Exclude<typeof option.id, "all">;
              const entry = stats.levelStats[id];
              const pct = entry.total > 0 ? (entry.solved / entry.total) * 100 : 0;
              return (
                <div className="level-stat" key={id}>
                  <div className="level-stat-head">
                    <span className={`level-dot level-dot-${id}`} aria-hidden="true" />
                    <div className="level-stat-title">
                      <strong>{option.label}</strong>
                      <span>{option.range}</span>
                    </div>
                    <span className="level-stat-count">
                      {entry.solved} / {entry.total}
                    </span>
                  </div>
                  <div
                    className="progress-bar progress-bar-thin"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={entry.total}
                    aria-valuenow={entry.solved}
                    aria-label={`${option.label} solved`}
                  >
                    <span className={`level-fill level-fill-${id}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="breakdown-tip">
            <span className="tip-kicker">
              <Sparkles size={14} aria-hidden="true" />
              How it works
            </span>
            <p>
              A <strong>clean solve</strong> means no wrong moves and no hints. It keeps your
              streak alive. Assisted solves still count toward mastery and accuracy.
            </p>
          </div>
        </section>
      </div>

      <section className="panel recent-panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">Latest attempts</span>
            <h2 className="panel-title">Recent activity</h2>
          </div>
          {recentActivity.length > 0 && (
            <span className="panel-note">Last {recentActivity.length} puzzles touched</span>
          )}
        </div>

        {recentActivity.length === 0 ? (
          <div className="recent-empty">
            <div className="recent-empty-icon">
              <Trophy size={26} aria-hidden="true" />
            </div>
            <h3>Your first solved puzzle is waiting</h3>
            <p>Start a mixed session or focus on one opening. Your results will show up here.</p>
            <button type="button" className="btn btn-primary" onClick={onStartTraining}>
              <Play size={16} aria-hidden="true" />
              Start training
            </button>
          </div>
        ) : (
          <div className="recent-list">
            {recentActivity.map(({ puzzle, record }) => {
              const status = statusOf(record);
              return (
                <button
                  key={puzzle.id}
                  type="button"
                  className="recent-item"
                  onClick={() => onOpenPuzzle(puzzle.id)}
                  aria-label={`Train ${puzzle.variationName} again`}
                >
                  <span className={`recent-status-icon recent-status-${status.icon}`}>
                    {status.icon === "solved" ? (
                      <CheckCircle2 size={18} aria-hidden="true" />
                    ) : status.icon === "revealed" ? (
                      <Eye size={18} aria-hidden="true" />
                    ) : (
                      <XCircle size={18} aria-hidden="true" />
                    )}
                  </span>
                  <span className="recent-main">
                    <span className="recent-title">{puzzle.variationName}</span>
                    <span className="recent-sub">
                      {OPENINGS[puzzle.opening].shortName} · Rating {puzzle.rating} · #{puzzle.id}
                    </span>
                  </span>
                  <span className="recent-status-text">{status.label}</span>
                  <span className="recent-time">
                    <Clock size={13} aria-hidden="true" />
                    {formatRelativeTime(record.lastPlayedAt)}
                  </span>
                  <span className="recent-go" aria-hidden="true">
                    {status.icon === "solved" ? (
                      <RotateCcw size={16} />
                    ) : (
                      <ArrowRight size={16} />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
