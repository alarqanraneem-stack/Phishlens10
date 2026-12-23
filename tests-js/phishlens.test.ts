import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { analyzeMessage } from "../src/lib/analyze";
import { MAX_MESSAGE_BYTES, normalizeRecord, parseEml, parsePasted } from "../src/lib/parser";
import { analyzeRules } from "../src/lib/rules";
import { parseDataset, trainFromRows } from "../src/lib/training";
import { defangUrl, urlFeatures } from "../src/lib/urls";

const root = path.resolve(__dirname, "..");
const ids = (msg: ReturnType<typeof normalizeRecord>) => new Set(analyzeRules(msg).map((h) => h.id));

describe("urls", () => {
  it("defangs", () => expect(defangUrl("https://example.com/a")).toBe("hxxps://example[.]com/a"));
  it("detects punycode", () => expect(urlFeatures("https://xn--example-ova.test")).toMatchObject({ punycode: true }));
  it("detects @ in authority", () => expect(urlFeatures("http://trusted.test@evil.test")).toMatchObject({ atSymbol: true, host: "evil.test" }));
  it("detects IP hosts", () => expect(urlFeatures("http://192.0.2.5/login")).toMatchObject({ ipHost: true }));
  it("rejects non-http strings", () => expect(urlFeatures("mailto:a@b.c").valid).toBe(false));
});

describe("parser", () => {
  it("parses a plain email", async () => {
    const msg = await parseEml("From: sender@example.com\nTo: user@example.com\nSubject: Hello\n\nVisit https://example.com/path");
    expect(msg.subject).toBe("Hello");
    expect(msg.fromEmail).toBe("sender@example.com");
    expect(msg.links.some((l) => l.url.includes("example.com"))).toBe(true);
  });
  it("extracts HTML anchors", async () => {
    const msg = await parseEml('From: a@example.com\nSubject: Link\nContent-Type: text/html; charset=utf-8\n\n<a href="https://evil.example.test">https://good.example.com</a>');
    expect(msg.links[0].url).toBe("https://evil.example.test");
  });
  it("enforces the size limit", async () => {
    await expect(parseEml("A".repeat(MAX_MESSAGE_BYTES + 1))).rejects.toThrow();
  });
  it("treats a pasted body without headers as the message text", async () => {
    const msg = await parsePasted("Your account is suspended.\nVerify your password at http://192.0.2.9/login");
    expect(msg.body).toContain("account is suspended");
    expect(msg.links[0].url).toBe("http://192.0.2.9/login");
  });
  it("still parses pasted full email source", async () => {
    const msg = await parsePasted("From: a@example.com\nSubject: Hi\n\nHello");
    expect(msg.subject).toBe("Hi");
    expect(msg.body).toBe("Hello");
  });
  it("normalizes CSV records", () => {
    const msg = normalizeRecord({ subject: "x", body: "go https://example.com", from: "A <a@example.com>" });
    expect(msg.fromEmail).toBe("a@example.com");
    expect(msg.links).toHaveLength(1);
  });
});

describe("rules", () => {
  it("flags IP hosts", () => expect(ids(normalizeRecord({ subject: "hello", body: "visit http://192.0.2.5/login", from: "a@example.com" }))).toContain("URL_IP_HOST"));
  it("flags Reply-To mismatch", () => expect(ids(normalizeRecord({ subject: "hello", body: "", from: "a@example.com", reply_to: "b@outside.test" }))).toContain("REPLY_TO_MISMATCH"));
  it("flags urgency", () => expect(ids(normalizeRecord({ subject: "Urgent final warning", body: "Act now", from: "a@example.com" }))).toContain("SUSPICIOUS_URGENCY"));
  it("does not stack a repeated link", () => {
    const hits = analyzeRules(normalizeRecord({ subject: "", body: "http://192.0.2.5/a http://192.0.2.5/a", from: "" }));
    expect(hits.filter((h) => h.id === "URL_IP_HOST")).toHaveLength(1);
  });
  it("ignores www. when comparing link text", () => {
    const msg = normalizeRecord({ subject: "", body: "", html: '<a href="https://www.example.com/x">example.com</a>' });
    expect(ids(msg)).not.toContain("LINK_TEXT_MISMATCH");
  });
});

describe("model + combined analysis", () => {
  const trained = trainFromRows(parseDataset(readFileSync(path.join(root, "data/processed/messages.csv"), "utf8")));

  it("trains with a campaign-aware split and beats the majority baseline", () => {
    const { report } = trained;
    expect(report.splitCounts.train + report.splitCounts.validation + report.splitCounts.test).toBe(480);
    expect(report.model.f1).toBeGreaterThan(report.majorityBaseline.f1);
  });

  it("scores the bundled samples sensibly", async () => {
    const phish = analyzeMessage(await parseEml(readFileSync(path.join(root, "samples/sample_phishing.eml"))), trained.model);
    const legit = analyzeMessage(await parseEml(readFileSync(path.join(root, "samples/sample_legitimate.eml"))), trained.model);
    expect(phish.verdict).toBe("Phishing");
    expect(legit.verdict).toBe("Likely safe");
    expect(phish.links[0].defangedUrl).toBe("hxxp://192[.]0[.]2[.]44/login");
  });

  it("does not treat every link as phishing", async () => {
    for (const url of ["https://www.example.com/help", "https://shop.example.com/receipt"]) {
      expect(analyzeMessage(await parsePasted(url), trained.model).verdict, url).toBe("Likely safe");
    }
    expect(analyzeMessage(await parsePasted("http://192.0.2.44/login"), trained.model).verdict).not.toBe("Likely safe");
  });
});

describe("offline guarantee", () => {
  it("library code never imports network modules or calls fetch", () => {
    const dir = path.join(root, "src/lib");
    for (const f of readdirSync(dir)) {
      const src = readFileSync(path.join(dir, f), "utf8");
      expect(src, f).not.toMatch(/\bfetch\(|from ["']node:(http|https|net|dns|tls)["']|XMLHttpRequest|WebSocket/);
    }
  });
});
