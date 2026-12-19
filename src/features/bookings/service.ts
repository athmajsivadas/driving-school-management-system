import type { Query } from "../../lib/db";
import { createHash } from "node:crypto";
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
  startsAt: z.iso.datetime({ offset: true }),
  vehicleId: z.uuid(),
  instructorId: z.uuid(),
});
const create = slot.extend({
  enrollmentId: z.uuid(),
  kind: z.literal("practical").default("practical"),
});
export const late = (start: number, now: number) => start - now < 180 * 60000;
export async function schedule(
  q: Query,
  actor: string,
  path: string,
  input: unknown,
  key?: string,
) {
  const read = ["schedule", "availability"].includes(path);
  if (!read) await q("lock table bookings in share row exclusive mode");
  const profile = (await q("select * from profiles where id=$1", [actor]))
    .rows[0];
  if (!profile || !["admin", "staff", "learner"].includes(profile.role))
    throw forbidden();
  const staff = profile.role !== "learner";
  const enrollments = (
    await q(
      `select e.id,e.student_id,s.name,s.profile_id,c.name course,c.vehicle_type,e.duration_minutes,
 (select count(*)::int from lesson_credits where enrollment_id=e.id and state='available') credits
 from enrollments e join students s on s.id=e.student_id join courses c on c.id=e.course_id
 where e.status='active' and ($1 or s.profile_id=$2) order by s.name`,
      [staff, actor],
    )
  ).rows;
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
  async function save(data: Record<string, unknown>) {
    await q("insert into request_log values($1,$2,$3,$4)", [
      actor,
      key,
      hash,
      JSON.stringify(data),
    ]);
    return data;
  }
  if (path === "schedule") {
    const lessons = (
      await q(
        `select b.id,b.enrollment_id,b.starts_at,b.ends_at,s.name,i.name instructor,v.registration from bookings b join students s on s.id=b.student_id join vehicles v on v.id=b.vehicle_id join instructors i on i.id=b.instructor_id where ($1 or s.profile_id=$2) and b.status='confirmed' and b.ends_at>now() order by b.starts_at`,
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
  if (id && !prior)
    throw new Issue(409, "NOT_ACTIVE", "Lesson is no longer active.");
  const data = read
    ? z.object({ date: z.iso.date(), enrollmentId: z.uuid() }).parse(input)
    : prior
      ? { enrollmentId: prior.enrollment_id }
      : create.parse(input);
  const e = enrollments.find((r) => r.id === data.enrollmentId);
  if (!e) throw forbidden();
  const now = Date.now();
  if (prior && +new Date(prior.starts_at) <= now)
    throw new Issue(409, "STARTED", "This lesson has started.");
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
  const day = selection
    ? new Date(Date.parse(selection.startsAt) + 19800000)
        .toISOString()
        .slice(0, 10)
    : "date" in data
      ? data.date
      : undefined;
  const options = (
    await q(
      `with times as (select t a,t+$2::int*interval '1 minute' b from generate_series($1::date+time '06:00',$1::date+time '20:00', interval '15 minutes') localtime_series(x) cross join lateral (select x at time zone 'Asia/Kolkata' t) tz)
 select a as "startsAt",b as "endsAt",i.id as "instructorId",v.id as "vehicleId",i.name instructor,v.registration vehicle
 from times cross join instructors i cross join vehicles v
 where a>now() and b<= (($1::date+time '20:00') at time zone 'Asia/Kolkata')
 and v.status='available' and v.vehicle_type=$3 and $3=any(i.qualifications)
 and exists(select 1 from shifts where instructor_id=i.id and starts_at<=a and ends_at>=b)
 and not exists(select 1 from leaves where instructor_id=i.id and starts_at<b and ends_at>a)
 and not exists(select 1 from bookings where status='confirmed' and starts_at<b and ends_at>a and (vehicle_id=v.id or instructor_id=i.id or student_id=$4))
 order by a,i.name,v.registration`,
      [day, e.duration_minutes, e.vehicle_type, e.student_id],
    )
  ).rows;
  if (!selection) return { slots: options };
  const chosen = options.find(
    (o) =>
      +new Date(o.startsAt) === Date.parse(selection.startsAt) &&
      o.instructorId === selection.instructorId &&
      o.vehicleId === selection.vehicleId,
  );
  if (!chosen)
    throw new Issue(
      409,
      "SLOT_CONFLICT",
      "Slot unavailable. Choose another time.",
    );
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
      "insert into bookings(enrollment_id,student_id,instructor_id,vehicle_id,starts_at,ends_at) values($1,$2,$3,$4,$5,$6) returning id",
      [
        e.id,
        e.student_id,
        chosen.instructorId,
        chosen.vehicleId,
        chosen.startsAt,
        chosen.endsAt,
      ],
    )
  ).rows[0].id;
  await q(
    "update lesson_credits set state='reserved',booking_id=$1 where id=$2",
    [bookingId, credit.id],
  );
  if (e.profile_id)
    await q(
      "insert into notifications(recipient_id,event_key,due_at,message) values($1,$2,$3::timestamptz-interval '24 hours',$4)",
      [
        e.profile_id,
        "lesson:" + bookingId,
        chosen.startsAt,
        "Upcoming lesson with " + chosen.instructor,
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
