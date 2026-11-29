import { SOURCE_CATEGORIES } from "./data/source-categories";
import { isPaidSource } from "./source";

const CUSTOM_CATEGORIES: Record<string, string> = {
  "hacker news": "SOCIAL",
  "yahoo!": "SEARCH",
  gmail: "EMAIL",
  telegram: "SOCIAL",
  slack: "SOCIAL",
  producthunt: "SOCIAL",
  github: "SOCIAL",
  "steamcommunity.com": "SOCIAL",
  "statics.teams.cdn.office.net": "SOCIAL",
  vkontakte: "SOCIAL",
  threads: "SOCIAL",
  ecosia: "SEARCH",
  kagi: "SEARCH",
  brave: "SEARCH",
  "temu.com": "SHOPPING",
  discord: "SOCIAL",
  sogou: "SEARCH",
  "microsoft teams": "SOCIAL",
  bluesky: "SOCIAL",
  mastodon: "SOCIAL",
  chatgpt: "AI_ASSISTANTS",
  claude: "AI_ASSISTANTS",
  phind: "AI_ASSISTANTS",
  deepseek: "AI_ASSISTANTS",
  "microsoft copilot": "AI_ASSISTANTS",
  grok: "AI_ASSISTANTS",
  "google gemini": "AI_ASSISTANTS",
  perplexity: "AI_ASSISTANTS",
  "x (twitter)": "SOCIAL",
};

const category = (source: string) =>
  CUSTOM_CATEGORIES[source] ?? SOURCE_CATEGORIES[source];

const EMAIL_TAGS = ["email", "e-mail", "e_mail", "e mail", "newsletter"];
const SOCIAL_MEDIUMS = new Set([
  "social",
  "social-network",
  "social-media",
  "sm",
  "social network",
  "social media",
]);
const DISPLAY_MEDIUMS = new Set([
  "display",
  "banner",
  "expandable",
  "interstitial",
  "cpm",
]);

const paidMedium = (medium: string) =>
  /^(.*cp.*|ppc|retargeting|paid.*)$/.test(medium);
const shoppingCampaign = (campaign: string) =>
  /^(.*(([^a-df-z]|^)shop|shopping).*)$/.test(campaign);
const includesAny = (value: string, tags: string[]) =>
  tags.some((tag) => value.includes(tag));

export type ChannelInput = {
  source: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmSource: string | null;
  clickIdParam: string | null;
};

export function channelFor(input: ChannelInput) {
  const source = (input.source ?? "").toLowerCase();
  const medium = (input.utmMedium ?? "").toLowerCase();
  const campaign = (input.utmCampaign ?? "").toLowerCase();
  const utmSource = (input.utmSource ?? "").toLowerCase();
  const kind = category(source);
  const is = (expected: string) => kind === expected;

  if (campaign.includes("cross-network")) return "Cross-network";
  if ((is("SHOPPING") || shoppingCampaign(campaign)) && paidMedium(medium))
    return "Paid Shopping";
  if (
    (is("SEARCH") && (paidMedium(medium) || isPaidSource(utmSource))) ||
    (source === "google" && input.clickIdParam === "gclid") ||
    (source === "bing" && input.clickIdParam === "msclkid")
  )
    return "Paid Search";
  if (is("SOCIAL") && (paidMedium(medium) || isPaidSource(utmSource)))
    return "Paid Social";
  if (is("VIDEO") && (paidMedium(medium) || isPaidSource(utmSource)))
    return "Paid Video";
  if (DISPLAY_MEDIUMS.has(medium)) return "Display";
  if (paidMedium(medium)) return "Paid Other";
  if (is("SHOPPING") || shoppingCampaign(campaign)) return "Organic Shopping";
  if (is("SOCIAL") || SOCIAL_MEDIUMS.has(medium)) return "Organic Social";
  if (is("VIDEO") || medium.includes("video")) return "Organic Video";
  if (is("AI_ASSISTANTS")) return "AI Assistants";
  if (is("SEARCH")) return "Organic Search";
  if (
    is("EMAIL") ||
    includesAny(utmSource, EMAIL_TAGS) ||
    includesAny(medium, EMAIL_TAGS)
  )
    return "Email";
  if (medium === "affiliate") return "Affiliates";
  if (medium === "audio") return "Audio";
  if (utmSource === "sms" || medium === "sms") return "SMS";
  if (
    medium.endsWith("push") ||
    includesAny(medium, ["mobile", "notification"]) ||
    source === "firebase"
  )
    return "Mobile Push Notifications";
  if (["referral", "app", "link"].includes(medium) || source !== "")
    return "Referral";
  return "Direct";
}

const CLICK_ID_PARAMS = [
  "gclid",
  "gbraid",
  "wbraid",
  "msclkid",
  "fbclid",
  "twclid",
];

export const clickIdParam = (params: Record<string, string>) =>
  CLICK_ID_PARAMS.find((param) => param in params) ?? null;

export function inferMedium(
  utmMedium: string | null,
  source: string | null,
  clickId: string | null,
) {
  if (utmMedium) return utmMedium;
  if (source === "Google" && clickId === "gclid") return "(gclid)";
  if (source === "Bing" && clickId === "msclkid") return "(msclkid)";
  return null;
}
