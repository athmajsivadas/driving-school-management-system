import type { Query } from "../../lib/db";

export type Reminder = {
  id: string;
  recipient: string;
  startsAt: string;
  message: string;
};

// Run inside a transaction. A failed delivery rolls back its claim.
export async function deliverOne(q: Query, send?: (row: Reminder) => Promise<void>) {
  const result = await q(`select n.id, n.recipient_id recipient,
    b.starts_at "startsAt", n.message
    from notifications n join bookings b on n.event_key='lesson:'||b.id
    join students s on s.id=b.student_id and s.profile_id=n.recipient_id
    where n.sent_at is null and n.due_at<=now()
      and b.status='confirmed' and b.starts_at>now()
    order by n.due_at,n.id limit 1 for update of n skip locked`);
  const reminder = result.rows[0] as Reminder | undefined;
  if (!reminder) return false;
  if (send) {
    await send(reminder);
    await q("update notifications set sent_at=now() where id=$1",[reminder.id]);
  }
  return true;
}
