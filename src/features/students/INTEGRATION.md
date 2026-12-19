# FirstGear learner integration

Tested as isolated features against the planning commit f125c47. No shared app, migration files or credential setup were present. All SQL here is a proposal for Athmaj to reconcile. Do not run it directly against an existing school project.

## App shell

- Mount `Admissions` from students/Admissions.tsx for staff. Supply the shared trial slot picker, lesson booking action and optional enrollment receipt callback. The trial picker returns an available slot without reserving it. Admissions submits it to POST /api/bookings with kind trial. Staff track trial stages manually until booking events are wired.
- Mount `Dashboard` from student-dashboard/Dashboard.tsx with the session-linked student ID, staff false and shared booking action. Staff use the same profile from Admissions.
- Mount `LinkedProgress` from training/Training.tsx for each authorized guardian link and for assigned instructors. Do not give guardians the full profile. Mount `Attendance` keyed by booking ID on the instructor screen. Supply absence handling from scheduling. Completion posts to /api/bookings/{id}/complete. That transaction must persist assessments, actual minutes and attendance including theory and simulator sessions. It owns credit consumption and payroll handoff.
- Use existing layout and UI primitives once available. Current controls use Tailwind, Lucide and Recharts. Verify narrow phone and desktop layouts after integration.

## Authenticated routes

Bind `routes(backend)` in students/api.server.ts to thin handlers for these paths only. Never install it as a global catch-all. Use the team's verified server session for session(request) and return the profile UUID or null. Bind rpc to the team's server-only privileged Supabase client. Never expose privileged keys to the browser. Bind privateFiles to storage.from("firstgear-private") with upsert disabled. Anwin supplies payments(actor, studentId) returning paidPaise and outstandingPaise. Missing finance displays unavailable.

| HTTP method | Paths under /api |
| --- | --- |
| GET | enquiries, students/{id}/profile, students/{id}/progress, students/{id}/attempts |
| POST | enquiries, enrollments, enrollments/finish, licences, rto-tests, rto-tests/result |
| POST | documents (multipart), documents/download, documents/verify, examinations/start, examinations/submit |

POST requires Idempotency-Key. Reuse the same key and body when retrying an uncertain write. Enrollment accepts enquiryId and courseId, with optional quantity and expectedPaise. It returns studentId, enrollmentId and availableCredits. The query parameter is never trusted for identity. JSON uses camelCase.

## Database coordination

1. Reconcile enrollment/proposal.sql through the second phase marker after profiles. Keep one definition per table. Review student to auth profile mapping and guardian link provisioning with the lead.
2. Shared dependencies are bookings, instructors, notifications, lesson_credits and request_log. Confirm state names (available, completed, scheduled, confirmed, reserved), role strings (admin, staff, instructor, learner, guardian), text request keys, and uniqueness per actor/key. Confirm course credit issuance happens only once in enrollment. The database adapter reserve_rto(actor UUID, student UUID, vehicle UUID, start timestamptz, end timestamptz) must return a booking UUID within the caller transaction or raise a shared conflict. It must validate availability, vehicle compatibility and school hours.
3. Merge the remaining proposal and examinations/proposal.sql. Validate server role grants and restrictive RLS using separate Supabase accounts. Review enrollment/storage.proposal.sql separately for a new private bucket. Set request size limits at ingress. Retain private files only as needed and reconcile orphan objects if a metadata write fails. The canvas captures a signature for the newest enrollment, not a signed PDF.
4. Readiness uses a school target of 80% by default, configurable with the Postgres setting school.readiness. Tests run for ten minutes. Late submissions score zero. The LL expiry day is treated as expired and a conflicting earlier recorded date takes precedence. Dashboard alerts are in-app. No external messages or government API calls are sent.

## Reproduction

Run in an isolated copy of src with Node 20, TypeScript 5, React 19, React DOM, Zod 4, Lucide React, Recharts 3, tsx, PGlite 0.6, jsdom 26 and Testing Library React. These are test versions only. The repository has no package scripts yet.

```sh
node --import tsx --test src/features/students/rules.test.ts
node src/features/enrollment/proposal.test.mjs
node --import tsx src/features/students/screens.test.mjs
```

The DOM test runs the SQL suite first. Fixtures simulate the session, storage and RTO booking in memory. They do not demonstrate live Supabase policies, real reservation concurrency, payroll, payment accuracy or device rendering.
