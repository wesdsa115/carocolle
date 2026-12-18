import { useCallback, useEffect, useState } from "react";
import type { AttemptOutcome, AttemptRecord, ProgressState } from "../types";

const STORAGE_KEY = "carocolle.progress.v1";

export const EMPTY_PROGRESS: ProgressState = {
  attempts: {},
  streak: 0,
  bestStreak: 0,
  seenPuzzleIds: [],
};

export interface SolveMeta {
  clean: boolean;
  hintsUsed?: number;
}

function loadProgress(): ProgressState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<ProgressState> | null;
    if (!parsed || typeof parsed !== "object") return EMPTY_PROGRESS;

    const attempts: Record<string, AttemptRecord> = {};
    if (parsed.attempts && typeof parsed.attempts === "object") {
      for (const [id, value] of Object.entries(parsed.attempts)) {
        if (!value || typeof value !== "object") continue;
        const record = value as Partial<AttemptRecord>;
        attempts[id] = {
          attempts: Number(record.attempts) || 0,
          solved: Boolean(record.solved),
          clean: Boolean(record.clean),
          revealed: Boolean(record.revealed),
          failedOnce: Boolean(record.failedOnce),
          hintsUsed: Number(record.hintsUsed) || 0,
          lastPlayedAt: Number(record.lastPlayedAt) || 0,
          solvedAt: record.solvedAt ? Number(record.solvedAt) : undefined,
        };
      }
    }

    const seenPuzzleIds = Array.isArray(parsed.seenPuzzleIds)
      ? [...new Set(parsed.seenPuzzleIds.filter((id): id is string => typeof id === "string"))]
      : [];

    return {
      attempts,
      streak: Math.max(0, Number(parsed.streak) || 0),
      bestStreak: Math.max(0, Number(parsed.bestStreak) || 0),
      seenPuzzleIds,
    };
  } catch {
    return EMPTY_PROGRESS;
  }
}

function applyOutcome(
  previous: ProgressState,
  puzzleId: string,
  outcome: AttemptOutcome,
  meta?: SolveMeta,
): ProgressState {
  const now = Date.now();
  const existing = previous.attempts[puzzleId];
  const base: AttemptRecord = existing ?? {
    attempts: 0,
    solved: false,
    clean: false,
    revealed: false,
    failedOnce: false,
    hintsUsed: 0,
    lastPlayedAt: now,
  };

  const hintsUsed = Math.max(base.hintsUsed, meta?.hintsUsed ?? 0);
  const nextBase: AttemptRecord = {
    ...base,
    attempts: base.attempts + 1,
    hintsUsed,
    lastPlayedAt: now,
  };

  if (outcome === "failed") {
    return {
      ...previous,
      streak: 0,
      attempts: {
        ...previous.attempts,
        [puzzleId]: { ...nextBase, failedOnce: true },
      },
    };
  }

  if (outcome === "revealed") {
    return {
      ...previous,
      streak: 0,
      attempts: {
        ...previous.attempts,
        [puzzleId]: { ...nextBase, failedOnce: true, revealed: true },
      },
    };
  }

  const clean = Boolean(meta?.clean);
  const wasSolved = base.solved;
  let streak = previous.streak;
  if (!wasSolved) {
    streak = clean ? previous.streak + 1 : 0;
  }

  return {
    ...previous,
    attempts: {
      ...previous.attempts,
      [puzzleId]: {
        ...nextBase,
        solved: true,
        clean: base.clean || clean,
        solvedAt: base.solvedAt ?? now,
      },
    },
    streak,
    bestStreak: Math.max(previous.bestStreak, streak),
  };
}

export function useProgress() {
  const [progress, setProgress] = useState<ProgressState>(() =>
    typeof window === "undefined" ? EMPTY_PROGRESS : loadProgress(),
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch {
      // Private-mode / full-storage browsers: training still works in memory.
    }
  }, [progress]);

  const recordOutcome = useCallback(
    (puzzleId: string, outcome: AttemptOutcome, meta?: SolveMeta) => {
      setProgress((previous) => applyOutcome(previous, puzzleId, outcome, meta));
    },
    [],
  );

  const markSeen = useCallback((puzzleId: string) => {
    setProgress((previous) => {
      if (previous.seenPuzzleIds.includes(puzzleId)) return previous;
      return { ...previous, seenPuzzleIds: [...previous.seenPuzzleIds, puzzleId] };
    });
  }, []);

  /** Forget the no-repeat history for specific puzzles (streak/attempts untouched). */
  const resetSeen = useCallback((puzzleIds: string[]) => {
    if (puzzleIds.length === 0) return;
    const clearing = new Set(puzzleIds);
    setProgress((previous) => {
      const next = previous.seenPuzzleIds.filter((id) => !clearing.has(id));
      return next.length === previous.seenPuzzleIds.length
        ? previous
        : { ...previous, seenPuzzleIds: next };
    });
  }, []);

  const resetProgress = useCallback(() => {
    setProgress(EMPTY_PROGRESS);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  return { progress, recordOutcome, markSeen, resetSeen, resetProgress };
}
