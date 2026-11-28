import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.SOCRATOPIA_BUILD === "desktop" ? { output: "standalone" as const } : {}),
  outputFileTracingExcludes: { "/*": ["./data/**/*", "./.env*", "./**/*.log"] },
  serverExternalPackages: ["openai", "pdfjs-dist"],
};

export default nextConfig;
