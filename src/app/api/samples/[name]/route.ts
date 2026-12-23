import { readFile } from "node:fs/promises";
import path from "node:path";

export const runtime = "nodejs";

const SAMPLES: Record<string, string> = {
  phishing: "sample_phishing.eml",
  legitimate: "sample_legitimate.eml",
};

export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const file = SAMPLES[name];
  if (!file) return new Response("Unknown sample", { status: 404 });
  const text = await readFile(path.join(process.cwd(), "samples", file), "utf8");
  return new Response(text, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
