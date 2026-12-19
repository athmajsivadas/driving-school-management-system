import type { Query } from "../../lib/db";
import type { Session } from "./api.server";
import { extraOffers, queries } from "./database";
import { currentStatus, day } from "../instructors/resources";
import { alerts } from "../maintenance/fleet";
import type { Metrics } from "../analytics/report";
import type { Completed } from "../payroll/earnings";
export async function overview(q: Query, actor: Session) {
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
  const billing = async () => ({
    invoices: await invoices(),
    offers: await extraOffers(q),
    enrollments: await rows<{ id: string; label: string }>(
      `select e.id,s.name||' · '||c.name label from enrollments e join students s on s.id=e.student_id join courses c on c.id=e.course_id where not exists(select 1 from invoices where enrollment_id=e.id and not is_extra)`,
    ),
  });
  if (actor.role === "staff")
    return { role: "staff" as const, ...(await billing()) };
  const lessons = await rows<{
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
    `select b.id,b.instructor_id "instructorId",b.vehicle_id "vehicleId",v.registration,s.name student,coalesce(s.pickup_location,'Pickup unrecorded') pickup,b.status,b.actual_minutes "actualMinutes",b.starts_at "startsAt",b.ends_at "endsAt",row_number() over(partition by b.enrollment_id order by b.starts_at)::int "lessonNumber",'' feedback from bookings b join vehicles v on v.id=b.vehicle_id join students s on s.id=b.student_id where b.status in ('confirmed','completed') and ($1::uuid is null or b.instructor_id=$1) order by b.starts_at`,
    instructor,
  );
  const records = await rows<Completed>(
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
  const accounts = await billing();
  const reservations = await rows<{vehicleId:string;startsAt:string;endsAt:string;releasedAt:null}>(
    'select vehicle_id "vehicleId",occupied_from "startsAt",ends_at "endsAt",null "releasedAt" from bookings where status=\'confirmed\'',
  );
  const incidents = await rows("select * from breakdowns");
  const history = await rows<{
    sourceId: string;
    vehicleId: string;
    category: string;
    amountPaise: number;
    incurredOn: string;
    description: string;
  }>(
    `select id "sourceId",vehicle_id "vehicleId",category,amount_paise "amountPaise",incurred_on::text "incurredOn",coalesce(details->>'notes',details->>'details',details->>'litres'||' L') description from fleet_events order by incurred_on desc`,
  );
  const usage = await rows<import("../maintenance/fleet").Usage>(
    `select id,vehicle_id "vehicleId",actual_driver_id "actualDriverId",instructor_id "instructorId",student_id "studentId",starts_at "startsAt",ends_at "endsAt" from vehicle_usage`,
  );
  const metrics: Metrics = {
    invoices: accounts.invoices,
    expenses: history
      .filter((e) => e.category !== "fine")
      .map((e) => ({
        vehicleId: e.vehicleId,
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
    teaching: lessons
      .filter((l) => l.status === "completed" && (l.actualMinutes ?? 0) > 0)
      .map((l) => ({
        name:
          data.instructors.find((i) => i.id === l.instructorId)?.name ??
          "Unknown",
        date: day(l.startsAt),
        minutes: l.actualMinutes ?? 0,
      })),
    breakdowns: incidents.map((b) => ({
      vehicle:
        data.vehicles.find((v) => v.id === b.vehicle_id)?.registration ??
        b.vehicle_id,
      date: day(b.reported_at),
    })),
    attempts: await rows<Metrics["attempts"][number]>(
      "select attempt_number as \"attemptNumber\",to_char(decided_at at time zone 'Asia/Kolkata','YYYY-MM-DD') date,result from rto_tests where result is not null",
    ),
    usage: [],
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
    history: history.map((h) => ({ ...h, date: h.incurredOn })),
    usage,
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
      lessonsToday: lessons.filter((l) => day(l.startsAt) === today).length,
      availableVehicles: data.vehicles.filter(
        (v) => currentStatus(v, reservations, now) === "available",
      ).length,
      activeInstructors: data.instructors.filter((i) => i.active).length,
      expiringLicences: (
        await one(
          "select count(*)::int n from licences where stage <> 'Passed' and expires_on between $1::date and $1::date+30",
          today,
        )
      ).n,
      fleetAlerts: alerts(data.vehicles, today).length,
    },
  };
}
