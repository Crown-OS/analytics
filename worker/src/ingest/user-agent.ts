import { isbot } from "isbot";

export type UserAgentInfo = {
  browser: string;
  browserVersion: string;
  os: string;
  osVersion: string;
  device: string | null;
};

type Rule = [RegExp, string];

const MOBILE_APP =
  /FBAN|FBAV|FB_IAB|Instagram|Line\/|; wv\)|GSA\/|Snapchat|TikTok|musical_ly|Pinterest/;

const BROWSERS: Rule[] = [
  [/(?:Edg|EdgA|EdgiOS|Edge)\/([\d.]+)/, "Microsoft Edge"],
  [/(?:OPR|OPT|OPiOS|OPX)\/([\d.]+)/, "Opera"],
  [/Opera Mini\/([\d.]+)/, "Opera"],
  [/Opera\/.*Version\/([\d.]+)/, "Opera"],
  [/SamsungBrowser\/([\d.]+)/, "Samsung Browser"],
  [/YaBrowser\/([\d.]+)/, "Yandex Browser"],
  [/UC ?Browser\/([\d.]+)/, "UC Browser"],
  [/Vivaldi\/([\d.]+)/, "Vivaldi"],
  [/(?:DuckDuckGo|Ddg)\/([\d.]+)/, "DuckDuckGo Privacy Browser"],
  [/MiuiBrowser\/([\d.]+)/, "MIUI Browser"],
  [/HuaweiBrowser\/([\d.]+)/, "Huawei Browser Mobile"],
  [/M?QQBrowser\/([\d.]+)/, "QQ Browser"],
  [/Ecosia (?:android|ios)@([\d.]+)/i, "Ecosia"],
  [/VivoBrowser\/([\d.]+)/, "vivo Browser"],
  [/Whale\/([\d.]+)/, "Whale Browser"],
  [/CriOS\/([\d.]+)/, "Chrome"],
  [/FxiOS\/([\d.]+)/, "Firefox"],
  [/Firefox\/([\d.]+)/, "Firefox"],
  [/Chromium\/([\d.]+)/, "Chromium"],
  [/Chrome\/([\d.]+)/, "Chrome"],
  [/Version\/([\d.]+).*Safari\//, "Safari"],
  [/(?:iPhone|iPad|iPod).*AppleWebKit/, "Safari"],
];

const WINDOWS_VERSIONS: Record<string, string> = {
  "10.0": "10",
  "6.3": "8.1",
  "6.2": "8",
  "6.1": "7",
  "6.0": "Vista",
  "5.2": "XP",
  "5.1": "XP",
};

type OsMatch = { os: string; version: string };

const majorMinor = (version: string | undefined) =>
  (version ?? "").split(/[._]/).filter(Boolean).slice(0, 2).join(".");

type OsRule = [RegExp, string, (match: RegExpMatchArray) => string];

const versionOf = (match: RegExpMatchArray) => majorMinor(match[1]);
const noVersion = () => "";

const OS_RULES: OsRule[] = [
  [/Windows Phone(?: OS)? ([\d.]+)/, "Windows Phone", versionOf],
  [
    /Windows NT ([\d.]+)/,
    "Windows",
    (m) => WINDOWS_VERSIONS[m[1] ?? ""] ?? versionOf(m),
  ],
  [/Windows/, "Windows", noVersion],
  [/HarmonyOS[ /]?([\d.]*)/, "HarmonyOS", versionOf],
  [/iPad.*?OS ([\d_]+)/, "iPadOS", versionOf],
  [/(?:iPhone|iPod).*?OS ([\d_]+)/, "iOS", versionOf],
  [/CrOS [^ ]+ ([\d.]+)/, "Chrome OS", versionOf],
  [/KAIOS\/([\d.]+)/i, "KaiOS", versionOf],
  [/Tizen[ /]([\d.]+)/, "Tizen", versionOf],
  [/Kindle|Silk\//, "Fire OS", noVersion],
  [/Android[ /]?([\d.]*)/, "Android", versionOf],
  [/Mac OS X ([\d_.]+)/, "Mac", versionOf],
  [/Macintosh/, "Mac", noVersion],
  [/PlayStation (\d+)/, "PlayStation", (m) => m[1] ?? ""],
  [/FreeBSD/, "FreeBSD", noVersion],
  [/Ubuntu/, "Ubuntu", noVersion],
  [/Fedora/, "Fedora", noVersion],
  [/Linux|X11/, "GNU/Linux", noVersion],
];

function detectOs(ua: string): OsMatch | null {
  for (const [pattern, os, version] of OS_RULES) {
    const match = ua.match(pattern);
    if (match) return { os, version: version(match) };
  }
  return null;
}

function detectBrowser(ua: string) {
  if (MOBILE_APP.test(ua)) return { browser: "Mobile App", version: "" };
  for (const [pattern, browser] of BROWSERS) {
    const match = ua.match(pattern);
    if (match) return { browser, version: majorMinor(match[1]) };
  }
  return null;
}

function detectDevice(ua: string, os: string | undefined) {
  if (/iPad|Tablet|Kindle|Silk\/|PlayBook/.test(ua)) return "Tablet";
  if (os === "Android" && !/Mobile/.test(ua)) return "Tablet";
  if (/Mobi|iPhone|iPod|Windows Phone|KAIOS|Opera Mini/i.test(ua))
    return "Mobile";
  if (
    os &&
    [
      "Windows",
      "Mac",
      "GNU/Linux",
      "Ubuntu",
      "Fedora",
      "Chrome OS",
      "FreeBSD",
      "PlayStation",
    ].includes(os)
  )
    return "Desktop";
  return null;
}

export const isBot = (ua: string) =>
  ua !== "" && (isbot(ua) || /Headless/i.test(ua));

export function parseUserAgent(ua: string): UserAgentInfo {
  const os = detectOs(ua);
  const browser = detectBrowser(ua);
  return {
    browser: browser?.browser ?? "",
    browserVersion: browser?.version ?? "",
    os: os?.os ?? "",
    osVersion: os?.version ?? "",
    device: detectDevice(ua, os?.os),
  };
}

export function screenSizeFromWidth(width: number) {
  if (width < 576) return "Mobile";
  if (width < 992) return "Tablet";
  if (width < 1440) return "Laptop";
  return "Desktop";
}
