import type { Query } from "../../lib/db";
import type { Session } from "./api.server";
import { extraOffers, queries } from "./database";
import { compliant, currentStatus, day } from "../instructors/resources";
import { alerts } from "../maintenance/fleet";
import type { Metrics } from "../analytics/report";
import type { Completed } from "../payroll/earnings";
// Build the operations response for this role. Staff, instructors and owners need different records.
export async function overview(q: Query, actor: Session, summary=false) {
  const { rows, one, roster, invoices } = queries(q);
  const now = new Date().toISOString(),
    today = day(now);
  if (!["admin", "staff", "instructor"].includes(actor.role))
    throw Error("FORBIDDEN");
  const instructor =
    actor.role === "instructor"
      ? (await one("select id from instructors where profile_id=$1", actor.id))
          .id
      : null;
  const extraWarnings:{label:string;reason:string;invoiceId?:string}[]=[];
  const billing = async () => ({
    invoices: await invoices(),
    offers: await extraOffers(q,extraWarnings),
    extraWarnings,
    extraPrice:(await rows<{price:number;tax:number}>("select price_paise price,tax_bps tax from extra_lesson_price"))[0]??null,
    enrollments: await rows<{ id: string; label: string; needsTax: boolean }>(
      `select e.id,(e.terms->>'taxBasisPoints' is null) as "needsTax",s.name||' · '||c.name label from enrollments e join students s on s.id=e.student_id join courses c on c.id=e.course_id where not exists(select 1 from invoices where enrollment_id=e.id and not is_extra)`,
    ),
  });
  if (actor.role === "staff")
    return { role: "staff" as const, vehicles: await queries(q).readVehicles(), ...(await billing()) };
  const compact = summary && !instructor;
  const lessons = compact ? [] : await rows<{
    id: string;
    instructorId: string;
    vehicleId: string;
    registration: string;
    student: string;
    pickup: string;
    status: string;
    actualMinutes: number | null;
    startsAt: string;
    endsAt: string;
    lessonNumber: number;
    feedback: string;
  }>(
    `select b.id,b.instructor_id "instructorId",b.vehicle_id "vehicleId",v.registration,s.name student,coalesce(s.pickup_location,'Pickup unrecorded') pickup,b.status,b.actual_minutes "actualMinutes",b.starts_at "startsAt",b.ends_at "endsAt",row_number() over(partition by b.student_id,b.enrollment_id,b.trial_course_id order by b.starts_at,b.id)::int "lessonNumber",coalesce((select string_agg(a.skill||' '||a.rating||'/5 '||coalesce(a.notes,''), ' · ' order by a.skill)
      from assessments a where a.booking_id=(
        select prior.id from bookings prior where prior.student_id=b.student_id and prior.status='completed'
          and prior.ends_at<=b.starts_at and exists(select 1 from assessments mark where mark.booking_id=prior.id)
        order by prior.ends_at desc limit 1)), '') feedback from bookings b join vehicles v on v.id=b.vehicle_id join students s on s.id=b.student_id where b.kind <> 'rto' and b.status in ('confirmed','completed') and ($1::uuid is null or b.instructor_id=$1) order by b.starts_at`,
    instructor,
  );
  const records = compact ? [] : await rows<Completed>(
    `select p.booking_id "bookingId",p.instructor_id "instructorId",p.actual_minutes "actualMinutes",p.rate_paise "ratePaise",p.paid_at "paidAt",b.status,to_char(b.starts_at at time zone 'Asia/Kolkata','YYYY-MM-DD') date from payroll p join bookings b on b.id=p.booking_id where ($1::uuid is null or p.instructor_id=$1)`,
    instructor,
  );
  if (instructor)
    return {
      role: "instructor" as const,
      instructor,
      lessons,
      records,
      now,
      today,
    };
  const data = await roster();
  const accounts = compact ? {invoices:[],offers:[],extraWarnings,extraPrice:null,enrollments:[]} : await billing();
  // Include RTO blocks in vehicle availability without counting them as lessons.
  const reservations = await rows<{vehicleId:string;startsAt:string;endsAt:string;releasedAt:null}>(
    `select vehicle_id "vehicleId",occupied_from "startsAt",ends_at "endsAt",null "releasedAt"
     from bookings where status='confirmed' and ends_at>now()`
  );
  const incidents = await rows("select * from breakdowns");
  const history = await rows<{
    sourceId: string;
    vehicleId: string;
    category: string;
    amountPaise: number;
    incurredOn: string;
    schoolFine:boolean;
    description: string;
  }>(
    `select details->>'bearer'='school' "schoolFine",id "sourceId",vehicle_id "vehicleId",category,amount_paise "amountPaise",incurred_on::text "incurredOn",coalesce(details->>'notes',details->>'details',details->>'litres'||' L') description from fleet_events order by incurred_on desc`,
  );
  const usage = compact ? [] : await rows<import("../maintenance/fleet").Usage>(
    `select id,vehicle_id "vehicleId",actual_driver_id "actualDriverId",instructor_id "instructorId",student_id "studentId",starts_at "startsAt",ends_at "endsAt" from vehicle_usage`,
  );
  const metrics: Metrics = {
    payrollLines:await rows("select (b.starts_at at time zone 'Asia/Kolkata')::date::text date,(p.actual_minutes::bigint*p.rate_paise+30)/60 amount from payroll p join bookings b on b.id=p.booking_id where b.status='completed'"),
    drives:await rows("select v.registration vehicle,(b.starts_at at time zone 'Asia/Kolkata')::date::text date from bookings b join vehicles v on v.id=b.vehicle_id where b.status='completed' and b.kind in ('practical','extra','trial')"),
    invoices: compact ? await invoices() : accounts.invoices,
    expenses: history
      .filter((e) => e.category !== "fine"||e.schoolFine)
      .map((e) => ({
        vehicleId: data.vehicles.find(v=>v.id===e.vehicleId)?.registration??e.vehicleId,
        category: e.category,
        sourceId: e.sourceId,
        amountPaise: e.amountPaise,
        incurredOn: e.incurredOn,
      })),
    enquiries: await rows(
      'select id,created_at "createdAt",converted_at "convertedAt" from enquiries',
    ),
    enrollments: await rows(
      "select to_char(created_at at time zone 'Asia/Kolkata','YYYY-MM-DD') date from enrollments",
    ),
    teaching: await rows<Metrics["teaching"][number]>(
      `select i.name,to_char(b.starts_at at time zone 'Asia/Kolkata','YYYY-MM-DD') date,
        sum(b.actual_minutes)::int minutes
        from bookings b join instructors i on i.id=b.instructor_id
        where b.status='completed' and b.kind<>'rto' and b.actual_minutes>0
        group by i.name,to_char(b.starts_at at time zone 'Asia/Kolkata','YYYY-MM-DD')`
    ),
    breakdowns: incidents.map((b) => ({
      vehicle:
        data.vehicles.find((v) => v.id === b.vehicle_id)?.registration ??
        b.vehicle_id,
      date: day(b.reported_at),
    })),
    attempts: await rows<Metrics["attempts"][number]>(
      "select attempt_number as \"attemptNumber\",to_char(decided_at at time zone 'Asia/Kolkata','YYYY-MM-DD') date,result from rto_tests where result is not null",
    ),
    usage: await rows<Metrics["usage"][number]>(
      `select v.registration vehicle,c.service_day::text date,c.available_minutes "availableMinutes",
       coalesce(round(sum(extract(epoch from u.ends_at-u.starts_at))/60),0)::int "usedMinutes"
       from vehicle_capacity c join vehicles v on v.id=c.vehicle_id
       left join vehicle_usage u on u.vehicle_id=c.vehicle_id and (u.starts_at at time zone 'Asia/Kolkata')::date=c.service_day
       group by v.registration,c.service_day,c.available_minutes`
    ),
  };
  return {
    role: "admin" as const,
    ...accounts,
    data,
    now,
    today,
    lessons,
    records,
    reservations,
    history: compact ? [] : history.map((h) => ({ ...h, date: h.incurredOn })),
    usage,
    drivingSessions:compact ? [] : await rows<{id:string;vehicleId:string;student:string;instructor:string;startsAt:string;endsAt:string;learnerLinked:boolean;instructorLinked:boolean}>(
      `select b.id,b.vehicle_id "vehicleId",s.name student,i.name instructor,b.starts_at "startsAt",b.ends_at "endsAt",
       s.profile_id is not null "learnerLinked",i.profile_id is not null "instructorLinked"
       from bookings b join students s on s.id=b.student_id join instructors i on i.id=b.instructor_id
       where b.status='completed' and b.kind in ('practical','trial','extra') order by b.starts_at desc`
    ),
    metrics,
    open: Object.fromEntries(
      incidents
        .filter((b) => !b.resolved_at)
        .map((b) => [b.vehicle_id, b.outcome]),
    ),
    snapshot: {
      activeStudents: (
        await one("select count(*)::int n from students where status='active'")
      ).n,
      lessonsToday: compact ? (await one(
        "select count(*)::int n from bookings where kind<>'rto' and status in ('confirmed','completed') and starts_at>=($1::date::timestamp at time zone 'Asia/Kolkata') and starts_at<(($1::date+1)::timestamp at time zone 'Asia/Kolkata')", today
      )).n : lessons.filter((l) => day(l.startsAt) === today).length,
      availableVehicles: data.vehicles.filter(
        (v) => compliant(v,today) && currentStatus(v, reservations, now) === "available",
      ).length,
      dualControlCars: data.vehicles.filter(
        (v) => v.vehicleType === "car" && v.dualControl,
      ).length,
      scooters: data.vehicles.filter((v) => v.vehicleType === "scooter").length,
      activeInstructors: data.instructors.filter((i) => i.active).length,
      expiringLicences: (
        await one(
          "select count(*)::int n from licences where archived_at is null and stage <> 'Passed' and issued_on is not null and least(expires_on,(issued_on+interval '6 months')::date) between $1::date and $1::date+30",
          today,
        )
      ).n,
      fleetAlerts: alerts(data.vehicles, today).length,
    },
  };
}
