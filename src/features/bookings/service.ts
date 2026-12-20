import type { Query } from "../../lib/db";
import { createHash } from "node:crypto";
import { completion } from "../training/progress";
import { z } from "zod";
export class Issue extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
const forbidden = () =>
  new Issue(403, "FORBIDDEN", "This account cannot manage that lesson.");
const slot = z.object({
  preference:z.enum(["woman","any","specific"]).default("any"),
  startsAt: z.iso.datetime({ offset: true }),
  vehicleId: z.uuid(),
  instructorId: z.uuid(),
});
const create = slot.extend({
  enrollmentId: z.uuid(),
  kind: z.literal("practical").default("practical"),
});
// Exactly three hours before the lesson still qualifies for a refund of the credit.
export const late = (start: number, now: number) => start - now < 180 * 60000;
// The actor identifies the signed-in user. The path selects the requested operation and q runs SQL in this transaction.
export async function schedule(
  q: Query,
  actor: string,
  path: string,
  input: unknown,
  key?: string,
) {
  // Waitlist writes use the learner-only Supabase RPC. Never treat them as bookings.
  if (path === "waitlist") throw forbidden();
  const read = ["schedule", "availability"].includes(path);
  // Serialize booking changes so two requests cannot both reserve the same available instructor or vehicle.
  if (!read) await q("lock table bookings in share row exclusive mode");
  const profile = (await q("select * from profiles where id=$1", [actor]))
    .rows[0];
  const finish = /^bookings\/[^/]+\/complete$/.test(path);
  if (
    !profile ||
    !(
      finish ? ["admin", "instructor"] : ["admin", "staff", "learner"]
    ).includes(profile.role)
  )
    throw forbidden();
  const staff = ["admin", "staff"].includes(profile.role);
  const trial =
    (path === "availability" || path === "bookings") &&
    (input as { kind?: string } | null)?.kind === "trial";
  if (trial && !staff) throw forbidden();
  const enrollments = (
    await q(
      `select e.id,e.student_id,s.name,s.profile_id,c.name course,c.vehicle_type,e.duration_minutes,
 (select count(*)::int from lesson_credits where enrollment_id=e.id and state='available') credits
 from enrollments e join students s on s.id=e.student_id join courses c on c.id=e.course_id
 where e.status='active' and ($1 or s.profile_id=$2) order by s.name`,
      [staff, actor],
    )
  ).rows;
  // The request key identifies a retry. The hash checks that the retry still describes the same action.
  const hash = createHash("sha256")
    .update(JSON.stringify([path, input]))
    .digest("hex");
  if (!read) {
    if (!key || key.length > 128)
      throw new Issue(422, "KEY_REQUIRED", "Send an Idempotency-Key.");
    const old = (
      await q(
        "select * from request_log where actor_id=$1 and request_key=$2",
        [actor, key],
      )
    ).rows[0];
    if (old) {
      if (old.payload_hash !== hash)
        throw new Issue(409, "KEY_REUSED", "Request key already used.");
      return old.response;
    }
  }
  // Store the response with its request key so a repeated submission can return the original result.
  async function save(data: Record<string, unknown>) {
    await q("insert into request_log values($1,$2,$3,$4)", [
      actor,
      key,
      hash,
      JSON.stringify(data),
    ]);
    return data;
  }
  // Attendance is a separate workflow because it can consume a credit and create a payroll record.
  if (finish) {
    const id = z.uuid().parse(path.split("/")[1]);
    const data = z
      .union([
        completion.strict(),
        z.object({ present: z.literal(false) }).strict(),
      ])
      .parse(input);
    const b = (
      await q(
        `select b.*,i.hourly_rate_paise, b.ends_at<=now() ended,
      extract(epoch from b.ends_at-b.starts_at)/60 duration from bookings b join instructors i on i.id=b.instructor_id
      where b.id=$1 and ($2 or i.profile_id=$3) for update of b,i`,
        [id, staff, actor],
      )
    ).rows[0];
    if (!b) throw forbidden();
    if (
      b.status !== "confirmed" ||
      !b.ended ||
      !["practical", "trial", "extra","theory","simulator"].includes(b.kind)
    )
      throw new Issue(
        409,
        "NOT_ACTIVE",
        "Only finished, confirmed lessons can be recorded.",
      );
    const minutes = "actualMinutes" in data ? data.actualMinutes : 0;
    if (minutes > b.duration)
      throw new Issue(422, "INVALID", "Minutes exceed the scheduled duration.");
    if (minutes && b.hourly_rate_paise == null)
      throw new Issue(
        409,
        "RATE_REQUIRED",
        "Set the instructor rate before recording attendance.",
      );
    if (
      b.kind === "practical" &&
      !(
        await q(
          "update lesson_credits set state='consumed' where booking_id=$1 and state='reserved' returning id",
          [id],
        )
      ).rows.length
    )
      throw new Issue(409, "NO_CREDITS", "Missing reserved lesson credit.");
    const status = minutes ? "completed" : "absent";
    await q("update bookings set status=$2,actual_minutes=$3 where id=$1", [
      id,
      status,
      minutes,
    ]);
    if ("assessments" in data) {
      await q(
        "insert into payroll(booking_id,instructor_id,actual_minutes,rate_paise) values($1,$2,$3,$4)",
        [id, b.instructor_id, minutes, b.hourly_rate_paise],
      );
      for (const m of data.assessments)
        await q(
          "insert into assessments(booking_id,skill,rating,notes) values($1,$2,$3,$4)",
          [id, m.skill, m.rating, m.notes],
        );
    }
    await q("delete from training_drafts where booking_id=$1", [id]);
    await q(
      "delete from notifications where event_key=$1 and sent_at is null",
      ["lesson:" + id],
    );
    if (b.kind === "trial" && minutes)
      await q(
        "update enquiries set status='Trial Completed' where student_id=$1 and course_id=$2 and trial and status='Trial Scheduled' and converted_at is null",
        [b.student_id, b.trial_course_id],
      );
    return save({ status, teachingMinutes: minutes });
  }
  if (path === "schedule") {
    const lessons = (
      await q(
        `select b.id,b.instructor_id,b.instructor_preference,b.enrollment_id,b.starts_at,b.ends_at,s.name,i.name instructor,v.registration from bookings b join students s on s.id=b.student_id join vehicles v on v.id=b.vehicle_id join instructors i on i.id=b.instructor_id where ($1 or s.profile_id=$2) and b.status='confirmed' and b.ends_at>now() order by b.starts_at`,
        [staff, actor],
      )
    ).rows;
    return { profile, enrollments, lessons };
  }
  const [, id, action] = path.split("/");
  const prior = id
    ? (
        await q(
          "select * from bookings where id=$1 and status='confirmed' for update",
          [z.uuid().parse(id)],
        )
      ).rows[0]
    : null;
  if (prior?.room_id) throw forbidden();
  if (id && !prior)
    throw new Issue(409, "NOT_ACTIVE", "Lesson is no longer active.");
  // Trial lessons belong to an enquiry and can be cancelled before the learner has an enrollment.
  if (action === "cancel" && prior?.kind === "trial") {
    if (!staff) throw forbidden();
    if (+new Date(prior.starts_at) <= Date.now())
      throw new Issue(409, "STARTED", "This trial has started.");
    await q("update bookings set status='cancelled' where id=$1", [id]);
    await q("delete from notifications where event_key=$1", ["lesson:" + id]);
    await q(
      "update enquiries set status='Contacted' where student_id=$1 and course_id=$2 and trial and status='Trial Scheduled' and converted_at is null",
      [prior.student_id, prior.trial_course_id],
    );
    return save({ status: "cancelled", creditConsumed: false });
  }
  const request = trial
    ? z
        .object({
          studentId: z.uuid(),
          courseId: z.uuid(),
          date: read ? z.iso.date() : z.undefined().optional(),
        })
        .parse(input)
    : null;
  const data = request
    ? { date: request.date, enrollmentId: null }
    : read
      ? z.object({ date: z.iso.date(), enrollmentId: z.uuid() }).parse(input)
      : prior
        ? { enrollmentId: prior.enrollment_id }
        : create.parse(input);
  const e = request
    ? (
        await q(
          `select en.id enquiry_id,s.id student_id,s.profile_id,c.duration_minutes,c.vehicle_type,
          s.date_of_birth<=((now() at time zone 'Asia/Kolkata')::date-interval '18 years')::date eligible
    from enquiries en join students s on s.id=en.student_id join courses c on c.id=en.course_id
    where en.student_id=$1 and en.course_id=$2 and en.trial and en.converted_at is null order by en.created_at desc limit 1 for update of s`,
          [request.studentId, request.courseId],
        )
      ).rows[0]
    : enrollments.find((r) => r.id === data.enrollmentId);
  if (!e) throw forbidden();
  if (request && !e.eligible)
    throw new Issue(
      422,
      "AGE_REQUIRED",
      "Enter a date of birth confirming age 18 or older before scheduling a trial.",
    );
  if (
    request &&
    (
      await q(
        "select id from bookings where kind='trial' and student_id=$1 and trial_course_id=$2 and status='confirmed'",
        [request.studentId, request.courseId],
      )
    ).rows.length
  )
    throw new Issue(
      409,
      "TRIAL_BOOKED",
      "A trial is already booked for this course.",
    );
  const now = Date.now();
  if (prior && +new Date(prior.starts_at) <= now)
    throw new Issue(409, "STARTED", "This lesson has started.");
  // A move releases the old slot in this transaction. If the new slot fails, rollback restores the original booking and credit.
  const consumed = prior && late(+new Date(prior.starts_at), now);
  if (prior) {
    await q("update bookings set status='cancelled' where id=$1", [id]);
    await q(
      "update lesson_credits set state=case when $2 then 'consumed' else 'available' end,booking_id=case when $2 then booking_id else null end where booking_id=$1",
      [id, !!consumed],
    );
    await q("delete from notifications where event_key=$1", ["lesson:" + id]);
    if (action === "cancel")
      return save({
        status: "cancelled",
        creditConsumed: consumed,
        availableCredits: e.credits + (consumed ? 0 : 1),
      });
  }
  const selection = read ? null : slot.parse(input);
  // Adding 19,800,000 milliseconds shifts UTC to Pune time before extracting the calendar date.
  const day = selection
    ? new Date(Date.parse(selection.startsAt) + 19800000)
        .toISOString()
        .slice(0, 10)
    : "date" in data
      ? data.date
      : undefined;
  // Try starts every 15 minutes. Include pickup travel when checking shifts, leave and overlapping reservations.
  const options = (
    await q(
      `with times as (select t a,t+$2::int*interval '1 minute' b from generate_series($1::date+time '06:00',$1::date+time '20:00', interval '15 minutes') localtime_series(x) cross join lateral (select x at time zone 'Asia/Kolkata' t) tz)
 select a as "startsAt",b as "endsAt",i.id as "instructorId",v.id as "vehicleId",i.name instructor,v.registration vehicle,coalesce(i.ops->>'womanInstructor'='true',false) as "womanInstructor"
 from times cross join instructors i cross join vehicles v
 cross join (select pickup_buffer($4::uuid,$3::text) as travel) pickup
 where a-travel>now() and ((a at time zone 'Asia/Kolkata')::time - time '06:00')>=travel and b<= (($1::date+time '20:00') at time zone 'Asia/Kolkata')
 and v.status='available' and vehicle_eligible(v.vehicle_type,v.ops,a) and v.vehicle_type=$3 and $3=any(i.qualifications)
 and exists(select 1 from shifts where instructor_id=i.id and starts_at<=a-travel and ends_at>=b)
 and not exists(select 1 from leaves where instructor_id=i.id and starts_at<b and ends_at>a-travel)
 and not exists(select 1 from bookings where status='confirmed' and occupied_from<b and ends_at>a-travel and (vehicle_id=v.id or instructor_id=i.id or student_id=$4))
 order by a,i.name,v.registration`,
      [day, e.duration_minutes, e.vehicle_type, e.student_id],
    )
  ).rows;
  // Availability searches stop here. A booking request continues to check the exact selected resources.
  // Only office trial searches need fleet diagnostics. Keep reservation checks unchanged.
  if (!selection && trial && options.length === 0) {
    const fleet = (await q(
      `select count(*)::int as available,
              count(*) filter (where vehicle_eligible(vehicle_type,ops,
                ($1::date + time '12:00') at time zone 'Asia/Kolkata'))::int as eligible
       from vehicles where status='available' and vehicle_type=$2`,
      [day, e.vehicle_type],
    )).rows[0];
    if (!fleet.eligible) return {
      slots: options,
      reason: fleet.available ? "vehicle_checks" : "no_vehicle",
      vehicleType: e.vehicle_type,
    };
  }
  if (!selection) return { slots: options };
  // Recheck the exact time, instructor and vehicle because availability may have changed since the screen loaded.
  const chosen = options.find(
    (o) =>
      +new Date(o.startsAt) === Date.parse(selection.startsAt) &&
      o.instructorId === selection.instructorId &&
      o.vehicleId === selection.vehicleId,
  );
  if (!chosen || (selection.preference==='woman' && !chosen.womanInstructor))
    throw new Issue(
      409,
      "SLOT_CONFLICT",
      "Slot unavailable. Choose another time.",
    );
  if (request) {
    const bookingId = (
      await q(
        "insert into bookings(student_id,trial_course_id,instructor_id,vehicle_id,starts_at,ends_at,kind,instructor_preference) values($1,$2,$3,$4,$5,$6,'trial',$7) returning id",
        [
          request.studentId,
          request.courseId,
          chosen.instructorId,
          chosen.vehicleId,
          chosen.startsAt,
          chosen.endsAt,
          selection.preference,
        ],
      )
    ).rows[0].id;
    if (
      !(
        await q(
          "update enquiries set status='Trial Scheduled' where id=$1 and converted_at is null returning id",
          [e.enquiry_id],
        )
      ).rows.length
    )
      throw new Issue(409, "NOT_ACTIVE", "The enquiry was already converted.");
    return save({
      bookingId,
      status: "confirmed",
      startsAt: chosen.startsAt,
      endsAt: chosen.endsAt,
    });
  }
  // Reserve one available credit for this booking. Attendance later marks that credit as consumed.
  const credit = (
    await q(
      "select id from lesson_credits where enrollment_id=$1 and state='available' limit 1 for update",
      [e.id],
    )
  ).rows[0];
  if (!credit)
    throw new Issue(
      409,
      "NO_CREDITS",
      "No credits available. Contact staff for an extra lesson.",
    );
  const bookingId = (
    await q(
      "insert into bookings(enrollment_id,student_id,instructor_id,vehicle_id,starts_at,ends_at,instructor_preference) values($1,$2,$3,$4,$5,$6,$7) returning id",
      [
        e.id,
        e.student_id,
        chosen.instructorId,
        chosen.vehicleId,
        chosen.startsAt,
        chosen.endsAt,
        selection.preference,
      ],
    )
  ).rows[0].id;
  await q(
    "update lesson_credits set state='reserved',booking_id=$1 where id=$2",
    [bookingId, credit.id],
  );
  if (e.profile_id)
    await q(
      "insert into notifications(recipient_id,event_key,due_at,message) values($1,$2,$3::timestamptz-interval '24 hours','Lesson '||to_char($3::timestamptz at time zone 'Asia/Kolkata','DD Mon HH24:MI')||' IST with '||$4::text)",
      [
        e.profile_id,
        "lesson:" + bookingId,
        chosen.startsAt,
        chosen.instructor,
      ],
    );
  return save({
    bookingId,
    status: "confirmed",
    startsAt: chosen.startsAt,
    endsAt: chosen.endsAt,
    availableCredits: e.credits - (prior && !consumed ? 0 : 1),
  });
}
