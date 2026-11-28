import { NextRequest, NextResponse } from "next/server";
import { listObservations, changeObservation, ObservationError } from "@/lib/learning-observations";
function failure(error: unknown) { console.error("observations", error); return NextResponse.json({ error: error instanceof ObservationError ? error.message : "课堂观察读取或保存失败，原记录保留" }, { status: error instanceof ObservationError ? error.status : 500 }); }
export async function GET(request: NextRequest) {
  try { return NextResponse.json({ observations: await listObservations(new URL(request.url).searchParams.get("concept") || undefined) }); }
  catch (error) { return failure(error); }
}
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    if (!body || typeof body.id !== "string" || typeof body.action !== "string") throw new ObservationError("无效课堂确认请求");
    return NextResponse.json({ observation: await changeObservation(body.id, body.action) });
  } catch (error) { return failure(error); }
}
