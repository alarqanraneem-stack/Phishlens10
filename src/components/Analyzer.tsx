"use client";

import { useRef, useState } from "react";
import type { AnalysisResult, Verdict } from "@/lib/analyze";

const MAX_BYTES = 1_000_000;

interface AnalyzeResponse {
  result: AnalysisResult;
  message: { subject: string; from: string; replyTo: string; returnPath: string; body: string };
}

/** Plain-language explanation of every rule, for people who are not technical. */
const REASONS: Record<string, string> = {
  URL_IP_HOST: "الرابط فيه أرقام (IP) بدل اسم موقع — المواقع الحقيقية نادراً بتعمل هيك.",
  URL_PUNYCODE: "اسم الموقع بالرابط ممكن يكون مزوّر بحروف بتشبه الحروف الأصلية.",
  URL_MANY_SUBDOMAINS: "الرابط طويل ومعقّد بشكل غريب، وهاي حيلة لإخفاء الموقع الحقيقي.",
  URL_AT_SYMBOL: "الرابط فيه علامة @ بتخبّي الموقع الحقيقي اللي رح يفتح.",
  URL_SHORTENER: "الرابط مختصر، فما بتقدر تعرف وين رح يوديك.",
  LINK_TEXT_MISMATCH: "الرابط اللي ظاهر قدامك مش نفس الرابط الحقيقي اللي رح يفتح.",
  REPLY_TO_MISMATCH: "إذا رديت، ردّك رح يروح لعنوان غير عنوان المرسل.",
  SUSPICIOUS_URGENCY: "الرسالة بتستعجلك أو بتهددك (مثل: فوراً، آخر تحذير، حسابك رح يتوقف).",
  CREDENTIAL_REQUEST: "الرسالة بتطلب كلمة السر أو معلومات البنك أو البطاقة.",
};

const VERDICT_UI: Record<Verdict, { tone: string; icon: string; title: string; advice: string }> = {
  Phishing: {
    tone: "bad",
    icon: "✕",
    title: "خطير — غالباً احتيال",
    advice: "لا تضغط على أي رابط ولا تكتب أي معلومات. احذف الرسالة أو بلّغ عنها.",
  },
  Suspicious: {
    tone: "warn",
    icon: "!",
    title: "مشبوه — انتبه",
    advice: "لا تفتح الروابط. إذا بدك تتأكد، ادخل على الموقع الرسمي بنفسك أو تواصل مع الجهة مباشرة.",
  },
  "Likely safe": {
    tone: "ok",
    icon: "✓",
    title: "يبدو آمن",
    advice: "ما لقينا علامات خطر واضحة. بس ضلّك حذر، ما في فحص بيضمن ١٠٠٪.",
  },
};

export default function Analyzer() {
  const [raw, setRaw] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<AnalyzeResponse | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function send(form: FormData) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/analyze", { method: "POST", body: form });
      const json = await res.json().catch(() => ({ error: "صار خطأ بالسيرفر." }));
      if (!res.ok) throw new Error(json.error ?? "صار خطأ بالسيرفر.");
      setData(json);
      requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    } catch (e) {
      setData(null);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function check() {
    const form = new FormData();
    form.set("raw", raw);
    send(form);
  }

  function onFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_BYTES) return setError("الملف كبير كثير (الحد الأقصى 1 ميغابايت).");
    const form = new FormData();
    form.set("file", file);
    send(form);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function loadExample() {
    const res = await fetch("/api/samples/phishing");
    setRaw(await res.text());
    setData(null);
    setError(null);
  }

  function clear() {
    setRaw("");
    setData(null);
    setError(null);
  }

  return (
    <section>
      <div className="panel">
        <textarea
          className="source"
          dir="auto"
          spellCheck={false}
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          placeholder="الصق نص الإيميل هون…"
          aria-label="نص الإيميل"
        />
        <button className="primary big" disabled={busy || !raw.trim()} onClick={check}>
          {busy ? "عم نفحص…" : "افحص"}
        </button>
        <div className="extras">
          <button className="link" onClick={loadExample}>جرّب مثال</button>
          {raw && <button className="link" onClick={clear}>امسح</button>}
          <button className="link" onClick={() => fileRef.current?.click()}>أو ارفع ملف إيميل</button>
          <input ref={fileRef} type="file" accept=".eml,message/rfc822" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </div>

      {data && (
        <div ref={resultRef}>
          <Result data={data} />
        </div>
      )}
    </section>
  );
}

function Result({ data }: { data: AnalyzeResponse }) {
  const { result, message } = data;
  const ui = VERDICT_UI[result.verdict];
  return (
    <div className="results">
      <div className={`verdict ${ui.tone}`}>
        <span className="verdict-icon" aria-hidden>{ui.icon}</span>
        <div className="verdict-title">{ui.title}</div>
        <p className="advice">{ui.advice}</p>
        <div className="meter" aria-label={`درجة الخطر ${result.riskScore} من 100`}>
          <div className="meter-fill" style={{ width: `${result.riskScore}%` }} />
        </div>
        <div className="score-label">درجة الخطر: <strong>{result.riskScore}</strong> من 100</div>
      </div>

      {result.rulesFired.length > 0 && (
        <div className="card">
          <h2>ليش؟</h2>
          <ul className="reasons">
            {result.rulesFired.map((h, i) => (
              <li key={i}>{REASONS[h.id] ?? h.description}</li>
            ))}
          </ul>
        </div>
      )}

      {result.links.length > 0 && (
        <div className="card">
          <h2>الروابط اللي بالإيميل <span className="muted small">— لا تفتحها</span></h2>
          <p className="muted small">كتبناها بشكل معطّل (hxxp و [.]) عشان ما تنفتح بالغلط.</p>
          <ul className="links">
            {result.links.map((l, i) => (
              <li key={i} dir="ltr"><code>{l.defangedUrl || "(فارغ)"}</code></li>
            ))}
          </ul>
        </div>
      )}

      <details className="card tech">
        <summary>تفاصيل تقنية (للمهتمين)</summary>
        <dl className="headers">
          <dt>احتمال الاحتيال حسب الموديل</dt><dd>{(result.modelProbability * 100).toFixed(1)}٪</dd>
          <dt>نقاط القواعد</dt><dd>{result.rulesScore} من 100</dd>
          <dt>القواعد</dt><dd dir="ltr">{result.rulesFired.map((h) => h.id).join(", ") || "—"}</dd>
          <dt>كلمات أثّرت على الموديل</dt><dd dir="ltr">{result.contributingWords.map((w) => w.term).join(", ") || "—"}</dd>
          <dt>المرسل</dt><dd dir="ltr">{message.from || "—"}</dd>
          <dt>الرد يروح لـ</dt><dd dir="ltr">{message.replyTo || "—"}</dd>
          <dt>الموضوع</dt><dd dir="auto">{message.subject || "—"}</dd>
        </dl>
        <pre className="body" dir="auto">{message.body || "(فارغ)"}</pre>
      </details>
    </div>
  );
}
