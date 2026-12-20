import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Query, transaction } from "../../lib/db";

export type InviteResult = "sent" | "linked" | "conflict" | "pending" | "demo";
type Send = (email: string, nonce: string | null) => Promise<void>;

// The contact comes from the enrolled record, never from an invitation request.
async function lookupEnrollment(
  q: Query,
  actor: string,
  enrollment: string,
) {
  const { rows } = await q(
    `select s.id,s.name,lower(trim(s.email)) email,s.profile_id
    from students s join enrollments e on e.student_id=s.id
    join profiles p on p.id=$1 and p.role in ('admin','staff')
    where e.id=$2 for update of s`,
    [actor, enrollment],
  );
  if (!rows.length) throw Error("DENIED");
  const row = rows[0];
  return row;
}

export async function simulateInvite(q: Query, actor: string, enrollment: string) {
  await lookupEnrollment(q, actor, enrollment);
  return "demo" as const;
}

export async function enrolledContact(q: Query, actor: string, enrollment: string) {
  const row = await lookupEnrollment(q, actor, enrollment);
  if (!row.profile_id && !z.string().email().safeParse(row.email).success)
    throw Error("EMAIL_REQUIRED");
  return row;
}

const digest = (value: string) => createHash("sha256").update(value).digest("hex");

export function setupRedirect(origin: string | undefined) {
  if (!origin || !/^https:\/\/[^/?#@\\\s]+\/?$/i.test(origin)) throw Error("SETUP_URL");
  const url = URL.parse(origin);
  if (!url || url.protocol !== "https:" || url.username || url.password) throw Error("SETUP_URL");
  return new URL("/set-password", url.origin).href;
}

export async function inviteLearner(
  run: typeof transaction,
  actor: string,
  enrollment: string,
  send: Send,
  retry = false,
  requestKey: string = randomUUID(),
): Promise<InviteResult> {
  const key = digest(JSON.stringify([actor, retry, requestKey]));
  const plan = await run(async (q) => {
    const s = await enrolledContact(q, actor, enrollment);
    const recipient = digest(s.email ?? "");
    // Lock both identities transactionally. Neither the provider nor an Auth
    // callback runs under these locks. Recheck staff access even on replay.
    await q("select pg_advisory_xact_lock(hashtextextended($1, 1))", [key]);
    const prior = (await q(
      "select enrollment,recipient,result from firstgear_private.invites where request_hash=$1", [key],
    )).rows[0];
    if (prior) {
      if (prior.enrollment !== enrollment || prior.recipient !== recipient) throw Error("CONFLICT");
      if (prior.result === "failed") throw Error("DELIVERY");
      return prior.result as InviteResult;
    }
    async function remember(result: "linked" | "conflict") {
      await q(
        "insert into firstgear_private.invites(request_hash,enrollment,recipient,result,requested_at) values($1,$2,$3,$4,null)",
        [key,enrollment,recipient,result],
      );
      return result;
    }
    async function reserve(nonce: string | null) {
      await q("select pg_advisory_xact_lock(hashtextextended($1, 2))", [recipient]);
      const recent = await q(
        "select 1 from firstgear_private.invites where recipient=$1 and requested_at > clock_timestamp() - interval '60 seconds' limit 1",
        [recipient],
      );
      if (recent.rows.length) throw Error("INVITE_COOLDOWN");
      await q(
        "insert into firstgear_private.invites(request_hash,enrollment,recipient) values($1,$2,$3)",
        [key,enrollment,recipient],
      );
      return { email: s.email as string, nonce };
    }
    if (s.profile_id && !retry) return remember("linked");
    const { rows } = await q(
      "select id,email_confirmed_at,coalesce(encrypted_password,'')<>'' as has_password from auth.users where lower(email)=$1 and deleted_at is null",
      [s.email],
    );
    if (s.profile_id) {
      if (rows.length !== 1 || rows[0].id !== s.profile_id)
        return remember("conflict");
      if (rows[0].email_confirmed_at && rows[0].has_password) return remember("linked");
      return reserve(null);
    }
    if (
      rows.length ||
      (
        await q(
          "select 1 from students where id<>$1 and lower(trim(email))=$2 and status='active' limit 1",
          [s.id, s.email],
        )
      ).rows.length
    )
      return remember("conflict");
    return reserve(randomUUID());
  });
  if (typeof plan === "string") return plan;
  // External mail must never hold the booking transaction open.
  async function finish(result: InviteResult | "failed") {
    await run(q => q("update firstgear_private.invites set result=$2 where request_hash=$1", [key, result]));
  }
  try {
    await send(plan.email, plan.nonce);
  } catch {
    await finish("failed");
    throw Error("DELIVERY");
  }
  const result = !plan.nonce ? "sent" : await run<InviteResult>(async (q) => {
    const s = await enrolledContact(q, actor, enrollment);
    if (s.profile_id) return "linked";
    if (s.email !== plan.email) return "conflict";
    // A fresh unpredictable challenge binds this call to the newly created Auth
    // identity. Never adopt a pre-existing account just because its email matches.
    const { rows } = await q(
      `select id from auth.users where lower(email)=$1 and deleted_at is null
      and raw_user_meta_data->>'firstgear_signup'=$2`,
      [plan.email, plan.nonce],
    );
    if (rows.length !== 1) return "conflict";
    await q(
      "insert into profiles(id,display_name,role) values($1,$2,'learner')",
      [rows[0].id, s.name],
    );
    await q("update students set profile_id=$1 where id=$2", [
      rows[0].id,
      s.id,
    ]);
    return "sent" as const;
  });
  await finish(result);
  return result;
}

export async function sendSetup(email: string, nonce: string | null) {
  const redirect = setupRedirect(process.env.FIRSTGEAR_APP_URL);
  const { createClient } = await import("@supabase/supabase-js");
  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        flowType: "implicit",
      },
      global: {
        fetch: (url, init) =>
          fetch(url, { ...init, signal: AbortSignal.timeout(12000) }),
      },
    },
  );
  const { error } = await client.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: redirect,
      shouldCreateUser: !!nonce,
      ...(nonce ? { data: { firstgear_signup: nonce } } : {}),
    },
  });
  if (error) throw Error("DELIVERY");
}
