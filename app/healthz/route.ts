import { db } from "../../lib/db";
import { healthzResponse } from "../../lib/healthz";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  return healthzResponse(db());
}
