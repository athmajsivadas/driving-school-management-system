import test from "node:test";
import assert from "node:assert/strict";
import { fixture, demoId, type Query } from "../src/lib/db";
import { schedule } from "../src/features/bookings/service";
import { execute, queries } from "../src/features/finance/database";
import { overview } from "../src/features/finance/overview";
import { operations } from "../src/features/finance/http";
import { schemas, type Action } from "../src/features/finance/api.server";
test("operations route rejects anonymous requests", async () => {
  assert.equal(
    (
      await operations(
        new Request("http://localhost/api/operations"),
        "overview",
      )
    ).status,
    401,
  );
});
test("operations share planner records, payment locks, role checks and incident recovery", async (t) => {
  const db = await fixture();
  const run = <T>(fn: (q: Query) => Promise<T>) =>
    db.transaction((tx) => fn((s, p) => tx.query(s, p)));
  const actor = { role: "admin", id: demoId };
  const write = (
    a: Action,
    b: unknown,
    id: string | null = null,
    k: string = crypto.randomUUID(),
  ) =>
    run((q) =>
      execute(q, actor, a, id, schemas[a].parse(b), k),
    ) as Promise<any>;
  try {
    await db.query(
      "update enrollments set terms=jsonb_build_object('taxBasisPoints',0)",
    );
    const state = await run((q) => overview(q, actor));
    assert.equal(state.role, "admin");
    assert.equal(state.snapshot.activeInstructors, 10);
    assert.equal(state.snapshot.dualControlCars, 12);
    assert.equal(state.snapshot.scooters, 6);
    assert.equal(state.snapshot.availableVehicles, 18);
    const enrollmentId = (
      await db.query<{ id: string }>(
        "select e.id from enrollments e join courses c on e.course_id=c.id where c.vehicle_type='car' limit 1",
      )
    ).rows[0].id;
    const date = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    const options = () =>
      run((q) =>
        schedule(q, demoId, "availability", { date, enrollmentId }),
      ) as Promise<any>;
    const slot = (await options()).slots[0];
    const { bookingId } = await run((q) =>
      schedule(
        q,
        demoId,
        "bookings",
        {
          ...slot,
          startsAt: new Date(slot.startsAt).toISOString(),
          enrollmentId,
        },
        "book",
      ),
    );
    await t.test(
      "one payment after retry and rollback on changed amount",
      async () => {
        const { invoiceId } = await write("invoices", { enrollmentId });
        const pay = (amountPaise: number, key: string) =>
          write("payments", { amountPaise, method: "upi" }, invoiceId, key);
        const first = await pay(10000, "payment");
        assert.deepEqual(await pay(10000, "payment"), first);
        await assert.rejects(pay(20000, "payment"), /KEY_REUSED/);
        await assert.rejects(pay(2000000, "another"), /OVERPAYMENT/);
        assert.equal(
          (await run((q) => queries(q).invoices()))[0].payments.length,
          1,
        );
        await assert.rejects(
          run((q) =>
            execute(
              q,
              { id: demoId, role: "instructor" },
              "payments",
              invoiceId,
              {},
              "x",
            ),
          ),
          /FORBIDDEN/,
        );
      },
    );
    await t.test(
      "breakdown, duplicate, protected credit and repair",
      async () => {
        const incident = () =>
          write("breakdowns", { details: "Flat tyre" }, slot.vehicleId);
        const learner = crypto.randomUUID();
        await db.query(
          "insert into profiles values($1,'Test learner','learner')",
          [learner],
        );
        await db.query(
          "update students set profile_id=$1 where id=(select student_id from bookings where id=$2)",
          [learner, bookingId],
        );
        const r = await incident();
        const visible = await run((q) => schedule(q, learner, "schedule", {}));
        assert.equal(visible.lessons.length, 1);
        assert.notEqual(visible.lessons[0].registration, slot.vehicle);
        assert.equal(
          (
            await db.query(
              "select id from notifications where recipient_id=$1 and event_key like 'vehicle:%'",
              [learner],
            )
          ).rows.length,
          1,
        );
        assert.equal(r.reassignedCount, 1);
        assert.equal(r.unresolvedCount, 0);
        assert.notEqual(r.lessons[0].replacementId, slot.vehicleId);
        assert.deepEqual(await incident(), r);
        assert.equal(
          (await options()).slots.some(
            (s: any) => s.vehicleId === slot.vehicleId,
          ),
          false,
        );
        assert.equal(
          (
            await db.query<{ state: string }>(
              "select state from lesson_credits where booking_id=$1",
              [bookingId],
            )
          ).rows[0].state,
          "reserved",
        );
        assert.equal(
          (
            await db.query<{ status: string }>(
              "select status from bookings where id=$1",
              [bookingId],
            )
          ).rows[0].status,
          "confirmed",
        );
        await write("repair", {
          breakdownId: r.breakdownId,
          notes: "Repaired",
        });
        assert.ok(
          (await options()).slots.some(
            (s: any) => s.vehicleId === slot.vehicleId,
          ),
        );
      },
    );
    await t.test("pending leave does not block until approved", async () => {
      const { id } = await write("leaves", {
        instructorId: slot.instructorId,
        startsAt: new Date(slot.startsAt).toISOString(),
        endsAt: new Date(slot.endsAt).toISOString(),
        kind: "leave",
      });
      assert.equal((await db.query("select * from leaves")).rows.length, 0);
      await write("decision", { leaveId: id, status: "approved" });
      assert.equal((await db.query("select * from leaves")).rows.length, 1);
    });
    await t.test("fleet costs and directory writes persist", async () => {
      const { id } = await write("instructors", {
        name: "Demo",
        qualifications: ["car"],
        active: true,
        phone: "0000000000",
        experienceYears: 2,
        preferences: "",
      });
      await write("shifts", {
        instructorId: id,
        from: date,
        weekdays: [0, 1, 2, 3, 4, 5, 6],
        start: "06:00",
        end: "13:00",
      });
      const vehicleId = slot.vehicleId;
      await write("fuel", {
        vehicleId,
        amountPaise: 3000,
        odometer: 123,
        litres: 2,
        filledAt: new Date().toISOString(),
      });
      await write("service", {
        vehicleId,
        amountPaise: 2000,
        servicedOn: date,
        notes: "Oil",
        serviceDueOn: date,
        serviceDueKm: 5000,
      });
      const summary = await run((q) => overview(q, actor));
      assert.equal(summary.role, "admin");
      assert.equal(summary.metrics.expenses.length, 2);
      assert.equal(
        summary.data.shifts.filter((s) => s.instructorId === id).length,
        7,
      );
    });
  } finally {
    await db.close();
  }
});

test("extra lesson requires a current quote and grants a single credit on settlement", async () => {
  const db = await fixture();
  try {
    await db.exec("set school.extra_paise='45000'; update enrollments set terms=jsonb_build_object('taxBasisPoints',1000); update lesson_credits set state='consumed'");
    const actor={role:"staff",id:demoId};
    const run=(action:Action,body:unknown,target:string|null=null,key:string=crypto.randomUUID()) =>
      db.transaction(tx=>execute((s,p)=>tx.query(s,p),actor,action,target,schemas[action].parse(body),key)) as Promise<any>;
    const enrollmentId=(await db.query<{id:string}>("select id from enrollments limit 1")).rows[0].id;
    const warnings=async()=>{
      const state=await db.transaction(tx=>overview((s,p)=>tx.query(s,p),actor));
      assert.ok(state.role==="staff");
      return state.extraWarnings;
    };
    assert.equal((await warnings()).length,0);
    await db.exec("set school.extra_paise=''");
    assert.match((await warnings())[0].reason,/configure/);
    await db.exec("set school.extra_paise='45000'");
    const order={enrollmentId,confirmed:true,amountPaise:49500};
    await assert.rejects(run("extras",{...order,amountPaise:1}));
    const key=crypto.randomUUID();
    const {invoiceId}=await run("extras",order,null,key);
    assert.equal((await run("extras",order,null,key)).invoiceId,invoiceId);
    assert.equal((await warnings())[0].invoiceId,invoiceId);
    await assert.rejects(run("extras",order));
    const count=async()=> (await db.query("select * from lesson_credits where source='extra' and state='available'")).rows.length;
    await run("payments",{method:"cash",amountPaise:45000},invoiceId);
    assert.equal(await count(),0);
    const pay=()=>run("payments",{method:"cash",amountPaise:4500},invoiceId,"settlement-123");
    await pay();
    await pay();
    assert.equal(await count(),1);
  } finally { await db.close(); }
});

test("trial numbering starts at one per learner and excludes cancelled lessons",async()=>{
 const db=await fixture();
 try{
  await db.exec(`insert into bookings(student_id,trial_course_id,vehicle_id,instructor_id,starts_at,ends_at,kind,status)
   select e.student_id,e.course_id,v.id,i.id,now()-n*interval '2 hours',now()-n*interval '2 hours'+interval '1 hour','trial',
    case when n=3 then 'cancelled' else 'completed' end
   from enrollments e cross join (select id from vehicles limit 1) v cross join (select id from instructors limit 1) i cross join generate_series(1,3) n`);
  const state=await db.transaction(tx=>overview((s,p)=>tx.query(s,p),{id:demoId,role:"admin"}));
  assert.ok(state.role==="admin");
  assert.deepEqual(state.lessons.map(l=>l.lessonNumber).sort(),[1,1,1,2,2,2]);
 }finally{await db.close()}
});

test("compact overview preserves report metrics and does not expose details to unrelated roles",async()=>{
 const db=await fixture();
 try{
   const readView=(role:string,summary:boolean)=>db.transaction(tx=>overview((s,p)=>tx.query(s,p),{id:demoId,role},summary));
   const full=await readView("admin",false),compact=await readView("admin",true);
   assert.ok(full.role==="admin"&&compact.role==="admin");
   assert.deepEqual(compact.metrics,full.metrics);
   assert.deepEqual(compact.snapshot,full.snapshot);
   assert.ok(full.enrollments.length>0);
   assert.equal(compact.enrollments.length,0);
   await assert.rejects(readView("guardian",true),/FORBIDDEN/);
 }finally{await db.close()}
});
