import { randomUUID } from "node:crypto";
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

export async function inviteLearner(
  run: typeof transaction,
  actor: string,
  enrollment: string,
  send: Send,
  retry = false,
): Promise<InviteResult> {
  const plan = await run(async (q) => {
    const s = await enrolledContact(q, actor, enrollment);
    if (s.profile_id && !retry) return "linked" as const;
    const { rows } = await q(
      "select id,email_confirmed_at,coalesce(encrypted_password,'')<>'' as has_password from auth.users where lower(email)=$1 and deleted_at is null",
      [s.email],
    );
    if (s.profile_id) {
      if (rows.length !== 1 || rows[0].id !== s.profile_id)
        return "conflict" as const;
      if (rows[0].email_confirmed_at && rows[0].has_password) return "linked" as const;
      return { email: s.email as string, nonce: null };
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
      return "conflict" as const;
    return { email: s.email as string, nonce: randomUUID() };
  });
  if (typeof plan === "string") return plan;
  // External mail must never hold the booking transaction open.
  await send(plan.email, plan.nonce);
  if (!plan.nonce) return "sent";
  return run(async (q) => {
    const s = await enrolledContact(q, actor, enrollment);
    if (s.profile_id) return "linked" as const;
    if (s.email !== plan.email) return "conflict" as const;
    // A fresh unpredictable challenge binds this call to the newly created Auth
    // identity. Never adopt a pre-existing account just because its email matches.
    const { rows } = await q(
      `select id from auth.users where lower(email)=$1 and deleted_at is null
      and raw_user_meta_data->>'firstgear_signup'=$2`,
      [plan.email, plan.nonce],
    );
    if (rows.length !== 1) return "conflict" as const;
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
}

export async function sendSetup(email: string, nonce: string | null) {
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
  const url =
    process.env.FIRSTGEAR_APP_URL ||
    (process.env.VERCEL_ENV === "production"
      ? "https://firstgear-lovat.vercel.app"
      : "");
  if (!url.startsWith("https://")) throw Error("SETUP_URL");
  const { error } = await client.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: new URL("/set-password", url).href,
      shouldCreateUser: !!nonce,
      ...(nonce ? { data: { firstgear_signup: nonce } } : {}),
    },
  });
  if (error) throw Error("DELIVERY");
}
