import test from "node:test";
import assert from "node:assert/strict";
import { fixture, demoId } from "../src/lib/db";
import { schedule, late } from "../src/features/bookings/service";
test("three hour boundary", () => {
  assert.equal(late(10800000, 0), false);
  assert.equal(late(10799999, 0), true);
});
test("shared resource, retry, rollback, ownership and credit release", async () => {
  const db = await fixture();
  try {
    const run = (path: string, input: unknown, key?: string, actor = demoId) =>
      db.transaction((tx) =>
        schedule((s, p) => tx.query(s, p), actor, path, input, key),
      );
    const { enrollments } = await run("schedule", {});
    const [a, b] = enrollments;
    const date = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    const { slots } = await run("availability", { date, enrollmentId: a.id });
    assert.ok(slots.length);
    const req = JSON.parse(JSON.stringify({ ...slots[0], enrollmentId: a.id }));
    const race = await Promise.allSettled([
      run("bookings", req, "one"),
      run("bookings", { ...req, enrollmentId: b.id }, "two"),
    ]);
    assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
    const { bookingId } = await run("bookings", req, "one");
    await assert.rejects(
      run(
        "bookings/" + bookingId + "/move",
        { ...req, startsAt: new Date(0).toISOString() },
        "bad",
      ),
      /unavailable/,
    );
    assert.equal((await run("schedule", {})).lessons.length, 1);
    const other = crypto.randomUUID();
    await db.query("insert into profiles values($1,'Other','learner')", [
      other,
    ]);
    await assert.rejects(
      run("bookings/" + bookingId + "/cancel", {}, "blocked", other),
      /cannot manage/,
    );
    const result = await run("bookings/" + bookingId + "/cancel", {}, "cancel");
    assert.equal(result.availableCredits, 20);
  } finally {
    await db.close();
  }
});
