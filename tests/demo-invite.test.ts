import test from "node:test";
import assert from "node:assert/strict";
import { fixture, demoId } from "../src/lib/db";
import { simulateInvite } from "../src/features/enrollment/accounts";

test("demo invite verifies the enrollment and office role without emailing", async () => {
  const db = await fixture();
  try {
    const {id} = (await db.query<{id:string}>("select id from enrollments limit 1")).rows[0];
    const other = crypto.randomUUID();
    await db.query("insert into profiles values($1,'Other','learner')",[other]);
    const run = (actor:string, enrollment:string) =>
      db.transaction(tx=>simulateInvite((s,p)=>tx.query(s,p),actor,enrollment));
    assert.equal(await run(demoId,id),"demo");
    await assert.rejects(run(demoId,crypto.randomUUID()),/DENIED/);
    await assert.rejects(run(other,id),/DENIED/);
  } finally { await db.close(); }
});
