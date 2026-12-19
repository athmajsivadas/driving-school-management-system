import { fixture } from "../src/lib/db";
import test from "node:test";
import assert from "node:assert/strict";
test("guardians only see progress for linked students and instructors only see assigned lessons", async () => {
  const db = await fixture();
  try {
    const guardian = crypto.randomUUID(),
      instructor = crypto.randomUUID();
    await db.query(
      "insert into profiles values($1,'Guardian','guardian'),($2,'Teacher','instructor')",
      [guardian, instructor],
    );
    await db.query(
      "insert into guardian_links(guardian_id,student_id) select $1,id from students where name='Arjun Kumar'",
      [guardian],
    );
    await db.query(
      "update instructors set profile_id=$1 where name='Priya Nair'",
      [instructor],
    );
    await db.exec(
      "insert into bookings(enrollment_id,student_id,instructor_id,vehicle_id,starts_at,ends_at) select e.id,e.student_id,i.id,v.id, now()+interval '1 day',now()+interval '25 hours' from enrollments e join students s on s.id=e.student_id cross join instructors i cross join vehicles v where s.name='Arjun Kumar' and v.registration='Car 01' and i.name='Priya Nair'",
    );
    const check = async (id: string) => {
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
        id,
      ]);
      return (await db.query<{ d: any }>("select firstgear_dashboard() d"))
        .rows[0].d;
    };
    await db.exec("set role authenticated");
    const g = await check(guardian);
    assert.equal(g.learners.length, 1);
    assert.equal(g.learners[0].name, "Arjun Kumar");
    assert.equal(g.learners[0].credits, null);
    assert.equal(g.lessons.length, 0);
    const t = await check(instructor);
    assert.equal(t.lessons.length, 1);
    assert.deepEqual(t.metrics, {});
    await assert.rejects(check(crypto.randomUUID()), /FORBIDDEN/);
  } finally {
    await db.close();
  }
});
