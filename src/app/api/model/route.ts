import { NextResponse } from "next/server";
import { getModel } from "@/lib/server-model";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { report } = await getModel();
    return NextResponse.json(report);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Model training failed." }, { status: 500 });
  }
}
