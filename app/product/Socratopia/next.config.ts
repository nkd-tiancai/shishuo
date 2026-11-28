import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingExcludes: {
    "/*": ["./storage/**/*", "./prisma/*.db*", "./.env*", "./**/*.log"],
  },
  serverExternalPackages: ["@prisma/client", "bcryptjs", "openai", "pdf-parse"],
  turbopack: {
    root: __dirname,
  },
};

export default nextConfig;
