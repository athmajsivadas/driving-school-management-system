import { share } from "../analytics/sharing";
import { allowedSize } from "../enrollment/documents";
import { charge, paise, totals } from "./ledger";
import { schedule } from "../bookings/service";
import { z } from "zod";
import type { Query } from "../../lib/db";
import { queries } from "./database";
const uuid = z.string().uuid(),
  label = z.string().trim().min(1).max(120);
const instant = z
  .string()
  .regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/)
  .transform((t) => t + "+05:30");
function requireAccess(value: boolean) {
  if (!value) throw Error("FORBIDDEN");
}
export async function desk(
  q: Query,
  actor: string,
  body: Record<string, unknown>,
) {
  const { one, rows } = queries(q);
  const role = (await rows("select role from profiles where id=$1", actor))[0]
    ?.role;
  const owner = role === "admin",
    office = owner || role === "staff";
  requireAccess(office || role === "instructor");
  const action = body.action;
  if (action !== "read")
    await q("lock table bookings in share row exclusive mode");
  if (action === "room") {
    requireAccess(office);
    return one(
      "insert into firstgear_private.rooms(name,kind) values($1,$2) returning id",
      label.parse(body.name),
      z.enum(["theory", "simulator"]).parse(body.kind),
    );
  }
  if (action === "allocate") {
    requireAccess(office);
    return one(
      `insert into bookings(enrollment_id,student_id,instructor_id,room_id,kind,starts_at,ends_at)
 select e.id,e.student_id,i.id,r.id,r.kind,t.a,t.b from enrollments e join courses c on c.id=e.course_id
 cross join instructors i cross join firstgear_private.rooms r
 cross join (select $4::timestamptz a,$4::timestamptz+interval '30 minutes' b)t
 where e.id=$1 and i.id=$2 and r.id=$3 and e.status='active' and t.a>now()
 and (t.a at time zone 'Asia/Kolkata')::time between '06:00' and '19:30'
 and exists(select from shifts where instructor_id=i.id and starts_at<=t.a and ends_at>=t.b)
 and not exists(select from leaves where instructor_id=i.id and starts_at<t.b and ends_at>t.a)
 and not exists(select from bookings where status='confirmed' and (room_id=r.id or instructor_id=i.id or student_id=e.student_id) and occupied_from<t.b and ends_at>t.a)
 and (select count(*) from bookings where enrollment_id=e.id and kind=r.kind and status in ('confirmed','completed'))<
 case when r.kind='simulator' then e.simulator_count when c.name='Refresher' then 0 else 1 end returning id`,
      uuid.parse(body.course),
      uuid.parse(body.teacher),
      uuid.parse(body.room),
      instant.parse(body.start),
    );
  }
  if (action === "cancelClass") {
    requireAccess(office);
    return one(
      "update bookings set status='cancelled' where id=$1 and room_id is not null and starts_at>now() and status='confirmed' returning id",
      uuid.parse(body.session),
    );
  }
  if (action === "attend") {
    requireAccess(owner || role === "instructor");
    const id = uuid.parse(body.session);
    await one(
      "select id from bookings where id=$1 and room_id is not null",
      id,
    );
    const actualMinutes = z.coerce
      .number()
      .int()
      .min(0)
      .max(30)
      .parse(body.minutes);
    return schedule(
      q,
      actor,
      "bookings/" + id + "/complete",
      actualMinutes ? { actualMinutes, assessments: [] } : { present: false },
      crypto.randomUUID(),
    );
  }
  if (action === "paper") {
    requireAccess(office);
    const file = body.file;
    if (!(file instanceof File) || !allowedSize(file.size)) throw Error("SIZE");
    const bytes = Buffer.from(await file.arrayBuffer());
    const prefix = new Map([
      ["application/pdf", "255044462d"],
      ["image/jpeg", "ffd8ff"],
      ["image/png", "89504e470d0a1a0a"],
    ]).get(file.type);
    if (!prefix || !bytes.subarray(0, 8).toString("hex").startsWith(prefix))
      throw Error("MEDIA");
    return one(
      "insert into firstgear_private.papers(vehicle,kind,expires,content,media,uploaded_by) values($1,$2,$3,$4,$5,$6) returning id",
      uuid.parse(body.vehicle),
      label.parse(body.kind),
      z.iso.date().parse(body.expires),
      bytes,
      file.type,
      actor,
    );
  }
  if (action === "verify") {
    requireAccess(office);
    const id = uuid.parse(body.paper);
    const p = await one(
      "select vehicle,kind from firstgear_private.papers where id=$1 and verified_by is null",
      id,
    );
    await one(
      `select id from firstgear_private.papers p where id=$1 and not exists(
 select from bookings where vehicle_id=p.vehicle and status='confirmed' and ends_at>now() and (starts_at at time zone 'Asia/Kolkata')::date>p.expires)`,
      id,
    );
    await q(
      "update firstgear_private.papers set archived=true where vehicle=$1 and kind=$2 and verified_by is not null",
      [p.vehicle, p.kind],
    );
    await q("update firstgear_private.papers set verified_by=$2 where id=$1", [
      id,
      actor,
    ]);
    return one(
      "update vehicles set ops=ops where id=$1 returning id",
      p.vehicle,
    );
  }
  if (action === "download") {
    requireAccess(office);
    return one(
      "select media,encode(content,'base64') content from firstgear_private.papers where id=$1",
      uuid.parse(body.paper),
    );
  }
  if (action === "movement") {
    requireAccess(office);
    return one(
      `insert into vehicle_usage(vehicle_id,actual_driver_id,starts_at,ends_at,purpose)
 select $1,id,$3,$4,$5 from profiles where id=$2 and role in ('staff','admin','instructor')
 and $4::timestamptz<=now() and not exists(select from vehicle_usage where vehicle_id=$1 and ends_at>$3 and starts_at<$4) returning id`,
      uuid.parse(body.vehicle),
      uuid.parse(body.driver),
      instant.parse(body.start),
      instant.parse(body.end),
      label.parse(body.purpose),
    );
  }
  if (action === "assignFine") {
    requireAccess(office);
    return one(
      `update fleet_events f set details=details||jsonb_build_object('usageId',u.id,'bearer',$3::text,'assignedBy',$4::uuid)
 from vehicle_usage u where f.id=$1 and f.category='fine' and u.id=$2 and u.vehicle_id=f.vehicle_id
 and (f.details->>'occurredAt')::timestamptz>=u.starts_at and (f.details->>'occurredAt')::timestamptz<u.ends_at
 and not(f.details?'bearer') returning f.id`,
      uuid.parse(body.fine),
      uuid.parse(body.interval),
      z.enum(["school", "driver"]).parse(body.bearer),
      actor,
    );
  }
  if (action === "identity") {
    requireAccess(owner);
    const identity = z
      .object({
        name: label,
        address: label,
        state: z.string().regex(/^[A-Z]{2}$/),
        gstin: z.string().regex(/^[A-Z0-9]{15}$/),
        phone: z.string().max(20).optional(),
        email: z.union([z.literal(""), z.email()]).optional(),
        sac: z.string().regex(/^\d{4,8}$/),
        warn: z.enum(["yes", "no"]),
      })
      .parse(body);
    return one(
      "update firstgear_private.business set identity_data=$1 returning singleton",
      JSON.stringify(identity),
    );
  }
  if (action === "issue") {
    requireAccess(office);
    const course = uuid.parse(body.course);
    const e = await one(
      "select e.price_paise,c.name from enrollments e join courses c on c.id=e.course_id where e.id=$1",
      course,
    );
    const rate = z.coerce.number().int().min(0).max(10000);
    const lines = [
      charge(
        e.name === "Refresher" ? "refresher" : "course",
        e.price_paise,
        rate.parse(body.courseBps),
      ),
    ];
    const service = paise(String(body.service)),
      fees = paise(String(body.government));
    if (service)
      lines.push(charge("licence", service, rate.parse(body.serviceBps)));
    if (fees) lines.push(charge("government", fees, 0));
    if (totals({ items: lines, payments: [] }).totalPaise > 2147483647)
      throw Error("LIMIT");
    return one(
      "insert into invoices(enrollment_id,items,destination) select $1,$2,$3 from firstgear_private.business where identity_data?'sac' returning id",
      course,
      JSON.stringify(lines),
      z
        .string()
        .regex(/^[A-Z]{2}$/)
        .parse(body.destination),
    );
  }
  if (action === "correct") {
    requireAccess(owner);
    const id = uuid.parse(body.invoice);
    const inv = await one(
      "select is_extra from invoices where id=$1 for update",
      id,
    );
    const original = (await queries(q).invoices(id))[0];
    const balance = totals(original);
    const kind = z.enum(["refund", "credit", "void"]).parse(body.kind);
    if (
      original.correction ||
      (balance.paidPaise && kind !== "refund") ||
      (kind === "void" && original.payments.length)
    )
      throw Error("CONFLICT");
    const amount =
      kind === "refund" ? paise(String(body.amount)) : balance.totalPaise;
    if (kind === "refund" && amount > balance.paidPaise) throw Error("LIMIT");
    if (inv.is_extra) {
      if (
        (
          await rows(
            "select id from lesson_credits where extra_invoice_id=$1",
            id,
          )
        ).length
      )
        throw Error("CREDIT_GRANTED");
    }
    return one(
      "insert into firstgear_private.corrections(invoice_id,kind,amount,method,reason,actor) values($1,$2,$3,$4,$5,$6) returning id",
      id,
      kind,
      amount,
      kind === "refund" ? label.parse(body.method) : null,
      label.parse(body.reason),
      actor,
    );
  }
  if (action === "plan") {
    requireAccess(office);
    return one(
      "insert into firstgear_private.plans select id,$2,$3,$4 from firstgear_private.bills where id=$1 and not is_extra and correction is null returning invoice_id",
      uuid.parse(body.invoice),
      z.iso.date().parse(body.first),
      z.iso.date().parse(body.final),
      actor,
    );
  }
  if (action === "balance") {
    requireAccess(office);
    return {
      data: (
        await one(
          "select exists(select from firstgear_private.dues,firstgear_private.business where student_id=$1 and identity_data->>'warn'='yes') warn",
          uuid.parse(body.student),
        )
      ).warn,
    };
  }
  if (action === "remind") {
    requireAccess(office);
    return one(
      `insert into notifications(recipient_id,event_key,due_at,message)
 select distinct profile_id,'dues:'||id||':'||(now() at time zone 'Asia/Kolkata')::date,now(),'Please review your outstanding invoice '||number
 from firstgear_private.dues where id=$1 and profile_id is not null and age>=0 on conflict do nothing returning id`,
      uuid.parse(body.invoice),
    );
  }
  if (action === "settle") {
    requireAccess(owner);
    return one(
      `update payroll p set paid_at=now() from bookings b where b.id=p.booking_id and p.instructor_id=$1 and b.status='completed' and paid_at is null and to_char(b.starts_at at time zone 'Asia/Kolkata','YYYY-MM')=$2 returning p.booking_id`,
      uuid.parse(body.teacher),
      z
        .string()
        .regex(/^\d{4}-\d{2}$/)
        .parse(body.month),
    );
  }
  if (action === "share") {
    requireAccess(owner);
    return share(
      q,
      actor,
      z.iso.date().parse(body.from),
      z.iso.date().parse(body.to),
      z.coerce.number().int().min(1).max(168).parse(body.hours),
    );
  }
  if (action === "revoke") {
    requireAccess(owner);
    return one(
      "update firstgear_private.shares set revoked=now() where id=$1 and revoked is null returning id",
      uuid.parse(body.link),
    );
  }
  // actions
  requireAccess(action === "read");
  const view: Record<string, unknown> = {};
  if (office) {
    view.rooms = await rows(
      "select id,name label from firstgear_private.rooms",
    );
    view.teachers = await rows("select id,name label from instructors");
    view.courses = await rows(
      `select e.id,s.name||' - '||c.name||' / simulator '||count(b.id) filter(where b.kind='simulator')||' of '||e.simulator_count||' / '||case when c.vehicle_type='scooter' then 'road signs' else 'theory' end||' '||count(b.id) filter(where b.kind='theory') label from enrollments e join students s on s.id=e.student_id join courses c on c.id=e.course_id left join bookings b on b.enrollment_id=e.id and b.status='completed' where e.status='active' group by e.id,s.name,c.name,c.vehicle_type`,
    );
  }
  view.sessions = await rows(
    `select b.id,s.name||' / '||r.name||' / '||(b.starts_at at time zone 'Asia/Kolkata') label from bookings b join firstgear_private.rooms r on r.id=b.room_id join students s on s.id=b.student_id join instructors i on i.id=b.instructor_id where b.status='confirmed' and ($1 or i.profile_id=$2)`,
    office,
    actor,
  );

  if (office) {
    view.vehicles = await rows("select id,registration label from vehicles");
    view.papers = await rows(
      "select p.id,v.registration||' / '||p.kind||' / '||p.expires||case when verified_by is null then ' pending' else ' verified' end label from firstgear_private.papers p join vehicles v on v.id=p.vehicle where not archived",
    );
  }
  if (office) {
    view.drivers = await rows(
      "select id,display_name label from profiles where role in ('admin','instructor','staff')",
    );
    view.intervals = await rows(
      `select u.id,v.registration||' / '||p.display_name||' / '||(u.starts_at at time zone 'Asia/Kolkata')||' to '||(u.ends_at at time zone 'Asia/Kolkata') label from vehicle_usage u join profiles p on p.id=u.actual_driver_id join vehicles v on v.id=u.vehicle_id order by u.starts_at desc`,
    );
    const history = await rows(
      `select f.id,v.registration||' / '||(details->>'occurredAt')||' / '||coalesce(p.display_name||' '||(u.starts_at at time zone 'Asia/Kolkata')||' to '||(u.ends_at at time zone 'Asia/Kolkata'),'Unknown')||' / '||coalesce(details->>'bearer','Unresolved') label,details->>'bearer' bearer from fleet_events f join vehicles v on f.vehicle_id=v.id left join vehicle_usage u on u.id::text=f.details->>'usageId' left join profiles p on p.id=u.actual_driver_id where category='fine' order by incurred_on desc`,
    );
    view.fines = history.filter((f) => !f.bearer);
    view.history = history;
  }
  if (owner)
    view.business = await rows(
      "select 'settings' id,identity_data::text label from firstgear_private.business",
    );

  if (office) {
    view.invoices = await rows(
      "select i.id,s.name||' / '||coalesce(series_number,'FG-'||invoice_number) label from firstgear_private.bills i join enrollments e on e.id=i.enrollment_id join students s on s.id=e.student_id where correction is null",
    );
    view.notes = await rows(
      "select c.id,coalesce(series_number,'FG-'||invoice_number)||' / '||c.kind||' / INR '||round(c.amount/100.0,2)||' / '||reason label from firstgear_private.corrections c join invoices i on i.id=c.invoice_id",
    );
  }

  if (office)
    view.dues =
      await rows(`select id,name||' / '||number||' / INR '||round(amount/100.0,2)||' due '||due label,
 case when age<0 then 'Future' when age<=7 then '0-7' when age<=30 then '8-30' else '31+' end bucket,due::text,amount::int
 from firstgear_private.dues order by due`);
  if (role === "instructor")
    view.teachers = await rows(
      "select id,name label from instructors where profile_id=$1",
      actor,
    );
  if (owner || role === "instructor")
    view.payroll = await rows(
      `select b.id,i.id teacher,to_char(b.starts_at at time zone 'Asia/Kolkata','YYYY-MM') as "month",
 (b.starts_at at time zone 'Asia/Kolkata')||' / '||p.actual_minutes||' min at INR '||round(p.rate_paise/100.0,2)||'/hr / '||case when paid_at is null then 'pending' else 'settled' end label,
 (p.actual_minutes::bigint*p.rate_paise+30)/60 pay from payroll p join bookings b on p.booking_id=b.id join instructors i on p.instructor_id=i.id where b.status='completed' and ($1 or i.profile_id=$2) order by b.starts_at`,
      owner,
      actor,
    );
  if (owner)
    view.links = await rows(
      "select id,left(id::text,8)||' / '||(snapshot->>'from')||' to '||(snapshot->>'to')||' until '||(expires at time zone 'Asia/Kolkata') label from firstgear_private.shares where revoked is null and expires>now()",
    );
  // views
  return view;
}
