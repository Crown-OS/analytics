import { goalType, toplevelScrollGoalFilters } from "../goals";
import { decideImports } from "../rollup/imports";
import { ensureRollups } from "../rollup/materialize";
import { buildSql } from "../sql/query-builder";
import { resolveRegexFilters } from "../sql/regex-resolver";
import { dimAlias } from "../sql/table-sql";
import { timeDimension, timeLabels } from "../time/labels";
import { calculateChange, defaultValue, type MetricValue } from "./metrics";
import { optimize } from "./optimizer";
import { isTimeDimension } from "./parse";
import type { Day, Filter, Query } from "./types";

export type ResultRow = {
  dimensions: (string | number)[];
  metrics: MetricValue[];
  comparison?: {
    dimensions: (string | number)[];
    metrics: MetricValue[];
    change: MetricValue[];
  };
};

export type ComparisonRow = ResultRow & { change: MetricValue[] | null };

export type RunOutput = {
  mainQuery: Query;
  comparisonQuery: Query | null;
  mainResults: ResultRow[];
  comparisonResults: ResultRow[] | null;
  results: ResultRow[];
  timeseriesComparison: ComparisonRow[] | null;
};

type Row = Record<string, string | number | null>;

export type Executor = (sqls: string[]) => Promise<Row[][]>;

export const d1Executor =
  (db: D1Database): Executor =>
  async (sqls) => {
    if (sqls.length === 1)
      return [(await db.prepare(sqls[0] as string).all<Row>()).results];
    const batch = await db.batch<Row>(sqls.map((sql) => db.prepare(sql)));
    return batch.map((result) => result.results);
  };

function dimensionLabel(
  dimension: string,
  value: string | number | null,
  query: Query,
) {
  if (dimension === "event:goal")
    return query.goals.matching[Number(value) - 1]?.displayName ?? "";
  return value ?? "";
}

function metricValue(row: Row, metric: string, query: Query): MetricValue {
  if (metric === "events") {
    if (query.dimensions.includes("event:goal")) {
      const goal =
        query.goals.matching[
          Number(row[dimAlias(query.dimensions.indexOf("event:goal"))]) - 1
        ];
      if (goal && goalType(goal) === "scroll") return null;
    } else if (toplevelScrollGoalFilters(query.filters, query.goals))
      return null;
  }
  const value = row[metric];
  return value === undefined || value === null ? null : Number(value);
}

export const buildRows = (rows: Row[], query: Query): ResultRow[] =>
  rows.map((row) => ({
    dimensions: query.dimensions.map((d, i) =>
      dimensionLabel(d, row[dimAlias(i)] ?? null, query),
    ),
    metrics: query.metrics.map((m) => metricValue(row, m, query)),
  }));

function comparisonFilters(query: Query, main: ResultRow[]): Filter[] {
  if (main.length === 0) return [];
  const leaves: Filter[] = query.dimensions.flatMap(
    (dimension, i): Filter[] => {
      if (isTimeDimension(dimension)) return [];
      const clauses = [
        ...new Set(main.map((row) => row.dimensions[i] as string | number)),
      ];
      return [{ kind: "leaf", op: "is", dimension, clauses }];
    },
  );
  if (leaves.length === 0) return [];
  return [
    {
      kind: "ignore_in_totals",
      filter:
        leaves.length === 1
          ? (leaves[0] as Filter)
          : { kind: "and", filters: leaves },
    },
  ];
}

function comparisonQueryFor(query: Query, main: ResultRow[] | null): Query {
  const base: Query = { ...query, range: query.comparisonRange ?? query.range };
  const extra = main ? comparisonFilters(query, main) : [];
  const shaped =
    extra.length === 0
      ? base
      : { ...base, filters: [...base.filters, ...extra], pagination: null };
  return decideImports(optimize(shaped));
}

const key = (dimensions: (string | number)[]) => JSON.stringify(dimensions);

function mergeComparison(
  query: Query,
  main: ResultRow[],
  comparison: ResultRow[],
): ResultRow[] {
  const lookup = new Map(
    comparison.map((row) => [key(row.dimensions), row.metrics]),
  );
  return main.map((row) => {
    const metrics =
      lookup.get(key(row.dimensions)) ?? query.metrics.map(defaultValue);
    return {
      ...row,
      comparison: {
        dimensions: row.dimensions,
        metrics,
        change: query.metrics.map((m, i) =>
          calculateChange(m, metrics[i] ?? null, row.metrics[i] ?? null),
        ),
      },
    };
  });
}

function timeseriesComparison(
  main: Query,
  comparison: Query,
  mainResults: ResultRow[],
  comparisonResults: ResultRow[],
): ComparisonRow[] {
  const mainLabels = timeLabels(main);
  const toMain = new Map(
    timeLabels(comparison).map((label, i) => [label, mainLabels[i]]),
  );
  const mainByLabel = new Map(
    mainResults.map((row) => [key(row.dimensions), row.metrics]),
  );
  return comparisonResults.map((row) => {
    const mainLabel = toMain.get(String(row.dimensions[0]));
    const mainMetrics =
      mainLabel !== undefined ? mainByLabel.get(key([mainLabel])) : undefined;
    return {
      ...row,
      change: mainMetrics
        ? main.metrics.map((m, i) =>
            calculateChange(m, row.metrics[i] ?? null, mainMetrics[i] ?? null),
          )
        : null,
    };
  });
}

const isTimeseries = (query: Query) =>
  query.dimensions.length === 1 &&
  timeDimension(query.dimensions) !== undefined;

export async function rollupThrough(db: D1Database, now: number) {
  try {
    return await ensureRollups(db, now);
  } catch (error) {
    console.error("rollups unavailable", error);
    return undefined;
  }
}

export async function prepareQuery(
  db: D1Database,
  query: Query,
  through?: Day | null,
) {
  const filters = await resolveRegexFilters(db, query);
  return decideImports(optimize({ ...query, filters, rollupThrough: through }));
}

const dayAligned = (query: Query) => query.range.first % 86400 === 0;

export type RunOptions = { execute?: Executor; rollups?: boolean };

export async function runQuery(
  db: D1Database,
  query: Query,
  options: RunOptions = {},
) {
  const execute = options.execute ?? d1Executor(db);
  const useRollups = options.rollups !== false && dayAligned(query);
  const through = useRollups ? await rollupThrough(db, query.now) : undefined;
  const mainQuery = await prepareQuery(db, query, through);
  const compare =
    mainQuery.include.compare !== null && mainQuery.comparisonRange !== null;
  const independent = mainQuery.dimensions.every(isTimeDimension);

  let mainResults: ResultRow[];
  let comparisonQuery: Query | null = null;
  let comparisonResults: ResultRow[] | null = null;

  if (compare && independent) {
    comparisonQuery = comparisonQueryFor(mainQuery, null);
    const [mainRows, comparisonRows] = await execute([
      buildSql(mainQuery),
      buildSql(comparisonQuery),
    ]);
    mainResults = buildRows(mainRows ?? [], mainQuery);
    comparisonResults = buildRows(comparisonRows ?? [], comparisonQuery);
  } else {
    const [mainRows] = await execute([buildSql(mainQuery)]);
    mainResults = buildRows(mainRows ?? [], mainQuery);
    if (compare) {
      comparisonQuery = comparisonQueryFor(mainQuery, mainResults);
      const [comparisonRows] = await execute([buildSql(comparisonQuery)]);
      comparisonResults = buildRows(comparisonRows ?? [], comparisonQuery);
    }
  }

  const output: RunOutput = {
    mainQuery,
    comparisonQuery,
    mainResults,
    comparisonResults,
    results: mainResults,
    timeseriesComparison: null,
  };
  if (comparisonQuery && comparisonResults) {
    if (isTimeseries(mainQuery))
      output.timeseriesComparison = timeseriesComparison(
        mainQuery,
        comparisonQuery,
        mainResults,
        comparisonResults,
      );
    else
      output.results = mergeComparison(
        mainQuery,
        mainResults,
        comparisonResults,
      );
  }
  return output;
}
