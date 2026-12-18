import { useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  Play,
  RotateCcw,
  Search,
  SearchX,
  X,
} from "lucide-react";
import {
  DIFFICULTY_OPTIONS,
  difficultyLabel,
  difficultyOf,
  matchesDifficulty,
  themeLabel,
} from "../lib/format";
import { OPENINGS } from "../data/puzzles";
import type { ThemeOption } from "../data/puzzles";
import type {
  AttemptRecord,
  Difficulty,
  OpeningFilter,
  OpeningId,
  ProgressState,
  Puzzle,
} from "../types";

interface LibraryViewProps {
  puzzles: Puzzle[];
  openingCounts: Record<OpeningId, number>;
  themeOptions: ThemeOption[];
  progress: ProgressState;
  initialOpening: OpeningFilter;
  initialDifficulty: Difficulty;
  onTrain: (puzzleId: string) => void;
  onResume: () => void;
}

const PAGE_SIZE = 10;

function statusFor(attempt: AttemptRecord | undefined): {
  label: string;
  className: string;
} {
  if (!attempt) return { label: "New", className: "new" };
  if (attempt.solved) {
    return { label: attempt.clean ? "Solved" : "Solved · assisted", className: "solved" };
  }
  if (attempt.revealed) return { label: "Revealed", className: "revealed" };
  return { label: "Attempted", className: "attempted" };
}

export function LibraryView({
  puzzles,
  openingCounts,
  themeOptions,
  progress,
  initialOpening,
  initialDifficulty,
  onTrain,
  onResume,
}: LibraryViewProps) {
  const [opening, setOpening] = useState<OpeningFilter>(initialOpening);
  const [difficulty, setDifficulty] = useState<Difficulty>(initialDifficulty);
  const [theme, setTheme] = useState("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return puzzles.filter((puzzle) => {
      if (opening !== "all" && puzzle.opening !== opening) return false;
      if (!matchesDifficulty(puzzle.rating, difficulty)) return false;
      if (theme !== "all" && !puzzle.themes.includes(theme)) return false;
      if (!needle) return true;

      const haystack = [
        puzzle.id,
        puzzle.variationName,
        puzzle.variationTag,
        OPENINGS[puzzle.opening].name,
        puzzle.rating.toString(),
        ...puzzle.themes,
        ...puzzle.themes.map(themeLabel),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [puzzles, opening, difficulty, theme, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const pageItems = filtered.slice(startIndex, startIndex + PAGE_SIZE);

  const filtersActive =
    opening !== "all" || difficulty !== "all" || theme !== "all" || query.trim().length > 0;

  function clearFilters() {
    setOpening("all");
    setDifficulty("all");
    setTheme("all");
    setQuery("");
    setPage(1);
  }

  const rangeStart = filtered.length === 0 ? 0 : startIndex + 1;
  const rangeEnd = Math.min(startIndex + PAGE_SIZE, filtered.length);

  return (
    <div className="page library-page">
      <div className="page-heading library-heading">
        <div>
          <span className="eyebrow">The library</span>
          <h1>
            Find your next <em>pattern.</em>
          </h1>
          <p>
            Every puzzle is a real Lichess tactic drawn from the Caro-Kann Defense and the
            Colle System. Filter by opening, rating or motif.
          </p>
        </div>
        <div className="library-head-side">
          <div className="library-head-stats">
            <div>
              <strong>{puzzles.length}</strong>
              <span>puzzles</span>
            </div>
            <div>
              <strong>{openingCounts.caro}</strong>
              <span>Caro-Kann</span>
            </div>
            <div>
              <strong>{openingCounts.colle}</strong>
              <span>Colle</span>
            </div>
          </div>
          <button type="button" className="btn btn-primary" onClick={onResume}>
            <Play size={16} aria-hidden="true" />
            Resume training
          </button>
        </div>
      </div>

      <div className="library-toolbar panel">
        <div className="search-field">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            placeholder="Search opening, theme or puzzle ID…"
            aria-label="Search puzzles"
          />
          {query && (
            <button
              type="button"
              className="search-clear"
              onClick={() => {
                setQuery("");
                setPage(1);
              }}
              aria-label="Clear search"
            >
              <X size={15} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="filter-selects">
          <label className="select-wrap">
            <span className="sr-only">Opening</span>
            <select
              value={opening}
              onChange={(event) => {
                setOpening(event.target.value as OpeningFilter);
                setPage(1);
              }}
            >
              <option value="all">All openings</option>
              <option value="caro">Caro-Kann Defense</option>
              <option value="colle">Colle System</option>
            </select>
            <ChevronDown size={15} aria-hidden="true" />
          </label>

          <label className="select-wrap">
            <span className="sr-only">Difficulty</span>
            <select
              value={difficulty}
              onChange={(event) => {
                setDifficulty(event.target.value as Difficulty);
                setPage(1);
              }}
            >
              {DIFFICULTY_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.id === "all" ? "Any difficulty" : `${option.label} · ${option.range}`}
                </option>
              ))}
            </select>
            <ChevronDown size={15} aria-hidden="true" />
          </label>

          <label className="select-wrap">
            <span className="sr-only">Theme</span>
            <select
              value={theme}
              onChange={(event) => {
                setTheme(event.target.value);
                setPage(1);
              }}
            >
              <option value="all">All themes</option>
              {themeOptions.map((option) => (
                <option key={option.theme} value={option.theme}>
                  {option.label} ({option.count})
                </option>
              ))}
            </select>
            <ChevronDown size={15} aria-hidden="true" />
          </label>
        </div>
      </div>

      <div className="library-meta-row">
        <span>
          Showing <strong>{rangeStart}</strong>–<strong>{rangeEnd}</strong> of{" "}
          <strong>{filtered.length}</strong> puzzles
        </span>
        {filtersActive && (
          <button type="button" className="text-link" onClick={clearFilters}>
            Clear filters
          </button>
        )}
      </div>

      <div className="panel library-table">
        <div className="library-row library-row-head" aria-hidden="true">
          <span className="col-index">#</span>
          <span>Puzzle</span>
          <span className="col-opening">Opening</span>
          <span className="col-rating">Rating</span>
          <span className="col-themes">Motifs</span>
          <span className="col-status">Status</span>
          <span className="col-go" />
        </div>

        {pageItems.length === 0 ? (
          <div className="library-empty">
            <div className="library-empty-icon">
              <SearchX size={26} aria-hidden="true" />
            </div>
            <h2>No puzzles match those filters</h2>
            <p>Try a different opening, rating band or search term.</p>
            <button type="button" className="btn btn-outline" onClick={clearFilters}>
              Clear all filters
            </button>
          </div>
        ) : (
          pageItems.map((puzzle, index) => {
            const attempt = progress.attempts[puzzle.id];
            const status = statusFor(attempt);
            return (
              <button
                key={puzzle.id}
                type="button"
                className="library-row library-row-item"
                onClick={() => onTrain(puzzle.id)}
                aria-label={`Train puzzle ${puzzle.id}: ${puzzle.variationName}, rating ${puzzle.rating}`}
              >
                <span className="col-index row-index">
                  {String(startIndex + index + 1).padStart(2, "0")}
                </span>
                <span className="row-puzzle">
                  <span className="row-title">{puzzle.variationName}</span>
                  <span className="row-sub">
                    #{puzzle.id} · {OPENINGS[puzzle.opening].name}
                  </span>
                </span>
                <span className="col-opening row-opening">
                  <span className={`opening-mark opening-mark-${puzzle.opening}`}>
                    {OPENINGS[puzzle.opening].monogram}
                  </span>
                  {OPENINGS[puzzle.opening].shortName}
                </span>
                <span className="col-rating row-rating">
                  <span
                    className={`rating-tier ${difficultyOf(puzzle.rating)}`}
                    title={difficultyLabel(puzzle.rating)}
                  />
                  {puzzle.rating}
                </span>
                <span className="col-themes row-themes">
                  {puzzle.themes.slice(0, 2).map((item) => (
                    <span
                      key={item}
                      className={`meta-pill${/^mateIn\d+$/.test(item) ? " is-accent" : ""}`}
                    >
                      {themeLabel(item)}
                    </span>
                  ))}
                </span>
                <span className={`col-status row-status status-${status.className}`}>
                  {status.className === "solved" ? (
                    <CheckCircle2 size={14} aria-hidden="true" />
                  ) : status.className === "revealed" ? (
                    <Eye size={14} aria-hidden="true" />
                  ) : status.className === "attempted" ? (
                    <RotateCcw size={13} aria-hidden="true" />
                  ) : (
                    <span className="status-dot" aria-hidden="true" />
                  )}
                  {status.label}
                </span>
                <span className="col-go row-go" aria-hidden="true">
                  <ArrowRight size={17} />
                </span>
              </button>
            );
          })
        )}
      </div>

      {filtered.length > 0 && (
        <div className="pagination">
          <button
            type="button"
            className="pagination-btn"
            onClick={() => setPage(Math.max(1, currentPage - 1))}
            disabled={currentPage <= 1}
          >
            <ChevronLeft size={16} aria-hidden="true" />
            Previous
          </button>
          <span className="pagination-status">
            Page <strong>{currentPage}</strong> of <strong>{totalPages}</strong>
          </span>
          <button
            type="button"
            className="pagination-btn"
            onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
            disabled={currentPage >= totalPages}
          >
            Next
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
