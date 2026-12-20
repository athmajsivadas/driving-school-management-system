import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

test("release rejects missing core, rolls back conflicts and isolates reminders on rerun", async () => {
  const sql = execFileSync(
    process.execPath,
    ["scripts/release-db.mjs", "sql"],
    { encoding: "utf8" },
  );
  const last = readdirSync("supabase/migrations").sort().at(-1)!.replace(/\.sql$/, "");
  assert.ok(sql.includes("Verified FirstGear through " + last + "."));
  const db = new PGlite();
  try {
    await assert.rejects(db.exec(sql), /001-004 required/);
    await db.exec(
      "rollback;create role anon; create role authenticated; create role service_role; create schema auth;create function auth.uid() returns uuid language sql as $$select current_setting('request.jwt.claim.sub',true)::uuid$$",
    );
    for (const file of readdirSync("supabase/migrations").sort().slice(0, 4))
      await db.exec(readFileSync("supabase/migrations/" + file, "utf8"));
    await db.exec("create table test_attempts(id integer)");
    await assert.rejects(db.exec(sql), /already exists/);
    await db.exec("rollback");
    assert.equal(
      (
        await db.query<{ t: string | null }>(
          "select to_regclass('public.invoices') t",
        )
      ).rows[0].t,
      null,
    );
    await db.exec("alter table test_attempts rename to test_conflict");
    // Upgrade the existing fleet and dashboard release without resetting data.
    for (const file of readdirSync("supabase/migrations").sort().slice(4, 10))
      await db.exec(readFileSync("supabase/migrations/" + file, "utf8"));
    await db.exec(readFileSync("supabase/seed.sql", "utf8"));
    await db.exec(`update students set pickup_location='Gate';
      insert into bookings(enrollment_id,student_id,instructor_id,vehicle_id,starts_at,ends_at)
      select e.id,e.student_id,i.id,v.id,now()+interval '1 day',now()+interval '25 hours'
      from enrollments e cross join instructors i cross join vehicles v where v.vehicle_type='car' limit 1;
      insert into invoices(enrollment_id,items) select id,'[]'::jsonb from enrollments limit 1;`);
    await db.exec(sql);
    assert.deepEqual(
      (await db.query("select occupied_from=starts_at preserved from bookings"))
        .rows,
      [{ preserved: true }],
    );
    assert.deepEqual((await db.query("select is_extra from invoices")).rows, [
      { is_extra: false },
    ]);
    const id = crypto.randomUUID(),
      other = crypto.randomUUID();
    await db.exec(`insert into profiles values ('${id}','Test','staff'),('${other}','Other','staff');
 insert into notifications(recipient_id,event_key,due_at,message) values ('${id}','a',now(),'Current'),('${id}','b',now()+interval '1 day','Future'),('${other}','a',now(),'Private');`);
    await db.exec(sql);
    const verify = sql.slice(sql.lastIndexOf("do $check$"));
    await db.exec("begin; alter table firstgear_private.invites rename to missing_invites");
    await assert.rejects(db.exec(verify), /Missing release step/);
    await db.exec("rollback");
    await db.exec("set role anon");
    await assert.rejects(
      db.query("select firstgear_notices()"),
      /permission denied/,
    );
    await db.exec(
      `reset role;set role authenticated;select set_config('request.jwt.claim.sub','${id}',false)`,
    );
    assert.deepEqual(
      (
        await db.query(
          "select n->>'message' message from jsonb_array_elements(firstgear_notices()) n",
        )
      ).rows,
      [{ message: "Current" }],
    );
  } finally {
    await db.close();
  }
});
