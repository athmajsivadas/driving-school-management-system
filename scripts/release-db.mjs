// Each release step pairs a SQL file with a database check so a repeat run skips installed steps.
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { postgresUrl } from "../src/lib/postgres.mjs";

const steps = [
  ["005_operations", "to_regclass('public.invoices')"],
  [
    "006_learning",
    "to_regprocedure('public.school_action(uuid,text,jsonb,text)')",
  ],
  ["007_quizzes", "to_regprocedure('public.school_exam(uuid,text,jsonb)')"],
  [
    "008_reservations",
    "to_regprocedure('public.reserve_rto(uuid,uuid,uuid,timestamptz,timestamptz)')",
  ],
  ["009_fleet", "to_regclass('public.vehicle_capacity')"],
  ["010_notices", "to_regprocedure('public.firstgear_notices()')"],
  ["011_extras", "to_regclass('public.course_invoice')"],
  ["012_pickups", "to_regprocedure('public.pickup_buffer(uuid,text)')"],
  [
    "20261219111739_admissions",
    "to_regclass('firstgear_private.document_files')",
  ],
  ["20261219115028_rush", "to_regclass('public.lesson_waitlist')"],
  ["20261219130001_watch_limit", "to_regclass('public.waitlist_expiry')"],
  ["20261219130002_compliance", "to_regprocedure('public.vehicle_eligible(jsonb,timestamptz)')"],
  ["20261219130003_delivery", "to_regclass('public.notifications_pending_due')"],
  ["20261219130004_integrity", "to_regclass('public.booking_student_interval')"],
  ["20261219130005_limits", "to_regclass('firstgear_private.api_limits')"],
  ["20261219130006_replay", "to_regclass('public.request_log_age')"],
  ["20261219200001_category", "to_regprocedure('public.vehicle_eligible(text,jsonb,timestamptz)')"],
  ["20261219200002_ll_reconcile", "nullif(strpos(pg_get_functiondef('firstgear_private.school_action(uuid,text,jsonb,text)'::regprocedure),'::date on conflict(recipient_id,event_key) do nothing'),0)"],
  ["20261219200004_expiry", "nullif(strpos(pg_get_functiondef('firstgear_private.school_action(uuid,text,jsonb,text)'::regprocedure),'::date>least(l.expires_on'),0)"],
  ["20261219200005_renewal", "to_regclass('public.current_licence')"],
  ["20261219200006_supersede", "to_regprocedure('firstgear_private.clear_vehicle_notice()')"],
  ["20261219200008_interruptions", "to_regclass('firstgear_private.interruptions')"],
  ["20261219200009_pickup", "(select 1 from information_schema.columns where table_name='students' and column_name='pickup_minutes')"],
  ["20261219200010_classes", "to_regclass('firstgear_private.rooms')"],
  ["20261219200011_papers", "to_regclass('firstgear_private.papers')"],
  ["20261219200012_movements", "(select 1 from information_schema.columns where table_name='vehicle_usage' and column_name='purpose')"],
  ["20261219200013_identity", "to_regclass('firstgear_private.business')"],
  ["20261219200014_series", "to_regclass('firstgear_private.series')"],
  ["20261219200015_corrections", "to_regclass('firstgear_private.corrections')"],
  ["20261219200016_dues", "to_regclass('firstgear_private.dues')"],
  ["20261219200017_shares", "to_regclass('firstgear_private.shares')"],
  ["20261220000001_invites", "to_regclass('firstgear_private.invites')"],
];

const preflight = `
set local lock_timeout = '8s';
set local statement_timeout = '60s';
set local search_path = public, pg_catalog;
select pg_advisory_xact_lock(hashtext('firstgear.release'));
do $check$
begin
 if to_regprocedure('public.firstgear_dashboard()') is null or
    to_regprocedure('public.firstgear_schedule(text,jsonb,text)') is null or
    to_regclass('public.lesson_credits') is null then
   raise exception 'FirstGear migrations 001-004 required';
 end if;
end $check$;`;

const verified = "Verified FirstGear through " + steps.at(-1)[0] + ".";
const verify = `
do $check$
declare t text; f text;
begin
 foreach t in array array['extra_lesson_price','lesson_waitlist','leave_requests','breakdowns','invoices','payments','vehicle_usage','vehicle_capacity','fleet_events','payroll','licences','documents','course_reviews','training_drafts','assessments','rto_tests','questions','test_attempts','test_answers'] loop
   if not exists(select 1 from pg_class where oid=to_regclass('public.'||t) and relrowsecurity) then
     raise exception 'Missing table or RLS on %',t;
   end if;
 end loop;
 foreach f in array array['pickup_buffer(uuid,text)','school_action(uuid,text,jsonb,text)','school_exam(uuid,text,jsonb)','reserve_rto(uuid,uuid,uuid,timestamptz,timestamptz)'] loop
   if to_regprocedure('public.'||f) is null or has_function_privilege('anon',f,'execute') or has_function_privilege('authenticated',f,'execute') then
     raise exception 'Missing or exposed function %',f;
   end if;
 end loop;
 if has_function_privilege('anon','firstgear_notices()','execute') or
    not has_function_privilege('authenticated','firstgear_notices()','execute') then
   raise exception 'Invalid reminder permissions';
 end if;
 if not exists(select 1 from pg_trigger where tgrelid='public.bookings'::regclass and tgname='pickup_start' and tgenabled in ('O','A')) then
   raise exception 'Missing pickup trigger';
 end if;
 if not exists(select from pg_class where oid=to_regclass('firstgear_private.signature_requests') and relrowsecurity)
    or not exists(select from pg_class where oid=to_regclass('firstgear_private.document_files') and relrowsecurity)
    or has_schema_privilege('anon','firstgear_private','usage') or has_schema_privilege('authenticated','firstgear_private','usage') then
    raise exception 'Private file permissions invalid';
 end if;
 perform date_of_birth,guardian_name,guardian_relationship,guardian_phone from students limit 0;
 if not exists(select from pg_trigger where tgrelid='public.leaves'::regclass and tgname='cover_leave' and tgenabled in ('O','A')) then
   raise exception 'Missing instructor cover trigger';
 end if;
 perform instructor_preference,occupied_from from bookings limit 0;
 perform is_extra from invoices limit 0;
 perform extra_invoice_id from lesson_credits limit 0;
 perform trial_course_id from bookings limit 0;
 perform hourly_rate_paise from instructors limit 0;
 perform ops from vehicles limit 0;
 perform recorded_at from request_log limit 0;
 perform claim_id,retry_at,attempts,failed_at from notifications limit 0;
 if not exists(select from pg_class where oid=to_regclass('firstgear_private.api_limits') and relrowsecurity)
    or to_regprocedure('public.vehicle_eligible(jsonb,timestamptz)') is null
    or to_regprocedure('firstgear_private.compact_replays()') is null
    or to_regclass('public.waitlist_expiry') is null
    or to_regclass('public.booking_student_interval') is null then
   raise exception 'Review migrations incomplete';
 end if;
 perform booking_id from vehicle_usage limit 0;
 ${steps.map(([name, marker]) =>
    `if ${marker} is null then raise exception 'Missing release step ${name}'; end if;`
  ).join("\n ")}
end $check$;`;

const changes = steps
  .map(([name, marker]) => {
    const ddl = readFileSync(
      new URL("../supabase/migrations/" + name + ".sql", import.meta.url),
      "utf8",
    );
    return `do $migration$ begin
    if ${marker} is null then
      execute $ddl$${ddl}$ddl$;
    end if;
  end $migration$;`;
  })
  .join("\n");

const sql = [preflight, changes, verify, "notify pgrst, 'reload schema';"].join(
  "\n",
);
const mode = process.argv[2];
if (mode === "sql") {
  process.stdout.write(
    "begin;\n" +
      sql +
      `\ncommit;\nselect '${verified}' as result;\n`,
  );
} else if (mode === "apply" || mode === "check") {
  const db = new Client({
    connectionString: postgresUrl(
      process.env.DATABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      true,
    ),
    connectionTimeoutMillis: 10000,
  });
  try {
    await db.connect();
    await db.query("begin");
    await db.query(mode === "apply" ? sql : preflight + verify);
    await db.query("commit");
    console.log(verified);
  } catch (error) {
    await db.query("rollback").catch(() => {});
    console.error(
      "Release check failed",
      error.code ?? "connection unavailable",
    );
    process.exitCode = 1;
  } finally {
    await db.end();
  }
} else throw Error("Choose sql, check or apply.");
