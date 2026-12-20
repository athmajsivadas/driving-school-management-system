import { demo, demoId, transaction } from "../../lib/db";
import { createClient } from "@supabase/supabase-js";
import { Issue, schedule } from "./service";
import { ZodError } from "zod";
// Ask Supabase to validate the access token before using the account ID in school queries.
export async function verifiedSession(req: Request) {
  const token = req.headers.get("Authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) throw new Issue(401, "AUTH", "Sign in to continue.");
  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      global: { headers: { Authorization: "Bearer " + token } },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
  const {
    data: { user },
  } = await client.auth.getUser(token);
  if (!user) throw new Issue(401, "AUTH", "Sign in again.");
  return { client, actor: user.id };
}
// Read query parameters for GET and a JSON body for writes. The path identifies the booking action.
export async function route(req: Request) {
  try {
    const url = new URL(req.url);
    const input =
      req.method === "GET"
        ? Object.fromEntries(url.searchParams)
        : await req.json();
    const path = url.pathname.slice(5);
    if (demo && path === "waitlist")
      throw new Issue(403, "DEMO_UNAVAILABLE", "Waitlist is unavailable in admin demo mode. Only learners can watch a slot.");
    const requestKey = req.headers.get("Idempotency-Key");
    // Trials and attendance use the server service below. Live practical bookings and waitlists use firstgear_schedule in Postgres.
    const shared =
      path.endsWith("/complete") ||
      (path.endsWith("/cancel") && input?.kind === "trial") ||
      (["availability", "bookings"].includes(path) && input?.kind === "trial");
    if (!demo && !shared) {
      const { client } = await verifiedSession(req);
      const { data, error } = await client.rpc("firstgear_schedule", {
        path,
        payload: input,
        request_key_in: requestKey,
      });
      if (error) {
        const messages: Record<string, string> = {
          FORBIDDEN: "No scheduling access. Check your school profile.",
          SLOT_CONFLICT: "Slot unavailable. Choose another time.",
          NO_CREDITS: "No credits available.",
          STARTED: "This lesson has started.",
          NOT_ACTIVE: "Lesson unavailable.",
          KEY_REUSED: "Request key reused.",
          KEY_REQUIRED: "Send an Idempotency-Key.",
          INVALID: "Check your lesson details.",
        };
        const code = error.message;
        if (Object.hasOwn(messages, code))
          throw new Issue(
            code === "FORBIDDEN"
              ? 403
              : ["INVALID", "KEY_REQUIRED"].includes(code)
                ? 422
                : 409,
            code,
            messages[code],
          );
        if (error.code.startsWith("22"))
          throw new Issue(422, "INVALID", "Check your lesson details.");
        throw error;
      }
      return Response.json(
        { data },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }
    const actor = demo ? demoId : (await verifiedSession(req)).actor;
    const data = await transaction((q) =>
      schedule(q, actor, path, input, requestKey ?? undefined),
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
