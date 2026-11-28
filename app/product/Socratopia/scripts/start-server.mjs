import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { APP_ROOT, loadRuntimeEnv } from "./runtime-env.mjs";

const require = createRequire(import.meta.url);

export async function checkRunningInstance(runtime, fetchHealth = fetch) {
  let response;
  try {
    response = await fetchHealth(`http://127.0.0.1:${runtime.port}/api/health`, {
      signal: AbortSignal.timeout(3000),
      redirect: "manual",
    });
  } catch (error) {
    if (error.cause?.code === "ECONNREFUSED") return false;
    throw new Error(`Cannot verify the service on port ${runtime.port}.`, { cause: error });
  }
  const health = await response.json().catch(() => null);
  if (health?.service !== "socratopia-product" || health.instanceId !== runtime.instanceId) {
    throw new Error(`Port ${runtime.port} belongs to another app, database, or older Socratopia version. Stop that instance before starting this one.`);
  }
  if (!response.ok || !health.ok || !health.databaseReady) {
    throw new Error(`This Socratopia instance is running on port ${runtime.port}, but its health check failed. Check its server window.`);
  }
  return true;
}

function createFirstRunEnv() {
  const filename = path.join(APP_ROOT, ".env");
  if (existsSync(filename)) return;
  const url = `http://localhost:${process.env.PORT || 3100}`;
  const defaults = {
    DATABASE_URL: "file:./dev.db",
    AUTH_SECRET: randomBytes(32).toString("base64"),
    APP_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    AUTH_TRUST_HOST: "true",
    AUTH_URL: url,
    NEXTAUTH_URL: url,
  };
  writeFileSync(filename, Object.entries(defaults).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join("\n") + "\n", { flag: "wx" });
  console.log("Created the local .env file.");
}

async function runNode(args) {
  const child = spawn(process.execPath, args, {
    cwd: APP_ROOT,
    env: process.env,
    stdio: "inherit",
    windowsHide: true,
  });
  const code = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (exitCode) => resolve(exitCode ?? 1));
  });
  if (code !== 0) throw new Error(`Child process exited with code ${code}.`);
}

export async function runServer({ dev = false, initialize = false } = {}) {
  process.chdir(APP_ROOT);
  if (initialize) createFirstRunEnv();
  const runtime = loadRuntimeEnv();
  if (await checkRunningInstance(runtime)) {
    console.log(`Socratopia is already running at http://localhost:${runtime.port} (instance ${runtime.instanceId}).`);
    return;
  }

  let build;
  if (!dev) {
    const manifest = path.join(APP_ROOT, ".next", "required-server-files.json");
    const buildId = path.join(APP_ROOT, ".next", "BUILD_ID");
    if (!existsSync(manifest) || !existsSync(buildId)) {
      throw new Error("Production build missing. Run npm run build in Socratopia, then start again.");
    }
    build = JSON.parse(readFileSync(manifest, "utf8"));
    process.env.SOCRATOPIA_BUILD_ID = readFileSync(buildId, "utf8").trim();
  } else {
    process.env.SOCRATOPIA_BUILD_ID = "development";
  }
  if (initialize) await runNode([path.join(APP_ROOT, "scripts", "init-sqlite.mjs")]);
  console.log(`Starting Socratopia at http://localhost:${runtime.port} (instance ${runtime.instanceId}).`);

  if (dev) {
    await runNode([require.resolve("next/dist/bin/next"), "dev", "-p", String(runtime.port), "-H", runtime.hostname]);
    return;
  }
  process.env.NODE_ENV = "production";
  process.env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(build.config);
  const { startServer } = require("next/dist/server/lib/start-server");
  await startServer({
    dir: APP_ROOT,
    isDev: false,
    config: build.config,
    hostname: runtime.hostname,
    port: runtime.port,
    allowRetry: false,
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runServer({ dev: process.argv.includes("--dev"), initialize: process.argv.includes("--initialize") }).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
