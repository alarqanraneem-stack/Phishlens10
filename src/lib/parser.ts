// MIME / CSV parsing into a single message schema. Passive: links are collected as strings.
import PostalMime from "postal-mime";
import { Parser } from "htmlparser2";

export const MAX_MESSAGE_BYTES = 1_000_000;

export interface Link {
  text: string;
  url: string;
}

export interface Message {
  subject: string;
  from: string;
  fromEmail: string;
  replyTo: string;
  replyToEmail: string;
  returnPath: string;
  returnPathEmail: string;
  body: string;
  html: string;
  links: Link[];
}

const URL_IN_TEXT = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;

export function extractHtml(html: string): { text: string; links: Link[] } {
  const textParts: string[] = [];
  const links: Link[] = [];
  let anchorText: string[] | null = null;
  let anchorHref = "";
  let skipDepth = 0; // inside <script>/<style>

  const parser = new Parser(
    {
      onopentag(name, attrs) {
        if (name === "script" || name === "style") skipDepth++;
        if (name === "a") {
          anchorText = [];
          anchorHref = attrs.href ?? "";
        }
      },
      ontext(data) {
        if (skipDepth > 0) return;
        textParts.push(data);
        if (anchorText) anchorText.push(data);
      },
      onclosetag(name) {
        if (name === "script" || name === "style") skipDepth = Math.max(0, skipDepth - 1);
        if (name === "a" && anchorText) {
          links.push({ text: anchorText.join(" ").split(/\s+/).filter(Boolean).join(" "), url: anchorHref });
          anchorText = null;
          anchorHref = "";
        }
      },
    },
    { decodeEntities: true, lowerCaseTags: true },
  );
  parser.write(html);
  parser.end();
  return { text: textParts.join(" "), links };
}

export function extractAddress(value: string): string {
  const v = (value ?? "").trim();
  const angle = v.match(/<([^<>]*)>/);
  const candidate = (angle ? angle[1] : v).trim();
  const m = candidate.match(/[^\s<>"',;:]+@[^\s<>"',;:]+/);
  return m ? m[0].toLowerCase() : "";
}

function addUrlsFromText(text: string, links: Link[]) {
  for (const match of text.match(URL_IN_TEXT) ?? []) {
    const clean = match.replace(/[.,);\]]+$/, "");
    if (clean && !links.some((l) => l.url === clean)) links.push({ text: clean, url: clean });
  }
}

function byteLength(raw: ArrayBuffer | Uint8Array | string): number {
  if (typeof raw === "string") return new TextEncoder().encode(raw).length;
  return raw.byteLength;
}

export async function parseEml(raw: ArrayBuffer | Uint8Array | string): Promise<Message> {
  if (byteLength(raw) > MAX_MESSAGE_BYTES) {
    throw new Error(`Message exceeds ${MAX_MESSAGE_BYTES} bytes`);
  }
  const email = await PostalMime.parse(raw);
  const header = (key: string) => email.headers.find((h) => h.key === key)?.value ?? "";

  const htmlParts = email.html ? [email.html] : [];
  const htmlText: string[] = [];
  const links: Link[] = [];
  for (const html of htmlParts) {
    try {
      const extracted = extractHtml(html);
      htmlText.push(extracted.text);
      links.push(...extracted.links);
    } catch {
      htmlText.push(html.replace(/<[^>]+>/g, " "));
    }
  }
  const body = [email.text ?? "", ...htmlText].filter((s) => s.trim()).join("\n").trim();
  addUrlsFromText(body, links);

  const from = header("from");
  const replyTo = header("reply-to");
  const returnPath = header("return-path");
  return {
    subject: email.subject ?? header("subject"),
    from,
    fromEmail: (email.from && "address" in email.from && email.from.address?.toLowerCase()) || extractAddress(from),
    replyTo,
    replyToEmail: email.replyTo?.[0]?.address?.toLowerCase() || extractAddress(replyTo),
    returnPath,
    returnPathEmail: extractAddress(returnPath),
    body,
    html: htmlParts.join("\n"),
    links,
  };
}

const KNOWN_HEADER = /^(from|to|cc|subject|date|reply-to|return-path|received|mime-version|content-type|message-id|delivered-to|x-[\w-]+|dkim-signature|authentication-results)\s*:/i;

/** True when the text starts like raw email source (headers first), not just a copied message body. */
export function looksLikeEmailSource(text: string): boolean {
  const first = text.replace(/^\uFEFF/, "").trimStart().split(/\r?\n/, 1)[0] ?? "";
  return KNOWN_HEADER.test(first);
}

/**
 * Parses whatever a user pasted. Full email source is parsed as MIME; a plain copied body
 * (what most people copy from their mail app) is wrapped so it is not mistaken for headers.
 */
export function parsePasted(text: string): Promise<Message> {
  if (looksLikeEmailSource(text)) return parseEml(text);
  const isHtml = /^\s*<(!doctype|html|body|div|p|table|a)\b/i.test(text);
  return parseEml(`Content-Type: text/${isHtml ? "html" : "plain"}; charset=utf-8\r\n\r\n${text}`);
}

/** Normalize a CSV/dataset record to the message schema. */
export function normalizeRecord(record: Record<string, unknown>): Message {
  const str = (v: unknown) => (v === undefined || v === null ? "" : String(v));
  const from = str(record.from ?? record.sender);
  const replyTo = str(record.reply_to);
  const returnPath = str(record.return_path);
  let body = str(record.body ?? record.text);
  const html = str(record.html);
  const links: Link[] = [];
  addUrlsFromText(body, links);
  if (html) {
    try {
      const extracted = extractHtml(html);
      for (const l of extracted.links) {
        if (!links.some((x) => x.url === l.url && x.text === l.text)) links.push(l);
      }
      if (!body) body = extracted.text;
    } catch {
      /* ignore malformed HTML */
    }
  }
  return {
    subject: str(record.subject),
    from,
    fromEmail: extractAddress(from),
    replyTo,
    replyToEmail: extractAddress(replyTo),
    returnPath,
    returnPathEmail: extractAddress(returnPath),
    body,
    html,
    links,
  };
}
