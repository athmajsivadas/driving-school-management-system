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
      const { enrollmentId } = await action("enroll", { courseId, enquiryId });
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
    });
  } finally {
    await db.close();
  }
});
