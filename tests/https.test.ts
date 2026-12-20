import { deliverOne, queueFleetNotices, inDeliveryWindow } from "../src/features/bookings/reminders";
import { fixture, demoId } from "../src/lib/db";
import test from "node:test";
import assert from "node:assert/strict";
test("HTTPS SQL function with simulated Supabase identity", async () => {
  const db = await fixture();
  try {
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      demoId,
    ]);
    const call = async (path: string, payload = {}, key = "key") =>
      (
        await db.query<{ v: any }>("select firstgear_schedule($1,$2,$3) v", [
          path,
          JSON.stringify(payload),
          key,
        ])
      ).rows[0].v;
    await db.exec("set role anon");
    await assert.rejects(call("schedule"), /permission denied/);
    await db.exec("set role authenticated");
    const { enrollments } = await call("schedule");
    const enrollmentId = enrollments[0].id;
    const { slots } = await call("availability", {
      enrollmentId,
      date: new Date(Date.now() + 172800000).toISOString().slice(0, 10),
    });
    const body = { enrollmentId, ...slots[0] };
    const first = await call("bookings", body);
    assert.equal(first.availableCredits, 19);
    assert.deepEqual(await call("bookings", body), first);
    await assert.rejects(
      call("bookings", { ...body, enrollmentId: enrollments[1].id }, "other"),
      /SLOT_CONFLICT/,
    );
    const moved = await call(
      "bookings/" + first.bookingId + "/move",
      slots.at(-1),
      "move",
    );
    assert.equal(moved.availableCredits, 19);
    assert.equal(
      (await call("bookings/" + moved.bookingId + "/cancel", {}, "cancel"))
        .availableCredits,
      20,
    );
  } finally {
    await db.close();
  }
});

test("pickup travel blocks adjacent slots and only due active reminders deliver", async () => {
  const db = await fixture();
  try {
    await db.exec("update students set pickup_location='Gate'; update students set profile_id='"+demoId+"' where phone='0000000001'");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[demoId]);
    const {id:enrollmentId}=(await db.query<{id:string}>("select e.id from enrollments e join students s on s.id=e.student_id where s.profile_id is not null")).rows[0];
    const date=new Date(Date.now()+172800000).toISOString().slice(0,10);
    const call=async(path:string,body:unknown,key:string)=>
      (await db.query<{v:any}>("select firstgear_schedule($1,$2,$3) v",[path,JSON.stringify(body),key])).rows[0].v;
    const options=()=>call("availability",{enrollmentId,date},"check");
    const {slots}=await options();
    assert.equal(Date.parse(slots[0].startsAt),Date.parse(date+"T06:15:00+05:30"));
    const first=await call("bookings",{enrollmentId,...slots[0]},"reserve");
    assert.equal(Date.parse((await options()).slots[0].startsAt),Date.parse(slots[0].endsAt)+900000);
    const run=(send:()=>Promise<void>)=>deliverOne(work=>db.transaction(tx=>work((s,p)=>tx.query(s,p))),send);
    let sent=0;
    const send=async()=>{sent++};
    assert.equal(await run(send),false);
    await db.exec("update notifications set due_at=now()");
    const second=await call("bookings",{enrollmentId,...slots.at(-1)},"reserve2");
    await db.exec("update notifications set due_at=now() where due_at>now()");
    const offline=async()=>{throw Error("offline")};
    assert.equal(await run(offline),"failed");
    assert.equal(await run(send),true);
    assert.equal(await run(send),false);
    for(let i=1;i<5;i++){
      await db.exec("update notifications set retry_at=now()");
      assert.equal(await run(offline),"failed");
    }
    assert.equal((await db.query("select id from notifications where failed_at is not null")).rows.length,1);
    await db.exec("update notifications set retry_at=null,failed_at=null,attempts=0");
    const concurrent=await Promise.all([run(send),run(send)]);
    assert.equal(concurrent.filter(Boolean).length,1);
    assert.equal(sent,2);
    await call("bookings/"+second.bookingId+"/cancel",{},"cancel2");
    assert.equal(await run(send),false);
    await call("bookings/"+first.bookingId+"/cancel",{},"cancel");
    assert.equal((await db.query("select * from notifications")).rows.length,0);
  } finally { await db.close(); }
});

test("external delivery hours use IST",()=>{
 assert.equal(inDeliveryWindow(new Date("2026-12-19T02:29Z")),false);
 assert.equal(inDeliveryWindow(new Date("2026-12-19T02:30Z")),true);
 assert.equal(inDeliveryWindow(new Date("2026-12-19T14:30Z")),false);
});

test("fleet due notices deduplicate and urgent breakdowns deliver outside routine hours",async()=>{
 const db=await fixture();
 const run=<T>(work:(q:import("../src/lib/db").Query)=>Promise<T>)=>db.transaction(tx=>work((s,p)=>tx.query(s,p)));
 try {
   await db.exec("update vehicles set ops=ops||jsonb_build_object('insuranceExpiresOn',to_char((now() at time zone 'Asia/Kolkata')::date+7,'YYYY-MM-DD')) where id=(select id from vehicles limit 1)");
   assert.equal(await deliverOne(run),false);
   assert.equal((await db.query("select id from notifications")).rows.length,0);
   await run(queueFleetNotices); await run(queueFleetNotices);
   const before=(await db.query("select * from notifications order by id")).rows;
   assert.equal(await deliverOne(run),true);
   assert.deepEqual((await db.query("select * from notifications order by id")).rows,before);
   assert.equal((await db.query("select 1 from notifications where event_key like 'fleet:%' and recipient_id=$1",[demoId])).rows.length,1);
   assert.equal(await deliverOne(run,async()=>{},false),false);
   await db.query("insert into notifications(recipient_id,event_key,due_at,message) values($1,'breakdown:test',now(),'Urgent')",[demoId]);
   assert.equal(await deliverOne(run,async row=>assert.equal(row.message,"Urgent"),false),true);
 } finally {await db.close()}
});
