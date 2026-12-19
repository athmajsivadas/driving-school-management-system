import { billingSummary } from "./billing";
import { prepareDemo, execute } from "../finance/database";
import test from "node:test";
import assert from "node:assert/strict";
import { fixture, demoId } from "../../lib/db";
import { extendFixture } from "./backend";
import { schedule } from "../bookings/service";
import { puneDate } from "../licence/dates";
test("enroll and reserve using the same FirstGear database", async () => {
  const db = await fixture();
  try {
    await db.transaction(async (tx) => {
      const q = (sql: string, params?: unknown[]) =>
        tx.query<Record<string, any>>(sql, params);
      await extendFixture(q);
      await extendFixture(q);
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
        (x: { name: string }) => x.name === "Car Learner",
      ).id;
      const { studentId, enquiryId } = await action("enquiry", {
        contact: {
          name: "Fictional learner",
          phone: "0000000000",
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
      await prepareDemo(q);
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
        outstandingPaise: 250000,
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
      // Only the isolated fixture simulates the scheduler's completion event.
      await q("update bookings set status='completed' where id=$1", [
        bookingId,
      ]);
      const assessments = [
        {
          skill: "Hill start",
          rating: 2,
          notes: "Repeat on the practice slope",
        },
      ];
      await action("assess", { bookingId, assessments });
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
