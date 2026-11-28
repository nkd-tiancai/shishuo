import { NextResponse } from "next/server";
import fs from "fs/promises";
import { PATHS } from "@/lib/env";
import { getModel } from "@/lib/llm-router";
import { listDesktopProviders } from "@/lib/desktop-providers";

async function exists(path: string): Promise<boolean> {
  if (!path) return false;
  return fs.access(path).then(() => true).catch(() => false);
}

export async function GET() {
  const desktop = process.env.SOCRATOPIA_DESKTOP === "1";
  let provider;
  let providerError = false;
  if (desktop) {
    try { provider = (await listDesktopProviders()).find(item => item.role === "default"); }
    catch { providerError = true; }
  }
  const checks = {
    contentRoot: !!(process.env.ELECTRON_DATA_DIR || process.env.CONTENT_ROOT),
    tutoringRoot: await exists(PATHS.tutoringRoot),
    teacherDir: await exists(PATHS.teacherDir),
    markdownDir: await exists(PATHS.markdownDir),
    webDataDir: await exists(PATHS.webDataDir),
    knowledgeIndex: await exists(PATHS.knowledgeIndex),
    deepseekConfigured: !!process.env.DEEPSEEK_API_KEY,
    minimaxConfigured: !!process.env.MINIMAX_API_KEY,
    activeProvider: desktop ? provider?.name || "" : "minimax",
    activeModel: desktop ? provider?.model || "" : getModel("minimax"),
    providerConfigured: desktop ? !!provider?.hasKey : !!process.env.MINIMAX_API_KEY,
    providerError,
  };
  return NextResponse.json({
    desktop,
    desktopReady: desktop && Object.values(checks).slice(0, 6).every(Boolean),
    instanceId: process.env.SOCRATOPIA_INSTANCE_ID || undefined,
    ok: Object.values(checks).slice(0, 6).every(Boolean) && checks.providerConfigured,
    ts: Date.now(),
    root: process.env.ELECTRON_DATA_DIR || process.env.CONTENT_ROOT || "",
    checks,
  });
}
