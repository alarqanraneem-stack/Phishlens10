import { NextResponse } from "next/server";
import { analyzeMessage } from "@/lib/analyze";
import { MAX_MESSAGE_BYTES, parseEml, parsePasted } from "@/lib/parser";
import { getModel } from "@/lib/server-model";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Send the email as multipart form data." }, { status: 400 });
  }

  const file = form.get("file");
  const rawText = form.get("raw");
  let parse: () => ReturnType<typeof parseEml>;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_MESSAGE_BYTES) return NextResponse.json({ error: "الملف كبير كثير (الحد الأقصى 1 ميغابايت)." }, { status: 413 });
    const bytes = new Uint8Array(await file.arrayBuffer());
    parse = () => parseEml(bytes);
  } else if (typeof rawText === "string" && rawText.trim()) {
    if (new TextEncoder().encode(rawText).byteLength > MAX_MESSAGE_BYTES) {
      return NextResponse.json({ error: "النص طويل كثير (الحد الأقصى 1 ميغابايت)." }, { status: 413 });
    }
    parse = () => parsePasted(rawText);
  } else {
    return NextResponse.json({ error: "الصق نص الإيميل أول." }, { status: 400 });
  }

  try {
    const message = await parse();
    const { model, report } = await getModel();
    const result = analyzeMessage(message, model, report.threshold);
    return NextResponse.json({
      result,
      message: {
        subject: message.subject,
        from: message.from,
        replyTo: message.replyTo,
        returnPath: message.returnPath,
        body: message.body.slice(0, 10000),
      },
    });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "ما قدرنا نفحص هالإيميل." }, { status: 422 });
  }
}
