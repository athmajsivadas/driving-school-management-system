import test from "node:test";
import assert from "node:assert/strict";
import {fixture,demoId} from "../src/lib/db";
test("resaving a licence keeps delivered reminder IDs and rejects unrelated callers",async()=>{
 const db=await fixture();
 try{
 const studentId=(await db.query<{id:string}>("select id from students limit 1")).rows[0].id;
 const issuedOn=new Date().toISOString().slice(0,10);
 const save=(id:string)=>db.query("select school_action($1,'licence',$2,$3)",[id,JSON.stringify({studentId,issuedOn,stage:"Issued",expiresOn:new Date(Date.now()+90*86400000).toISOString().slice(0,10)}),crypto.randomUUID()]);
 await save(demoId);
 const sent=await db.query("update notifications set sent_at=now() where event_key like 'll:%' returning id");
 assert.ok(sent.rows.length);
 await save(demoId);
 assert.deepEqual((await db.query("select id from notifications where event_key like 'll:%' order by id")).rows,sent.rows.sort((a:any,b:any)=>a.id.localeCompare(b.id)));
 await assert.rejects(save(crypto.randomUUID()));
 }finally{await db.close()}
});

import {extraOffers} from "../src/features/finance/database";
test("closed courses require a failed RTO test before an extra quote",async()=>{
 const db=await fixture();
 try{
 await db.exec("update enrollments set status='completed';update lesson_credits set state='consumed';set school.extra_paise='45000';update enrollments set terms=jsonb_build_object('taxBasisPoints',0)");
 const offers=()=>db.transaction(tx=>extraOffers((s,p)=>tx.query(s,p)));
 assert.equal((await offers()).length,0);
 await db.exec(`with l as (insert into licences(student_id,stage) select student_id,'Further training' from enrollments limit 1 returning *),
 b as (insert into bookings(student_id,vehicle_id,starts_at,ends_at,kind,status) select l.student_id,v.id,now()-interval '1 hour',now(),'rto','completed' from l cross join vehicles v limit 1 returning id)
 insert into rto_tests(licence_id,booking_id,attempt_number,result,decided_at) select l.id,b.id,1,'fail',now() from l,b`);
 assert.equal((await offers()).length,1);
 const studentId=(await db.query<{student_id:string}>("select student_id from licences")).rows[0].student_id;
 await db.exec("update licences set issued_on='2024-01-01'");
 const renew=(issuedOn:string)=>db.query("select school_action($1,'licence',$2,$3)",[demoId,JSON.stringify({studentId,stage:"Issued",issuedOn,expiresOn:"2027-07-01"}),crypto.randomUUID()]);
 await assert.rejects(renew("2024-01-01"),/CONFLICT/);
 await renew("2027-01-01");
 assert.equal((await db.query("select 1 from licences where archived_at is null")).rows.length,1);
 assert.equal((await db.query("select 1 from rto_tests t join licences l on l.id=t.licence_id where l.archived_at is not null")).rows.length,1);
 }finally{await db.close()}
});

import {schemas} from "../src/features/finance/api.server";
import {permitted} from "../src/features/finance/commands";
test("interruption decisions require owner and valid minutes",()=>{
 const data={bookingId:crypto.randomUUID(),incidentId:crypto.randomUUID(),minutes:10,decision:"close"};
 assert.ok(schemas.interruption.safeParse(data).success);
 assert.ok(!schemas.interruption.safeParse({...data,minutes:-1}).success);
 assert.equal(permitted("staff","interruption"),false);
});

test("pickup travel is learner specific and bounded",async()=>{
 const db=await fixture();
 try{
 await db.exec("update students set pickup_location='Demo',pickup_minutes=35");
 assert.deepEqual((await db.query("select extract(epoch from pickup_buffer(id,'car'))::int car,extract(epoch from pickup_buffer(id,'scooter'))::int scooter from students limit 1")).rows,[{car:2100,scooter:0}]);
 await assert.rejects(db.exec("update students set pickup_minutes=121"),/check constraint/);
 }finally{await db.close()}
});
