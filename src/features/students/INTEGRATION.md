# FirstGear admissions and learner integration

Based on Athmaj's planner a2007fd. Use Node 24 and the committed lockfile. Run npm ci then npm run demo and open /students. The shared root planner is at /. In-memory demo data resets on restart. Never enter real identity data.

## Routes and dependencies

- /students opens staff admissions. Save an enquiry, review course terms and enroll. From the student profile, Book lesson calls the shared availability and practical booking APIs. The shared planner currently supports practical bookings only. Staff can record a trial request but scheduling is pending.
- /students/{studentId} opens the learner dashboard. /students/{studentId}/progress serves linked guardians and assigned instructors. Production requires sign-in through / and a matching profile. Demo requests run as the fictional admin. Role controls are enforced by school_action, not the page URL.
- src/features/students/backend.ts uses the shared transaction helper, demo actor and Supabase bearer session. The SQL extension loads once per in-memory fixture. For a separate, empty Supabase project coordinate with Athmaj to apply 001_core and 002_schedule first, followed by src/features/enrollment/proposal.sql and src/features/examinations/proposal.sql as one transaction. Never run the original pre-core table definitions again.
- For private documents, review enrollment/storage.proposal.sql and existing storage policies. The optional server-only SUPABASE_SERVICE_ROLE_KEY must stay out of Git. Uploads are disabled in demo. The signature is attached to the newest enrollment. Reconcile orphan objects if metadata writes fail.
- Awaiting shared reserve_rto(actor UUID, student UUID, vehicle UUID, start timestamptz, end timestamptz) returning a booking UUID in the same transaction. Until then appointments return 503. Mount Attendance in the instructor screen once booking completion and absence handling are available. Anwin's optional payments adapter returns paidPaise and outstandingPaise.
- School quiz target defaults to 80% via the school.readiness Postgres setting. Timed attempts expire after 10 minutes. Licence alerts are in-app. No external messages are sent.

## Verification

Run npm test, npm run typecheck, npm run build, node --import tsx --test src/features/students/*.test.ts and node src/features/enrollment/proposal.test.mjs. The separate screens.test.mjs uses jsdom and Testing Library React in isolated tooling, with simulated storage and session.

| HTTP method | Paths under /api |
| --- | --- |
| GET | enquiries, students/{id}/profile, students/{id}/progress, students/{id}/attempts |
| POST | enquiries, enrollments, enrollments/finish, licences, rto-tests, rto-tests/result |
| POST | documents (multipart), documents/download, documents/verify, examinations/start, examinations/submit |

POST requires Idempotency-Key. Reuse the same key and body when retrying an uncertain write. Enrollment accepts enquiryId and courseId, with optional quantity and expectedPaise. It returns studentId, enrollmentId and availableCredits. The query parameter is never trusted for identity. JSON uses camelCase.
