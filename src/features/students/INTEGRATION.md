# FirstGear admissions and learner integration

Run npm ci and npm run demo with Node 24. Open /students from the shared dashboard. The fictional admin can schedule trials from saved enquiries, enroll learners, book lessons, collect payments through /operations, and record attendance and assessments. Learners and guardians see their authorized records. Only assigned instructors and admins can submit attendance.

Follow the [database setup](../../../README.md) before live use. Apply the full ordered migration set. Migration 008 introduces reserve_rto and later migrations replace and harden it. The staff form permits a later issue date after a decided attempt. Pending tests block renewal. The last valid day is inclusive in IST. Demo uploads use the temporary PGlite fixture. Use fictional files only. Quiz attempts expire after ten minutes and the default school.readiness setting is 80 percent. Licence notifications are queued in Postgres and can be sent on their due date by the configured worker. Dry runs inspect existing due rows only. See the README reminder worker section.

Run npm test for the booking, billing, assessment, RTO, access and simulated screen checks.

| HTTP method | Paths under /api |
| --- | --- |
| GET | students/access, enquiries, students/{id}/profile, students/{id}/progress, students/{id}/attempts |
| POST | courses, guardians, students/assessment-drafts, students/assessments, students/reviews, examinations/review |
| POST | enquiries, enrollments, enrollments/finish, licences, rto-tests, rto-tests/result |
| POST | documents (multipart), documents/download, documents/verify, examinations/start, examinations/submit |

POST to the listed student handlers requires Idempotency-Key. The separate POST /api/documents/sign invitation route uses staff JSON with enrollmentId or a multipart token for preview and one-time signature submission. Incomplete agreement terms return 422. Reuse the same key and body when retrying an uncertain write. Enrollment accepts enquiryId and courseId, with optional quantity and expectedPaise. It returns studentId, enrollmentId and availableCredits. The query parameter is never trusted for identity. JSON uses camelCase.
