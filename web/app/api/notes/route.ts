import { NextRequest, NextResponse } from "next/server";
import { vaultConfig, configureVault, browseNotes, previewNote, confirmNote, listNoteLinks, disconnectNote, noteStatus, listVaultLocations, NoteError } from "@/lib/obsidian-store";
import { prepareNoteTopic, confirmNoteTopic } from "@/lib/note-topic";

function failure(error: unknown) {
  if (!(error instanceof NoteError)) console.error("notes", error);
  return NextResponse.json({ error: error instanceof NoteError ? error.message : "笔记操作未完成，请检查路径与文件；原笔记未被改动。" }, { status: error instanceof NoteError ? error.status : 500 });
}
export async function GET(request: NextRequest) {
  try {
    const query = new URL(request.url).searchParams;
    if (query.get("action") === "browse") return NextResponse.json(await browseNotes((query.get("q") || "").slice(0, 200)));
    return NextResponse.json({ config: await vaultConfig(), links: await listNoteLinks(query.get("concept") || undefined) });
  } catch (error) { return failure(error); }
}
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new NoteError("无效笔记请求");
    if (body.action === "locations") return NextResponse.json(await listVaultLocations(body.relative));
    if (body.action === "configure") return NextResponse.json({ config: await configureVault(body) });
    if (body.action === "preview") return NextResponse.json({ preview: await previewNote(body) });
    if (body.action === "confirm") return NextResponse.json({ link: await confirmNote(body.id) });
    if (body.action === "disconnect") return NextResponse.json({ link: await disconnectNote(body.id) });
    if (body.action === "status") return NextResponse.json(await noteStatus(body.id));
    if (body.action === "topic-preview") return NextResponse.json({ preview: await prepareNoteTopic(body.id, body.kbName) });
    if (body.action === "topic-confirm") return NextResponse.json({ result: await confirmNoteTopic(body.id) });
    throw new NoteError("未知笔记操作");
  } catch (error) { return failure(error); }
}
