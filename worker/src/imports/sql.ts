import { lit } from "../stats/sql/literal";
import type { ImportedRow } from "./cloudflare";

const CHUNK = 100;

export type ImportWindow = {
  source: string;
  from: string;
  to: string;
  now: number;
};

const values = (source: string, row: ImportedRow) =>
  `(${[row.dimset, row.day, row.v0, row.v1, row.v2, source].map(lit).join(", ")}, ${row.visitors}, ${row.visits}, ${row.pageviews}, ${row.events})`;

export function importStatements(
  rows: ImportedRow[],
  window: ImportWindow,
): string[] {
  const source = lit(window.source);
  const statements = [
    `DELETE FROM imported WHERE source = ${source} AND day >= ${lit(window.from)} AND day <= ${lit(window.to)}`,
  ];
  for (let i = 0; i < rows.length; i += CHUNK)
    statements.push(
      `INSERT INTO imported (dimset, day, v0, v1, v2, source, visitors, visits, pageviews, events) VALUES ${rows
        .slice(i, i + CHUNK)
        .map((row) => values(window.source, row))
        .join(", ")}`,
    );
  statements.push(
    `DELETE FROM import_runs WHERE source = ${source}`,
    `INSERT INTO import_runs (source, first_day, last_day, pageviews, visits, imported_at) SELECT ${source}, min(day), max(day), sum(pageviews), sum(visits), ${window.now} FROM imported WHERE source = ${source} AND dimset = 'e:' HAVING count(*) > 0`,
  );
  return statements;
}
