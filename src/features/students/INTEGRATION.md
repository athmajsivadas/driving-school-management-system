# FirstGear admissions and learner integration

Run npm ci and npm run demo with Node 24. Open /students from the shared dashboard. The fictional admin can schedule trials from saved enquiries, enroll learners, book lessons, collect payments through /operations, and record attendance and assessments. Learners and guardians see their authorized records. Only assigned instructors and admins can submit attendance.

Follow the [database setup](../../../README.md) before live use. The shared reserve_rto function is in migration 008. Demo uploads use the temporary PGlite fixture. Use fictional files only. Quiz attempts expire after ten minutes and the default school.readiness setting is 80 percent. Licence notifications are queued locally. The reminder worker can deliver through a configured webhook in send mode.

Run npm test for the booking, billing, assessment, RTO, access and simulated screen checks.

| HTTP method | Paths under /api |
| --- | --- |
| GET | students/access, enquiries, students/{id}/profile, students/{id}/progress, students/{id}/attempts |
| POST | courses, guardians, students/assessment-drafts, students/assessments, students/reviews, examinations/review |
| POST | enquiries, enrollments, enrollments/finish, licences, rto-tests, rto-tests/result |
| POST | documents (multipart), documents/download, documents/verify, examinations/start, examinations/submit |

POST requires Idempotency-Key. Reuse the same key and body when retrying an uncertain write. Enrollment accepts enquiryId and courseId, with optional quantity and expectedPaise. It returns studentId, enrollmentId and availableCredits. The query parameter is never trusted for identity. JSON uses camelCase.
