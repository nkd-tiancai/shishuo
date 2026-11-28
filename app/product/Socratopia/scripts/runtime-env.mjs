import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

export const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function resolveDatabasePath(root, databaseUrl = "file:./dev.db") {
  if (!databaseUrl.startsWith("file:")) {
    throw new Error("DATABASE_URL must be a SQLite file: URL.");
  }
  const filename = databaseUrl.slice(5).split("?")[0];
  if (!filename || filename === ":memory:") {
    throw new Error("DATABASE_URL must identify a persistent SQLite file.");
  }
  return databaseUrl.startsWith("file://")
    ? fileURLToPath(databaseUrl.split("?")[0])
    : path.resolve(root, "prisma", filename);
}

export function resolveRuntime(root, env = process.env) {
  const appRoot = path.resolve(root);
  const databasePath = resolveDatabasePath(appRoot, env.DATABASE_URL);
  const query = (env.DATABASE_URL || "").match(/\?.*$/)?.[0] || "";
  const storageRoot = path.resolve(appRoot, env.PRODUCT_STORAGE_ROOT || "storage");
  const port = Number(env.PORT || 3100);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }
  const paths = [appRoot, databasePath, storageRoot].map((value) => {
    const normalized = value.replaceAll("\\", "/");
    return process.platform === "win32" ? normalized.toLowerCase() : normalized;
  });
  return {
    appRoot,
    databasePath,
    databaseUrl: `file:${databasePath.replaceAll("\\", "/")}${query}`,
    storageRoot,
    port,
    hostname: env.HOSTNAME || "0.0.0.0",
    instanceId: createHash("sha256").update(paths.join("\0")).digest("hex").slice(0, 20),
  };
}

export function loadRuntimeEnv(root = APP_ROOT, env = process.env) {
  if (env.NODE_ENV === "test" && !env.DATABASE_URL) {
    throw new Error("Tests must supply an explicit DATABASE_URL before loading the app environment.");
  }
  const envFile = path.join(root, ".env");
  if (existsSync(envFile)) {
    for (const [key, value] of Object.entries(parseEnv(readFileSync(envFile, "utf8")))) {
      if (env[key] === undefined) env[key] = value;
    }
  }
  const runtime = resolveRuntime(root, env);
  env.DATABASE_URL = runtime.databaseUrl;
  env.PRODUCT_STORAGE_ROOT = runtime.storageRoot;
  env.SOCRATOPIA_APP_ROOT = runtime.appRoot;
  env.PORT = String(runtime.port);
  return runtime;
}
