import { extraOffers } from "../finance/database";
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
    `select i.effective_items items,
 coalesce((select json_agg(json_build_object('amountPaise',p.amount_paise))
 from firstgear_private.cashbook p where p.invoice_id=i.id),'[]') payments
 from firstgear_private.bills i join enrollments e on e.id=i.enrollment_id
 join students s on s.id=e.student_id join profiles a on a.id=$1
 where s.id=$2 and (a.role in ('admin','staff') or
 (a.role='learner' and s.profile_id=a.id) or (a.role='guardian' and exists(select from guardian_links g where g.guardian_id=a.id and g.student_id=s.id)))`,
    [actor, studentId],
  );
  let paidPaise = 0,
    outstandingPaise = 0;
  for (const row of rows) {
    const balance = totals(row as Pick<Invoice, "items" | "payments">);
    paidPaise += balance.paidPaise;
    outstandingPaise += balance.outstandingPaise;
  }
  // Use the desk's eligibility and invoice checks, scoped to this authorized profile.
  const warnings: {label:string;reason:string;invoiceId?:string}[] = [];
  const offers = await extraOffers(q, warnings, {actor,studentId});
  const extraTraining = [
    ...offers.map(o => o.label + " — ask reception for an extra lesson quote."),
    ...warnings.map(w => w.label + " — " + (w.invoiceId
      ? "Extra invoice pending. Full payment unlocks one lesson."
      : w.reason)),
  ];
  return { paidPaise, outstandingPaise, invoiceCount: rows.length,
    ...(extraTraining.length ? {extraTraining} : {}) };
}
