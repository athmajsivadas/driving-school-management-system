import type { Query } from "../../lib/db";
import { totals, type Invoice } from "../finance/ledger";

// Limit the rows in SQL before invoking the operations team's invoice rules.
// Collect the learner's invoice and payment information for the student screen.
export async function billingSummary(
  q: Query,
  actor: string,
  studentId: string,
) {
  const { rows } = await q(
    `select i.items,
 coalesce((select json_agg(json_build_object('amountPaise',p.amount_paise))
 from payments p where p.invoice_id=i.id),'[]') payments
 from invoices i join enrollments e on e.id=i.enrollment_id
 join students s on s.id=e.student_id join profiles a on a.id=$1
 where s.id=$2 and (a.role in ('admin','staff') or
 (a.role='learner' and s.profile_id=a.id))`,
    [actor, studentId],
  );
  let paidPaise = 0,
    outstandingPaise = 0;
  for (const row of rows) {
    const balance = totals(row as Pick<Invoice, "items" | "payments">);
    paidPaise += balance.paidPaise;
    outstandingPaise += balance.outstandingPaise;
  }
  return { paidPaise, outstandingPaise, invoiceCount: rows.length };
}
