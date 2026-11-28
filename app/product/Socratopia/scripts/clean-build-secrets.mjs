// Next copies loaded .env files separately from file tracing. Never distribute them.
import { existsSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { APP_ROOT } from "./runtime-env.mjs";

const output = path.resolve(APP_ROOT, ".next", "standalone");
if (path.relative(APP_ROOT, output) !== path.join(".next", "standalone")) {
  throw new Error("Unexpected standalone output path");
}
for (const name of readdirSync(output)) {
  if (name === ".env" || name.startsWith(".env.")) rmSync(path.join(output, name));
}
if (existsSync(path.join(output, "storage")) ||
    (existsSync(path.join(output, "prisma")) && readdirSync(path.join(output, "prisma")).some(name => name.includes(".db")))) {
  throw new Error("Build contains local user data; do not distribute it.");
}
console.log("Standalone output checked: no local environment secrets, database, or user storage.");
