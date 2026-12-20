import test from "node:test";
import assert from "node:assert/strict";
import { fixture, demoId } from "../src/lib/db";
test("resaving a licence keeps delivered reminder IDs and rejects unrelated callers", async () => {
  const db = await fixture();
  try {
    const studentId = (
      await db.query<{ id: string }>("select id from students limit 1")
    ).rows[0].id;
    const issuedOn = new Date().toISOString().slice(0, 10);
    const save = (id: string) =>
      db.query("select school_action($1,'licence',$2,$3)", [
        id,
        JSON.stringify({
          studentId,
          issuedOn,
          stage: "Issued",
          expiresOn: new Date(Date.now() + 90 * 86400000)
            .toISOString()
            .slice(0, 10),
        }),
        crypto.randomUUID(),
      ]);
    await save(demoId);
    const sent = await db.query(
      "update notifications set sent_at=now() where event_key like 'll:%' returning id",
    );
    assert.ok(sent.rows.length);
    await save(demoId);
    assert.deepEqual(
      (
        await db.query(
          "select id from notifications where event_key like 'll:%' order by id",
        )
      ).rows,
      sent.rows.sort((a: any, b: any) => a.id.localeCompare(b.id)),
    );
    await assert.rejects(save(crypto.randomUUID()));
  } finally {
    await db.close();
  }
});

import { billingSummary } from "../src/features/students/billing";
import { extraOffers } from "../src/features/finance/database";
test("closed courses require a failed RTO test before an extra quote", async () => {
  const db = await fixture();
  try {
    await db.exec(
      "update enrollments set status='completed';update lesson_credits set state='consumed';set school.extra_paise='45000';update enrollments set terms=jsonb_build_object('taxBasisPoints',0)",
    );
    const offers = () =>
      db.transaction((tx) => extraOffers((s, p) => tx.query(s, p)));
    assert.equal((await offers()).length, 0);
    await db.exec(`with l as (insert into licences(student_id,stage) select student_id,'Further training' from enrollments limit 1 returning *),
 b as (insert into bookings(student_id,vehicle_id,starts_at,ends_at,kind,status) select l.student_id,v.id,now()-interval '1 hour',now(),'rto','completed' from l cross join vehicles v limit 1 returning id)
 insert into rto_tests(licence_id,booking_id,attempt_number,result,decided_at) select l.id,b.id,1,'fail',now() from l,b`);
    assert.equal((await offers()).length, 1);
    const studentId = (
      await db.query<{ student_id: string }>("select student_id from licences")
    ).rows[0].student_id;
    const learner=crypto.randomUUID(),other=crypto.randomUUID();
    await db.query("insert into profiles values ($1,'Learner','learner'),($2,'Other','learner')",[learner,other]);
    await db.query("update students set profile_id=$1,status='completed' where id=$2",[learner,studentId]);
    const read=(actor:string)=>db.transaction(tx=>billingSummary((s,p)=>tx.query(s,p),actor,studentId));
    assert.equal((await read(other)).extraTraining,undefined);
    assert.match((await read(learner)).extraTraining![0],/quote/);
    const enrollmentId=(await offers())[0].id;
    const write=(a:"extras"|"payments",body:object,target:string|null=null)=>
      db.transaction(tx=>execute((s,p)=>tx.query(s,p),{role:"admin",id:demoId},a,target,body,crypto.randomUUID())) as Promise<any>;
    const order={enrollmentId,confirmed:true,amountPaise:45000};
    const {invoiceId}=await write("extras",order);
    await assert.rejects(write("extras",order),/INVALID_INPUT/);
    await write("payments",{method:"upi",amountPaise:10000},invoiceId);
    assert.match((await read(learner)).extraTraining![0],/pending/);
    await write("payments",{method:"upi",amountPaise:35000},invoiceId);
    assert.equal((await read(learner)).extraTraining,undefined);
    assert.equal((await db.query("select 1 from enrollments e join students s on s.id=e.student_id join lesson_credits c on c.enrollment_id=e.id where e.id=$1 and e.status='active' and s.status='active' and c.state='available'",[enrollmentId])).rows.length,1);
    await db.exec("update licences set issued_on='2024-01-01'");
    const renew = (issuedOn: string) =>
      db.query("select school_action($1,'licence',$2,$3)", [
        demoId,
        JSON.stringify({
          studentId,
          stage: "Issued",
          issuedOn,
          expiresOn: null,
        }),
        crypto.randomUUID(),
      ]);
    await assert.rejects(renew("2024-01-01"), /CONFLICT/);
    const day=(n:number)=>new Date(Date.now()+86400000*n).toISOString().slice(0,10);
    await db.exec("update rto_tests set result=null");
    await assert.rejects(renew(day(-40)),/CONFLICT/);
    await db.exec("update rto_tests set result='fail'");
    await renew(day(-40));
    const {rows:[{id:licenceId}]}=await db.query<{id:string}>("select id from licences where archived_at is null");
    const {rows:[{id:vehicleId}]}=await db.query<{id:string}>("select id from vehicles where vehicle_type='car' limit 1");
    const retest=()=>db.query("select school_action($1,'rto',$2,$3)",[demoId,
      JSON.stringify({licenceId,vehicleId,startsAt:day(2)+"T09:00:00+05:30",endsAt:day(2)+"T10:00:00+05:30"}),crypto.randomUUID()]);
    await assert.rejects(retest(),/CONFLICT/);
    await db.exec("update rto_tests set decided_at=now()-interval '1 day'");
    await db.query("insert into bookings(student_id,vehicle_id,starts_at,ends_at,kind,status,enrollment_id,instructor_id) select $1,$2,now()-interval '3 hours',now()-interval '2 hours','extra','completed',e.id,i.id from enrollments e cross join instructors i where e.student_id=$1 limit 1",[studentId,vehicleId]);
    await retest();
    assert.equal((await db.query<{attempt_number:number}>("select attempt_number from rto_tests where licence_id=$1",[licenceId])).rows[0].attempt_number,2);
    assert.equal(
      (await db.query("select 1 from licences where archived_at is null")).rows
        .length,
      1,
    );
    assert.equal(
      (
        await db.query(
          "select 1 from rto_tests t join licences l on l.id=t.licence_id where l.archived_at is not null",
        )
      ).rows.length,
      1,
    );
  } finally {
    await db.close();
  }
});

import { schemas } from "../src/features/finance/api.server";
import { permitted } from "../src/features/finance/commands";
test("interruption decisions require owner and valid minutes", () => {
  const data = {
    bookingId: crypto.randomUUID(),
    incidentId: crypto.randomUUID(),
    minutes: 10,
    decision: "close",
  };
  assert.ok(schemas.interruption.safeParse(data).success);
  assert.ok(!schemas.interruption.safeParse({ ...data, minutes: -1 }).success);
  assert.equal(permitted("staff", "interruption"), false);
});

test("pickup travel is learner specific and bounded", async () => {
  const db = await fixture();
  try {
    await db.exec(
      "update students set pickup_location='Demo',pickup_minutes=35",
    );
    assert.deepEqual(
      (
        await db.query(
          "select extract(epoch from pickup_buffer(id,'car'))::int car,extract(epoch from pickup_buffer(id,'scooter'))::int scooter from students limit 1",
        )
      ).rows,
      [{ car: 2100, scooter: 0 }],
    );
    await assert.rejects(
      db.exec("update students set pickup_minutes=121"),
      /check constraint/,
    );
  } finally {
    await db.close();
  }
});

import { execute } from "../src/features/finance/database";
test("interruption rejects excess minutes, pays once and consumes one reserved credit", async () => {
  const db = await fixture();
  try {
    await db.exec("update instructors set hourly_rate_paise=30000");
    const bookingId = (
      await db.query<{
        id: string;
      }>(`insert into bookings(student_id,enrollment_id,instructor_id,vehicle_id,starts_at,ends_at)
 select e.student_id,e.id,i.id,v.id,now()-interval '12 minutes',now()+interval '18 minutes' from enrollments e cross join instructors i cross join vehicles v limit 1 returning id`)
    ).rows[0].id;
    await db.query(
      "update lesson_credits set state='reserved',booking_id=$1 where id=(select c.id from lesson_credits c join bookings b on b.enrollment_id=c.enrollment_id where b.id=$1 limit 1)",
      [bookingId],
    );
    const incidentId = (
      await db.query<{ id: string }>(
        "insert into breakdowns(vehicle_id,reported_by,details,outcome) select vehicle_id,$2,'{}','{}' from bookings where id=$1 returning id",
        [bookingId, demoId],
      )
    ).rows[0].id;
    const run = (minutes: number) =>
      db.transaction((tx) =>
        execute(
          (s, p) => tx.query(s, p),
          { id: demoId, role: "admin" },
          "interruption",
          null,
          { bookingId, incidentId, minutes, decision: "close" },
          crypto.randomUUID(),
        ),
      );
    await assert.rejects(run(20), /INVALID_INPUT/);
    assert.equal(
      (await Promise.allSettled([run(10), run(10)])).filter(
        (r) => r.status === "fulfilled",
      ).length,
      1,
    );
    assert.deepEqual(
      (
        await db.query(
          "select p.actual_minutes,c.state from payroll p join lesson_credits c using(booking_id)",
        )
      ).rows,
      [{ actual_minutes: 10, state: "consumed" }],
    );
  } finally {
    await db.close();
  }
});

import {deliverOne} from "../src/features/bookings/reminders";
import {overview} from "../src/features/finance/overview";
import type {Query} from "../src/lib/db";
test("licence reminders stop at IST midnight and missing expiry uses the six-month cap",async()=>{
  const db=await fixture();
  const run=<T>(f:(q:Query)=>Promise<T>)=>db.transaction(tx=>f((s,p)=>tx.query(s,p)));
  try {
    await db.exec(`insert into licences(student_id,stage,issued_on)
      select id,'Issued',(now() at time zone 'Asia/Kolkata')::date - 170 from students limit 1;
      insert into notifications(recipient_id,event_key,due_at,message)
      select id,'ll:yesterday',date_trunc('day',now(),'Asia/Kolkata')-interval '1 minute','stale' from profiles;
      insert into notifications(recipient_id,event_key,due_at,message)
      select id,'ll:today',now(),'today' from profiles`);
    const v=await run(q=>overview(q,{id:demoId,role:"admin"}));
    assert.ok(v.role==="admin");
    assert.equal(v.snapshot.expiringLicences,1);
    const sent:string[]=[];
    const send=async(row:{message:string})=>{sent.push(row.message)};
    assert.equal(await deliverOne(run,send),true);
    assert.equal(await deliverOne(run,send),false);
    assert.deepEqual(sent,["today"]);
  } finally {await db.close()}
});
