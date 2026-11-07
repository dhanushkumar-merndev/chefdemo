import { createHash, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

// Read-only chef roster for the FCS CRM: every registered chef with
// booked / available status (see supabase/migrations/202611070001_chef_roster.sql).
// The caller sends a shared token; the Supabase secret key never leaves this server.
export const runtime = "nodejs";
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
// Hash both sides so the comparison is constant time whatever the lengths.
const digest = (value: string) => createHash("sha256").update(value).digest();

export async function GET(request: Request) {
  const expected = process.env.CHEFPY_INTEGRATION_TOKEN;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!expected || !url || !secret) return json({ error: "The chef roster is not configured." }, 503);
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1] ?? "";
  if (!timingSafeEqual(digest(token), digest(expected))) return json({ error: "Unauthorized" }, 401);
  const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await admin.rpc("chef_roster");
  if (error || !data) return json({ error: "Could not load chefs. Please try again." }, 502);
  // numeric columns arrive as JSON numbers already; normalise defensively.
  const chefs = (data.chefs as Array<Record<string, unknown> & { current: Record<string, unknown> | null }>).map((chef) => ({
    ...chef,
    open_bids: Number(chef.open_bids),
    current: chef.current && { ...chef.current, amount: chef.current.amount == null ? null : Number(chef.current.amount) },
  }));
  return json({ generated_at: data.generated_at, chefs });
}
