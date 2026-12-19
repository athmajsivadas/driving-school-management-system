import { readFileSync } from "node:fs";
import { demo, demoId, transaction, type Query } from "../../lib/db";
import { routes } from "./api.server";

// The planner's in-memory fixture only loads 001/002. Extend that same transaction
// once per demo DB. Never apply schema changes to a configured production database.
export async function extendFixture(q: Query) {
  const schema = (
    await q(
      "select to_regclass('public.licences') as existing, to_regclass('public.training_drafts') as drafts,to_regclass('public.course_reviews') as reviews",
    )
  ).rows[0];
  if (schema.reviews) return;
  let ddl = ["enrollment", "examinations"]
    .map((name) =>
      readFileSync("src/features/" + name + "/proposal.sql", "utf8"),
    )
    .join("\n")
    .replaceAll("from public,anon,authenticated", "from public")
    .replace(/^grant execute .* to service_role;$/gm, "");
  if (schema.existing) {
    // Hot-reload the previous demo version without losing in-memory enrollments.
    ddl =
      ddl.slice(
        ddl.indexOf("create table course_reviews"),
        ddl.indexOf(
          schema.drafts
            ? "create table training_drafts"
            : "create table assessments",
        ),
      ) +
      ddl.slice(
        ddl.indexOf("create function school_action"),
        ddl.indexOf("create table questions"),
      ) +
      ddl.slice(ddl.indexOf("create function school_exam"));
    ddl = ddl.replaceAll(
      "create function school_",
      "create or replace function school_",
    );
  }
  await q("do $setup$ begin execute $ddl$" + ddl + "$ddl$; end $setup$");
}
async function session(request: Request) {
  if (demo) return demoId;
  const token = request.headers.get("authorization");
  if (!token?.startsWith("Bearer ")) return null;
  const response = await fetch(
    process.env.NEXT_PUBLIC_SUPABASE_URL + "/auth/v1/user",
    {
      headers: {
        apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
        Authorization: token,
      },
      cache: "no-store",
    },
  );
  return response.ok ? (await response.json()).id : null;
}
async function files() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (demo || !key) throw Error("STORAGE_DISABLED");
  const { createClient } = await import("@supabase/supabase-js");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).storage.from("firstgear-private");
}
export const handle = routes({
  session,
  async rpc(_name, { actor, op, body, request_key_in }) {
    try {
      const data = await transaction(async (q) => {
        if (demo) await extendFixture(q);
        if (
          op === "rto" &&
          !(
            await q(
              "select to_regprocedure('reserve_rto(uuid,uuid,uuid,timestamptz,timestamptz)') as adapter",
            )
          ).rows[0].adapter
        )
          throw Error("RESERVATION_DISABLED");
        return (
          await q("select school_action($1,$2,$3::jsonb,$4) as value", [
            actor,
            op,
            JSON.stringify(body),
            request_key_in,
          ])
        ).rows[0].value;
      });
      return { data, error: null };
    } catch (e) {
      return {
        data: null,
        error: { message: e instanceof Error ? e.message : "FAILED" },
      };
    }
  },
  privateFiles: {
    async upload(path, file) {
      return (await files()).upload(path, file, { upsert: false });
    },
    async createSignedUrl(path, seconds) {
      return (await files()).createSignedUrl(path, seconds);
    },
  },
});
