# Proposed integration contracts

Use authenticated JSON under `/api`. Use camelCase in JSON, snake_case in [Postgres](DATABASE.md), UUIDs for IDs, ISO 8601 instants with offsets, YYYY-MM-DD dates and integer paise. A successful response wraps the result in `data`. Errors use `error.code` and `error.message`.

For POST requests send an Idempotency-Key header. Scope it to the authenticated caller. A retry with the same route and body returns the stored result. Reject changed input under the same key with 409. Do not accept a client-supplied role, balance or teaching rate.

## Integrated endpoints

GET /api/dashboard includes notices with id, message and due_at. A null list means the reminders service is unavailable. Instructor selection filters provisional availability on the client. The server checks the selected instructor and vehicle again at booking time.

Admin-only POST endpoints under /api/operations require an Idempotency-Key.

| Action | Request fields | Effect |
| --- | --- | --- |
| capacity | vehicleId, date, availableMinutes (0–840) | Update daily vehicle capacity |
| usage | bookingId, driver (learner or instructor), startsAt, endsAt | Log a non-overlapping interval within a completed driving lesson |
| settlePayroll | bookingId | Record the first paidAt timestamp without initiating a transfer |

## Proposed contracts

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

## Integrated workflows

Staff and admins request GET /availability with kind=trial, studentId, courseId and date for an open enquiry with a trial request. POST /bookings uses the same identifiers and selected startsAt, instructorId and vehicleId. A trial uses the course duration without a credit.

After the end time, the assigned instructor or admin can submit POST /bookings/{id}/complete with actualMinutes and assessments, or with only present=false for absence. The latter consumes the reserved practical credit without teaching minutes or payroll. Completion returns status and teachingMinutes. The rate comes from the instructor record. Only an admin may set hourlyRatePaise through POST /operations/instructors.

POST /rto-tests requires a previously used practice vehicle and a valid licence interval. The service reserves learner and vehicle together. An unavailable vehicle returns 409. Breakdowns queue a message for linked learners, retain their credit and report unresolved reservations to staff. Tests are never moved automatically.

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

## Release changes

- POST /api/operations/extras requires an admin or staff session and Idempotency-Key. Send enrollmentId, confirmed=true and the quoted amountPaise including tax from GET /api/operations offers. The server rechecks availability and price before returning invoiceId. Record receipts through the existing payment route. The last receipt grants one practical credit.
- POST /api/bookings/{id}/cancel with kind set to trial and Idempotency-Key lets staff cancel a future trial. The original enquiry can be scheduled again. There is no credit charge.
- Car availability includes travel for recorded pickups. The returned startsAt remains the lesson time. Configure the optional reminder webhook as described in README.

## Admissions and signing

- Enquiry contact fields include dateOfBirth (YYYY-MM-DD or empty), guardianName, guardianRelationship and guardianPhone. Supply all guardian fields together. AGE_REQUIRED blocks enrollment and trials until the learner turns 18 in Pune.
- POST /api/documents accepts a private PDF, JPEG or PNG up to 5 MiB. Signatures require a PNG, enrollmentId and consent=yes. A second submission with a different key for a collected document returns 409. POST /api/documents/download authorizes the learner or staff before returning an attachment. Legacy bucket files retain their signed URL response.
- Staff POST JSON with enrollmentId to /api/documents/sign to issue a one-use token. Keep it in a URL fragment. POST multipart with token to fetch only the agreement, then submit token, consent=yes and signature as PNG. Invalidated, expired and used links return 410. No external messages are sent.

## Rush scheduling

- Availability slots include womanInstructor. Book or move with preference set to any, specific or woman. A specific choice uses the selected instructorId. A move without a preference retains the existing restriction. The database rechecks the selected slot and returns 409 on a conflict.
- POST /api/waitlist requires an Idempotency-Key and the learner's enrollmentId, startsAt with UTC offset, optional preference and instructorId for specific. Send remove=true to stop watching. Up to ten future watches per learner are supported. GET /api/schedule includes watches. GET /api/dashboard shows openings while a qualifying slot and credit are available.
- POST /api/operations/extraPrice accepts pricePaise from 1 to 20000000 and taxBps from 0 to 10000. Only admins can set the rate. Existing invoices retain their items.
- A sick or absence report blocks the instructor immediately. Planned leave requires approval. A school cancellation with no valid replacement releases the reserved credit even inside three hours.

A learner may update an existing watch at the ten-watch limit. A new eleventh future watch is rejected.

New lesson, trial and RTO reservations, waitlist openings, sick cover and breakdown replacement require a policy, insurance and document expiry dates, service date, odometer and service threshold. Dates include the full listed day in Asia/Kolkata. Mileage at or above the threshold blocks allocation. Existing reservations are not bulk cancelled. Review fleet alerts and complete real records before rollout.

The reminder worker uses a one-minute lease and the same notification UUID for each delivery attempt. Resolve the recipient profile at the trusted provider. Dashboard notices are independent of delivery hours.

New private uploads and mobile signatures are limited to 4 MiB (4,194,304 bytes) before multipart encoding. Existing larger files may require a server with a higher response limit for retrieval.

Staff and admin operations responses include extraWarnings with a learner label, reason and optional pending invoiceId. A missing rate is distinct from an unpaid extra.

Production API requests use a shared Postgres counter per minute. Signing has a separate 30 request budget and other API calls share 240. Exceeding the budget returns 429 with Retry-After. Database failure returns 503. Local demo is exempt. Configure provider-level auth limits separately.

GET /api/operations?view=summary skips admin detail views, including individual lesson feedback, and retains historical report metrics. Staff and instructor scopes are unchanged. Teaching minutes are grouped by instructor name and IST date.

When an operator explicitly enables replay compaction, requests older than the retention period can return a key conflict instead of the original receipt. Reconcile the existing record before attempting another write.

The reminder worker queues fleet date alerts at 30, 7, 1 and 0 days for staff and admins. Licence and fleet dates use Pune time. Breakdown notices can be delivered outside routine delivery hours. Pending pickups remain eligible for a compliant replacement until the lesson starts. RTO vehicles require manual review.

Admin and staff can register and update vehicles via POST /api/operations/vehicles. Staff receive vehicle records through the operations overview. The existing vehicle ops fields hold the paperwork dates and readings. Open breakdowns require repair first.

## Finish workflows

POST /api/desk takes a verified bearer session and JSON with action. Role and actor come from the server. Returns a direct record or list container, with 401 for absent authentication, 403 for denied access and 400 for an empty or unknown action, invalid inputs or conflicting state. Authenticated requests validate the action before checking role access. Use action read to refresh. Inputs and return fields are defined in src/features/finance/desk.ts. All writes execute in one transaction. Do not automatically retry a desk write without reading state first.

| Actions | Access and input |
| --- | --- |
| room, allocate, cancelClass | Office or owner. Resource name and kind, then course enrollment, teacher, room and local start. Cancel by session. |
| attend | Owner or assigned instructor. Session and minutes from 0 to 30. |
| paper, download, verify | Office or owner. Multipart paper includes vehicle, kind, expires and file. Download returns base64 and media. Verify by paper UUID. |
| movement, assignFine | Office or owner. Vehicle, driver, start, end, purpose. Fine, interval and bearer. |
| issue, plan, balance, remind | Office or owner. Itemised course invoice, two dates per course invoice, student warning flag or invoice notice. |
| identity, correct, settle | Owner. Seller details, reasoned invoice correction or instructor and month. |
| share, revoke | Owner. From, to, hours or saved link ID. The secret is returned only on creation. |

POST /api/shared accepts the fragment token as plain text. Success returns from, to and summary. Unknown, revoked, expired and over-limit tokens return 404. Responses are private and uncached. The shared page uses a fragment to keep the token out of URL request logs.

The operations API adds vehicleImpact for staff and owner, reviewed booking IDs on vehicles, and owner-only interruption with incidentId, bookingId, minutes, decision and optional start. The existing payments endpoint keeps its replay key requirement. Intake accepts optional pickupMinutes. The student payments summary permits linked guardians. Practical live scheduling and watches use SQL, trials and completion use the server scheduler.

The learner profile payment summary may include extraTraining messages scoped to the selected learner. Quotes and pending invoices use the same eligibility query as reception. Full settlement reactivates the original enrollment and supplies one available credit.

Vehicle updates below the stored odometer fail with HTTP 422 and ODOMETER_DECREASE. Equal readings remain valid.

For an empty staff trial availability search, optional reason values vehicle_checks and no_vehicle distinguish fleet eligibility from missing available vehicles. vehicleType identifies the requested category. Refresh after correcting fleet data.

### Learner login
Live POST /api/enrollments requires a valid learner email for an unlinked student (422 otherwise). The receipt includes invitation. Staff/admin can POST /api/enrollments/invite with { enrollmentId } and an Idempotency-Key to request setup again. The server uses the saved address. Reuse the same Idempotency-Key on retries. An actor's repeated key for the same enrollment and recipient returns the saved result (pending during delivery), without sending twice. Reusing it for a different target returns 409. A fresh send within 60 seconds of a send attempt to that recipient returns 429 INVITE_COOLDOWN, including across staff accounts. Failed sends require a new key after cooldown. Auth provider limits also apply. FIRSTGEAR_APP_URL must be the configured HTTPS origin. Results are sent (requested, delivery unverified), pending (enrolled, retry needed), conflict (manual identity review), linked (existing account), or demo (no email). No password is returned.

Billing returns needsTax on each unbilled enrollment. POST /api/operations/invoices accepts optional taxBasisPoints (integer 0 through 10000). Only the owner may supply a missing rate. An absent required rate returns TAX_REQUIRED (422), a replacement returns TAX_LOCKED (409), and unauthorized overrides return 403.

API failures return { error: { code, message } }. Unsupported methods return 405 with Allow. Use multipart/form-data for documents (415 for other media, 400 for unreadable multipart). Shared reports return the same 404 NOT_FOUND for invalid, revoked and expired tokens. Demo invitations require a real fixture enrollment and office access. Watching a time is unavailable in admin demo mode.
