import {dispatchUrgent} from "../src/features/bookings/reminders";
import test from "node:test";
import assert from "node:assert/strict";
import { fixture, demoId, type Query } from "../src/lib/db";
import { schedule } from "../src/features/bookings/service";
import { execute } from "../src/features/finance/database";
import { overview } from "../src/features/finance/overview";

test("trial, attendance, RTO collision, breakdown protection and first pass", async () => {
  const db = await fixture();
  const run = <T>(fn: (q: Query) => Promise<T>) =>
    db.transaction((tx) => fn((s, p) => tx.query(s, p)));
  const book = (path: string, input: object, key: string = crypto.randomUUID()) =>
    run((q) => schedule(q, demoId, path, input, key));
  const action = async (op: string, body: object) =>
    (
      await db.query<{ v: any }>("select school_action($1,$2,$3,$4) v", [
        demoId,
        op,
        JSON.stringify(body),
        crypto.randomUUID(),
      ])
    ).rows[0].v;
  const day = (n: number) =>
    new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const actor = { id: demoId, role: "admin" };
  try {
    const courseId = (await action("directory", {})).courses.find(
      (c: { name: string }) => c.name === "Car + Licence",
    ).id;
    const { studentId, enquiryId } = await action("enquiry", {
      contact: {
        name: "Demo learner",
        phone: "0000000000",
        dateOfBirth: "2000-01-01",
        hasLL: false,
        hasDL: false,
      },
      courseId,
      trial: true,
      vehicle: "car",
      source: "Phone",
      status: "New",
    });
    const trial = { kind: "trial", courseId, studentId };
    const date = day(2);
    await db.exec("update vehicles set status='maintenance' where vehicle_type='car'");
    const searchTrial = () => book("availability", { ...trial, date });
    assert.equal((await searchTrial()).reason, "no_vehicle");
    await db.exec("update vehicles set status='available',ops=ops||jsonb_build_object('savedInsurance',ops->>'insurance','insurance','') where vehicle_type='car'");
    const blocked = await searchTrial();
    assert.equal(blocked.reason, "vehicle_checks");
    assert.equal(blocked.slots.length, 0);
    await db.exec("update vehicles set ops=(ops-'savedInsurance')||jsonb_build_object('insurance',ops->>'savedInsurance') where vehicle_type='car'");
    const options = await searchTrial();
    assert.ok(options.slots.length > 0);
    const slot = JSON.parse(JSON.stringify(options.slots[0]));
    const trialKey = crypto.randomUUID();
    const original = await book("bookings", { ...trial, ...slot }, trialKey);
    assert.equal((await book("bookings", { ...trial, ...slot },trialKey)).bookingId,original.bookingId);
    assert.equal((await db.query("select id from lesson_credits where booking_id=$1",[original.bookingId])).rows.length,0);
    const cancelled = await book("bookings/" + original.bookingId + "/cancel", {
      kind: "trial",
    });
    assert.equal(cancelled.creditConsumed, false);
    const { bookingId } = await book("bookings", { ...trial, ...slot });
    await assert.rejects(
      book("bookings", { ...trial, ...slot }),
      /already booked/,
    );
    await assert.rejects(
      book("bookings/" + bookingId + "/complete", { present: false }),
      /finished/,
    );
    await db.query(
      "update bookings set starts_at=now()-interval '2 hours',ends_at=now()-interval '1 hour' where id=$1",
      [bookingId],
    );
    const teacher = crypto.randomUUID(),
      unrelated = crypto.randomUUID();
    await db.query(
      "insert into profiles values ($1,'Teacher','instructor'),($2,'Other teacher','instructor')",
      [teacher, unrelated],
    );
    await db.query("update instructors set profile_id=$1 where id=$2", [
      teacher,
      slot.instructorId,
    ]);
    const absent = (actor: string) =>
      run((q) =>
        schedule(
          q,
          actor,
          "bookings/" + bookingId + "/complete",
          { present: false },
          "attendance",
        ),
      );
    await assert.rejects(absent(unrelated), /cannot manage/);
    await absent(teacher);
    assert.equal((await db.query("select * from payroll")).rows.length, 0);
    const { enrollmentId, availableCredits } = await action("enroll", {
      courseId,
      enquiryId,
    });
    assert.equal(availableCredits, 20);
    const lesson = await book("bookings", { ...slot, enrollmentId });
    await db.query(
      "update bookings set starts_at=now()-interval '1 hour',ends_at=now()-interval '15 minutes' where id=$1",
      [lesson.bookingId],
    );
    await book("bookings/" + lesson.bookingId + "/complete", {
      actualMinutes: 42,
      assessments: [
        { skill: "Reverse parking", rating: 4, notes: "Good control" },
      ],
    });
    const alternate = (
      await book("availability", { date: day(4), enrollmentId })
    ).slots.find(
      (s: { instructorId: string }) => s.instructorId !== slot.instructorId,
    );
    assert.ok(alternate);
    await db.query("update instructors set profile_id=$1 where id=$2", [
      unrelated,
      alternate.instructorId,
    ]);
    const next = await book("bookings", {
      ...JSON.parse(JSON.stringify(alternate)),
      enrollmentId,
    });
    const substitute = await run((q) =>
      overview(q, { role: "instructor", id: unrelated }),
    );
    assert.equal(substitute.role, "instructor");
    assert.equal(substitute.lessons.length, 1);
    assert.equal(substitute.lessons[0].id, next.bookingId);
    assert.match(substitute.lessons[0].feedback, /Good control/);
    await book("bookings/" + next.bookingId + "/cancel", {});
    const { licenceId } = await action("licence", {
      studentId,
      stage: "Issued",
      issuedOn: day(-35),
      expiresOn: date,
    });
    const { vehicleId, startsAt, endsAt } = slot;
    await assert.rejects(action("rto", {
      licenceId, vehicleId,
      startsAt: new Date(Date.parse(startsAt)+86400000).toISOString(),
      endsAt: new Date(Date.parse(endsAt)+86400000).toISOString(),
    }), /INVALID/);
    // The race below must still permit the exact recorded expiry date.
    const race = await Promise.allSettled([
      action("rto", { licenceId, vehicleId, startsAt, endsAt }),
      book("bookings", { ...slot, enrollmentId }),
    ]);
    assert.equal(race.filter((x) => x.status === "fulfilled").length, 1);
    if (race[0].status === "rejected") {
      assert.match(race[0].reason.message, /VEHICLE_UNAVAILABLE/);
      const winner = (race[1] as PromiseFulfilledResult<any>).value;
      await book("bookings/" + winner.bookingId + "/cancel", {});
    }
    const appointment =
      race[0].status === "fulfilled"
        ? race[0].value
        : await action("rto", { licenceId, vehicleId, startsAt, endsAt });
    await assert.rejects(
      book("bookings", { ...slot, enrollmentId }),
      /unavailable/,
    );
    const before = await run((q) => overview(q, actor));
    assert.equal(before.role, "admin");
    assert.ok(before.reservations.some((r) => r.vehicleId === vehicleId));
    assert.ok(!before.lessons.some((l) => l.id === appointment.bookingId));
    const recipient=crypto.randomUUID();
    await db.query("insert into profiles values($1,'QA learner','learner')",[recipient]);
    await db.query("update students set profile_id=$1 where id=$2",[recipient,studentId]);
    const pickup = await book("bookings",{...slot,enrollmentId,startsAt:new Date(Date.parse(slot.startsAt)+86400000).toISOString()});
    await db.query("update bookings set occupied_from=now()-interval '2 minutes' where id=$1",[pickup.bookingId]);
    const staffId=crypto.randomUUID();
    await db.query("insert into profiles values($1,'Reception','staff')",[staffId]);
    const balances=async()=> (await db.query(
      "select id,state,booking_id from lesson_credits where enrollment_id=$1 order by id",[enrollmentId])).rows;
    const beforeCredits=await balances();
    const r = (await run((q) =>
      execute(
        q,
        actor,
        "breakdowns",
        vehicleId,
        { details: "Flat tyre" },
        "incident",
      ),
    )) as { unresolvedCount: number };
    assert.equal(r.unresolvedCount, 1);
    assert.deepEqual(await balances(),beforeCredits);
    const {rows:[replacement]}=await db.query<{registration:string,id:string,eligible:boolean}>(
      `select v.id,v.registration, (v.status='available' and v.vehicle_type='car'
       and vehicle_eligible(v.vehicle_type,v.ops,b.occupied_from)) eligible
       from bookings b join vehicles v on b.vehicle_id=v.id
       join lesson_credits c on c.booking_id=b.id and c.state='reserved' where b.id=$1`,[pickup.bookingId]);
    assert.notEqual(replacement.id,vehicleId);
    assert.equal(replacement.eligible,true);
    const sent:{recipient:string;message:string}[]=[];
    const mock=async ({recipient,message}:{recipient:string;message:string})=>{sent.push({recipient,message})};
    await dispatchUrgent(run,mock);
    const changed="Your lesson vehicle changed to "+replacement.registration;
    assert.deepEqual(sent.filter(n=>n.message===changed),[{recipient,message:changed}]);
    const alert="Breakdown. 1 lessons need manual review.";
    assert.deepEqual(sent.filter(n=>n.message===alert).map(n=>n.recipient).sort(),[demoId,staffId].sort());
    const count=sent.length;
    await dispatchUrgent(run,mock);
    assert.equal(sent.length,count);
    assert.equal(
      (
        await db.query<{ vehicle_id: string }>(
          "select vehicle_id from bookings where id=$1",
          [appointment.bookingId],
        )
      ).rows[0].vehicle_id,
      vehicleId,
    );
    await db.query(
      "update bookings set starts_at=now()-interval '1 hour',ends_at=now()-interval '1 minute' where id=$1",
      [appointment.bookingId],
    );
    await action("result", {
      studentId,
      id: appointment.testId,
      result: "pass",
    });
    const settlement = (role: string, id: string, key: string) =>
      run((q) =>
        execute(
          q,
          { id, role },
          "settlePayroll",
          null,
          { bookingId: lesson.bookingId },
          key,
        ),
      );
    await assert.rejects(
      settlement("instructor", teacher, "reject"),
      /FORBIDDEN/,
    );
    const receipt = await settlement("admin", demoId, "pay");
    assert.deepEqual(await settlement("admin", demoId, "pay"), receipt);
    assert.deepEqual(await settlement("admin", demoId, "retry"), receipt);
    const state = await run((q) => overview(q, actor));
    assert.equal(state.role, "admin");
    assert.ok(state.records[0].paidAt);
    assert.equal(state.metrics.attempts[0].result, "pass");
    assert.equal(state.metrics.teaching[0].minutes, 42);
  } finally {
    await db.close();
  }
});
