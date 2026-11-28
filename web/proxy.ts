import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { allowedLocalRequest } from "./lib/local-request";
import { allowedDesktopRequest } from "./lib/desktop-request";

export function proxy(request: NextRequest) {
  if (!allowedDesktopRequest(process.env.SOCRATOPIA_DESKTOP, process.env.SOCRATOPIA_ACCESS_TOKEN, request.headers.get("x-socratopia-desktop"))) {
    return NextResponse.json({ error: "此接口仅供本次桌面应用使用" }, { status: 403 });
  }
  const pathname = request.nextUrl.pathname;
  if (pathname.startsWith("/api/") && !allowedLocalRequest(request.url, request.headers.get("origin"), request.headers.get("sec-fetch-site"))) {
    return NextResponse.json({ error: "自用接口仅允许本机同源访问" }, { status: 403 });
  }
  const response = NextResponse.next();
  response.headers.set("x-pathname", pathname);
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  if (pathname.startsWith("/api/")) response.headers.set("Cache-Control", "no-store");
  return response;
}

export const config = {
  matcher: [
    "/:path*",
  ],
};
