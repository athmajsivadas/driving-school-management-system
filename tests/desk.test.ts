import test from "node:test";
import assert from "node:assert/strict";
import {demoId,fixture} from "../src/lib/db";
import {desk} from "../src/features/finance/desk";
async function setup(){
 const db=await fixture();
 const other=crypto.randomUUID();
 await db.query("insert into profiles values($1,'Other','learner')",[other]);
 const run=(body:Record<string,unknown>,actor=demoId)=>db.transaction(tx=>desk((s,p)=>tx.query(s,p),actor,body));
 return {db,run,other};
}
test("office allocates a room once, unrelated learners cannot access the desk",async()=>{
 const {db,run,other}=await setup();
 try{
 await assert.rejects(run({action:"read"},other),/FORBIDDEN/);
 const room=await run({action:"room",name:"Demo room",kind:"theory"});
 const view=await run({action:"read"}) as any;
 const shift=(await db.query<{id:string,start:string}>("select instructor_id id,to_char(starts_at at time zone 'Asia/Kolkata','YYYY-MM-DD\"T\"HH24:MI') start from shifts where starts_at>now() order by starts_at limit 1")).rows[0];
 const req={action:"allocate",course:view.courses[0].id,teacher:shift.id,room:room.id,start:shift.start};
 const race=await Promise.allSettled([run(req),run(req)]);
 assert.equal(race.filter(r=>r.status==="fulfilled").length,1);
 await run({action:"cancelClass",session:(await run({action:"read"}) as any).sessions[0].id});
 const {id}=await run(req);
 await db.query("update bookings set starts_at=now()-interval '2 hours',ends_at=now()-interval '90 minutes' where id=$1",[id]);
 await db.exec("update instructors set hourly_rate_paise=30000");
 await run({action:"attend",session:id,minutes:25});
 await assert.rejects(run({action:"attend",session:id,minutes:25}));
 assert.equal((await db.query("select actual_minutes from payroll")).rows.length,1);
 }finally{await db.close()}
});

test("private vehicle papers require verification and restrict vehicle eligibility",async()=>{
 const {db,other,run}=await setup();
 try{
 const vehicle=(await run({action:"read"}) as any).vehicles[0].id;
 const input={action:"paper",vehicle,kind:"RC",expires:"2020-01-01",file:new File(["%PDF-fiction"],"demo.pdf",{type:"application/pdf"})};
 await assert.rejects(run({...input,file:new File(["bad"],"bad")}));
 const {id}=await run(input);
 await assert.rejects(run({action:"download",paper:id},other));
 await run({action:"verify",paper:id});
 assert.equal((await db.query("select ops->>'paperLimit' d from vehicles where id=$1",[vehicle])).rows[0].d,input.expires);
 }finally{await db.close()}
});
