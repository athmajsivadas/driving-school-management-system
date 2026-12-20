// Independent database sessions compete for the same lesson slots to check for double bookings.
const { Client } = require("pg"),
  fs = require("fs"),
  assert = require("node:assert/strict");
// Only create and drop a new disposable database on a local test cluster.
const cfg = {
  host: "127.0.0.1",
  port: Number(process.env.PGPORT || 5432),
  user: process.env.PGUSER || "postgres",
  database: "postgres",
};

(async () => {
  const setup = new Client(cfg);
  await setup.connect();
  cfg.database = "fg_rush_" + crypto.randomUUID().replaceAll("-", "");
  try {
    await setup.query("create database " + cfg.database);
  } catch (e) {
    await setup.end();
    throw e;
  }
  const clients = Array.from({ length: 15 }, () => new Client(cfg));
  try {
    await Promise.all(clients.map((c) => c.connect()));
    const db = clients[0];
    await db.query(
      "create schema auth;create function auth.uid() returns uuid language sql as $$select current_setting('request.jwt.claim.sub',true)::uuid$$",
    );
    for (const file of fs.readdirSync("supabase/migrations").sort())
      await db.query(fs.readFileSync("supabase/migrations/" + file, "utf8"));
    const date = (
      await db.query(
        "select (date_trunc('week',now() at time zone 'Asia/Kolkata')::date+7)::text d",
      )
    ).rows[0].d;
    await db.query(`insert into instructors(name,qualifications) select 'Teacher '||n,case when n<=3 then array['car','scooter'] when n<=8 then array['car'] else array['scooter'] end from generate_series(1,10)n;
insert into vehicles(registration,vehicle_type,status) select 'Vehicle '||n,case when n<=12 then 'car' else 'scooter' end,case when n=1 then 'maintenance' else 'available' end from generate_series(1,18)n;
update vehicles set ops=jsonb_build_object('dualControl',vehicle_type='car','insurance','Test policy','insuranceExpiresOn','2099-12-31','documentExpiresOn','2099-12-31','serviceDueOn','2099-12-31','odometer',0,'serviceDueKm',5000);
insert into shifts(instructor_id,starts_at,ends_at) select id,a,a+interval '7 hours' from (select id,'${date}T06:00:00+05:30'::timestamptz+case when split_part(name,' ',2)::int%2=0 then interval '7 hours' else interval '0 hours' end a from instructors) x;
insert into leaves(instructor_id,starts_at,ends_at) select i.id,starts_at,ends_at from instructors i join shifts s on s.instructor_id=i.id where name='Teacher 1';
insert into profiles select gen_random_uuid(),n::text,'learner' from generate_series(1,15)n;
insert into students(name,profile_id,phone,has_ll,has_dl,status,pickup_location) select display_name,id,display_name,true,false,'active',case when display_name::int%2=1 then 'Test gate' end from profiles;
insert into enquiries(student_id,course_id,source,vehicle,status) select s.id,c.id,'Phone',c.vehicle_type,'Converted' from students s join courses c on c.name=case when s.name::int<=10 then 'Car Learner' else 'Two-Wheeler' end;
insert into enrollments(student_id,enquiry_id,course_id,price_paise,duration_minutes,practical_count,simulator_count,terms) select e.student_id,e.id,c.id,c.price_paise,c.duration_minutes,c.practical_count,c.simulator_count,'{}' from enquiries e join courses c on e.course_id=c.id;
insert into lesson_credits(enrollment_id) select id from enrollments cross join lateral generate_series(1,practical_count)`);
    const ids = (
      await db.query(
        "select e.id,s.profile_id from students s join enrollments e on e.student_id=s.id order by s.name::int",
      )
    ).rows;
    const call = async (i, path, payload) =>
      (
        await clients[i].query("select firstgear_schedule($1,$2,$3) data", [
          path,
          payload,
          crypto.randomUUID(),
        ])
      ).rows[0].data;
    const time = Date.parse(date + "T07:00:00+05:30");
    const picks = await Promise.all(
      clients.map(async (c, i) => {
        await c.query("select set_config('request.jwt.claim.sub',$1,false)", [
          ids[i].profile_id,
        ]);
        await c.query("set role authenticated");
        const { slots } = await call(i, "availability", {
          date,
          enrollmentId: ids[i].id,
        });
        assert(
          !slots.some(
            (s) => s.instructor === "Teacher 1" || s.vehicle === "Vehicle 1",
          ),
        );
        const options = slots.filter((s) => Date.parse(s.startsAt) === time);
        const pick = options.find(
          (s) =>
            s.instructor === "Teacher " + (i < 10 ? [3, 5, 7][i % 3] : 9) &&
            s.vehicle === "Vehicle " + (i < 10 ? 2 + (i % 3) : 13),
        );
        assert(pick);
        assert.equal(
          Date.parse(pick.endsAt) - time,
          (i < 10 ? 45 : 30) * 60000,
        );
        return { ...pick, enrollmentId: ids[i].id };
      }),
    );
    const result = await Promise.allSettled(
      picks.map((s, i) => call(i, "bookings", s)),
    );
    assert.equal(result.filter((r) => r.status === "fulfilled").length, 4);
    assert.equal(
      result.filter((r) => r.reason?.message === "SLOT_CONFLICT").length,
      11,
    );
    await db.query("reset role");
    const summary = (
      await db.query(
        "select count(*) booked,count(distinct vehicle_id) vehicles,count(distinct instructor_id) teachers,(select count(*) from lesson_credits where state='reserved') credits,(select count(*) from notifications) reminders from bookings",
      )
    ).rows[0];
    assert.deepEqual(Object.values(summary).map(Number), [4, 4, 4, 4, 4]);
    console.log(summary);
    const loser = result.findIndex((r) => r.status === "rejected");
    const later = (
      await call(loser, "availability", { date, enrollmentId: ids[loser].id })
    ).slots;
    assert(later.some((s) => Date.parse(s.startsAt) > time));
    console.log("11 conflicts, later alternative available");
    await clients[1].query("reset role");
    await raceExtras(clients.slice(0, 2), ids[loser].id);
    await clients[0].query("begin");
    await clients[0].query("lock table bookings in share row exclusive mode");
    const started=performance.now();
    const waiting=clients[1].query("begin; lock table bookings in share row exclusive mode; commit");
    await new Promise(resolve=>setTimeout(resolve,100));
    await clients[0].query("commit");
    await waiting;
    console.log("Booking lock elapsed ms (100 ms deliberate hold)",Math.round(performance.now()-started));
  } finally {
    await Promise.all(clients.map((c) => c.end()));
    await setup.query("drop database " + cfg.database);
    await setup.end();
  }
})().catch((e) => {
  console.error(e.code || e.name);
  process.exitCode = 1;
});

// Run the actual billing service on two independent local connections.
async function raceExtras(pair, enrollmentId) {
  require("tsx/cjs");
  const { execute } = require("../src/features/finance/database.ts");
  const actor = {id:crypto.randomUUID(), role:"admin"};
  const [db] = pair;
  await db.query("insert into profiles values ($1,'Office','admin')",[actor.id]);
  await db.query("update enrollments set status='completed' where id=$1",[enrollmentId]);
  await db.query("update lesson_credits set state='consumed' where enrollment_id=$1",[enrollmentId]);
  await db.query("insert into extra_lesson_price(price_paise,tax_bps,updated_by) values(45000,0,$1)",[actor.id]);
  await db.query(`with l as (
    insert into licences(student_id,stage) select student_id,'Further training' from enrollments where id=$1 returning *
  ), b as (
    insert into bookings(student_id,vehicle_id,starts_at,ends_at,kind,status)
    select l.student_id,v.id,now()-interval '1 hour',now(),'rto','completed' from l cross join vehicles v limit 1 returning id
  ) insert into rto_tests(licence_id,booking_id,attempt_number,result,decided_at)
    select l.id,b.id,1,'fail',now() from l,b`,[enrollmentId]);
  async function compete(action, target, body, error) {
    const results = await Promise.allSettled(pair.map(async c=>{
      await c.query("begin");
      try {
        const value=await execute((s,p)=>c.query(s,p),actor,action,target,body,crypto.randomUUID());
        await c.query("commit");
        return value;
      } catch(e) {
        await c.query("rollback");
        throw e;
      }
    }));
    assert.deepEqual(results.filter(r=>r.status==="rejected").map(r=>r.reason.message),[error]);
    return results.find(r=>r.status==="fulfilled").value;
  }
  const {invoiceId}=await compete("extras",null,{enrollmentId,amountPaise:45000,confirmed:true},"INVALID_INPUT");
  await compete("payments",invoiceId,{method:"cash",amountPaise:45000},"OVERPAYMENT");
  assert.equal((await db.query("select id from lesson_credits where extra_invoice_id=$1",[invoiceId])).rowCount,1);
  assert.equal((await db.query("select id from payments where invoice_id=$1",[invoiceId])).rowCount,1);
  console.log("Concurrent post-course extras: one invoice, one payment, one credit");
}
