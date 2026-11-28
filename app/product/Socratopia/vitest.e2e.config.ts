import { defineConfig } from "vitest/config";
import path from "path";

process.env.RUN_E2E = "1";

export default defineConfig({
  test: {
    environment: "node",
    globals: true,
    include: [
      "lib/__tests__/flashcard-e2e.test.ts",
      "lib/__tests__/register-auth-e2e.test.ts",
    ],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname),
    },
  },
});
