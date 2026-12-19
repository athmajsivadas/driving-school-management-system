import type { Query } from "../../lib/db";
import { demo } from "../../lib/db";
import type { Transaction, Store } from "../instructors/service.server";
import type { Roster } from "../instructors/resources";
import { report, type Incident, type Result } from "../vehicles/incidents";
import { once, permitted } from "./commands";
import { charge, validatePayment, type Invoice } from "./ledger";
import type { Session, Action } from "./api.server";
import { service } from "../instructors/service.server";

// Find learners eligible for an additional paid lesson and calculate the current quote.
export async function extraOffers(q: Query, warnings?: {label:string;reason:string;invoiceId?:string}[], learner?: {actor:string;studentId:string}) {
  const { rows } = queries(q);
  const offers = await rows(`select e.id,s.name||' · '||c.name label,e.terms,
    (select i.id from firstgear_private.bills i where i.correction is null and i.enrollment_id=e.id and i.is_extra
      and not exists(select 1 from lesson_credits where extra_invoice_id=i.id)
      order by i.issued_at desc limit 1) pending,
    (select tax_bps from extra_lesson_price) as extra_tax,
    coalesce((select price_paise from extra_lesson_price),nullif(current_setting('school.extra_paise',true),'')::int,$1::int) price
    from enrollments e join students s on s.id=e.student_id join courses c on c.id=e.course_id
    where ($2::uuid is null or (s.id=$2 and exists (
      select 1 from profiles a where a.id=$3 and
        (a.role in ('admin','staff') or (a.role='learner' and s.profile_id=a.id))
    )))
    and ((e.status='active' and s.status='active') or
      (e.status='completed' and s.status in ('completed','active') and exists (
       select 1 from licences l join rto_tests r on r.licence_id=l.id
       where l.student_id=e.student_id and r.result='fail' and r.decided_at>=e.created_at
       and not exists(select from licences l2 join rto_tests t on l2.id=t.licence_id
        where l2.student_id=l.student_id and t.attempt_number>r.attempt_number))))
    and not exists(select 1 from lesson_credits where enrollment_id=e.id and state='available')
`, demo ? '45000' : null, learner?.studentId ?? null, learner?.actor ?? null);
  return offers.flatMap(({id,label,terms,price,extra_tax,pending}) => {
    if(pending){
      warnings?.push({label,reason:"Settle the existing extra lesson invoice first.",invoiceId:pending});
      return [];
    }
    const tax = extra_tax ?? terms.taxBasisPoints ?? (demo ? 0 : undefined);
    if (!Number.isInteger(tax) || tax < 0 || tax>10000 || !price || price < 0){
      warnings?.push({label,reason:"Ask an admin to configure the extra lesson price and tax rate."});
      return [];
    }
    const item = charge("extra",price,tax);
    return [{id,label,item,amountPaise:price + item.taxPaise}];
  });
}

// Group database reads around the same query function so they can share the caller's transaction.
export function queries(q: Query) {
  // Pass values separately from the SQL text and return the matching records as an array.
  async function rows<T = Record<string, any>>(
    sql: string,
    ...params: unknown[]
  ): Promise<T[]> {
    return (await q(sql, params)).rows as T[];
  }
  // Require a matching database record before continuing an operation that depends on it.
  async function one(sql: string, ...params: unknown[]) {
    const r = (await rows(sql, ...params))[0];
    if (!r) throw Error("NOT_FOUND");
    return r;
  }
  // Combine the core vehicle and instructor columns with the additional details stored in ops.
  async function readVehicles():Promise<Roster["vehicles"]>{
    return (
      await rows("select * from vehicles order by registration")
    ).map((v) => ({
      model: "",
      insurance: "",
      insuranceExpiresOn: "",
      documentExpiresOn: "",
      serviceDueOn: "",
      serviceDueKm: null,
      odometer: 0,
      dualControl: false,
      ...v.ops,
      id: v.id,
      registration: v.registration,
      vehicleType: v.vehicle_type,
      status: v.status,
    }));
  }
  async function roster(): Promise<Roster> {
    const instructors = (
      await rows("select * from instructors order by name")
    ).map((i) => ({
      phone: "",
      preferences: "",
      experienceYears: 0,
      active: true,
      qualifications: i.qualifications,
      ...i.ops,
      id: i.id,
      name: i.name,
      hourlyRatePaise: i.hourly_rate_paise,
    }));
    const vehicles = await readVehicles();
    const shifts = await rows<Roster["shifts"][number]>(
      'select instructor_id "instructorId",starts_at "startsAt",ends_at "endsAt" from shifts order by starts_at',
    );
    const leaves = await rows<Roster["leaves"][number]>(
      `select id,instructor_id "instructorId",starts_at "startsAt",ends_at "endsAt",kind,status from leave_requests where status<>'approved' union all select id,instructor_id,starts_at,ends_at,'leave','approved' from leaves`,
    );
    return { instructors, vehicles, shifts, leaves };
  }
  // Load billing records together with the payments needed to calculate each remaining balance.
  async function invoices(id?: string) {
    return rows<Invoice>(
      `select i.id, coalesce(series_number,'FG-'||invoice_number) as number,issued_at "issuedAt",concat_ws(' / ',seller->>'name',seller->>'address',seller->>'state',seller->>'gstin',seller->>'phone',seller->>'email') school,s.name student,c.name course,i.effective_items items,i.correction,
   coalesce(receipts.entries,'[]') payments
   from firstgear_private.bills i left join (
     select p.invoice_id,json_agg(json_build_object('paymentId',p.id,'receivedAt',p.received_at,'method',p.method,'amountPaise',p.amount_paise) order by received_at,p.id) entries
     from firstgear_private.cashbook p where ($1::uuid is null or p.invoice_id=$1) group by p.invoice_id
   ) receipts on receipts.invoice_id=i.id join enrollments e on e.id=i.enrollment_id join students s on s.id=e.student_id join courses c on c.id=e.course_id where ($1::uuid is null or i.id=$1) order by issued_at desc`,
      id ?? null,
    );
  }
  return { one, rows, roster, invoices, readVehicles };
}
// Dispatch an authorized operations request to its database workflow using the same transaction.
export async function execute(
  q: Query,
  actor: Session,
  action: Action,
  target: string | null,
  body: unknown,
  key: string | null,
) {
  if (!permitted(actor.role, action)) throw Error("FORBIDDEN");
  if (action !== "resources")
    await q("lock table bookings in share row exclusive mode");
  const { rows, one, roster, invoices } = queries(q);
  const alert = async (message: string, event: string) =>
    q(
      "insert into notifications(recipient_id,event_key,due_at,message) select id,$1,now(),$2 from profiles where role in ('staff','admin') on conflict do nothing",
      [event, message],
    );
  const impacted=(id:string)=>rows(`select id,kind,starts_at,occupied_from,ends_at from bookings
    where vehicle_id=$1 and status='confirmed' and ends_at>now() order by id`,id);
  if(action==="vehicleImpact") return impacted((body as {id:string}).id);
  const tx: Transaction = {
    async lockRequest(a, k) {
      const old = (
        await rows(
          "select * from request_log where actor_id=$1 and request_key=$2",
          a,
          k,
        )
      )[0];
      if (!old) return null;
      return { signature: old.payload_hash, response: old.response };
    },
    async save(a, k, entry) {
      await q("insert into request_log values($1,$2,$3,$4)", [
        a,
        k,
        entry.signature,
        JSON.stringify(entry.response),
      ]);
    },
    async saveInstructor(input) {
      const { id, name, hourlyRatePaise, ...meta } = input;
      const quals = input.active ? input.qualifications : [];
      const args = [name, quals, JSON.stringify(meta), hourlyRatePaise ?? null];
      return (
        id
          ? await one(
              "update instructors set name=$1,qualifications=$2,ops=$3,hourly_rate_paise=coalesce($4,hourly_rate_paise) where id=$5 returning id",
              ...args,
              id,
            )
          : await one(
              "insert into instructors(name,qualifications,ops,hourly_rate_paise) values($1,$2,$3,$4) returning id",
              ...args,
            )
      ).id;
    },
    async saveVehicle(input) {
      const { id, registration, vehicleType, status, reviewed, ...meta } = input;
      if(id){
        const current=await one("select vehicle_type,ops from vehicles where id=$1",id);
        if (meta.odometer < (current.ops?.odometer ?? 0))
          throw Error("ODOMETER_DECREASE");
        const affected=await impacted(id);
        if(affected.length && JSON.stringify(reviewed)!==JSON.stringify(affected.map(b=>b.id)))throw Error("INVALID_INPUT");
        for(const b of affected){
          const valid=await one("select vehicle_eligible($1::text,$2::jsonb,$3::timestamptz) ok",vehicleType,JSON.stringify({...meta,paperLimit:current.ops?.paperLimit}),b.starts_at);
          if(status==="available" && current.vehicle_type===vehicleType && valid.ok)continue;
          if(b.kind==="rto" || +new Date(b.starts_at)<=Date.now())throw Error("VEHICLE_UNAVAILABLE");
          const spare=(await rows(`select id,registration from vehicles v where id<>$1 and vehicle_type=$2 and status='available'
            and vehicle_eligible(vehicle_type,ops,$3) and not exists(select from bookings where vehicle_id=v.id
            and status='confirmed' and occupied_from<$4 and ends_at>$3) order by registration limit 1`,
            id,current.vehicle_type,b.occupied_from,b.ends_at))[0];
          if(!spare)throw Error("VEHICLE_UNAVAILABLE");
          await q("update bookings set vehicle_id=$1 where id=$2",[spare.id,b.id]);
          await q(`insert into notifications(recipient_id,event_key,due_at,message)
            select s.profile_id,'vehicle:'||gen_random_uuid()||':'||b.id,now(),$2 from bookings b join students s on b.student_id=s.id
            where b.id=$1 and s.profile_id is not null`,[b.id,"Vehicle changed to "+spare.registration]);
        }
      }
      if (vehicleType === "car" && !meta.dualControl && status === "available")
        throw Error("INVALID_INPUT");
      const args = [
        registration.toUpperCase(),
        vehicleType,
        status,
        JSON.stringify(meta),
      ];
      return (
        id
          ? await one(
              "update vehicles set registration=$1,vehicle_type=$2,status=$3,ops=$4 where id=$5 and status<>'breakdown' and coalesce((ops->>'odometer')::int,0)<=$6 returning id",
              ...args,
              id,
              meta.odometer,
            )
          : await one(
              "insert into vehicles(registration,vehicle_type,status,ops) values($1,$2,$3,$4) returning id",
              ...args,
            )
      ).id;
    },
    async addShifts(shifts) {
      for (const s of shifts)
        await q(
          "insert into shifts(instructor_id,starts_at,ends_at) select $1,$2,$3 where not exists(select 1 from shifts where instructor_id=$1 and starts_at=$2 and ends_at=$3)",
          [s.instructorId, s.startsAt, s.endsAt],
        );
    },
    async ownsInstructor(a, i) {
      return !!(
        await rows(
          "select 1 from instructors where profile_id=$1 and id=$2",
          a,
          i,
        )
      ).length;
    },
    async requestLeave(l) {
      const { id } = await one(
        "insert into leave_requests(instructor_id,starts_at,ends_at,kind,status) values($1,$2,$3,$4,$5) returning id",
        l.instructorId,
        l.startsAt,
        l.endsAt,
        l.kind,
        l.status,
      );
      if (l.status === "approved")
        await q(
          "insert into leaves(instructor_id,starts_at,ends_at) values($1,$2,$3)",
          [l.instructorId, l.startsAt, l.endsAt],
        );
      return id;
    },
    async decidePending(id, status) {
      const l = await one(
        `update leave_requests set status=$2 where id=$1 and status='pending' returning instructor_id "instructorId",starts_at "startsAt",ends_at "endsAt",id,kind,status`,
        id,
        status,
      );
      if (status === "approved")
        await q(
          "insert into leaves(instructor_id,starts_at,ends_at) values($1,$2,$3)",
          [l.instructorId, l.startsAt, l.endsAt],
        );
      return l as Roster["leaves"][number];
    },
    async availabilityChanged(kind, id) {
      const affected = await rows(
        `select id from bookings where ${kind === "vehicle" ? "vehicle_id" : "instructor_id"}=$1 and status='confirmed' and ends_at>now()`,
        id,
      );
      if (affected.length)
        await alert(
          "Availability changed. Review upcoming lessons for " + id,
          "ops:" + actor.id + ":" + key,
        );
      return { affectedBookingIds: affected.map((r) => r.id) };
    },
    async enrollment(id) {
      const e = await one(
        "select price_paise,terms from enrollments where id=$1 for update",
        id,
      );
      // The enrollment lock keeps the owner-supplied rate and first invoice atomic.
      const supplied = (body as { taxBasisPoints?: number }).taxBasisPoints;
      if (supplied !== undefined) {
        if (actor.role !== "admin") throw Error("FORBIDDEN");
        if (!Number.isSafeInteger(supplied) || supplied < 0 || supplied > 10000)
          throw Error("INVALID_INPUT");
        if (e.terms?.taxBasisPoints != null ||
            (await rows("select 1 from invoices where enrollment_id=$1 and not is_extra", id)).length)
          throw Error("TAX_LOCKED");
        await q("update enrollments set terms=jsonb_set(coalesce(terms,'{}'::jsonb),'{taxBasisPoints}',to_jsonb($2::int)) where id=$1", [id,supplied]);
      }
      const tax = e.terms?.taxBasisPoints ?? supplied ?? (demo ? 0 : undefined);
      if (tax === undefined) throw Error("TAX_REQUIRED");
      if (!Number.isSafeInteger(tax) || tax < 0) throw Error("INVALID_INPUT");
      return { pricePaise: e.price_paise, taxBasisPoints: tax, extras: [] };
    },
    async issueInvoiceOnce(id, items) {
      return (
        await one(
          "insert into invoices(enrollment_id,items) values($1,$2) on conflict(enrollment_id) where not is_extra do update set enrollment_id=excluded.enrollment_id returning id",
          id,
          JSON.stringify(items),
        )
      ).id;
    },
    async recordWithExpense(kind, d) {
      if ("filledAt" in d)
        await one(
          "update vehicles set ops=ops||jsonb_build_object('odometer',$2::int) where id=$1 and coalesce((ops->>'odometer')::int,0)<=$2 returning id",
          d.vehicleId,
          d.odometer,
        );
      else
        await one(
          "update vehicles set ops=ops||$2::jsonb where id=$1 returning id",
          d.vehicleId,
          JSON.stringify({
            serviceDueOn: d.serviceDueOn,
            serviceDueKm: d.serviceDueKm,
          }),
        );
      return (
        await one(
          "insert into fleet_events(vehicle_id,category,incurred_on,amount_paise,details) values($1,$2,$3,$4,$5) returning id",
          d.vehicleId,
          kind,
          "filledAt" in d
            ? new Date(Date.parse(d.filledAt) + 19800000)
                .toISOString()
                .slice(0, 10)
            : d.servicedOn,
          d.amountPaise,
          JSON.stringify(d),
        )
      ).id;
    },
    async matchingUsage(id, v, at) {
      return !!(
        await rows(
          "select 1 from vehicle_usage where id=$1 and vehicle_id=$2 and starts_at<=$3 and ends_at>$3",
          id,
          v,
          at,
        )
      ).length;
    },
    async recordFine(d) {
      // Only infer a driver from a single matching driving log. The end time belongs to the next driver.
      const matches = await rows("select id from vehicle_usage where vehicle_id=$1 and starts_at<=$2 and ends_at>$2", d.vehicleId, d.occurredAt);
      const usageId = d.usageId ?? (matches.length===1 ? matches[0].id : null);
      return (
        await one(
          "insert into fleet_events(vehicle_id,category,incurred_on,amount_paise,details) values($1,'fine',($2::timestamptz at time zone 'Asia/Kolkata')::date,$3,$4) returning id",
          d.vehicleId,
          d.occurredAt,
          d.amountPaise,
          JSON.stringify({...d,usageId}),
        )
      ).id;
    },
  };
  const store: Store = { roster, transaction: (run) => run(tx) };
  if (!["interruption","extraPrice","extras", "payments", "breakdowns", "repair", "settlePayroll", "capacity", "usage"].includes(action))
    return service(store, actor)(action, target, body, key);
  if (!key) throw Error("INVALID_INPUT");
  return once(
    tx,
    actor.id,
    key,
    action + "/" + target,
    body as Record<string, unknown>,
    async () => {
      if(action==="interruption"){
        const input=body as {bookingId:string;incidentId:string;minutes:number;decision:string;start?:string};
        const b=await one(`select b.*,i.hourly_rate_paise,v.vehicle_type,
          floor(extract(epoch from b.ends_at-b.starts_at)/60)::int duration,
          floor(extract(epoch from d.reported_at-b.starts_at)/60)::int elapsed
          from bookings b join instructors i on i.id=b.instructor_id join vehicles v on v.id=b.vehicle_id
          join breakdowns d on d.vehicle_id=b.vehicle_id and d.reported_at>=b.starts_at and d.reported_at<b.ends_at
          where b.id=$1 and d.id=$2 and b.status='confirmed' and b.kind='practical' for update of b`,input.bookingId,input.incidentId);
        if(input.minutes>b.elapsed || (input.minutes && b.hourly_rate_paise==null))throw Error("INVALID_INPUT");
        const credit=await one("select id from lesson_credits where booking_id=$1 and state='reserved' for update",b.id);
        await q("update bookings set status=$2,actual_minutes=$3 where id=$1",[b.id,input.minutes?"completed":"cancelled",input.minutes]);
        if(input.minutes)await q("insert into payroll(booking_id,instructor_id,actual_minutes,rate_paise) values($1,$2,$3,$4)",[b.id,b.instructor_id,input.minutes,b.hourly_rate_paise]);
        let continuation=null;
        if(input.decision!=="close"){
          if(input.decision==="reschedule"&&!input.start)throw Error("INVALID_INPUT");
          const start=input.decision==="replace"?new Date().toISOString():input.start;
          const next=await one(`with t as (select $1::timestamptz a,$1::timestamptz+make_interval(mins=>$2) z)
            insert into bookings(student_id,enrollment_id,instructor_id,vehicle_id,starts_at,ends_at,kind)
            select $3,$4,$5,v.id,a,z,'extra' from t cross join vehicles v
            where v.vehicle_type=$6 and v.id<>$7 and v.status='available' and vehicle_eligible(v.vehicle_type,v.ops,a)
            and a>=now() and (a at time zone 'Asia/Kolkata')::time>='06:00' and z<=date_trunc('day',a,'Asia/Kolkata')+interval '20 hours'
            and exists(select from shifts where instructor_id=$5 and starts_at<=a-pickup_buffer($3,$6) and ends_at>=z)
            and not exists(select from leaves where instructor_id=$5 and starts_at<z and ends_at>a-pickup_buffer($3,$6))
            and not exists(select from bookings where status='confirmed' and (student_id=$3 or instructor_id=$5 or vehicle_id=v.id) and occupied_from<z and ends_at>a-pickup_buffer($3,$6))
            order by registration limit 1 returning id`,start,b.duration-input.minutes,b.student_id,b.enrollment_id,b.instructor_id,b.vehicle_type,b.vehicle_id);
          continuation=next.id;
        }
        await q("update lesson_credits set state=$2,booking_id=$3 where id=$1",[credit.id,input.minutes||continuation?"consumed":"available",input.minutes||continuation?b.id:null]);
        await q("insert into firstgear_private.interruptions(booking_id,incident_id,actor,decision,taught,continuation) values($1,$2,$3,$4,$5,$6)",[b.id,input.incidentId,actor.id,input.decision,input.minutes,continuation]);
        return {continuation};
      }
      if(action==="extraPrice"){
        const {pricePaise,taxBps}=body as {pricePaise:number;taxBps:number};
        return one(`insert into extra_lesson_price(price_paise,tax_bps,updated_by) values($1,$2,$3)
          on conflict(singleton) do update set price_paise=excluded.price_paise,tax_bps=excluded.tax_bps,
          updated_by=excluded.updated_by,updated_at=now() returning price_paise "pricePaise",tax_bps "taxBps"`,pricePaise,taxBps,actor.id);
      }
      if (action === "extras") {
        const order = body as { enrollmentId:string; amountPaise:number; confirmed:boolean };
        // Recalculate the quote before invoicing because the price or remaining credits may have changed.
        const offer = (await extraOffers(q)).find(o => o.id === order.enrollmentId);
        if (!offer || !order.confirmed || offer.amountPaise !== order.amountPaise)
          throw Error("INVALID_INPUT");
        const invoice = await one(
          "insert into invoices(enrollment_id,items,is_extra) values($1,$2,true) returning id",
          offer.id, JSON.stringify([offer.item]),
        );
        return {invoiceId:invoice.id};
      }
      if (action === "payments" && target) {
        await one("select id from invoices where id=$1 for update", target);
        const { method, amountPaise } = body as {
          method: string;
          amountPaise: number;
        };
        const outstandingPaise = validatePayment(
          (await invoices(target))[0],
          amountPaise,
          method,
        );
        const p = await one(
          "insert into payments(invoice_id,amount_paise,method,received_by) values($1,$2,$3,$4) returning id",
          target,
          amountPaise,
          method,
          actor.id,
        );
        // Full payment unlocks one extra credit. The unique invoice reference prevents a retry from granting a second one.
        if (outstandingPaise === 0) {
          const granted = await q("insert into lesson_credits(enrollment_id,source,extra_invoice_id) select enrollment_id,'extra',id from invoices where id=$1 and is_extra on conflict(extra_invoice_id) do nothing returning enrollment_id",[target]);
          if(granted.rows.length) {
            await q(`with reopened as (
              update enrollments set status='active' where id=$1 and status='completed' returning student_id
            ) update students set status='active' where status='completed' and id in(select student_id from reopened)`,[granted.rows[0].enrollment_id]);
          }
        }
        return { paymentId: p.id, outstandingPaise };
      }
      if(action==="capacity"){
        const {vehicleId,date,availableMinutes}=body as {vehicleId:string;date:string;availableMinutes:number};
        return one(`insert into vehicle_capacity(vehicle_id,service_day,available_minutes,recorded_by)
          values($1,$2,$3,$4) on conflict(vehicle_id,service_day) do update
          set available_minutes=excluded.available_minutes,recorded_by=excluded.recorded_by,updated_at=now()
          returning available_minutes as "availableMinutes"`,vehicleId,date,availableMinutes,actor.id);
      }
      if(action==="usage"){
        const {bookingId,driver,startsAt,endsAt}=body as {bookingId:string;driver:string;startsAt:string;endsAt:string};
        const b=await one(`select b.*,case when $2='learner' then s.profile_id else i.profile_id end as driver
          from bookings b join students s on s.id=b.student_id join instructors i on i.id=b.instructor_id
          where b.id=$1 and b.status='completed' and b.kind in ('practical','trial','extra')
          and b.starts_at<=$3::timestamptz and b.ends_at>=$4::timestamptz and $4::timestamptz<=$5::timestamptz
          and $3::timestamptz<$4::timestamptz`,bookingId,driver,startsAt,endsAt,new Date().toISOString());
        if(!b.driver)throw Error("INVALID_INPUT");
        if((await rows(`select id from vehicle_usage where (vehicle_id=$1 or actual_driver_id=$2)
           and starts_at<$4 and ends_at>$3`,b.vehicle_id,b.driver,startsAt,endsAt)).length)throw Error("INVALID_INPUT");
        return one(`insert into vehicle_usage(booking_id,vehicle_id,actual_driver_id,instructor_id,student_id,starts_at,ends_at)
          values($1,$2,$3,$4,$5,$6,$7) returning id`,bookingId,b.vehicle_id,b.driver,b.instructor_id,b.student_id,startsAt,endsAt);
      }
      if (action === "settlePayroll") {
        const {bookingId}=body as {bookingId:string};
        const r=await one("update payroll set paid_at=coalesce(paid_at,now()) where booking_id=$1 returning paid_at",bookingId);
        return {bookingId,paidAt:new Date(r.paid_at).toISOString()};
      }
      if (action === "repair") {
        const { breakdownId, notes } = body as {
          breakdownId: string;
          notes: string;
        };
        const r = await one(
          "update breakdowns set resolved_at=now(),repair_notes=$2 where id=$1 and resolved_at is null returning vehicle_id",
          breakdownId,
          notes,
        );
        await one(
          "update vehicles set status='available' where id=$1 and status='breakdown' returning id",
          r.vehicle_id,
        );
        return { vehicleId: r.vehicle_id };
      }
      if (!target || (body as Incident).photoPath) throw Error("INVALID_INPUT");
      const result = await report(
        {
          async lockVehicle(id) {
            return (
              await one(
                "select status from vehicles where id=$1 for update",
                id,
              )
            ).status;
          },
          async canReport(a, v) {
            return (
              actor.role !== "instructor" ||
              !!(
                await rows(
                  "select 1 from bookings b join instructors i on i.id=b.instructor_id where i.profile_id=$1 and b.vehicle_id=$2 and b.status='confirmed' and b.ends_at>now() and (b.starts_at at time zone 'Asia/Kolkata')::date=(now() at time zone 'Asia/Kolkata')::date",
                  a,
                  v,
                )
              ).length
            );
          },
          async openIncident(id) {
            return (
              await one(
                "select outcome from breakdowns where vehicle_id=$1 and resolved_at is null",
                id,
              )
            ).outcome as Result;
          },
          async blockAndInsert(v, a, d) {
            await q("update vehicles set status='breakdown' where id=$1", [v]);
            return (
              await one(
                "insert into breakdowns(vehicle_id,reported_by,details) values($1,$2,$3) returning id",
                v,
                a,
                JSON.stringify(d),
              )
            ).id;
          },
          // Core move consumes late credits. Keep every affected booking intact for staff instead.
          async reassign(v, incident) {
            const outcomes = [];
            const affected = await rows(
              `select b.*,s.profile_id,b.starts_at>now() upcoming from bookings b join students s on s.id=b.student_id where b.vehicle_id=$1 and b.status='confirmed' and b.ends_at>now() order by b.starts_at`,
              v,
            );
            for (const b of affected) {
              // A pickup can still change vehicles until the lesson starts. Staff must review RTO reservations separately.
              const replacement =
                b.upcoming && b.kind !== "rto"
                  ? (
                      await rows(
                        `select id,registration from vehicles v where status='available' and vehicle_eligible(v.vehicle_type,v.ops,$2::timestamptz)
                and vehicle_type=(select vehicle_type from vehicles where id=$1)
                and not exists(select 1 from bookings where vehicle_id=v.id and status='confirmed' and occupied_from<$3 and ends_at>$2)
                order by registration limit 1`,
                        v,
                        b.occupied_from,
                        b.ends_at,
                      )
                    )[0]
                  : null;
              if (replacement)
                await q("update bookings set vehicle_id=$2 where id=$1", [
                  b.id,
                  replacement.id,
                ]);
              if (b.profile_id)
                await q(
                  "insert into notifications(recipient_id,event_key,due_at,message) values($1,$2,now(),$3)",
                  [
                    b.profile_id,
                    "vehicle:" + incident + ":" + b.id,
                    replacement
                      ? "Your lesson vehicle changed to " +
                        replacement.registration
                      : "Vehicle unavailable. Contact the school for a replacement.",
                  ],
                );
              outcomes.push({
                bookingId: b.id,
                replacementId: replacement?.id ?? null,
              });
            }
            return outcomes;
          },
          async saveAndQueueStaffAlert(r) {
            await q("update breakdowns set outcome=$2 where id=$1", [
              r.breakdownId,
              JSON.stringify(r),
            ]);
            await alert(
              "Breakdown. " +
                r.unresolvedCount +
                " lessons need manual review.",
              "breakdown:" + r.breakdownId,
            );
          },
        },
        actor.id,
        target,
        body as Incident,
      );
      return actor.role === "instructor" ? { ...result, lessons: [] } : result;
    },
  );
}
