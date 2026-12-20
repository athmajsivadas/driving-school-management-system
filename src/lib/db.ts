import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { poolOptions } from "./postgres.mjs";
import { PGlite } from "@electric-sql/pglite";
export const demo =
  process.env.NODE_ENV === "development" && process.env.FIRSTGEAR_DEMO === "1";
export const demoId = "00000000-0000-4000-8000-000000000001";
// Load feature tables in dependency order so the local fixture matches the application's queries.
const demoMigrations = [
  "005_operations",
  "006_learning",
  "007_quizzes",
  "008_reservations",
  "009_fleet",
  "010_notices",
  "011_extras",
  "012_pickups",
  "20261219111739_admissions",
  "20261219115028_rush",
  "20261219130001_watch_limit",
  "20261219130002_compliance",
  "20261219130003_delivery",
  "20261219130004_integrity",
  "20261219130005_limits",
  "20261219130006_replay",
  "20261219200001_category",
  "20261219200002_ll_reconcile",
  "20261219200004_expiry",
  "20261219200005_renewal",
  "20261219200006_supersede",
  "20261219200008_interruptions",
  "20261219200009_pickup",
  "20261219200010_classes",
  "20261219200011_papers",
  "20261219200012_movements",
  "20261219200013_identity",
  "20261219200014_series",
  "20261219200015_corrections",
  "20261219200016_dues",
  "20261219200017_shares",
  "20261220000001_invites",
];

// Tests and demo mode build a temporary school in memory using PGlite and fictional records.
export async function fixture() {
  const db = new PGlite();
  for (const path of ["migrations/001_core", "migrations/002_schedule", "seed"])
    await db.exec(readFileSync("supabase/" + path + ".sql", "utf8"));
  await db.exec(
    "create role service_role; create role anon; create role authenticated; create schema auth; create function auth.uid() returns uuid language sql as $$ select current_setting('request.jwt.claim.sub',true)::uuid $$;",
  );
  await db.exec(readFileSync("supabase/migrations/003_https.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/004_dashboard.sql", "utf8"));
  for (const file of demoMigrations)
    await db.exec(readFileSync("supabase/migrations/" + file + ".sql", "utf8"));
  await db.exec(
    "update instructors set hourly_rate_paise=30000,ops=jsonb_build_object('womanInstructor',name in ('Priya Nair','Neha Rao','Asha Demo','Tara Demo')); update vehicles set ops=jsonb_build_object('dualControl',vehicle_type='car','insurance','Demo policy','insuranceExpiresOn','2099-12-31','documentExpiresOn','2099-12-31','serviceDueOn','2099-12-31','odometer',0,'serviceDueKm',10000)",
  );
  return db;
}
const state = globalThis as typeof globalThis & {
  fgPool?: Pool;
  demoFixtures?: Map<string, Promise<PGlite>>;
};
export type Query = (
  text: string,
  args?: unknown[],
) => Promise<{ rows: Record<string, any>[] }>;
// Callers receive a query function tied to one transaction. A failure rolls back all its writes together.
export async function transaction<T>(run: (q: Query) => Promise<T>) {
  if (demo) {
    // Next dev retains globals across edits. Never reuse a pre-migration fixture.
    const fixtures = (state.demoFixtures ??= new Map<string, Promise<PGlite>>());
    const version = demoMigrations.join(",");
    const current = fixtures.get(version) ?? fixture();
    fixtures.set(version, current);
    return (await current).transaction((tx) => run((s, p) => tx.query(s, p)));
  }
  if (!process.env.DATABASE_URL) throw Error("Missing database configuration");
  const client = await (state.fgPool ??= new Pool({
    ...poolOptions(
      process.env.DATABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.FIRSTGEAR_PUBLIC_CA,
    ),
    max: 4,
    connectionTimeoutMillis: 8000,
    idleTimeoutMillis: 15000,
  }).on("error", () => console.error("Idle database connection lost"))).connect();
  return runTransaction(client,run);
}

// Use one database connection from BEGIN through COMMIT so related writes succeed or fail together.
export async function runTransaction<T>(
  client: Pick<import("pg").PoolClient,"query"|"release">,
  run: (q:Query)=>Promise<T>,
) {
  let discard:Error|undefined;
  try {
    await client.query("BEGIN");
    await client.query("set local statement_timeout = '20s'");
    // A configured course tax applies to this transaction only. A pooled connection may later serve another request.
    const tax = process.env.FIRSTGEAR_COURSE_TAX_BPS;
    if (tax) {
      if (!/^\d+$/.test(tax) || Number(tax) > 10000)
        throw Error("Invalid course tax configuration");
      await client.query("select set_config('school.course_tax_bps',$1,true)", [
        tax,
      ]);
    }
    const result = await run((s, p) => client.query(s, p));
    await client.query("COMMIT");
    return result;
  } catch (e) {
    try { await client.query("ROLLBACK"); }
    catch { discard = new Error("Rollback failed"); }
    throw e;
  } finally {
    // Discard the connection if rollback failed so the next request cannot inherit a broken transaction.
    client.release(discard);
  }
}
