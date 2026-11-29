import { OsIcon } from "../devices/icons";
import { COUNTRIES_BY_TWO_LETTER_CODE } from "../locations/countries";
import { FlagEmoji } from "../locations/flag-emoji";
import { SourceFavicon } from "../sources/source-favicon";

const OS_ALIASES: Record<string, string> = {
  Linux: "GNU/Linux",
  Macintosh: "Mac",
  macOS: "Mac",
  "Mac OS X": "Mac",
};

function buildCountryCodesByName(): Map<string, string> {
  const displayNames = new Intl.DisplayNames(["en"], { type: "region" });
  const codes = new Map<string, string>();
  for (const code of Object.keys(COUNTRIES_BY_TWO_LETTER_CODE)) {
    try {
      const name = displayNames.of(code);
      if (name) codes.set(name.toLowerCase(), code);
    } catch {
      // Codes like "A1" are not regions and have no display name.
    }
  }
  return codes;
}

let countryCodesByName: Map<string, string> | null = null;

function countryCodeFor(name: string): string | null {
  countryCodesByName ??= buildCountryCodesByName();
  return countryCodesByName.get(name.toLowerCase()) ?? null;
}

export const CountryIcon = (name: string) => (
  <FlagEmoji countryCode={countryCodeFor(name)} />
);

export const ServedOsIcon = (name: string) => (
  <OsIcon dimensionValue={OS_ALIASES[name] ?? name} />
);

export const ServedSourceIcon = (name: string) => (
  <SourceFavicon name={name} className="size-4 mr-2" />
);
