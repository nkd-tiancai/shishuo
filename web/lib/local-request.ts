export function allowedLocalRequest(url: string, origin: string | null, site: string | null) {
  const local = new URL(url);
  const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
  if (local.protocol !== "http:" || !localHosts.has(local.hostname)) return false;
  if (site === "cross-site") return false;
  if (origin) {
    try {
      const source = new URL(origin);
      // Browsers and the Next.js dev proxy may normalize localhost and
      // 127.0.0.1 differently. They are equivalent local origins here.
      if (source.protocol !== local.protocol || source.port !== local.port || !localHosts.has(source.hostname)) return false;
    }
    catch { return false; }
  }
  return true;
}
