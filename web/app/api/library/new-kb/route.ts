import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import { PATHS } from "@/lib/env";
import { atomicWriteJson, fileLock } from "@/lib/server-storage";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { key, label, description } = body as {
      key: string;
      label: string;
      description: string;
    };

    if (typeof key !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(key) || ["__proto__", "constructor", "prototype"].includes(key) || typeof label !== "string" || !label.trim()) {
      return NextResponse.json(
        { error: "Missing key or label" },
        { status: 400 }
      );
    }

    return await fileLock.run(PATHS.knowledgeIndex, async () => {
    const existing = JSON.parse(await fs.readFile(PATHS.knowledgeIndex, "utf-8"));
    const kbs = existing.knowledgeBases || {};

    if (kbs[key]) {
      return NextResponse.json(
        { error: `Knowledge base "${key}" already exists` },
        { status: 409 }
      );
    }

    kbs[key] = {
      label,
      description: description || "",
      concepts: {},
      order: [],
    };

    existing.knowledgeBases = kbs;
    await atomicWriteJson(PATHS.knowledgeIndex, existing);

    return NextResponse.json({
      ok: true,
      key,
      message: `已创建知识库 "${label}"`,
    });
    });
  } catch (error) {
    console.error("/api/library/new-kb error:", error);
    return NextResponse.json(
      { error: "Creation failed. Check server logs." },
      { status: 500 }
    );
  }
}
