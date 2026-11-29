import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

const MIGRATIONS = join(__dirname, "../../migrations");

type Row = Record<string, unknown>;

class Statement {
  constructor(
    private readonly db: DatabaseSync,
    readonly sql: string,
    private readonly params: unknown[] = [],
    private readonly log: string[],
  ) {}

  bind(...params: unknown[]) {
    return new Statement(this.db, this.sql, params, this.log);
  }

  execute() {
    this.log.push(this.sql);
    const statement = this.db.prepare(this.sql);
    const values = this.params.map((p) =>
      p === undefined ? null : p,
    ) as SQLInputValue[];
    if (statement.columns().length > 0)
      return { results: statement.all(...values) as Row[], changes: 0 };
    const info = statement.run(...values);
    return { results: [] as Row[], changes: Number(info.changes) };
  }

  async all<T>() {
    const { results } = this.execute();
    return { results: results as T[], success: true, meta: {} };
  }

  async first<T>() {
    const { results } = this.execute();
    return (results[0] ?? null) as T | null;
  }

  async run() {
    const { changes } = this.execute();
    return { results: [], success: true, meta: { changes } };
  }
}

export type TestD1 = D1Database & { sqlite: DatabaseSync; log: string[] };

export function createD1(): TestD1 {
  const sqlite = new DatabaseSync(":memory:");
  for (const file of readdirSync(MIGRATIONS).sort())
    if (file.endsWith(".sql"))
      sqlite.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
  const log: string[] = [];
  const d1 = {
    sqlite,
    log,
    prepare: (sql: string) => new Statement(sqlite, sql, [], log),
    async batch(statements: Statement[]) {
      sqlite.exec("BEGIN");
      try {
        const results = statements.map((statement) => ({
          results: statement.execute().results,
          success: true,
          meta: {},
        }));
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
    async exec(sql: string) {
      sqlite.exec(sql);
      return { count: 0, duration: 0 };
    },
  };
  return d1 as unknown as TestD1;
}
