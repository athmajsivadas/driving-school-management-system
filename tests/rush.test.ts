import test from "node:test";
import { schedule } from "../src/features/bookings/service";
import assert from "node:assert/strict";
import { fixture, demoId, type Query } from "../src/lib/db";
import { execute, extraOffers } from "../src/features/finance/database";

test("learner rush preferences, opening alerts, pickup, cover and extra rates", async () => {
  const db = await fixture();
  const actor = crypto.randomUUID();
  const run = <T>(fn: (q: Query) => Promise<T>) =>
    db.transaction((tx) => fn((s, p) => tx.query(s, p)));
  const write = (
    action: "leaves" | "extraPrice",
    input: unknown,
    role = "admin",
  ) =>
    run((q) =>
      execute(
        q,
        { id: demoId, role },
        action,
        null,
        input as never,
        crypto.randomUUID(),
      ),
    );
  const call = async (path: string, payload = {}, key:string=crypto.randomUUID()) =>
    (
      await db.query<{ v: any }>("select firstgear_schedule($1,$2,$3) v", [
        path,
        JSON.stringify(payload),
        key,
      ])
    ).rows[0].v;
  try {
    await db.query("insert into profiles values($1,'Rush test','learner')", [
      actor,
    ]);
    await db.query(
      "update students set profile_id=$1,pickup_location='Gate' where phone='0000000001'",
      [actor],
    );
    await db.exec(
      "update instructors set ops=ops||jsonb_build_object('womanInstructor',id in (select id from instructors where 'car'=any(qualifications) order by name limit 2))",
    );
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      actor,
    ]);
    const { enrollments } = await call("schedule");
    assert.equal(enrollments.length, 1);
    const enrollmentId = enrollments[0].id;
    assert.equal(enrollments[0].credits, 20);
    const date = new Date(Date.now() + 259200000).toISOString().slice(0, 10);
    const time = Date.parse(date + "T07:00:00+05:30");
    const { slots } = await call("availability", { date, enrollmentId });
    const at = (woman: boolean, h = 0) =>
      slots.find(
        (s: any) =>
          s.womanInstructor === woman &&
          Date.parse(s.startsAt) === time + h * 3600000,
      );
    const body = { ...at(true), enrollmentId, preference: "woman" };
    assert.ok(body.startsAt);
    await assert.rejects(
      run((q) => schedule(q, demoId, "waitlist", body, crypto.randomUUID())),
      (err: any) => err.status === 403,
    );
    await assert.rejects(
      call("bookings", { ...body, ...at(false) }),
      /SLOT_CONFLICT/,
    );
    await assert.rejects(
      call("waitlist", { ...body, enrollmentId: crypto.randomUUID() }),
      /FORBIDDEN/,
    );
    const watchKey=crypto.randomUUID();
    assert.equal((await call("waitlist", body,watchKey)).watching, true);
    assert.equal((await call("waitlist", body,watchKey)).watching, true);
    assert.equal((await call("schedule")).enrollments[0].credits,20);
    assert.equal((await call("schedule")).watches.length, 1);
    assert.match(
      JSON.stringify((await db.query("select firstgear_notices()")).rows),
      /Opening/,
    );
    for(let i=1;i<=9;i++)
      await call("waitlist",{...body,startsAt:new Date(time+i*900000).toISOString()});
    assert.equal((await call("waitlist",{...body,preference:"any"})).watching,true);
    await assert.rejects(call("waitlist",{...body,startsAt:new Date(time+10*900000).toISOString()}),/INVALID/);
    for(let i=1;i<=9;i++)
      await call("waitlist",{...body,startsAt:new Date(time+i*900000).toISOString(),remove:true});
    const first = await call("bookings", body);
    assert.equal(first.availableCredits, 19);
    assert.deepEqual((await call("schedule")).watches, []);
    const moved = await call(
      "bookings/" + first.bookingId + "/move",
      at(true, 1),
    );
    assert.equal(moved.availableCredits, 19);
    const lesson = async () => (await call("schedule")).lessons[0];
    assert.equal((await lesson()).instructor_preference, "woman");
    const sick = async () =>
      write("leaves", {
        instructorId: (await lesson()).instructor_id,
        startsAt: new Date(time + 3000000).toISOString(),
        endsAt: new Date(time + 7200000).toISOString(),
        kind: "sick",
      });
    await sick();
    assert.notEqual((await lesson()).instructor_id, at(true, 1).instructorId);
    assert.equal(
      (
        await db.query(
          "select 1 from notifications n join bookings b on n.event_key='lesson:'||b.id where b.occupied_from<b.starts_at and n.due_at=b.starts_at-interval '24 hours'",
        )
      ).rows.length,
      1,
    );
    await sick();
    assert.equal(await lesson(), undefined);
    assert.equal((await call("schedule")).enrollments[0].credits, 20);
    assert.equal(
      (
        await db.query(
          "select 1 from notifications where event_key like 'lesson:%'",
        )
      ).rows.length,
      0,
    );
    const price = { pricePaise: 45000, taxBps: 0 };
    await assert.rejects(write("extraPrice", price, "staff"), /FORBIDDEN/);
    await write("extraPrice", price);
    await db.query("delete from lesson_credits where enrollment_id=$1", [
      enrollmentId,
    ]);
    assert.equal(
      (await run(extraOffers)).find((o) => o.id === enrollmentId)?.amountPaise,
      45000,
    );
  } finally {
    await db.close();
  }
});
