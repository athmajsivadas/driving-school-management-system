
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
