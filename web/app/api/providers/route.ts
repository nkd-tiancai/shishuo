import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { PATHS } from "@/lib/env";
import { ensureDir, writeJsonFile } from "@/lib/server-storage";
import { listDesktopProviders, saveDesktopProviders } from "@/lib/desktop-providers";

interface ProviderInput {
  id?: string;
  name?: string;
  baseURL?: string;
  apiKey?: string;
  model?: string;
  role?: string;
}

function isValidUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export async function GET() {
  if (process.env.SOCRATOPIA_DESKTOP === "1") {
    try { return NextResponse.json(await listDesktopProviders()); }
    catch { return NextResponse.json({ error: "API 配置无法读取，未覆盖原文件" }, { status: 500 }); }
  }
  try {
    const file = path.join(PATHS.webDataDir, "providers.json");
    const content = await fs.readFile(file, "utf-8");
    return NextResponse.json(JSON.parse(content));
  } catch {
    return NextResponse.json([]);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const { providers } = body as { providers?: ProviderInput[] };
    if (!Array.isArray(providers)) {
      return NextResponse.json({ error: "Invalid providers" }, { status: 400 });
    }

    if (process.env.SOCRATOPIA_DESKTOP === "1") {
      try { await saveDesktopProviders(providers); return NextResponse.json({ ok: true }); }
      catch (error) { return NextResponse.json({ error: (error as Error).message }, { status: 400 }); }
    }

    const safe = providers.map(({ id: _id, ...rest }) => ({
      name: String(rest.name || "").trim(),
      baseURL: String(rest.baseURL || "").trim().replace(/\/$/, ""),
      apiKey: String(rest.apiKey || "").trim(),
      model: String(rest.model || "").trim(),
      role: String(rest.role || "default").trim(),
    }));
    for (const provider of safe) {
      if (!provider.name || !provider.baseURL || !provider.model) {
        return NextResponse.json({ error: "Provider name, baseURL, and model are required" }, { status: 400 });
      }
      if (!isValidUrl(provider.baseURL)) {
        return NextResponse.json({ error: `Invalid provider URL: ${provider.baseURL}` }, { status: 400 });
      }
    }

    await ensureDir(PATHS.webDataDir);
    const file = path.join(PATHS.webDataDir, "providers.json");
    await writeJsonFile(file, safe);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("/api/providers error:", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
