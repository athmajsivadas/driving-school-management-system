# Proposed integration contracts

Use authenticated JSON under `/api`. Use camelCase in JSON, snake_case in [Postgres](DATABASE.md), UUIDs for IDs, ISO 8601 instants with offsets, YYYY-MM-DD dates and integer paise. A successful response wraps the result in `data`. Errors use `error.code` and `error.message`.

For POST requests send an Idempotency-Key header. Scope it to the authenticated caller. A retry with the same route and body returns the stored result. Reject changed input under the same key with 409. Do not accept a client-supplied role, balance or teaching rate.

| Owner | Method and path | Request fields | Result inside data |
| --- | --- | --- | --- |
| Athul | POST /enrollments | enquiryId, courseId | studentId, enrollmentId, availableCredits |
| Anwin | GET /resources | date, vehicleType | vehicles, instructors, shifts, leaves |
| Athmaj | GET /availability | enrollmentId, date, pickupLocation optional | slots with startsAt, endsAt, instructorId, vehicleId |
| Athmaj | POST /bookings | enrollmentId, startsAt, instructorId, vehicleId, kind | bookingId, status, availableCredits |
| Athmaj | POST /bookings/{id}/move | startsAt, instructorId, vehicleId | bookingId, startsAt, endsAt |
| Athmaj | POST /bookings/{id}/cancel | reason | status, creditConsumed, availableCredits |
| Athmaj | POST /bookings/{id}/complete | actualMinutes, assessments array of skill, rating and notes | status, teachingMinutes |
| Athul | GET /students/{id}/progress | none | completedLessons, skills, latestFeedback |
| Athul | POST /rto-tests | licenceId, vehicleId, startsAt, endsAt | testId, bookingId |
| Anwin | POST /vehicles/{id}/breakdowns | details | breakdownId, reassignedCount, unresolvedCount |
| Anwin | POST /invoices/{id}/payments | amountPaise, method | paymentId, outstandingPaise |

For trials, accept studentId and courseId in place of enrollmentId after staff authorization. For RTO appointments, call the shared reservation service within test creation. Breakdown reporting calls the same service for reassignment. Return only records and fields visible to the caller.

## Failure example

Two clients see the same slot. Revalidate on submission. The second request receives HTTP 409 and the UI refreshes availability.

```json
{
  "error": {
    "code": "SLOT_CONFLICT",
    "message": "This slot was just taken. Choose another time."
  }
}
```

Use 401 for missing authentication, 403 for denied access, 404 for missing records, 409 for conflicts and 422 for invalid inputs or eligibility. Other shared codes include NO_CREDITS, VEHICLE_UNAVAILABLE and TEST_TOO_EARLY. Never return raw database errors.
