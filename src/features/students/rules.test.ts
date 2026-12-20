import test from "node:test";
import assert from "node:assert/strict";
import { timeline, puneDate } from "../licence/dates";
import { completion, progress, type Lesson } from "../training/progress";
import { quote } from "../courses/catalogue";
import { enrollment } from "../enquiries/model";
test("calendar dates and Pune midnight", () => {
  assert.equal(puneDate(new Date("2026-12-31T18:30Z")), "2027-01-01");
  const t = timeline("2027-01-01", null, "2027-01-31");
  assert.equal(t.eligibleOn, "2027-01-31");
  assert.equal(t.expiry, "2027-07-01");
  assert.ok(t.eligible);
  assert.equal(timeline("2027-01-01", null, "2027-01-30").eligible, false);
  const last = timeline("2027-01-01", null, "2027-07-01");
  assert.equal(last.alert, "Expires today");
  assert.ok(last.eligible);
  assert.equal(timeline("2026-08-31", null, "2027-02-28").expiry, "2027-02-28");
  assert.equal(
    timeline("2027-01-01", "2027-06-01", "2027-06-01").eligible,
    true,
  );
  assert.equal(
    timeline("2027-01-01", null, "2027-07-02").eligible,
    false,
  );
});
test("latest assessment supersedes earlier weakness, cancellations excluded", () => {
  const lesson = (
    rating: number,
    date: string,
    status = "completed",
  ): Lesson => ({
    id: date,
    enrollmentId: null,
    kind: "practical",
    startsAt: date,
    endsAt: date,
    vehicleId: null,
    status,
    assessments: [{ skill: "Hill start", rating, notes: "Try again" }],
  });
  const p = progress(
    [
      lesson(4, "2027-01-03"),
      lesson(1, "2027-01-02"),
      lesson(2, "2027-01-05", "cancelled"),
    ],
    20,
  );
  assert.equal(p.percentage, 10);
  assert.equal(p.recommendations.length, 0);
  assert.ok(
    !completion.safeParse({
      actualMinutes: 40,
      assessments: lesson(6, "").assessments,
    }).success,
  );
});
test("refresher requires licence and multiplies price; no credit injection", () => {
  const id = crypto.randomUUID();
  const c = {
    id,
    name: "Refresher",
    vehicleType: "car" as const,
    pricePaise: 70000,
    durationMinutes: 60,
    practicalCount: 1,
    simulatorCount: 0,
    includesLicence: false,
    perLesson: true,
    benefits: "",
  };
  assert.throws(() => quote(c, 2, false));
  assert.equal(quote(c, 3, true).pricePaise, 210000);
  assert.ok(
    !enrollment.safeParse({ courseId: id, enquiryId: id, availableCredits: 99 })
      .success,
  );
});
