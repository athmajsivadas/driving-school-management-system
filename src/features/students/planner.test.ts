import { billingSummary } from "./billing";
import { overview } from "../finance/overview";
import { execute } from "../finance/database";
import test from "node:test";
import assert from "node:assert/strict";
import { fixture, demoId } from "../../lib/db";
import { schedule } from "../bookings/service";
import { puneDate } from "../licence/dates";
test("enroll and reserve using the same FirstGear database", async () => {
  const db = await fixture();
  try {
    await db.transaction(async (tx) => {
      const q = (sql: string, params?: unknown[]) =>
        tx.query<Record<string, any>>(sql, params);
      const action = async (op: string, body: object) =>
        (
          await q("select school_action($1,$2,$3::jsonb,$4) as d", [
            demoId,
            op,
            JSON.stringify(body),
            crypto.randomUUID(),
          ])
        ).rows[0].d;
      const directory = await action("directory", {});
      const courseId = directory.courses.find(
        (x: { name: string }) => x.name === "Car + Licence",
      ).id;
      const { studentId, enquiryId } = await action("enquiry", {
        contact: {
          name: "Fictional learner",
          phone: "0000000000",
          dateOfBirth: "2000-01-01",
          hasLL: false,
          hasDL: false,
        },
        source: "Phone",
        vehicle: "car",
        courseId,
        status: "New",
      });
      // An explicit zero is only for this disposable test fixture.
      await q("select set_config('school.course_tax_bps','0',true)");
      const { enrollmentId } = await action("enroll", { courseId, enquiryId });
      const actor = { id: demoId, role: "admin" };
      assert.equal(
        (await billingSummary(q, demoId, studentId)).invoiceCount,
        0,
      );
      assert.equal(
        (await action("profile", { studentId })).enrollments[0].terms
          .taxBasisPoints,
        0,
      );
      const { invoiceId } = (await execute(
        q,
        actor,
        "invoices",
        null,
        { enrollmentId },
        crypto.randomUUID(),
      )) as { invoiceId: string };
      await execute(
        q,
        actor,
        "payments",
        invoiceId,
        { method: "upi", amountPaise: 500000 },
        crypto.randomUUID(),
      );
      const expected = {
        paidPaise: 500000,
        outstandingPaise: 550000,
        invoiceCount: 1,
      };
      assert.deepEqual(await billingSummary(q, demoId, studentId), expected);
      const owner = crypto.randomUUID(),
        other = crypto.randomUUID();
      await q(
        "insert into profiles(id,display_name,role) values($1,'Owner','learner'),($2,'Other','learner')",
        [owner, other],
      );
      await q("update students set profile_id=$1 where id=$2", [
        owner,
        studentId,
      ]);
      assert.deepEqual(await billingSummary(q, owner, studentId), expected);
      assert.equal((await billingSummary(q, other, studentId)).invoiceCount, 0);
      const date = puneDate(new Date(Date.now() + 86400000));
      const result = (await schedule(q, demoId, "availability", {
        enrollmentId,
        date,
      })) as { slots: Record<string, unknown>[] };
      assert.ok(result.slots.length);
      await schedule(
        q,
        demoId,
        "bookings",
        {
          ...JSON.parse(JSON.stringify(result.slots[0])),
          enrollmentId,
          kind: "practical",
        },
        crypto.randomUUID(),
      );
      const profile = await action("profile", { studentId });
      assert.equal(profile.enrollments[0].availableCredits, 19);
      assert.equal(profile.lessons[0].status, "confirmed");
      const session = await action("access", {});
      const bookingId = profile.lessons[0].id;
      assert.ok(
        session.assigned.some((x: { id: string }) => x.id === bookingId),
      );
      await action("draft", {
        bookingId,
        present: true,
        actualMinutes: 40,
        assessments: [{ skill: "Steering", rating: 4, notes: "Steady" }],
      });
      const after = await action("profile", { studentId });
      assert.equal(after.enrollments[0].availableCredits, 19);
      assert.equal(after.lessons[0].status, "confirmed");
      assert.deepEqual(after.lessons[0].assessments, []);
      await q(
        "update bookings set starts_at=now()-interval '1 hour',ends_at=now()-interval '15 minutes' where id=$1",
        [bookingId],
      );
      const assessments = [
        {
          skill: "Hill start",
          rating: 2,
          notes: "Repeat on the practice slope",
        },
      ];
      const finish = (actor: string, key: string) =>
        schedule(
          q,
          actor,
          "bookings/" + bookingId + "/complete",
          { actualMinutes: 40, assessments },
          key,
        );
      await assert.rejects(finish(other, "forbidden"), /cannot manage/);
      assert.deepEqual(await finish(demoId, "finish"), {
        status: "completed",
        teachingMinutes: 40,
      });
      await finish(demoId, "finish");
      await assert.rejects(finish(demoId, "second"), /confirmed/);
      assert.deepEqual(
        (
          await q(
            "select actual_minutes,rate_paise from payroll where booking_id=$1",
            [bookingId],
          )
        ).rows,
        [{ actual_minutes: 40, rate_paise: 30000 }],
      );
      assert.equal(
        (
          await q("select state from lesson_credits where booking_id=$1", [
            bookingId,
          ])
        ).rows[0].state,
        "consumed",
      );
      const lesson = (
        await q(
          "select vehicle_id, starts_at, ends_at from bookings where id=$1",
          [bookingId],
        )
      ).rows[0];
      const log = {
        bookingId,
        driver: "learner",
        startsAt: new Date(lesson.starts_at).toISOString(),
        endsAt: new Date(lesson.ends_at).toISOString(),
      };
      await assert.rejects(
        execute(
          q,
          actor,
          "usage",
          null,
          { ...log, driver: "instructor" },
          "unlinked",
        ),
        /INVALID_INPUT/,
      );
      await execute(q, actor, "usage", null, log, "driver");
      await execute(q, actor, "usage", null, log, "driver");
      await assert.rejects(
        execute(q, actor, "usage", null, log, "duplicate"),
        /INVALID_INPUT/,
      );
      await execute(
        q,
        actor,
        "capacity",
        null,
        {
          vehicleId: lesson.vehicle_id,
          date: puneDate(new Date(log.startsAt)),
          availableMinutes: 420,
        },
        "capacity",
      );
      const summary = await overview(q, actor);
      assert.equal(summary.role, "admin");
      assert.equal(summary.usage.length, 1);
      assert.equal(summary.usage[0].actualDriverId, owner);
      assert.equal(summary.metrics.usage[0].usedMinutes, 45);
      assert.equal(summary.metrics.usage[0].availableMinutes, 420);
      const published = await action("progress", { studentId });
      assert.deepEqual(published.lessons[0].assessments, assessments);
      assert.equal(
        (await action("profile", { studentId })).enrollments[0]
          .availableCredits,
        19,
      );
      assert.equal((await action("access", {})).assigned.length, 0);
    });
  } finally {
    await db.close();
  }
});
