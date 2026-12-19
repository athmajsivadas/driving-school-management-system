import type { Query } from "../../lib/db";

export type Reminder = {
  id: string;
  recipient: string;
  startsAt: string;
  message: string;
};

type Run = <T>(work: (q: Query) => Promise<T>) => Promise<T>;
// Lesson reminders require an active booking. Licence, fleet and breakdown notices have their own expiry rules.
const due = ` from notifications n left join bookings b on n.event_key='lesson:'||b.id
 left join students s on s.id=b.student_id and s.profile_id=n.recipient_id
 where n.sent_at is null and n.failed_at is null and n.due_at<=now()
 and (
   (b.status='confirmed' and b.starts_at>now() and s.id is not null)
   or (n.event_key like 'dues:%' and n.due_at>now()-interval '48 hours' and exists(select from firstgear_private.dues d where d.id::text=split_part(n.event_key,':',2) and d.profile_id=n.recipient_id and age>=0))
   -- Licence text says "today" or "in N days". Do not deliver yesterday's relative date.
   or (n.event_key like 'll:%' and n.due_at >= date_trunc('day', now(), 'Asia/Kolkata'))
   or (n.event_key like 'fleet:%' and n.due_at > now()-interval '48 hours')
   or ((n.event_key like 'breakdown:%' or n.event_key like 'vehicle:%') and n.due_at>now()-interval '24 hours')
 )
 and ($1::boolean or n.event_key like 'breakdown:%' or n.event_key like 'vehicle:%')`;
const next =
  "select n.id" +
  due +
  " and (n.retry_at is null or n.retry_at<=now()) order by (n.event_key like 'breakdown:%' or n.event_key like 'vehicle:%') desc,n.due_at,n.id limit 1";

// Shift the clock to Indian time before checking the routine 8 AM to 8 PM delivery window.
export function inDeliveryWindow(now: Date) {
  const hour = new Date(now.getTime() + 330 * 60000).getUTCHours();
  return hour >= 8 && hour < 20;
}
// Without a sender this checks for pending work. With a sender it processes one notice per call.
export async function deliverOne(
  run: Run,
  send?: (row: Reminder) => Promise<void>,
  routine = true,
) {
  if (!send)
    return run(async (q) => (await q(next, [routine])).rows.length > 0);
  // Claim one notice briefly so another worker can skip it. The webhook runs after this transaction releases its lock.
  const claim = await run(
    async (q) =>
      (
        await q(
          `update notifications set
    claim_id=gen_random_uuid(),retry_at=now()+interval '1 minute'
    where id=(${next} for update of n skip locked) returning id,claim_id`,
          [routine],
        )
      ).rows[0],
  );
  if (!claim) return false;
  const args = [claim.id, claim.claim_id];
  const row = await run(
    async (q) =>
      (
        await q(
          `select n.id,n.recipient_id recipient,
    coalesce(b.starts_at,n.due_at) "startsAt",n.message ${due} and n.id=$2 and n.claim_id=$3`,
          [routine, ...args],
        )
      ).rows[0],
  );
  if (!row) return true;
  try {
    await send(row as Reminder);
  } catch {
    await run((q) =>
      q(
        `update notifications set claim_id=null,attempts=attempts+1,
     failed_at=case when attempts>=4 then now() end,
     retry_at=now()+interval '5 minutes' * power(2,least(attempts,4))
     where id=$1 and claim_id=$2`,
        args,
      ),
    );
    return "failed" as const;
  }
  await run((q) =>
    q(
      "update notifications set sent_at=now(),claim_id=null,retry_at=null where id=$1 and claim_id=$2",
      args,
    ),
  );
  return true;
}

// Store one staff reminder per threshold and vehicle. The daily key makes retries safe.
export async function queueFleetNotices(q: Query) {
  await q(`with checks as (
    select v.id,v.registration,k.label,k.due,(now() at time zone 'Asia/Kolkata')::date today
    from vehicles v cross join lateral (values
      ('Insurance',v.ops->>'insuranceExpiresOn'),('Documents',v.ops->>'documentExpiresOn'),
      ('Service',v.ops->>'serviceDueOn')) k(label,due)
    where v.status<>'inactive'
    union all select v.id,v.registration,'Paper '||p.kind,p.expires::text,(now() at time zone 'Asia/Kolkata')::date
    from vehicles v join firstgear_private.papers p on p.vehicle=v.id where not p.archived and p.verified_by is not null and v.status<>'inactive'
  )
  insert into notifications(recipient_id,event_key,due_at,message)
  select p.id,'fleet:'||c.id||':'||c.label||':'||c.due||':'||d.days,now(),
    c.registration||' - '||c.label||' due '||c.due
  from checks c cross join (values(30),(7),(1),(0)) d(days)
  join profiles p on p.role in ('admin','staff')
  where c.due in (to_char(c.today+d.days,'YYYY-MM-DD'),to_char(c.today+d.days-1,'YYYY-MM-DD')) and c.due>=to_char(c.today,'YYYY-MM-DD')
  on conflict(recipient_id,event_key) do nothing`);
}

export function deliveryAdapter(){
  const url = process.env.REMINDER_WEBHOOK;
  const token = process.env.REMINDER_TOKEN;
  async function send(row: Reminder) {
    if (!url || new URL(url).protocol !== "https:" || !token)
      throw Error("Configure a trusted HTTPS reminder webhook and token");
    const response = await fetch(url, {
      method: "POST",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
        "Idempotency-Key": row.id,
      },
      body: JSON.stringify(row),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw Error("Reminder delivery failed");
  }
  return url && token ? send : undefined;
}

export async function dispatchUrgent(run: Run, send?: (row: Reminder)=>Promise<void>) {
 if (!send) return;
 for(let i=0;i<100;i++){
   if(!await deliverOne(run,send,false)) break;
 }
}
