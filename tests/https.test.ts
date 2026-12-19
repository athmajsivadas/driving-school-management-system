import { fixture, demoId } from "../src/lib/db";
import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
test("HTTPS SQL function with simulated Supabase identity", async () => {
  const db = await fixture();
  try {
    await db.exec(
      `create role anon;create role authenticated;create schema auth;create function auth.uid() returns uuid language sql as $$select '${demoId}'::uuid$$;`,
    );
    await db.exec(readFileSync("supabase/migrations/003_https.sql", "utf8"));
    const call = async (path: string, payload = {}, key = "key") =>
      (
        await db.query<{ v: any }>("select firstgear_schedule($1,$2,$3) v", [
          path,
          JSON.stringify(payload),
          key,
        ])
      ).rows[0].v;
    await db.exec("set role anon");
    await assert.rejects(call("schedule"), /permission denied/);
    await db.exec("set role authenticated");
    const { enrollments } = await call("schedule");
    const enrollmentId = enrollments[0].id;
    const { slots } = await call("availability", {
      enrollmentId,
      date: new Date(Date.now() + 172800000).toISOString().slice(0, 10),
    });
    const body = { enrollmentId, ...slots[0] };
    const first = await call("bookings", body);
    assert.equal(first.availableCredits, 19);
    assert.deepEqual(await call("bookings", body), first);
    await assert.rejects(
      call("bookings", { ...body, enrollmentId: enrollments[1].id }, "other"),
      /SLOT_CONFLICT/,
    );
    const moved = await call(
      "bookings/" + first.bookingId + "/move",
      slots.at(-1),
      "move",
    );
    assert.equal(moved.availableCredits, 19);
    assert.equal(
      (await call("bookings/" + moved.bookingId + "/cancel", {}, "cancel"))
        .availableCredits,
      20,
    );
  } finally {
    await db.close();
  }
});
