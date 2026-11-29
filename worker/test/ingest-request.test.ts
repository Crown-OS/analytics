import { describe, expect, it } from "vitest";
import { buildRequest, MISSING_SCROLL_DEPTH } from "../src/ingest/request";

const parse = (body: Record<string, unknown>) => {
  const result = buildRequest(body);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.request;
};

describe("buildRequest", () => {
  it("parses a tracker pageview", () => {
    const request = parse({
      n: "pageview",
      u: "https://www.crownos.org/download%20page/?utm_source=hn&ref=x",
      d: "crownos.org",
      r: "https://news.ycombinator.com/item?id=1",
      v: 3,
    });
    expect(request.eventName).toBe("pageview");
    expect(request.hostname).toBe("crownos.org");
    expect(request.pathname).toBe("/download page/");
    expect(request.domains).toEqual(["crownos.org"]);
    expect(request.queryParams).toEqual({ utm_source: "hn", ref: "x" });
    expect(request.interactive).toBe(true);
  });

  it("keeps the hash in hash mode", () => {
    expect(
      parse({
        n: "pageview",
        u: "https://crownos.org/app#/docs",
        d: "crownos.org",
        h: 1,
      }).pathname,
    ).toBe("/app#/docs");
    expect(
      parse({
        n: "pageview",
        u: "https://crownos.org/app#/docs",
        d: "crownos.org",
      }).pathname,
    ).toBe("/app");
  });

  it("filters bad props and syncs path for 404s", () => {
    const request = parse({
      n: 404,
      u: "https://crownos.org/missing",
      d: "crownos.org",
      p: {
        nested: { a: 1 },
        list: [1],
        empty: " ",
        nil: null,
        count: 3,
        ok: true,
      },
    });
    expect(request.eventName).toBe("404");
    expect(request.props).toEqual({ path: "/missing", count: "3", ok: "true" });
  });

  it("accepts props as a JSON string (legacy meta)", () => {
    expect(
      parse({
        n: "Download ISO",
        u: "https://crownos.org/",
        d: "crownos.org",
        m: '{"version":"1.0"}',
      }).props,
    ).toEqual({
      version: "1.0",
    });
  });

  it("validates engagement events", () => {
    expect(
      buildRequest({
        n: "engagement",
        u: "https://crownos.org/",
        d: "crownos.org",
      }).ok,
    ).toBe(false);
    const request = parse({
      n: "engagement",
      u: "https://crownos.org/",
      d: "crownos.org",
      sd: 140,
      e: "1500",
    });
    expect(request.scrollDepth).toBe(100);
    expect(request.engagementTime).toBe(1500);
    expect(
      parse({
        n: "engagement",
        u: "https://crownos.org/",
        d: "crownos.org",
        e: 10,
      }).scrollDepth,
    ).toBe(MISSING_SCROLL_DEPTH);
  });

  it("marks custom events non-interactive only when asked", () => {
    expect(
      parse({
        n: "Scroll",
        u: "https://crownos.org/",
        d: "crownos.org",
        i: false,
      }).interactive,
    ).toBe(false);
    expect(
      parse({
        n: "pageview",
        u: "https://crownos.org/",
        d: "crownos.org",
        i: false,
      }).interactive,
    ).toBe(true);
  });

  it("reports validation errors like Plausible", () => {
    const result = buildRequest({ n: "pageview", d: "" });
    expect(result.ok).toBe(false);
    if (!result.ok)
      expect(Object.keys(result.errors).sort()).toEqual(["domain", "url"]);
  });

  it("derives the domain from the url when missing", () => {
    expect(
      parse({ n: "pageview", u: "https://www.crownos.org/" }).domains,
    ).toEqual(["crownos.org"]);
  });
});
