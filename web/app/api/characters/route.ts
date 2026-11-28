import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { PATHS } from "@/lib/env";
import { atomicWriteJson, safeFilePart } from "@/lib/server-storage";
import { listCharacters, saveCharacter, deleteCharacter } from "@/lib/desktop-characters";

// Characters stored as JSON files in web/data/characters/
// In Electron mode, the electronAPI handles SQLite directly.

function getCharactersDir(): string {
  const root = process.env.ELECTRON_DATA_DIR || process.env.CONTENT_ROOT || "";
  return path.join(root, "web", "data", "characters");
}

async function ensureDir(dir: string): Promise<void> {
  try {
    await fs.mkdir(dir, { recursive: true });
  } catch {}
}

export async function GET() {
  try {
    if (process.env.SOCRATOPIA_DESKTOP === "1") return NextResponse.json(await listCharacters(true));
    const dir = getCharactersDir();
    await ensureDir(dir);
    const files = await fs.readdir(dir);
    const chars = [];
    for (const file of files) {
      if (!file.endsWith(".json")) continue;
      try {
        const content = await fs.readFile(path.join(dir, file), "utf-8");
        chars.push(JSON.parse(content));
      } catch {}
    }
    return NextResponse.json(chars);
  } catch (error) {
    console.error("GET /api/characters error:", error);
    return NextResponse.json({ error: "Failed to list characters" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    if (process.env.SOCRATOPIA_DESKTOP === "1") return NextResponse.json({ ok: true, character: await saveCharacter({ ...body, id: undefined }) });
    const { id, name, description, personality, scenario, first_message, is_professor } = body as {
      id?: number;
      name: string;
      description?: string;
      personality?: string;
      scenario?: string;
      first_message?: string;
      is_professor?: number;
    };

    if (typeof name !== "string" || !name.trim() || safeFilePart(name.trim()) !== name.trim() || (id !== undefined && (!Number.isSafeInteger(id) || id < 1))) {
      return NextResponse.json({ error: "名字不能为空" }, { status: 400 });
    }

    const dir = getCharactersDir();
    await ensureDir(dir);

    // Use id if provided, otherwise generate from name
    const characterId = id || Date.now();
    const slug = String(characterId);
    const filePath = path.join(dir, `${slug}.json`);

    const character = {
      id: characterId,
      name: name.trim(),
      description: description?.trim() || "",
      personality: personality?.trim() || "",
      scenario: scenario?.trim() || "",
      first_message: first_message?.trim() || "",
      is_professor: is_professor ? 1 : 0,
    };

    await atomicWriteJson(filePath, character);

    // Also save as .md file in teacherDir for system prompt integration
    try {
      const teacherDir = path.join(
        process.env.ELECTRON_DATA_DIR || process.env.CONTENT_ROOT || "",
        "辅导", "teacher"
      );
      await fs.mkdir(teacherDir, { recursive: true });
      const mdContent = [
        `# ${name.trim()}`,
        "",
        personality?.trim() ? `性格：${personality.trim()}` : "",
        scenario?.trim() ? `场景设定：${scenario.trim()}` : "",
        first_message?.trim() ? `开场白：${first_message.trim()}` : "",
        description?.trim() ? `背景：${description.trim()}` : "",
        "",
        "---",
      ].filter(Boolean).join("\n");
      await fs.writeFile(path.join(teacherDir, `${name.trim()}.md`), mdContent, { encoding: "utf-8", flag: "wx" });
    } catch {}

    return NextResponse.json({ ok: true, character });
  } catch (error) {
    console.error("POST /api/characters error:", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const body = await request.json();
    if (process.env.SOCRATOPIA_DESKTOP === "1") {
      if (!body.id) return NextResponse.json({ error: "缺少角色 ID" }, { status: 400 });
      return NextResponse.json({ ok: true, character: await saveCharacter(body) });
    }
    const { id, name, description, personality, scenario, first_message, is_professor } = body as {
      id: number;
      name: string;
      description?: string;
      personality?: string;
      scenario?: string;
      first_message?: string;
      is_professor?: number;
    };

    if (!id) {
      return NextResponse.json({ error: "Missing id" }, { status: 400 });
    }
    if (typeof name !== "string" || !name.trim() || safeFilePart(name.trim()) !== name.trim() || !Number.isSafeInteger(id) || id < 1) {
      return NextResponse.json({ error: "名字不能为空" }, { status: 400 });
    }

    const dir = getCharactersDir();
    await ensureDir(dir);

    // Find existing file with this id
    const files = await fs.readdir(dir);
    let found = false;
    for (const file of files) {
      if (!file.endsWith(".json")) continue;
      try {
        const content = await fs.readFile(path.join(dir, file), "utf-8");
        const existing = JSON.parse(content);
        if (existing.id === id) {
          const updated = {
            ...existing,
            name: name.trim(),
            description: description?.trim() || "",
            personality: personality?.trim() || "",
            scenario: scenario?.trim() || "",
            first_message: first_message?.trim() || "",
            is_professor: is_professor ? 1 : 0,
          };
          await atomicWriteJson(path.join(dir, file), updated);
          found = true;
          break;
        }
      } catch {}
    }

    if (!found) {
      // Create new if not found
      const slug = `${id}_${Date.now()}`;
      const updated = {
        id,
        name: name.trim(),
        description: description?.trim() || "",
        personality: personality?.trim() || "",
        scenario: scenario?.trim() || "",
        first_message: first_message?.trim() || "",
        is_professor: is_professor ? 1 : 0,
      };
      await atomicWriteJson(path.join(dir, `${slug}.json`), updated);
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("PUT /api/characters error:", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (process.env.SOCRATOPIA_DESKTOP === "1" && id) { await deleteCharacter(id); return NextResponse.json({ ok: true }); }
    if (!id) {
      return NextResponse.json({ error: "Missing id" }, { status: 400 });
    }

    const dir = getCharactersDir();
    const files = await fs.readdir(dir);
    for (const file of files) {
      if (!file.endsWith(".json")) continue;
      try {
        const content = await fs.readFile(path.join(dir, file), "utf-8");
        const character = JSON.parse(content);
        if (String(character.id) === id) {
          await fs.unlink(path.join(dir, file));
          return NextResponse.json({ ok: true });
        }
      } catch {}
    }
    return NextResponse.json({ ok: true }); // Not found, treat as success
  } catch (error) {
    console.error("DELETE /api/characters error:", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
