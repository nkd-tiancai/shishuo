import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/require-user";
import { getUserUploadPath } from "@/lib/user-paths";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  try {
    const { path: segments } = await params;
    if (segments.length < 2) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const ownerId = segments[0];
    const uploadSegments = segments.slice(1);

    let resolved = "";
    try {
      resolved = getUserUploadPath(ownerId, uploadSegments);
    } catch {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    let viewerId = "";
    try {
      const user = await requireUser();
      viewerId = user.id;
    } catch {
      viewerId = "";
    }

    const uploadUrl = `/api/uploads/${ownerId}/${uploadSegments.join("/")}`;
    const publicAvatar = await db.characterCard.findFirst({
      where: { userId: ownerId, visibility: "public", avatarUrl: uploadUrl },
      select: { id: true },
    });
    if (ownerId !== viewerId && !publicAvatar) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const buffer = await fs.readFile(resolved);
    const ext = path.extname(resolved).toLowerCase();
    const mimeTypes: Record<string, string> = {
      ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
      ".webp": "image/webp", ".gif": "image/gif",
    };
    return new NextResponse(buffer, {
      headers: { "Content-Type": mimeTypes[ext] || "application/octet-stream" },
    });
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
}
