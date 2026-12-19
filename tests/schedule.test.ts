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

test("both planners exclude expired, incomplete and due vehicles and recheck on booking", async () => {
  const db = await fixture();
  try {
    await db.query(
      "update students set profile_id=$1 where id=(select student_id from enrollments limit 1)",
      [demoId],
    );
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      demoId,
    ]);
    const run = (path: string, input: unknown) =>
      db.transaction((tx) =>
        schedule(
          (s, p) => tx.query(s, p),
          demoId,
          path,
          input,
          crypto.randomUUID(),
        ),
      );
    const { enrollments } = await run("schedule", {});
    const date = new Date(Date.now() + 172800000).toISOString().slice(0, 10);
    const input = { date, enrollmentId: enrollments[0].id };
    const options = async () => (await run("availability", input)).slots;
    const rpc = async () =>
      (
        await db.query<{ n: number }>(
          "select jsonb_array_length(firstgear_schedule('availability',$1)->'slots') n",
          [JSON.stringify(input)],
        )
      ).rows[0].n;
    await db.query(
      "update vehicles set ops=ops||jsonb_build_object('insuranceExpiresOn',$1::text)",
      [date],
    );
    const slots = await options();
    assert.ok(slots.length);
    assert.equal(await rpc(), slots.length);
    const body = JSON.parse(JSON.stringify({ ...input, ...slots[0] }));
    await db.exec("create temp table good as select id,ops from vehicles");
    for (const bad of [
      { dualControl: false },
      { insuranceExpiresOn: "2020-01-01" },
      { documentExpiresOn: "2020-01-01" },
      { serviceDueOn: "2020-01-01" },
      { odometer: 10000 },
      { insurance: "" },
      { serviceDueOn: "2099-02-31" },
      { odometer: null },
    ]) {
      await db.query(
        "update vehicles v set ops=g.ops||$1::jsonb from good g where v.id=g.id",
        [JSON.stringify(bad)],
      );
      assert.equal((await options()).length, 0);
      assert.equal(await rpc(), 0);
    }
    const attempts = await Promise.allSettled([
      run("bookings", body),
      db.query("select firstgear_schedule('bookings',$1,'stale')", [
        JSON.stringify(body),
      ]),
    ]);
    assert.ok(attempts.every((r) => r.status === "rejected"));
    assert.equal((await db.query("select * from bookings")).rows.length, 0);
  } finally {
    await db.close();
  }
});

import { bookingIntent } from "../src/features/bookings/retry";
test("lost response retries keep their key until success or a changed intent", () => {
  const intent = bookingIntent();
  const first = intent.start("bookings", { slot: 1 });
  assert.equal(intent.start("bookings", { slot: 1 }), first);
  const other = intent.start("bookings", { slot: 2 });
  assert.notEqual(other, first);
  intent.finish(first);
  assert.equal(intent.start("bookings", { slot: 2 }), other);
  intent.finish(other);
  assert.notEqual(intent.start("bookings", { slot: 2 }), other);
});

for (const engine of ["sql", "typescript"])
  test(
    engine + " booking, retry, move, reminder and credit contract",
    async (t) => {
      const db = await fixture();
      try {
        await db.query(
          "update students set profile_id=$1 where id=(select student_id from enrollments limit 1)",
          [demoId],
        );
        await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
          demoId,
        ]);
        const run = async (
          path: string,
          input: unknown,
          key: string = crypto.randomUUID(),
        ): Promise<any> =>
          engine === "sql"
            ? (
                await db.query<{ result: unknown }>(
                  "select firstgear_schedule($1,$2,$3) result",
                  [path, JSON.stringify(input), key],
                )
              ).rows[0].result
            : db.transaction((tx) =>
                schedule((s, p) => tx.query(s, p), demoId, path, input, key),
              );
        const enrollmentId = (
          await db.query<{ id: string }>(
            "select e.id from enrollments e join students s on e.student_id=s.id where s.profile_id=$1",
            [demoId],
          )
        ).rows[0].id;
        const date = new Date(Date.now() + 172800000)
          .toISOString()
          .slice(0, 10);
        const credits = (
          await db.query<{ n: number }>(
            "select count(*)::int n from lesson_credits where enrollment_id=$1",
            [enrollmentId],
          )
        ).rows[0].n;
        const { slots } = await run("availability", { date, enrollmentId });
        const req = JSON.parse(JSON.stringify({ ...slots[0], enrollmentId }));
        const key = crypto.randomUUID();
        const { bookingId } = await run("bookings", req, key);
        assert.equal((await run("bookings", req, key)).bookingId, bookingId);
        const checkReservation = async (id?:string) => {
          const reserved = await db.query("select booking_id from lesson_credits where state='reserved' and enrollment_id=$1",[enrollmentId]);
          assert.deepEqual(reserved.rows, id ? [{booking_id:id}] : []);
          const notices = await db.query("select event_key from notifications where recipient_id=$1 and event_key like 'lesson:%'",[demoId]);
          assert.deepEqual(notices.rows, id ? [{event_key:"lesson:"+id}] : []);
        };
        await checkReservation(bookingId);
        await assert.rejects(run("bookings", {...req,startsAt:slots.at(-1).startsAt}, key),
          (e:any)=>e.code==="KEY_REUSED" || e.message==="KEY_REUSED");
        const path = "bookings/" + bookingId;
        await assert.rejects(
          run(path + "/move", { ...req, startsAt: new Date(0).toISOString() }),
        );
        await checkReservation(bookingId);
        const moveKey=crypto.randomUUID();
        const moveBody=JSON.parse(JSON.stringify({ ...slots.at(-1), enrollmentId }));
        const moved = await run(
          path + "/move",
          moveBody, moveKey,
        );
        const movedId = moved.bookingId ?? bookingId;
        // Compare the JSON contract. pg returns Date objects on first execution.
        assert.deepEqual(await run(path+"/move",moveBody,moveKey), JSON.parse(JSON.stringify(moved)));
        await checkReservation(movedId);
        const cancel = "bookings/" + movedId + "/cancel";
        const result =
          engine === "sql"
            ? await db.transaction(async (tx) => {
                await tx.query(
                  "update bookings set starts_at=now()+interval '180 minutes',ends_at=now()+interval '210 minutes' where id=$1",
                  [movedId],
                );
                return (
                  await tx.query<{ v: any }>(
                    "select firstgear_schedule($1,'{}',$2) v",
                    [cancel, crypto.randomUUID()],
                  )
                ).rows[0].v;
              })
            : await (async () => {
                const time = (
                  await db.query<{ a: Date }>(
                    "select starts_at a from bookings where id=$1",
                    [movedId],
                  )
                ).rows[0].a;
                t.mock.method(Date, "now", () => +new Date(time) - 10800000);
                return run(cancel, {});
              })();
        assert.equal(result.creditConsumed, false);
        assert.equal(result.availableCredits, credits);
        await checkReservation();
      } finally {
        await db.close();
      }
    },
  );
