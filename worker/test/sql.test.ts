import { describe, expect, it } from "vitest";
import { buildQuery } from "../src/stats/query/builder";
import { calculateChange } from "../src/stats/query/metrics";
import { parseDashboardQuery } from "../src/stats/query/parse";
import { lit } from "../src/stats/sql/literal";
import { pageGlobs } from "../src/stats/sql/patterns";
import { buildSql } from "../src/stats/sql/query-builder";
import { filterCondition } from "../src/stats/sql/where";

const NOW = Date.parse("2026-11-29T12:00:00Z") / 1000;
const site = {
  goals: [],
  statsStart: null,
  loadSegments: async () => new Map(),
};

const build = (body: Record<string, unknown>) =>
  buildQuery(
    parseDashboardQuery({ date_range: "7d", metrics: ["visitors"], ...body }),
    site,
    NOW,
  );

describe("query to SQL", () => {
  it("resolves periods to UTC ranges", async () => {
    const query = await build({});
    expect(query.range).toEqual({
      first: Date.parse("2026-11-22T00:00:00Z") / 1000,
      last: Date.parse("2026-11-28T23:59:59Z") / 1000,
    });
    const month = await build({
      date_range: "month",
      relative_date: "2026-02-10",
    });
    expect(month.range.last).toBe(Date.parse("2026-02-28T23:59:59Z") / 1000);
  });

  it("translates leaf filters with Plausible's blank values", async () => {
    const query = await build({});
    const condition = (filter: unknown) =>
      filterCondition(
        "sessions",
        query,
        parseDashboardQuery({
          date_range: "7d",
          metrics: ["visitors"],
          filters: [filter],
        }).filters[0] as never,
      );
    expect(condition(["is", "visit:source", ["Direct / None", "Google"]])).toBe(
      "s.source IN ('', 'Google')",
    );
    expect(
      condition(["is", "visit:browser", ["chrome"], { case_sensitive: false }]),
    ).toBe("lower(s.browser) IN ('chrome')");
    expect(condition(["contains_not", "visit:entry_page", ["blog"]])).toBe(
      "NOT ((instr(CAST(s.entry_page AS TEXT), 'blog') > 0))",
    );
    expect(condition(["is", "event:page", ["/"]])).toBe("1");
    expect(condition(["is", "visit:country", ["\u0000\u0000"]])).toBe(
      "s.country IN ('')",
    );
  });

  it("filters custom props including (none)", async () => {
    const query = await build({});
    const leaf = parseDashboardQuery({
      date_range: "7d",
      metrics: ["visitors"],
      filters: [["is", "event:props:version", ["1.0", "(none)"]]],
    }).filters[0];
    expect(filterCondition("events", query, leaf as never)).toBe(
      `((json_type(e.props, '$."version"') IS NOT NULL AND json_extract(e.props, '$."version"') IN ('1.0', '(none)')) OR NOT (json_type(e.props, '$."version"') IS NOT NULL))`,
    );
  });

  it("converts page wildcards to GLOB patterns", () => {
    expect(pageGlobs("/blog/**|/docs/*")).toEqual(["/blog/*", "/docs/*"]);
    expect(pageGlobs("/what?[x]")).toEqual(["/what[?][[]x]"]);
  });

  it("joins event and session tables on dimensions", async () => {
    const sql = buildSql(
      await build({
        metrics: ["visitors", "pageviews", "bounce_rate"],
        dimensions: ["event:page"],
      }),
    );
    expect(sql).toContain("FROM events e");
    expect(sql).toContain("FROM sessions s");
    expect(sql).toContain("LEFT JOIN");
    expect(sql).toContain("s.entry_page AS d0");
  });

  it("escapes literals safely", () => {
    expect(lit("it's")).toBe("'it''s'");
    expect(lit("\u0000\u0000")).toBe("CAST(X'0000' AS TEXT)");
  });

  it("calculates changes like Plausible", () => {
    expect(calculateChange("visitors", 0, 5)).toBe(100);
    expect(calculateChange("visitors", 4, 2)).toBe(-50);
    expect(calculateChange("bounce_rate", 0, 40)).toBeNull();
    expect(calculateChange("bounce_rate", 50, 40)).toBe(-10);
    expect(calculateChange("conversion_rate", 1.25, 2.5)).toBe(1.3);
    expect(calculateChange("visit_duration", null, 30)).toBeNull();
  });
});
