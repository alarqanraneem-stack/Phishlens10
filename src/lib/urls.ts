// URL parsing and defanging. Strings only: nothing here opens, fetches or resolves a URL.

export const SHORTENERS = new Set([
  "bit.ly", "tinyurl.com", "t.co", "is.gd", "ow.ly", "buff.ly", "cutt.ly", "rebrand.ly",
]);

export interface ParsedUrl {
  scheme: "http" | "https";
  host: string;
  authority: string;
}

export type UrlFeatures =
  | { valid: false }
  | {
      valid: true;
      host: string;
      ipHost: boolean;
      punycode: boolean;
      manySubdomains: boolean;
      atSymbol: boolean;
      shortener: boolean;
      https: boolean;
    };

export function parseUrl(raw: string): ParsedUrl | null {
  let value = (raw ?? "").trim();
  if (!value) return null;
  if (value.startsWith("//")) value = "http:" + value;
  else if (/^www\./i.test(value)) value = "http://" + value;
  else if (!/^https?:\/\//i.test(value)) return null;

  // Authority = everything between "scheme://" and the first / ? or #.
  const authority = value.replace(/^https?:\/\//i, "").split(/[/?#\\]/)[0] ?? "";
  const scheme = /^https:/i.test(value) ? "https" : "http";
  let host: string;
  try {
    host = new URL(value).hostname;
  } catch {
    // The WHATWG parser rejects some hosts (e.g. malformed punycode) that are still worth flagging.
    host = authority.slice(authority.lastIndexOf("@") + 1).replace(/:\d*$/, "");
    if (!host || /[\s<>]/.test(host)) return null;
  }
  host = host.toLowerCase().replace(/\.$/, "");
  if (host.startsWith("[") && host.endsWith("]")) host = host.slice(1, -1);
  return { scheme, host, authority };
}

export function defangUrl(raw: string): string {
  return (raw ?? "")
    .replaceAll("https://", "hxxps://")
    .replaceAll("http://", "hxxp://")
    .replaceAll(".", "[.]");
}

export function hostIsIp(host: string): boolean {
  if (!host) return false;
  if (host.includes(":")) return /^[0-9a-f:.]+$/i.test(host); // IPv6 (brackets already removed)
  const parts = host.split(".");
  return parts.length === 4 && parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255);
}

export function urlFeatures(raw: string): UrlFeatures {
  const parsed = parseUrl(raw);
  if (!parsed) return { valid: false };
  const { scheme, host, authority } = parsed;
  const labels = host ? host.split(".") : [];
  return {
    valid: true,
    host,
    ipHost: hostIsIp(host),
    // The URL API converts Unicode hostnames to punycode, so homograph domains are caught too.
    punycode: host.includes("xn--"),
    manySubdomains: labels.length >= 5,
    atSymbol: authority.includes("@"),
    shortener: SHORTENERS.has(host),
    https: scheme === "https",
  };
}
