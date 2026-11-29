import refererDomains from "./data/referer-favicon-domains.json";

const CUSTOM_ICON_DOMAINS: Record<string, string> = {
  Brave: "search.brave.com",
  Kagi: "kagi.com",
  Sogou: "sogou.com",
  Wikipedia: "en.wikipedia.org",
  Discord: "discord.com",
  Cloudflare: "cloudflare.com",
  Perplexity: "perplexity.ai",
  "Microsoft Teams": "microsoft.com",
  LinkedIn: "linkedin.com",
  Linktree: "linktr.ee",
  Bluesky: "bsky.app",
  Mastodon: "mastodon.social",
  "Google Gemini": "gemini.google.com",
  ChatGPT: "chatgpt.com",
  Claude: "claude.ai",
  Phind: "phind.com",
  DeepSeek: "deepseek.com",
  "Microsoft Copilot": "copilot.com",
  Grok: "grok.com",
  "X (Twitter)": "x.com",
  "Microsoft 365": "office.com",
};

const FAVICON_DOMAINS: Record<string, string> = {
  ...(refererDomains as Record<string, string>),
  ...CUSTOM_ICON_DOMAINS,
};

export const faviconHost = (source: string) =>
  (FAVICON_DOMAINS[source] ?? source).split("/")[0] ?? source;
