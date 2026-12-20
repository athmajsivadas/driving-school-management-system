# FirstGear rules and acceptance checks

## Scheduling

- Use Asia/Kolkata for the timetable. Lessons must fit wholly inside 06:00–20:00 and the assigned shift. Use [course durations](../README.md). Filter leave, maintenance, incompatible vehicles and qualifications. Consider pickup buffers and instructor preference. Ask before relaxing a preference.
- Adjacent lessons can share a resource if no buffer is needed. Two intervals overlap when each starts before the other ends. Recheck every resource and credit at commit. A failed move leaves the old booking intact.
- A learner cancelling less than 180 minutes before start consumes a credit. At exactly 180 minutes release it. Proposed defaults apply the same rule to late moves and protect credits when the school cancels. Show the consequence before confirmation.
- Available practical credits equal purchased credits minus reserved and consumed credits. Completing a reserved lesson consumes its credit once. Keep late cancellations separate from attendance. Offer paid extras only with confirmation. ₹450 is an example price.
- Send a day-before reminder. Cancel stale reminders when a lesson moves. On breakdown block the vehicle, alert staff, find compatible replacements, notify affected learners and flag unresolved bookings. Never silently substitute a test vehicle.

## Training and licence

Record attendance, actual teaching time and skill feedback. A substitute instructor can see relevant history. A guardian can see only linked progress. Track theory and simulator separately. Score practice tests server-side.

Under the brief, add 30 calendar days to LL issue for earliest eligibility and six calendar months for expiry. Check recorded expiry and alert staff to discrepancies. Reserve the practice car for the RTO appointment. On failure record a new attempt after follow-up training. On passing request a review and offer another course.

## Accounts and reports

Use the agreed enrollment price. Invoice total equals line amounts plus line taxes. Outstanding equals invoice total minus recorded payments. Support cash, card and UPI. Keep government charges separate from school revenue. Pay instructors for actual teaching time only.

Filter by local day, week or month. Report collections by payment date and billed course income by invoice date. Count distinct converted enquiries in the enquiry cohort and first passes among completed first attempts. Display an empty state for zero denominators. Export filtered results and include the date range.

## Regression cases

| Action | Expected outcome |
| --- | --- |
| Reserve three of 20 credits after 12 completions and two late cancellations | Three remain available |
| Cancel a 10 AM lesson at 07:00, then test a separate cancellation at 07:01 | First released, second consumed |
| Race two requests for one instructor using different cars | Exactly one succeeds |
| Retry completion after a timeout | One credit consumed and one payroll entry |
| Issue LL on 1 January 2027 | Earliest test 31 January, expiry 1 July |
| Retry the same ₹5,000 payment on a ₹10,500 invoice | ₹5,500 remains due |
| Request an unrelated learner's progress as a guardian | Access denied |

## Finish defaults

- Use Asia/Kolkata for operating dates. A learner licence remains valid through the recorded expiry date, capped by the six-month rule. Issued 1 January 2027 means earliest test 31 January and last valid day 1 July. A later issue date archives the prior record after a decided test. Pending tests block renewal. A failed latest attempt after enrollment permits a completed course to offer extra training when no credit is available. Payment reopens training.
- Car lessons require dual controls. Car pickup minutes are per learner from 0 through 120, falling back to school configuration then 15. Existing bookings retain captured travel. On a breakdown an owner can close, replace or reschedule. Count actual taught minutes for payroll. Charge one credit across the original and remainder. Closing with no teaching releases it. Only confirmed upcoming practical sessions can be automatically moved on vehicle edits. Review RTO reservations manually.
- Classes use one learner, one resource and one on-shift instructor for 30 minutes. One theory session per non-refresher enrollment, road signs for scooters, simulator limit from the enrollment. No pickup. Completed sessions count, absences do not. Only the assigned instructor or owner records minutes.
- Verified vehicle papers supplement existing mandatory vehicle fields. An unverified upload does not replace verified evidence. Existing vehicles continue on legacy dates until individual documents are verified. The earliest verified expiry limits scheduling. Resolve conflicting future bookings before verifying an earlier expiry. Vehicle movement intervals include the start and exclude the end. Only fines assigned to the school enter running costs.
- Routine sends run from 08:00 to 20:00 IST. Relative licence reminders expire at the end of their IST due date, including the last valid day. Fleet queue catch-up is bounded to 48 hours. Fleet generation checks today and yesterday at 30, 7, 1 and 0 days. Urgent pickup and breakdown sends bypass quiet hours for 24 hours. Use the same worker for retries. Provider acceptance is not proof of receipt.
- The initial identity is FirstGear, Pune, MH. Configure seller details and a service code before itemised billing. Ordinary course and extra bills default to the seller state. Financial years start 1 April IST. New numbers are FG/start-year/sequence. Keep legacy numbers. Amounts are integer paise, rates are basis points, tax rounds half up per line and an odd local tax paise goes to CGST. Government amounts are untaxed pass-throughs. A chartered accountant must approve rates, classifications, numbering and corrections.
- A refund reduces collections on payout day and reopens the balance. Full credit notes apply to zero net payments. Void requires no receipts ever. Reverse paid bills by refunding first then crediting. An extra invoice with an issued credit cannot be reversed automatically. Credit and void restate billed income on the original date. Original rows remain available for audit.
- Default due date is issue day. Optional two-part course plan applies receipts oldest first with odd paise in the first instalment. Age buckets use calendar days, with future instalments separate. Warn before RTO booking by default. One queued reminder per linked learner and invoice per IST day. Payroll rounds per completed lesson, absent lessons unpaid. Settlement records payment status only.
- Reports use inclusive dates, Monday weeks, calendar months, net collections by receipt date, current outstanding across all dates, and school income excluding GST and government amounts. Cost per drive uses completed practical, trial and extra vehicle sessions. Missing denominators show no data. Shared snapshots contain fixed summary metrics only, expire after 1 to 168 hours and permit 30 reads per link per minute. Revoke to stop further reads.

Mobile agreements require the saved learner and course names, benefits, a positive price and lesson count, and a positive duration matching the enrollment snapshot. Block preview and signature if incomplete. Never substitute a current catalogue price or duration.
