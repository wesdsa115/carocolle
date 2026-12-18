/**
 * Fetch Caro-Kann Defense + Colle System puzzles from the Lichess puzzle
 * dataset on Hugging Face and export them with DuckDB.
 *
 * Usage:
 *   npm run fetch:puzzles
 *   npm run fetch:puzzles -- --out puzzles.json
 *   npm run fetch:puzzles -- --source C:/data/chess-puzzles.parquet
 *   npm run fetch:puzzles -- --targets Caro-Kann_Defense --limit 250
 *
 * Any of the defaults below can also be edited directly.
 */
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DuckDBInstance } from "@duckdb/node-api";

/* ------------------------------------------------------------------ */
/*  Configuration — edit here                                         */
/* ------------------------------------------------------------------ */

const targetOpenings: string[] = [
  "Caro-Kann_Defense",
  "Queens_Pawn_Game_Colle_System",
];

const minRating: number | undefined = 800;
const maxRating: number | undefined = 1900;
const requiredThemes: string[] = [];
const limit: number | undefined = 500;
const jsonFormat: "array" | "jsonl" = "array";

/** Remote Hugging Face dataset glob, or a local Parquet file/directory/glob. */
const parquetSource = "hf://datasets/Lichess/chess-puzzles/**/*.parquet";

/**
 * Output path. Relative paths are resolved from the current working directory.
 * Defaults to the app's runtime dataset in `public/`; use `--out puzzles.json`
 * for a standalone export in the project root.
 */
const outputPath = "public/puzzles.json";

/* ------------------------------------------------------------------ */
/*  Types                                                             */
/* ------------------------------------------------------------------ */

type JsonFormat = "array" | "jsonl";

interface PuzzleExportConfig {
  /** Opening tags to match. Matching is case-insensitive substring matching. */
  targetOpenings: string[];
  /** Inclusive lower rating bound. Leave undefined for no minimum. */
  minRating?: number;
  /** Inclusive upper rating bound. Leave undefined for no maximum. */
  maxRating?: number;
  /** Themes that must all be present (case-insensitive). Empty array = no theme filter. */
  requiredThemes: string[];
  /** Maximum number of puzzles to export. undefined = no limit. */
  limit?: number;
  /** "array" writes a JSON array; "jsonl" writes newline-delimited JSON. */
  jsonFormat: JsonFormat;
  /** read_parquet() source: hf:// glob, URL, local file, directory, or glob. */
  parquetSource: string;
  /** Destination file for COPY ... TO. */
  outputPath: string;
}

interface SummaryRow {
  opening_tag: string;
  puzzle_count: number;
}

interface CliOption {
  key: "targets" | "limit" | "min-rating" | "max-rating" | "out" | "source" | "format";
  value: string;
}

/* ------------------------------------------------------------------ */
/*  Small helpers                                                     */
/* ------------------------------------------------------------------ */

function sqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function sqlStringList(values: string[]): string {
  if (values.length === 0) return "[]::VARCHAR[]";
  return `[${values.map(sqlString).join(", ")}]::VARCHAR[]`;
}

function sqlPath(filePath: string): string {
  return sqlString(resolve(filePath).replace(/\\/g, "/"));
}

function parseNumber(name: string, raw: string): number {
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    throw new Error(`--${name} must be a number, received "${raw}".`);
  }
  return value;
}

function parseCliOptions(argv: string[]): CliOption[] {
  const options: CliOption[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2) as CliOption["key"];
    const value = argv[i + 1];
    if (!value || value.startsWith("--")) {
      throw new Error(`Option --${key} needs a value.`);
    }
    if (!["targets", "limit", "min-rating", "max-rating", "out", "source", "format"].includes(key)) {
      throw new Error(`Unknown option --${key}.`);
    }
    options.push({ key, value });
    i++;
  }
  return options;
}

/** The top-of-file defaults above, optionally overridden by CLI flags. */
function buildConfig(argv: string[]): PuzzleExportConfig {
  const config: PuzzleExportConfig = {
    targetOpenings: [...targetOpenings],
    minRating,
    maxRating,
    requiredThemes: [...requiredThemes],
    limit,
    jsonFormat,
    parquetSource,
    outputPath,
  };

  for (const { key, value } of parseCliOptions(argv)) {
    switch (key) {
      case "targets":
        config.targetOpenings = value
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean);
        break;
      case "limit":
        config.limit = parseNumber("limit", value);
        break;
      case "min-rating":
        config.minRating = parseNumber("min-rating", value);
        break;
      case "max-rating":
        config.maxRating = parseNumber("max-rating", value);
        break;
      case "out":
        config.outputPath = value;
        break;
      case "source":
        config.parquetSource = value;
        break;
      case "format":
        if (value !== "array" && value !== "jsonl") {
          throw new Error(`--format must be "array" or "jsonl".`);
        }
        config.jsonFormat = value;
        break;
    }
  }

  return config;
}

function validateConfig(config: PuzzleExportConfig): void {
  if (config.targetOpenings.length === 0) {
    throw new Error("targetOpenings must contain at least one opening tag.");
  }
  if (config.limit !== undefined && (!Number.isInteger(config.limit) || config.limit < 0)) {
    throw new Error("limit must be a non-negative integer or undefined.");
  }
  if (
    config.minRating !== undefined &&
    config.maxRating !== undefined &&
    config.minRating > config.maxRating
  ) {
    throw new Error("minRating cannot be greater than maxRating.");
  }
}

/* ------------------------------------------------------------------ */
/*  SQL builders                                                      */
/* ------------------------------------------------------------------ */

/**
 * TRUE when at least one tag in OpeningTags contains at least one
 * target opening (case-insensitive substring match).
 */
function openingMatchExpression(openingListSql: string, targetsSql: string): string {
  return `len(list_filter(coalesce(${openingListSql}, []::VARCHAR[]), tag ->
      len(list_filter(${targetsSql}, target ->
        strpos(lower(tag), lower(target)) > 0
      )) > 0
    )) > 0`;
}

/** All filters except LIMIT, as a reusable CTE. */
function buildFilteredCte(config: PuzzleExportConfig): string {
  const targetsSql = sqlStringList(config.targetOpenings);
  const openingMatches = openingMatchExpression("OpeningTags", targetsSql);

  const predicates: string[] = [openingMatches];

  if (config.minRating !== undefined) {
    predicates.push(`Rating >= ${config.minRating}`);
  }
  if (config.maxRating !== undefined) {
    predicates.push(`Rating <= ${config.maxRating}`);
  }

  if (config.requiredThemes.length > 0) {
    // Every required theme must appear in Themes (case-insensitive exact match).
    const themesSql = sqlStringList(config.requiredThemes);
    predicates.push(`len(list_filter(${themesSql}, required_theme ->
      len(list_filter(coalesce(Themes, []::VARCHAR[]), theme ->
        lower(theme) = lower(required_theme)
      )) > 0
    )) = ${config.requiredThemes.length}`);
  }

  const where = predicates.map((predicate) => `    (${predicate})`).join("\n    AND ");

  return `WITH filtered AS (
  SELECT *
  FROM read_parquet(${sqlString(config.parquetSource)}, union_by_name = true)
  WHERE
${where}
)`;
}

function buildExportSql(config: PuzzleExportConfig): string {
  const cte = buildFilteredCte(config);
  const limitClause = config.limit !== undefined ? `\n  LIMIT ${config.limit}` : "";
  const copyOptions =
    config.jsonFormat === "array" ? "FORMAT JSON, ARRAY true" : "FORMAT JSON";

  return `COPY (
${cte}
  SELECT *
  FROM filtered
  ORDER BY hash(PuzzleId), PuzzleId ASC${limitClause}
) TO ${sqlPath(config.outputPath)} (${copyOptions});`;
}

function buildCountSql(config: PuzzleExportConfig): string {
  return `${buildFilteredCte(config)}
SELECT COUNT(*)::BIGINT AS matched_puzzles
FROM filtered;`;
}

/**
 * Second aggregation: one row per matched OpeningTags variation, counting how
 * many filtered puzzles carry that variation. Counts cover all matches before
 * LIMIT is applied so the summary describes the filtered slice of the dataset.
 */
function buildSummarySql(config: PuzzleExportConfig): string {
  const targetsSql = sqlStringList(config.targetOpenings);
  const variationMatches = `len(list_filter(${targetsSql}, target ->
    strpos(lower(variation), lower(target)) > 0
  )) > 0`;

  return `${buildFilteredCte(config)},
matched_tags AS (
  SELECT UNNEST(OpeningTags) AS variation
  FROM filtered
)
SELECT
  variation AS opening_tag,
  COUNT(*)::BIGINT AS puzzle_count
FROM matched_tags
WHERE ${variationMatches}
GROUP BY variation
ORDER BY puzzle_count DESC, opening_tag ASC;`;
}

/* ------------------------------------------------------------------ */
/*  Main                                                              */
/* ------------------------------------------------------------------ */

async function main(): Promise<void> {
  const config = buildConfig(process.argv.slice(2));
  validateConfig(config);

  mkdirSync(dirname(resolve(config.outputPath)), { recursive: true });

  const instance = await DuckDBInstance.create(":memory:");
  const connection = await instance.connect();

  // httpfs is required for hf:// and other remote object-store URLs.
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(config.parquetSource)) {
    await connection.run("INSTALL httpfs; LOAD httpfs;");
  } else {
    try {
      await connection.run("LOAD httpfs;");
    } catch {
      // A local Parquet read does not need httpfs at all.
    }
  }

  console.log("CaroColle puzzle export");
  console.log("  Source:          ", config.parquetSource);
  console.log("  Target openings: ", config.targetOpenings.join(", "));
  console.log("  Rating range:    ", `${config.minRating ?? "-inf"} .. ${config.maxRating ?? "+inf"}`);
  console.log("  Required themes: ", config.requiredThemes.length ? config.requiredThemes.join(", ") : "(none)");
  console.log("  Limit:           ", config.limit ?? "(no limit)");
  console.log("  Format:          ", config.jsonFormat);
  console.log("  Output:          ", resolve(config.outputPath));
  console.log("");

  // 1. Count all matching rows (before LIMIT) so we can report the export size.
  const countReader = await connection.runAndReadAll(buildCountSql(config));
  const countRow = countReader.getRowObjectsJS()[0] as { matched_puzzles?: bigint | number } | undefined;
  const totalMatched = Number(countRow?.matched_puzzles ?? 0);
  const exported = config.limit !== undefined ? Math.min(config.limit, totalMatched) : totalMatched;

  // 2. Export directly from DuckDB with COPY ... TO.
  await connection.run(buildExportSql(config));

  // 3. Second aggregation: per-variation counts.
  const summaryReader = await connection.runAndReadAll(buildSummarySql(config));
  const summaryRows: SummaryRow[] = summaryReader.getRowObjectsJS().map((row) => ({
    opening_tag: String(row.opening_tag),
    puzzle_count: Number(row.puzzle_count),
  }));

  console.log(`Exported ${exported.toLocaleString("en-US")} of ${totalMatched.toLocaleString("en-US")} matching puzzles.`);
  console.log(`Saved ${config.jsonFormat === "array" ? "JSON array" : "JSON Lines"} to ${resolve(config.outputPath)}`);
  console.log("");

  if (summaryRows.length === 0) {
    console.log("Summary by OpeningTags variation: no matching variations.");
  } else {
    const width = Math.max("OpeningTags variation".length, ...summaryRows.map((row) => row.opening_tag.length));
    const totalLabel = "Total tag matches";
    const countWidth = Math.max(
      String(summaryRows[0].puzzle_count).length,
      String(summaryRows.reduce((sum, row) => sum + row.puzzle_count, 0)).length,
    );
    console.log("Summary by OpeningTags variation (all matches before LIMIT)");
    console.log(`${"OpeningTags variation".padEnd(width)}  ${"Puzzles".padStart(countWidth)}`);
    console.log(`${"-".repeat(width)}  ${"-".repeat(countWidth)}`);
    for (const row of summaryRows) {
      console.log(`${row.opening_tag.padEnd(width)}  ${row.puzzle_count.toLocaleString("en-US").padStart(countWidth)}`);
    }
    console.log(`${"-".repeat(width)}  ${"-".repeat(countWidth)}`);
    console.log(
      `${totalLabel.padEnd(width)}  ${summaryRows
        .reduce((sum, row) => sum + row.puzzle_count, 0)
        .toLocaleString("en-US")
        .padStart(countWidth)}`,
    );
  }

  connection.closeSync();
  instance.closeSync();
}

main().catch((error: unknown) => {
  console.error("");
  console.error("Puzzle export failed:");
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
