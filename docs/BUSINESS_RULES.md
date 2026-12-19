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
