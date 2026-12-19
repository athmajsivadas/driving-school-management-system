# FirstGear admissions and learner integration

Integrated with Athmaj’s role dashboards 1e93ae1 and Anwin’s operations cebe821. Use Node 24 and the committed lockfile. Run npm ci then npm run demo and open /students. The shared role dashboard and planner are at /. Admin and staff can open /operations from /students. The shared sidebar still needs the lead to add a /students link. In-memory demo data resets on restart. Never enter real identity data.

## Routes and dependencies

- /students opens admissions for staff, a linked learner dashboard for learners, and authorized progress for guardians and assigned instructors. Admins can edit future course terms and grant or revoke guardian access. The demo uses the admin role. Save an enquiry, review course terms and enroll. From the student profile, Book lesson calls the shared availability and practical booking APIs. The shared planner currently supports practical bookings only. Staff can record a trial request but scheduling is pending.
- /students/{studentId} opens the learner dashboard. /students/{studentId}/progress serves linked guardians and assigned instructors. Production requires sign-in through / and a matching profile. Demo requests run as the fictional admin. Role controls are enforced by school_action, not the page URL.
- src/features/students/backend.ts uses the shared transaction helper, demo actor and Supabase bearer session. The SQL extension loads once per in-memory fixture. For a separate, empty Supabase project coordinate with Athmaj to apply migrations 001 through 004 in order, followed by src/features/finance/proposal.sql, src/features/enrollment/proposal.sql and src/features/examinations/proposal.sql in a reviewed transaction. Never run the original pre-core table definitions again.
- For private documents, review enrollment/storage.proposal.sql and existing storage policies. The optional server-only SUPABASE_SERVICE_ROLE_KEY must stay out of Git. Uploads are disabled in demo. The signature is attached to the selected enrollment. Identity documents are reused across courses. Reconcile orphan objects if metadata writes fail.
- Awaiting shared reserve_rto(actor UUID, student UUID, vehicle UUID, start timestamptz, end timestamptz) returning a booking UUID in the same transaction. Until then appointments return 503. Upcoming confirmed sessions accept private instructor drafts. Published assessments require a completed booking and protect existing scores from overwrites. Final attendance and credits must still come from the booking service. Student billing uses the finance ledger on authorized invoices. Before production enrollment configure the approved school.course_tax_bps database setting for the server connection. The snapshot stores taxBasisPoints. When unset, production invoice creation requires finance to supply the approved rate. Existing enrollments remain unchanged. Demo invoices allow an illustrative zero rate.
- School quiz target defaults to 80% via the school.readiness Postgres setting. Timed attempts expire after 10 minutes. Licence reminders queue at 30, 7, 1 and 0 days for staff and the linked learner. Passing clears pending reminders and allows a learner review. No external messages are sent.

## Verification

Run npm test, npm run typecheck, npm run build, node --import tsx --test src/features/students/*.test.ts and node src/features/enrollment/proposal.test.mjs. The separate screens.test.mjs uses jsdom and Testing Library React in isolated tooling, with simulated storage and session.

| HTTP method | Paths under /api |
| --- | --- |
| GET | students/access, enquiries, students/{id}/profile, students/{id}/progress, students/{id}/attempts |
| POST | courses, guardians, students/assessment-drafts, students/assessments, students/reviews, examinations/review |
| POST | enquiries, enrollments, enrollments/finish, licences, rto-tests, rto-tests/result |
| POST | documents (multipart), documents/download, documents/verify, examinations/start, examinations/submit |

POST requires Idempotency-Key. Reuse the same key and body when retrying an uncertain write. Enrollment accepts enquiryId and courseId, with optional quantity and expectedPaise. It returns studentId, enrollmentId and availableCredits. The query parameter is never trusted for identity. JSON uses camelCase.
