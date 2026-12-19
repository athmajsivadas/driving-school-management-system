
import test from "node:test";
import assert from "node:assert/strict";
import {fixture} from "../src/lib/db";
import {readdirSync,readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
test("invalid fleet and enrollment states fail and supported values persist",async()=>{
 const db=await fixture();
 try{
  await db.exec("update vehicles set status='maintenance';update enrollments set status='completed'");
  await assert.rejects(db.exec("update vehicles set status='availble'"),/vehicle_state_known/);
  await assert.rejects(db.exec("update enrollments set status=null"),/enrollment_state_known/);
  await db.exec("insert into bookings(enrollment_id,student_id,instructor_id,vehicle_id,starts_at,ends_at) select e.id,e.student_id,i.id,v.id,now(),now()+interval '1 hour' from enrollments e cross join instructors i cross join vehicles v limit 1");
  await assert.rejects(db.exec("update bookings set kind='unknown'"),/booking_kind_known/);
  await assert.rejects(db.exec("update bookings set status='confirmd'"),/booking_state_known/);
 }finally{await db.close()}
});
test("clean migration replay includes the original authenticated RPC and denies anonymous access",async()=>{
 const db=new PGlite();
 try{
  await db.exec("create role service_role; create role anon; create role authenticated; create schema auth; create function auth.uid() returns uuid language sql as $$ select current_setting('request.jwt.claim.sub',true)::uuid $$;");
  for(const file of readdirSync("supabase/migrations").filter(f=>f.endsWith(".sql")).sort())
    await db.exec(readFileSync("supabase/migrations/"+file,"utf8"));
  await db.exec("set role anon");
  await assert.rejects(db.query("select firstgear_schedule('schedule','{}')"),/permission denied/);
 }finally{await db.close()}
});

import { allowRequest } from "../src/lib/limits";
test("shared signing limits reset each minute and isolate other API traffic",async()=>{
 const db=await fixture();
 try{
   await db.exec("begin"); // Freeze transaction time across the minute boundary.
   const sign=new Request("https://example.test/api/documents/sign");
   const allow=(req:Request)=>allowRequest((s,p)=>db.query(s,p),req);
   for(let i=0;i<30;i++)assert.equal(await allow(sign),true);
   assert.equal(await allow(sign),false);
   assert.equal(await allow(new Request("https://example.test/api/dashboard")),true);
   await db.exec("update firstgear_private.api_limits set window_start=now()-interval '2 minutes'");
   assert.equal(await allow(sign),true);
   await db.exec("set role authenticated");
   await assert.rejects(db.query("select * from firstgear_private.api_limits"),/permission denied/);
 }finally{await db.close()}
});

test("replay maintenance is opt-in and retired payment keys cannot be inserted again",async()=>{
 const db=await fixture();
 try{
  await db.exec("insert into request_log select id,'old-key','hash','{}',now()-interval '60 days' from profiles limit 1");
  const run=async()=> (await db.query<{n:number}>("select firstgear_private.compact_replays() n")).rows[0].n;
  assert.equal(await run(),0);
  await db.exec("set school.replay_days='1'");
  await assert.rejects(run(),/at least 30/);
  await db.exec("set school.replay_days='45'");
  assert.equal(await run(),1);
  assert.equal(await run(),0);
  await assert.rejects(db.exec("insert into request_log select * from request_log"),/duplicate key/);
  await db.exec("set role authenticated");
  await assert.rejects(run(),/permission denied/);
 }finally{await db.close()}
});
