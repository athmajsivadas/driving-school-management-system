import { demo, demoId, transaction } from "../../lib/db";
import { createClient } from "@supabase/supabase-js";
import { Issue, schedule } from "./service";
import { ZodError } from "zod";
export async function verifiedActor(req: Request) {
  let actor = demoId;
  if (!demo) {
    const token = req.headers.get("Authorization")?.match(/^Bearer (.+)$/)?.[1];
    if (!token) throw new Issue(401, "AUTH", "Sign in to continue.");
    const client = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    );
    const {
      data: { user },
    } = await client.auth.getUser(token);
    if (!user) throw new Issue(401, "AUTH", "Sign in again.");
    actor = user.id;
  }
  return actor;
}
export async function route(req: Request) {
  try {
    const url = new URL(req.url);
    const actor = await verifiedActor(req);
    const input =
      req.method === "GET"
        ? Object.fromEntries(url.searchParams)
        : await req.json();
    const data = await transaction((q) =>
      schedule(
        q,
        actor,
        url.pathname.slice(5),
        input,
        req.headers.get("Idempotency-Key") ?? undefined,
      ),
    );
    return Response.json(
      { data },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    const err =
      e instanceof Issue
        ? e
        : e instanceof ZodError || e instanceof SyntaxError
          ? new Issue(422, "INVALID", "Check your lesson details.")
          : new Issue(
              500,
              "DATABASE",
              "Schedule unavailable. Check database setup.",
            );
    return Response.json(
      { error: { code: err.code, message: err.message } },
      { status: err.status },
    );
  }
}
