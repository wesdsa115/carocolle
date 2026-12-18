import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BarChart3, Flame, LibraryBig, Loader2, Swords } from "lucide-react";
import { buildQueue, loadPuzzleDataset } from "./data/puzzles";
import type { PuzzleDataset } from "./data/puzzles";
import { useProgress } from "./lib/progress";
import type { Difficulty, OpeningFilter, Puzzle, View } from "./types";
import { Trainer } from "./components/Trainer";

// Library and Progress are split into their own chunks so first paint only
// downloads the trainer (plus React/Chessground) and the puzzle JSON.
const LibraryView = lazy(() =>
  import("./components/LibraryView").then((module) => ({ default: module.LibraryView })),
);
const ProgressView = lazy(() =>
  import("./components/ProgressView").then((module) => ({ default: module.ProgressView })),
);

const NAV_ITEMS: ReadonlyArray<{
  id: View;
  label: string;
  icon: typeof Swords;
}> = [
  { id: "train", label: "Train", icon: Swords },
  { id: "library", label: "Library", icon: LibraryBig },
  { id: "progress", label: "Progress", icon: BarChart3 },
];

export default function App() {
  const [view, setView] = useState<View>("train");
  const [openingFilter, setOpeningFilter] = useState<OpeningFilter>("all");
  const [difficulty, setDifficulty] = useState<Difficulty>("all");
  // Random per page load so every visit starts on a different puzzle.
  const [shuffleSeed, setShuffleSeed] = useState(() => Math.floor(Math.random() * 2 ** 31));
  const [selectedId, setSelectedId] = useState<string>("");
  const [dataset, setDataset] = useState<PuzzleDataset | null>(null);
  const [datasetError, setDatasetError] = useState<string | null>(null);
  const [datasetRetry, setDatasetRetry] = useState(0);
  const { progress, recordOutcome, markSeen, resetSeen, resetProgress } = useProgress();
  const seenSet = useMemo(() => new Set(progress.seenPuzzleIds), [progress.seenPuzzleIds]);
  // Latest seen set for queue building. The queue memo intentionally does NOT
  // depend on seen changes (that would reshuffle every time a puzzle is
  // marked seen, changing the current puzzle under the user).
  const seenSetRef = useRef(seenSet);
  seenSetRef.current = seenSet;

  useEffect(() => {
    let cancelled = false;
    setDatasetError(null);
    loadPuzzleDataset()
      .then((data) => {
        if (!cancelled) setDataset(data);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setDatasetError(
            error instanceof Error ? error.message : "Unexpected error while loading puzzles.",
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [datasetRetry]);

  const { queue, resetPoolIds } = useMemo(
    () =>
      dataset
        ? buildQueue(dataset.puzzles, {
            opening: openingFilter,
            difficulty,
            seed: shuffleSeed,
            excludeIds: seenSetRef.current,
          })
        : { queue: [] as Puzzle[], resetPoolIds: [] as string[] },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dataset, openingFilter, difficulty, shuffleSeed],
  );

  // Pool exhausted: forget those puzzles so they can be served again.
  useEffect(() => {
    if (resetPoolIds.length > 0) resetSeen(resetPoolIds);
  }, [resetPoolIds, resetSeen]);

  // Keep a valid selection whenever the queue changes shape (new filter, shuffle, etc.).
  useEffect(() => {
    if (queue.length === 0) return;
    if (!queue.some((puzzle) => puzzle.id === selectedId)) {
      setSelectedId(queue[0].id);
    }
  }, [queue, selectedId]);

  // A puzzle counts as seen once it has been shown in training.
  useEffect(() => {
    if (selectedId) markSeen(selectedId);
  }, [selectedId, markSeen]);

  const currentIndex = queue.findIndex((puzzle) => puzzle.id === selectedId);
  const currentPuzzle = currentIndex >= 0 ? queue[currentIndex] : (queue[0] ?? null);
  const currentQueueIndex = currentIndex >= 0 ? currentIndex : 0;

  const scrollToTop = () => window.scrollTo({ top: 0, left: 0, behavior: "auto" });

  const goToView = (next: View) => {
    setView(next);
    scrollToTop();
  };

  const handleOpeningChange = (opening: OpeningFilter) => {
    setOpeningFilter(opening);
    setView("train");
  };

  const handleDifficultyChange = (next: Difficulty) => {
    setDifficulty(next);
  };

  const handleReshuffle = () => {
    setShuffleSeed((value) => value + 1 + Math.floor(Math.random() * 1000));
  };

  const handlePrev = () => {
    if (queue.length === 0) return;
    const previousIndex = (currentQueueIndex - 1 + queue.length) % queue.length;
    setSelectedId(queue[previousIndex].id);
  };

  const handleNext = () => {
    if (queue.length === 0) return;
    const nextIndex = (currentQueueIndex + 1) % queue.length;
    setSelectedId(queue[nextIndex].id);
  };

  const handleSelectPuzzle = useCallback(
    (puzzleId: string) => {
      const inCurrentQueue = queue.some((puzzle) => puzzle.id === puzzleId);
      if (!inCurrentQueue) {
        setOpeningFilter("all");
        setDifficulty("all");
      }
      setSelectedId(puzzleId);
      setView("train");
      scrollToTop();
    },
    [queue],
  );

  const handlePracticeOpening = useCallback(
    (opening: OpeningFilter) => {
      const nextQueue = buildQueue(dataset?.puzzles ?? [], {
        opening,
        difficulty: "all",
        seed: shuffleSeed,
        excludeIds: seenSet,
      }).queue;
      setOpeningFilter(opening);
      setDifficulty("all");
      setSelectedId(nextQueue[0]?.id ?? "");
      setView("train");
      scrollToTop();
    },
    [dataset, shuffleSeed],
  );

  const handleStartTraining = () => {
    setView("train");
    scrollToTop();
  };

  return (
    <div className="app-shell">
      <div className="app-backdrop" aria-hidden="true">
        <span className="backdrop-orb backdrop-orb-one" />
        <span className="backdrop-orb backdrop-orb-two" />
        <span className="backdrop-grid" />
      </div>

      <header className="app-header">
        <div className="app-header-inner">
          <button
            type="button"
            className="brand"
            onClick={() => goToView("train")}
            aria-label="CaroColle home"
          >
            <span className="brand-mark" aria-hidden="true">
              <span className="brand-knight">♞</span>
              <span className="brand-dot" />
            </span>
            <span className="brand-text">
              <span className="brand-name">CaroColle</span>
              <span className="brand-tag">Opening Lab</span>
            </span>
          </button>

          <nav className="main-nav" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-item${active ? " is-active" : ""}`}
                  onClick={() => goToView(item.id)}
                  aria-current={active ? "page" : undefined}
                >
                  <Icon size={16} aria-hidden="true" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="header-right">
            <button
              type="button"
              className="streak-chip"
              onClick={() => goToView("progress")}
              title="Consecutive clean solves. View your progress."
            >
              <span className="streak-icon" aria-hidden="true">
                <Flame size={16} />
              </span>
              <span className="streak-copy">
                <strong>{progress.streak}</strong>
                <span>solve streak</span>
              </span>
            </button>
          </div>
        </div>
      </header>

      <div className="app-content">
        {!dataset &&
          (datasetError ? (
            <div className="empty-queue panel dataset-state" role="alert">
              <h1>Puzzles couldn't load</h1>
              <p>{datasetError}</p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setDatasetRetry((value) => value + 1)}
              >
                Try again
              </button>
            </div>
          ) : (
            <div className="empty-queue panel dataset-state" role="status">
              <Loader2 className="spin dataset-spinner" size={30} aria-hidden="true" />
              <h1>Loading puzzles…</h1>
              <p>Preparing your Caro-Kann and Colle training set.</p>
            </div>
          ))}

        {dataset && view === "train" &&
          (currentPuzzle ? (
            <Trainer
              key={currentPuzzle.id}
              puzzle={currentPuzzle}
              queue={queue}
              queueIndex={currentQueueIndex}
              allPuzzles={dataset.puzzles}
              openingCounts={dataset.openingCounts}
              openingFilter={openingFilter}
              difficulty={difficulty}
              progress={progress}
              onOpeningChange={handleOpeningChange}
              onDifficultyChange={handleDifficultyChange}
              onReshuffle={handleReshuffle}
              onSelectPuzzle={handleSelectPuzzle}
              onPrev={handlePrev}
              onNext={handleNext}
              onAttempt={recordOutcome}
              onOpenLibrary={() => goToView("library")}
            />
          ) : (
            <div className="empty-queue panel">
              <h1>No puzzles in this queue</h1>
              <p>Reset your session focus to see the full Caro-Kann and Colle repertoire.</p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handlePracticeOpening("all")}
              >
                Show all puzzles
              </button>
            </div>
          ))}

        {dataset && view === "library" && (
          <Suspense
            fallback={
              <div className="panel view-loading" role="status">
                <Loader2 className="spin" size={22} aria-hidden="true" />
                <span>Loading library…</span>
              </div>
            }
          >
            <LibraryView
              puzzles={dataset.puzzles}
              openingCounts={dataset.openingCounts}
              themeOptions={dataset.themeOptions}
              progress={progress}
              initialOpening={openingFilter}
              initialDifficulty={difficulty}
              onTrain={handleSelectPuzzle}
              onResume={() => goToView("train")}
            />
          </Suspense>
        )}

        {dataset && view === "progress" && (
          <Suspense
            fallback={
              <div className="panel view-loading" role="status">
                <Loader2 className="spin" size={22} aria-hidden="true" />
                <span>Loading progress…</span>
              </div>
            }
          >
            <ProgressView
              puzzles={dataset.puzzles}
              puzzlesById={dataset.byId}
              progress={progress}
              onOpenPuzzle={handleSelectPuzzle}
              onPracticeOpening={handlePracticeOpening}
              onStartTraining={handleStartTraining}
              onResetProgress={resetProgress}
            />
          </Suspense>
        )}
      </div>

      <footer className="app-footer">
        <span>CaroColle · Opening Lab</span>
        <span className="footer-dot" aria-hidden="true" />
        <span>Real puzzles from the Lichess database</span>
        <span className="footer-dot" aria-hidden="true" />
        <span>Chessground + chess.js</span>
      </footer>
    </div>
  );
}
