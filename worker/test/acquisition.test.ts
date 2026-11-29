import { describe, expect, it } from "vitest";
import { channelFor } from "../src/ingest/acquisition";
import { cityId, locate } from "../src/ingest/geo";
import { formatReferrer, resolveSource } from "../src/ingest/source";
import { isSpamReferrer } from "../src/ingest/spam";
import { isBot, parseUserAgent } from "../src/ingest/user-agent";
import { UA } from "./support/track";

const context = (
  referrer: string | null,
  queryParams: Record<string, string> = {},
) => ({
  referrer,
  pageHostname: "crownos.org",
  queryParams,
});

describe("source resolution", () => {
  it("classifies known referrers", () => {
    expect(
      resolveSource(context("https://www.google.com/search?q=crownos")),
    ).toBe("Google");
    expect(
      resolveSource(context("https://news.ycombinator.com/item?id=1")),
    ).toBe("Hacker News");
    expect(resolveSource(context("https://chatgpt.com/"))).toBe("ChatGPT");
    expect(
      resolveSource(context("https://en.m.wikipedia.org/wiki/Linux")),
    ).toBe("Wikipedia");
    expect(resolveSource(context("android-app://com.reddit.frontpage"))).toBe(
      "Reddit",
    );
  });

  it("falls back to the bare host", () => {
    expect(resolveSource(context("https://www.someblog.dev/post"))).toBe(
      "someblog.dev",
    );
  });

  it("prefers tagged sources and canonicalizes them", () => {
    expect(
      resolveSource(context("https://google.com", { utm_source: "ig" })),
    ).toBe("Instagram");
    expect(resolveSource(context(null, { ref: "producthunt" }))).toBe(
      "producthunt",
    );
    expect(resolveSource(context(null, { source: "GitHub" }))).toBe("GitHub");
  });

  it("ignores internal, local and invalid referrers", () => {
    expect(
      resolveSource(context("https://www.crownos.org/download")),
    ).toBeNull();
    expect(resolveSource(context("http://localhost:3000/"))).toBeNull();
    expect(resolveSource(context("ftp://example.com/"))).toBeNull();
  });

  it("formats the referrer like Plausible", () => {
    expect(formatReferrer(context("https://www.reddit.com/r/linux/"))).toBe(
      "reddit.com/r/linux",
    );
    expect(formatReferrer(context("https://example.com/"))).toBe("example.com");
  });

  it("detects referrer spam including subdomains", () => {
    expect(isSpamReferrer("semalt.com")).toBe(true);
    expect(isSpamReferrer("sub.semalt.com")).toBe(true);
    expect(isSpamReferrer("google.com")).toBe(false);
  });
});

describe("channels", () => {
  const channel = (
    source: string | null,
    extra: Partial<Parameters<typeof channelFor>[0]> = {},
  ) =>
    channelFor({
      source,
      utmMedium: null,
      utmCampaign: null,
      utmSource: null,
      clickIdParam: null,
      ...extra,
    });

  it("maps sources to GA4-style channels", () => {
    expect(channel(null)).toBe("Direct");
    expect(channel("Google")).toBe("Organic Search");
    expect(channel("Google", { clickIdParam: "gclid" })).toBe("Paid Search");
    expect(channel("Hacker News")).toBe("Organic Social");
    expect(channel("ChatGPT")).toBe("AI Assistants");
    expect(channel("YouTube")).toBe("Organic Video");
    expect(channel("someblog.dev")).toBe("Referral");
    expect(channel("newsletter", { utmMedium: "email" })).toBe("Email");
    expect(channel("Facebook", { utmMedium: "cpc" })).toBe("Paid Social");
    expect(channel(null, { utmCampaign: "cross-network-q4" })).toBe(
      "Cross-network",
    );
  });
});

describe("user agents", () => {
  it("parses common browsers and platforms", () => {
    expect(parseUserAgent(UA.chromeLinux)).toEqual({
      browser: "Chrome",
      browserVersion: "131.0",
      os: "GNU/Linux",
      osVersion: "",
      device: "Desktop",
    });
    expect(parseUserAgent(UA.firefoxWindows)).toMatchObject({
      browser: "Firefox",
      os: "Windows",
      osVersion: "10",
    });
    expect(parseUserAgent(UA.safariIphone)).toMatchObject({
      browser: "Safari",
      browserVersion: "17.4",
      os: "iOS",
      osVersion: "17.4",
      device: "Mobile",
    });
    expect(
      parseUserAgent(
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.70",
      ).browser,
    ).toBe("Microsoft Edge");
  });

  it("flags bots and headless browsers", () => {
    expect(isBot(UA.bot)).toBe(true);
    expect(isBot("Mozilla/5.0 HeadlessChrome/120.0.0.0")).toBe(true);
    expect(isBot(UA.chromeLinux)).toBe(false);
  });
});

describe("geo", () => {
  const request = (headers: Record<string, string>) =>
    new Request("https://x", { headers });

  it("reads proxy headers when request.cf is missing", () => {
    expect(
      locate(
        request({
          "x-analytics-country": "us",
          "x-analytics-region": "CA",
          "x-analytics-city": "San%20Jos%C3%A9",
        }),
      ),
    ).toEqual({
      country: "US",
      countryName: "United States",
      region: "US-CA",
      regionName: "CA",
      city: cityId("US", "US-CA", "San José"),
      cityName: "San José",
    });
  });

  it("drops unknown countries", () => {
    expect(locate(request({ "x-analytics-country": "XX" })).country).toBe("");
  });
});
