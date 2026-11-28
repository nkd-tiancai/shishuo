import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { APP_ROOT, loadRuntimeEnv, resolveRuntime } from "../runtime-env.mjs";
import { checkRunningInstance } from "../start-server.mjs";

const testRoot = path.resolve(APP_ROOT, "../../../work/restart-2026-09-04/startup-tests");

function fixture(t) {
  mkdirSync(testRoot, { recursive: true });
  const root = mkdtempSync(path.join(testRoot, "runtime-"));
  t.after(() => {
    const relative = path.relative(testRoot, root);
    assert.ok(relative && !relative.startsWith("..") && !path.isAbsolute(relative));
    rmSync(root, { recursive: true, force: true });
  });
  return root;
}

test("environment comes from the app root and explicit test overrides win", (t) => {
  const root = fixture(t);
  writeFileSync(path.join(root, ".env"), 'DATABASE_URL="file:./default.db"\nPRODUCT_STORAGE_ROOT="storage"\nAUTH_URL="http://localhost:3100"\n');
  const env = {
    NODE_ENV: "test",
    DATABASE_URL: `file:${path.join(root, "isolated.db").replaceAll("\\", "/")}`,
    PRODUCT_STORAGE_ROOT: "test-storage",
    PORT: "3102",
    AUTH_URL: "http://127.0.0.1:3102",
  };
  const runtime = loadRuntimeEnv(root, env);
  assert.equal(runtime.databasePath, path.join(root, "isolated.db"));
  assert.equal(runtime.storageRoot, path.join(root, "test-storage"));
  assert.equal(runtime.port, 3102);
  assert.equal(env.AUTH_URL, "http://127.0.0.1:3102");
  assert.equal(env.SOCRATOPIA_APP_ROOT, root);
});

test("relative database paths match Prisma's schema-relative convention", (t) => {
  const root = fixture(t);
  const runtime = resolveRuntime(root, { DATABASE_URL: "file:./dev.db" });
  assert.equal(runtime.databasePath, path.join(root, "prisma", "dev.db"));
  assert.equal(resolveRuntime(root, { DATABASE_URL: runtime.databaseUrl }).instanceId, runtime.instanceId);
  assert.notEqual(resolveRuntime(root, { DATABASE_URL: "file:./second.db" }).instanceId, runtime.instanceId);
  assert.notEqual(resolveRuntime(root, { PRODUCT_STORAGE_ROOT: "other-storage" }).instanceId, runtime.instanceId);
});

test("test commands cannot silently select the real database", (t) => {
  const root = fixture(t);
  writeFileSync(path.join(root, ".env"), 'DATABASE_URL="file:./dev.db"\n');
  assert.throws(() => loadRuntimeEnv(root, { NODE_ENV: "test" }), /explicit DATABASE_URL/);
});

test("init, invite, and admin scripts share an explicit database from an unrelated cwd", (t) => {
  const root = fixture(t);
  const unrelated = path.join(root, "unrelated");
  mkdirSync(unrelated);
  const databasePath = path.join(root, "isolated.db");
  const env = {
    ...process.env,
    NODE_ENV: "test",
    DATABASE_URL: `file:${databasePath.replaceAll("\\", "/")}`,
    PRODUCT_STORAGE_ROOT: path.join(root, "storage"),
    PORT: "3102",
    AUTH_URL: "http://127.0.0.1:3102",
    NEXTAUTH_URL: "http://127.0.0.1:3102",
  };
  const realDb = path.join(APP_ROOT, "prisma", "dev.db");
  const realDbMtime = existsSync(realDb) ? statSync(realDb).mtimeMs : null;
  function run(script, args = []) {
    const result = spawnSync(process.execPath, [path.join(APP_ROOT, "scripts", script), ...args], {
      cwd: unrelated, env, encoding: "utf8", windowsHide: true, timeout: 20000,
    });
    assert.equal(result.status, 0, result.stderr || result.error?.message);
    return result.stdout.trim();
  }
  run("init-sqlite.mjs");
  assert.ok(existsSync(databasePath));
  assert.equal(existsSync(path.join(unrelated, "prisma", "dev.db")), false);
  const code = run("create-invite.mjs", ["isolated-startup-test"]);
  assert.match(code, /^[A-Za-z0-9_-]{24}$/);
  let db = new DatabaseSync(databasePath);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM "InviteCode"').get().n, 1);
  db.prepare('INSERT INTO "User" (id, email, updatedAt) VALUES (?, ?, ?)').run("startup-test-user", "startup-fixture@example.invalid", Date.now());
  db.close();
  run("promote-admin.mjs", ["startup-fixture@example.invalid"]);
  db = new DatabaseSync(databasePath, { readOnly: true });
  assert.equal(db.prepare('SELECT role FROM "User" WHERE id = ?').get("startup-test-user").role, "ADMIN");
  db.close();
  if (realDbMtime !== null) assert.equal(statSync(realDb).mtimeMs, realDbMtime);
});

test("legacy npm entry points forward to the current app", () => {
  const oldPackage = JSON.parse(readFileSync(path.resolve(APP_ROOT, "../package.json"), "utf8"));
  for (const script of ["dev", "build", "start", "typecheck", "db:init", "db:generate", "db:migrate", "invite:create", "admin:promote", "test", "test:watch", "test:e2e"]) {
    assert.equal(oldPackage.scripts[script], `npm --prefix ./Socratopia run ${script} --`);
  }
});

test("startup accepts only a healthy matching app/database instance", async () => {
  const runtime = { port: 3102, instanceId: "expected-instance" };
  const response = (body, status = 200) => async () => Response.json(body, { status });
  const valid = { service: "socratopia-product", instanceId: runtime.instanceId, ok: true, databaseReady: true };
  assert.equal(await checkRunningInstance(runtime, response(valid)), true);
  await assert.rejects(checkRunningInstance(runtime, response({ ...valid, instanceId: "other-database" })), /another app, database/);
  await assert.rejects(checkRunningInstance(runtime, response({ service: "socratopia-product", ok: true })), /older Socratopia/);
  await assert.rejects(checkRunningInstance(runtime, response({ ...valid, databaseReady: false, ok: false }, 503)), /health check failed/);
  assert.equal(await checkRunningInstance(runtime, async () => { throw new TypeError("fetch failed", { cause: { code: "ECONNREFUSED" } }); }), false);
});
