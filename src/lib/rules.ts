// Explainable rule checks.
import type { Message } from "./parser";
import { urlFeatures } from "./urls";

export const RULES = {
  URL_IP_HOST: ["URL uses an IP address instead of a domain", 22],
  URL_PUNYCODE: ["URL contains punycode, which can disguise a domain name", 20],
  URL_MANY_SUBDOMAINS: ["URL has an unusually deep subdomain structure", 12],
  URL_AT_SYMBOL: ["URL contains @ in its authority section", 22],
  URL_SHORTENER: ["URL uses a known link-shortening service", 12],
  LINK_TEXT_MISMATCH: ["Visible link text does not match its destination", 25],
  REPLY_TO_MISMATCH: ["Reply-To domain differs from the sender domain", 22],
  SUSPICIOUS_URGENCY: ["Message uses urgent or threatening language", 8],
  CREDENTIAL_REQUEST: ["Message asks for credentials or payment details", 12],
} as const satisfies Record<string, readonly [string, number]>;

export type RuleId = keyof typeof RULES;

export interface RuleHit {
  id: RuleId;
  description: string;
  weight: number;
  evidence: string;
}

export function domainOf(address: string): string {
  return address.includes("@") ? address.slice(address.lastIndexOf("@") + 1).toLowerCase().replace(/[\s>]+$/, "") : "";
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

function visibleHost(text: string): string {
  let v = safeDecode(text).trim().toLowerCase();
  v = v.replace(/^https?:\/\//, "").split(/[/?#\s]/)[0] ?? "";
  v = v.replace(/^.*@/, "").replace(/:\d+$/, "").replace(/[.,;:)]+$/, "");
  return v.startsWith("www.") ? v.slice(4) : v;
}

export function analyzeRules(message: Message): RuleHit[] {
  const hits: RuleHit[] = [];
  const seen = new Set<string>();
  const add = (id: RuleId, evidence: string) => {
    const ev = String(evidence).slice(0, 240);
    const key = `${id}|${ev}`;
    if (seen.has(key)) return; // the same link repeated should not stack the score
    seen.add(key);
    const [description, weight] = RULES[id];
    hits.push({ id, description, weight, evidence: ev });
  };

  for (const link of message.links ?? []) {
    const raw = String(link.url ?? "");
    const f = urlFeatures(raw);
    if (!f.valid) continue;
    if (f.ipHost) add("URL_IP_HOST", raw);
    if (f.punycode) add("URL_PUNYCODE", raw);
    if (f.manySubdomains) add("URL_MANY_SUBDOMAINS", raw);
    if (f.atSymbol) add("URL_AT_SYMBOL", raw);
    if (f.shortener) add("URL_SHORTENER", raw);

    // Compare URL-like visible text to the real host; generic CTA text ("Click here") is ignored.
    const shown = visibleHost(String(link.text ?? ""));
    const host = f.host.startsWith("www.") ? f.host.slice(4) : f.host;
    if (shown && shown.includes(".") && /^[a-z0-9.-]+$/.test(shown) && shown !== host && !host.endsWith("." + shown)) {
      add("LINK_TEXT_MISMATCH", `visible=${link.text} | target=${raw}`);
    }
  }

  const senderDomain = domainOf(message.fromEmail ?? "");
  const replyDomain = domainOf(message.replyToEmail ?? "");
  if (senderDomain && replyDomain && senderDomain !== replyDomain) {
    add("REPLY_TO_MISMATCH", `From=${senderDomain}; Reply-To=${replyDomain}`);
  }

  const text = `${message.subject ?? ""} ${message.body ?? ""}`.toLowerCase();
  if (/\b(urgent|immediately|within 24 hours|account suspended|final warning|act now)\b/.test(text)) {
    add("SUSPICIOUS_URGENCY", "Urgency or threat language found");
  }
  if (/\b(password|login credentials|credit card|bank details|verify your account)\b/.test(text)) {
    add("CREDENTIAL_REQUEST", "Credential or payment language found");
  }
  return hits;
}

/** Saturating weighted score so many repeated signals cannot exceed 100. */
export function rulesRisk(hits: RuleHit[]): number {
  return Math.min(100, hits.reduce((sum, h) => sum + h.weight, 0));
}
