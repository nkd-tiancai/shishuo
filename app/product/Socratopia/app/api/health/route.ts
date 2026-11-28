import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { resolveRuntime } from "@/scripts/runtime-env.mjs";

export const dynamic = "force-dynamic";

export async function GET() {
  const status = {
    service: "socratopia-product",
    ts: Date.now(),
    databaseConfigured: Boolean(process.env.DATABASE_URL),
    authConfigured: Boolean(process.env.AUTH_SECRET),
    encryptionConfigured: Boolean(process.env.APP_ENCRYPTION_KEY),
    buildId: process.env.SOCRATOPIA_BUILD_ID || "unknown",
  };
  let instanceId: string | undefined;
  try {
    instanceId = resolveRuntime(process.env.SOCRATOPIA_APP_ROOT || process.cwd()).instanceId;
    await db.$queryRaw`SELECT 1 FROM "InviteCode" LIMIT 1`;
    const ok = status.databaseConfigured && status.authConfigured && status.encryptionConfigured;
    return NextResponse.json({ ...status, instanceId, databaseReady: true, ok }, { status: ok ? 200 : 503 });
  } catch {
    return NextResponse.json({ ...status, instanceId, databaseReady: false, ok: false }, { status: 503 });
  }
}
