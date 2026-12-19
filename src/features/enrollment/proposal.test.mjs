// Isolated test only. No live credentials, booking service or Supabase project.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
const sql = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
const [extra, after] = sql("../../../supabase/migrations/006_learning.sql").split("-- Second phase");
await db.exec(
  `
create role anon;create role authenticated;create role service_role bypassrls;

` +
    sql("../../../supabase/migrations/001_core.sql") +
    extra +
    `
alter table profiles alter column display_name set default 'Test';
create table instructors(id uuid,profile_id uuid);
create table bookings(id uuid primary key default gen_random_uuid(),student_id uuid,enrollment_id uuid,instructor_id uuid,vehicle_id uuid,kind text,status text, starts_at timestamptz,ends_at timestamptz);
create table lesson_credits(enrollment_id uuid,state text,source text);
create table notifications(recipient_id uuid,event_key text,due_at timestamptz,message text,sent_at timestamptz);
create table request_log(actor_id uuid,request_key text,payload_hash text,response jsonb,primary key(actor_id,request_key));
create function reserve_rto(uuid,uuid,uuid,timestamptz,timestamptz) returns uuid language sql as 'insert into bookings(student_id,vehicle_id,starts_at,ends_at,kind,status) values($2,$3,$4,$5,''rto'',''confirmed'') returning id';
-- Second phase` +
    after +
    sql("../../../supabase/migrations/007_quizzes.sql"),
);
const uuid = () => crypto.randomUUID();
const staff = uuid(),
  guardian = uuid(),
  learner = uuid(),
  vehicleId = uuid();
const run = async (s, args = []) => (await db.query(s, args)).rows[0];
await run(
  "insert into profiles(id,role) values($1,'staff'),($2,'guardian'),($3,'learner')",
  [staff, guardian, learner],
);
const call = async (op, body = {}, actor = staff, key = uuid()) =>
  (
    await run("select school_action($1,$2,$3,$4) as data", [
      actor,
      op,
      JSON.stringify(body),
      key,
    ])
  ).data;
const courseId = (await call("directory")).courses.find(
  (x) => x.name === "Car + Licence",
).id;
const { studentId, enquiryId } = await call("enquiry", {
  source: "Phone",
  vehicle: "car",
  courseId,
  contact: {
    name: "Demo learner",
    phone: "0000000000",
    hasLL: false,
    hasDL: false,
  },
  status: "New",
});
const body = { enquiryId, courseId },
  key = uuid();
const receipt = await call("enroll", body, staff, key);
assert.equal(receipt.availableCredits, 20);
assert.deepEqual(await call("enroll", body, staff, key), receipt);
await assert.rejects(
  call("enroll", { ...body, quantity: 2 }, staff, key),
  /CONFLICT/,
);
await assert.rejects(call("enroll", body), /CONFLICT/);
const admin = uuid();
await run("insert into profiles(id,role) values($1,'admin')", [admin]);
const update = {
  courseId,
  originalPrice: 1050000,
  pricePaise: 1100000,
  durationMinutes: 50,
  practicalCount: 22,
  simulatorCount: 5,
  benefits: "Updated",
};
await assert.rejects(call("course", update, staff), /DENIED/);
await call("course", update, admin);
await assert.rejects(call("course", update, admin), /CONFLICT/);
await run("update students set profile_id=$1 where id=$2", [
  learner,
  studentId,
]);
const profile = await call("profile", { studentId }, learner);
assert.equal(profile.enrollments[0].price_paise, 1050000);
assert.equal(profile.enrollments[0].availableCredits, 20);
await assert.rejects(call("progress", { studentId }, guardian), /DENIED/);
const link = { studentId, guardianId: guardian, linked: true };
await assert.rejects(call("guardian", link, staff), /DENIED/);
await call("guardian", link, admin);
assert.equal((await call("access", {}, guardian)).students.length, 1);
assert.equal((await call("progress", { studentId }, guardian)).total, 20);
await assert.rejects(call("profile", { studentId }, guardian), /DENIED/);
await call("guardian", { ...link, linked: false }, admin);
await assert.rejects(call("progress", { studentId }, guardian), /DENIED/);
assert.equal((await call("access", {}, guardian)).students.length, 0);
await assert.rejects(call("directory", {}, learner), /DENIED/);
const quiz = await call("start", { studentId }, learner);
assert.equal(quiz.items.length, 10);
assert.ok(!JSON.stringify(quiz).includes("correct"));
const answers = Object.fromEntries(quiz.items.map((q) => [q.id, 1]));
const result = await call(
  "submit",
  { studentId, id: quiz.id, answers },
  learner,
);
assert.equal(
  result.score,
  result.review.filter((x) => x.correct_choice === 1).length,
);
assert.equal((await call("attempts", { studentId }, learner)).length, 1);
await assert.rejects(
  call("submit", { studentId, id: quiz.id, answers }, learner),
  /CONFLICT/,
);
const { licenceId } = await call("licence", {
  studentId,
  stage: "Issued",
  issuedOn: new Date().toISOString().slice(0, 10),
});
assert.equal(
  (
    await run(
      "select count(*)::int n from notifications where recipient_id=$1 and event_key like 'll:%'",
      [learner],
    )
  ).n,
  4,
);
await assert.rejects(
  call("feedback", { studentId, rating: 4, feedback: "Early" }, learner),
  /INVALID/,
);
const slot = (d) => ({
  licenceId,
  vehicleId,
  startsAt: new Date(Date.now() + 86400000 * d).toISOString(),
  endsAt: new Date(Date.now() + 86400000 * d + 3600000).toISOString(),
});
await assert.rejects(call("rto", slot(15)), /TEST_TOO_EARLY/);
await assert.rejects(call("rto", slot(35)), /VEHICLE_UNAVAILABLE/);
await run(
  "insert into bookings(student_id,vehicle_id,status,kind) values($1,$2,'completed','practical')",
  [studentId, vehicleId],
);
const test = await call("rto", slot(35));
await assert.rejects(call("rto", slot(36)), /CONFLICT/);
await run("update bookings set ends_at=now() where id=$1", [test.bookingId]);
await call("result", { studentId, id: test.testId, result: "fail" });
await assert.rejects(call("rto", slot(40)), /CONFLICT/);
await run(
  "insert into bookings(student_id,vehicle_id,status,kind,starts_at) values($1,$2,'completed','extra',clock_timestamp()+interval '1 second')",
  [studentId, vehicleId],
);
const retest = await call("rto", slot(40));
await run("update bookings set ends_at=now() where id=$1", [retest.bookingId]);
await call("result", { studentId, id: retest.testId, result: "pass" });
const passed = await call("profile", { studentId }, learner);
assert.equal(passed.licence.stage, "Passed");
assert.equal(
  (
    await run(
      "select count(*)::int n from notifications where recipient_id=$1 and event_key like 'll:%'",
      [learner],
    )
  ).n,
  0,
);
await call("feedback", { studentId, rating: 5, feedback: "Helpful" }, learner);
assert.equal((await call("profile", { studentId })).review.rating, 5);
assert.equal(passed.tests[0].attempt_number, 2);
assert.ok(passed.notifications.some((text) => text.includes("review")));
await assert.rejects(call("rto", slot(45)), /CONFLICT/);
await assert.rejects(
  call("review", { studentId, id: uuid() }, learner),
  /MISSING/,
);
const old = await call("review", { studentId, id: quiz.id }, learner);
assert.equal(old.score, result.score);
const expired = await call(
  "start",
  { studentId, topic: "Road signs" },
  learner,
);
assert.equal(expired.items.length, 10);
assert.ok(expired.items.every((q) => q.topic === "Road signs"));
await assert.rejects(
  call("review", { studentId, id: expired.id }, learner),
  /MISSING/,
);
await run(
  "update test_attempts set deadline=now()-interval '1 minute' where id=$1",
  [expired.id],
);
const late = await call(
  "submit",
  { studentId, id: expired.id, answers },
  learner,
);
assert.equal(late.score, 0);
assert.ok(late.review.every((x) => x.choice === null));
export { db, staff, call, run };
if (!globalThis.window) await db.close();
console.log("Postgres proposal checks passed");
