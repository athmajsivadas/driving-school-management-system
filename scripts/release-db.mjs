import { readFileSync } from "node:fs";
import { Client } from "pg";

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

const verify = `
do $check$
declare t text; f text;
begin
 foreach t in array array['leave_requests','breakdowns','invoices','payments','vehicle_usage','vehicle_capacity','fleet_events','payroll','licences','documents','course_reviews','training_drafts','assessments','rto_tests','questions','test_attempts','test_answers'] loop
   if not exists(select 1 from pg_class where oid=to_regclass('public.'||t) and relrowsecurity) then
     raise exception 'Missing table or RLS on %',t;
   end if;
 end loop;
 foreach f in array array['school_action(uuid,text,jsonb,text)','school_exam(uuid,text,jsonb)','reserve_rto(uuid,uuid,uuid,timestamptz,timestamptz)'] loop
   if to_regprocedure('public.'||f) is null or has_function_privilege('anon',f,'execute') or has_function_privilege('authenticated',f,'execute') then
     raise exception 'Missing or exposed function %',f;
   end if;
 end loop;
 if has_function_privilege('anon','firstgear_notices()','execute') or
    not has_function_privilege('authenticated','firstgear_notices()','execute') then
   raise exception 'Invalid reminder permissions';
 end if;
 perform trial_course_id from bookings limit 0;
 perform hourly_rate_paise from instructors limit 0;
 perform ops from vehicles limit 0;
 perform booking_id from vehicle_usage limit 0;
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
      "\ncommit;\nselect 'FirstGear 010 verified' as result;\n",
  );
} else if (mode === "apply" || mode === "check") {
  if (
    !URL.canParse(process.env.DATABASE_URL) ||
    !URL.canParse(process.env.NEXT_PUBLIC_SUPABASE_URL)
  )
    throw Error("Configure DATABASE_URL and NEXT_PUBLIC_SUPABASE_URL.");
  const url = new URL(process.env.DATABASE_URL);
  const project = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split(
    ".",
  )[0];
  if (
    !(
      url.hostname === "db." + project + ".supabase.co" ||
      (url.hostname.endsWith(".pooler.supabase.com") &&
        url.username === "postgres." + project)
    ) ||
    url.searchParams.get("sslmode") !== "verify-full"
  )
    throw Error("Check the Supabase project and use sslmode=verify-full.");
  const db = new Client({
    connectionString: url.href,
    connectionTimeoutMillis: 10000,
  });
  try {
    await db.connect();
    await db.query("begin");
    await db.query(mode === "apply" ? sql : preflight + verify);
    await db.query("commit");
    console.log("Verified FirstGear through 010.");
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
