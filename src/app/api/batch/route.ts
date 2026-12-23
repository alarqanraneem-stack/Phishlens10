import { NextResponse } from "next/server";
import Papa from "papaparse";
import { analyzeMessage } from "@/lib/analyze";
import { normalizeRecord } from "@/lib/parser";
import { getModel } from "@/lib/server-model";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_CSV_BYTES = 5_000_000;
const MAX_ROWS = 5000;

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Choose a CSV file first." }, { status: 400 });
  }
  if (file.size > MAX_CSV_BYTES) return NextResponse.json({ error: "CSV is too large (maximum 5 MB)." }, { status: 413 });

  const parsed = Papa.parse<Record<string, string>>(await file.text(), { header: true, skipEmptyLines: true });
  const fields = parsed.meta.fields ?? [];
  if (!fields.includes("subject") || !(fields.includes("body") || fields.includes("text"))) {
    return NextResponse.json({ error: "CSV needs at least the columns: subject, body (optional: from, reply_to, return_path, html)." }, { status: 400 });
  }
  if (parsed.data.length > MAX_ROWS) return NextResponse.json({ error: `Too many rows (maximum ${MAX_ROWS}).` }, { status: 413 });

  try {
    const { model, report } = await getModel();
    const rows = parsed.data.map((record, i) => {
      const msg = normalizeRecord(record);
      const r = analyzeMessage(msg, model, report.threshold);
      return {
        row: i + 1,
        subject: msg.subject,
        verdict: r.verdict,
        riskScore: r.riskScore,
        modelProbability: r.modelProbability,
        rulesScore: r.rulesScore,
        rulesFired: r.rulesFired.map((h) => h.id),
        defangedLinks: r.links.map((l) => l.defangedUrl),
      };
    });
    return NextResponse.json({ rows });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Batch analysis failed." }, { status: 500 });
  }
}
