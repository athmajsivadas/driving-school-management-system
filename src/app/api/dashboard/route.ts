// /api/dashboard - Load the signed-in account's dashboard and due notices.
import { demo, demoId, transaction } from "@/lib/db";
import { createClient } from "@supabase/supabase-js";
export async function GET(req: Request) {
  const fail = (status: number, message: string) =>
    Response.json({ error: { code: status === 401 ? "AUTH" : status === 403 ? "FORBIDDEN" : "UNAVAILABLE", message } }, { status });
  const ok = (data: unknown) =>
    Response.json(
      { data },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  if (demo)
    return ok(
      await transaction(async (q) => {
        await q("select set_config('request.jwt.claim.sub',$1,true)", [demoId]);
        return (
          await q(
            "select firstgear_dashboard() || jsonb_build_object('notices',firstgear_notices()) as dashboard",
          )
        ).rows[0].dashboard;
      }),
    );
  const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return fail(401, "Sign in to continue.");
  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      global: { headers: { Authorization: "Bearer " + token } },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
  // rpc runs a Postgres function. Supabase passes the identity from the access token to that function.
  const { data, error } = await client.rpc("firstgear_dashboard");
  if (error)
    return error.message === "FORBIDDEN"
      ? fail(403, "This account needs a school profile.")
      : fail(
          error.code === "PGRST301" ? 401 : 503,
          "Unable to load your dashboard. Try again.",
        );
  // Keep the dashboard usable if notices fail. A null result means unavailable, while an empty list means none are due.
  const notices = await client.rpc("firstgear_notices");
  return ok({ ...data, notices: notices.error ? null : notices.data });
}
