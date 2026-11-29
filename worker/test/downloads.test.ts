import { describe, expect, it } from "vitest";
import { directDownloadRow } from "../src/downloads/direct";
import {
  countServedDownload,
  dailyTotals,
  osTotals,
  saveDownloadDay,
  sourceTotals,
} from "../src/downloads/repository";
import { createD1 } from "./support/d1";
import { UA } from "./support/track";

const AT = new Date("2026-11-29T10:00:00Z");
const RANGE = { from: "2026-11-01", to: "2026-11-30" };

describe("directDownloadRow", () => {
  it("names the country and OS the way SourceForge does", () => {
    expect(
      directDownloadRow(
        { source: "cloudflare", country: "us", userAgent: UA.chromeLinux },
        AT,
      ),
    ).toEqual({
      date: "2026-11-29",
      source: "Cloudflare",
      country: "United States",
      os: "Linux",
    });
  });

  it("counts command line downloads as an unknown OS", () => {
    expect(
      directDownloadRow(
        { source: "cloudflare", country: "XX", userAgent: "curl/8.11.0" },
        AT,
      ),
    ).toMatchObject({ country: "Unknown", os: "Unknown" });
  });

  it("refuses sources it does not know", () => {
    expect(
      directDownloadRow({ source: "elsewhere" as "cloudflare" }, AT),
    ).toBeNull();
  });
});

describe("served downloads by source", () => {
  it("adds Cloudflare downloads beside the SourceForge sync", async () => {
    const db = createD1();
    const row = directDownloadRow(
      { source: "cloudflare", country: "IN", userAgent: UA.firefoxWindows },
      AT,
    );
    if (!row) throw new Error("no row");
    await countServedDownload(db, row);
    await countServedDownload(db, row);
    await saveDownloadDay(db, {
      date: "2026-11-29",
      total: 3,
      rows: [{ country: "India", os: "Windows", served: 3 }],
    });
    await saveDownloadDay(db, {
      date: "2026-11-29",
      total: 4,
      rows: [{ country: "India", os: "Windows", served: 4 }],
    });

    expect(await sourceTotals(db, RANGE)).toEqual([
      { name: "SourceForge", served: 4 },
      { name: "Cloudflare", served: 2 },
    ]);
    expect(await osTotals(db, RANGE)).toEqual([{ name: "Windows", served: 6 }]);
    expect(await dailyTotals(db, RANGE)).toEqual([
      { date: "2026-11-29", served: 6 },
    ]);
  });
});
