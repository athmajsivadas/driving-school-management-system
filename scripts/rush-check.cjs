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
    await clients[0].query("begin");
    await clients[0].query("lock table bookings in exclusive mode");
    const started=performance.now();
    const waiting=clients[1].query("begin; lock table bookings in exclusive mode; commit");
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
