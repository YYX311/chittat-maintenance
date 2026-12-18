import { NextResponse, type NextRequest } from "next/server";
import { checkRuntimeEnvironment } from "./lib/env-check";

export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === "/healthz" || request.nextUrl.pathname === "/api/health") return NextResponse.next();
  if (!checkRuntimeEnvironment()) {
    return NextResponse.json({ status: "misconfigured" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
