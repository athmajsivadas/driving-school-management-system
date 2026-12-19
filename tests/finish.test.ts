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
