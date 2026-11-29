import { SPAM_REFERRERS } from "./data/spam-referrers";

let spamSet: Set<string> | null = null;

const spammers = () => {
  spamSet ??= new Set(SPAM_REFERRERS.split(" "));
  return spamSet;
};

export function isSpamReferrer(host: string | null) {
  if (!host) return false;
  const labels = host.toLowerCase().split(".");
  for (let i = 0; i < labels.length - 1; i++)
    if (spammers().has(labels.slice(i).join("."))) return true;
  return false;
}
