# Proposed Postgres schema

Use UUID primary keys, snake_case columns, explicit foreign keys and created_at timestamps. Names ending in _id reference the corresponding entity. Use timestamptz for instants, date for licence dates, integer paise for INR and integer minutes for teaching time. The lists below identify shared fields, not complete migrations.

## Applied schema and integration order

Migrations 001 through 004 establish the planner and authenticated dashboard. Apply 005_operations, 006_learning, 007_quizzes, 008_reservations, 009_fleet, 010_notices, 011_extras, 012_pickups and 20261219111739_admissions together. Vehicle capacity is keyed by vehicle and IST service day. Driving intervals reference a completed booking and linked driver profile. Only administrators record capacity, driving and payroll settlement. The authenticated firstgear_notices() function returns up to ten due messages for auth.uid() and excludes expired licence reminders. Keep fictional seeds out of production. The table lists below describe the broader target design.

The current service serializes contested writes with a share row exclusive lock on bookings. A trial has a trial_course_id and instructor, with no enrollment or lesson credit. An RTO appointment has a vehicle and learner, with no instructor or enrollment. The server-only reserve_rto function runs inside school_action. A completed session stores actual_minutes, feedback and a single payroll rate snapshot keyed by booking_id. An absence has zero minutes. Future breakdown substitutions change only vehicle_id and queue notifications in the same transaction.

## Identity and enrollment

- profiles(id linked to auth.users, role, display_name), students(profile_id nullable until signup, phone, pickup_location), guardian_links(guardian_id, student_id).
- enquiries(student_id, source, course_id, status, follow_up_at, converted_at). Create a student record at first contact and reuse it at conversion.
- courses(name, vehicle_type, price_paise, duration_minutes, practical_count, simulator_count, includes_licence). Snapshot agreed terms on enrollments(student_id, course_id, price_paise, duration_minutes, practical_count, status).
- documents(student_id, kind, storage_path, verified_at). The admissions migration stores file content by document ID in firstgear_private.document_files, with no browser grants. The document row and content commit together. A learner has one proof per kind, and one signature per enrollment. The signature_requests table holds a hashed short-lived token per enrollment. Both tables have RLS enabled. Student date_of_birth, guardian_name, guardian_phone and guardian_relationship are kept separately from guardian_links.

## Scheduling

- instructors(profile_id, qualifications, hourly_rate_paise), shifts(instructor_id, starts_at, ends_at), leaves(instructor_id, starts_at, ends_at), vehicles(registration, vehicle_type, status, insurance_expires_on, service_due_on).
- bookings(student_id, enrollment_id nullable for trial, kind, instructor_id, vehicle_id, starts_at, ends_at, status, pickup_location, actual_minutes). Kinds include trial, practical, extra, theory, simulator and rto.
- resource_reservations(booking_id, resource_type, resource_id, occupied, released_at). Use a half-open tstzrange for occupied including any travel buffer. Reserve learner, instructor, vehicle or simulator as applicable. With btree_gist, exclude overlapping active ranges for the same resource_type and resource_id. Reject empty ranges. Keep old rows for audit.
- lesson_credits(enrollment_id, booking_id, state, source). One row per entitlement. Lock an available row before reserving it. Enforce at most one reserved or consumed credit per booking. Retain cancellation history on bookings.

## Training and licensing

- assessments(booking_id, skill, rating, notes). Unique per booking and skill. Proposed rating scale 1–5.
- questions(prompt, choices, correct_choice, topic), test_attempts(student_id, score, total, submitted_at), test_answers(attempt_id, question_id, choice). Keep answer keys server-side.
- licences(student_id, issued_on, expires_on, stage), rto_tests(licence_id, booking_id, attempt_number, result). Unique attempt number per licence.

## Operations and money

- breakdowns(vehicle_id, reported_by, reported_at, resolved_at, details), maintenance(vehicle_id, serviced_on, notes), fuel_logs(vehicle_id, litres, filled_at), vehicle_usage(booking_id, vehicle_id, actual_driver_id, starts_at, ends_at), traffic_fines(vehicle_id, occurred_at, usage_id, amount_paise).
- expenses(vehicle_id, category, amount_paise, incurred_on, source_id). Record each service or fuel cost once here, linked to the originating record.
- invoices(enrollment_id, issued_at), invoice_items(invoice_id, kind, amount_paise, tax_paise), payments(invoice_id, amount_paise, method, received_at, request_key). Amount on a line excludes its tax. Keep government charges distinct.
- payroll(booking_id unique, instructor_id, actual_minutes, rate_paise, amount_paise). Snapshot the rate at completion.
- notifications(recipient_id, event_key, due_at, sent_at, message), request_log(actor_id, request_key, payload_hash, response). Enforce uniqueness per recipient and event, and per actor and request key.

Test policies with separate users. Index foreign keys and time-based lookups. Apply the [business rules](BUSINESS_RULES.md) inside the database transaction for each contested write.

## Release migrations

Apply 011 and 012 together after 010. The course invoice remains unique per enrollment through a partial index. An extra invoice can grant at most one credit through lesson_credits.extra_invoice_id. Use the server billing transaction for payments. Configure the approved extra price and tax in Billing before selling extras.

Bookings store occupied_from to include travel before the lesson. The trigger uses school.pickup_minutes (default 15) for new car lessons with a pickup address. Existing reservations retain their original start. Both the HTTPS scheduler and reserve_rto check occupied_from. The reminder worker locks a due notification while awaiting webhook acceptance and uses its UUID for deduplication. See README for setup.

## Rush migration

Apply 20261219111739_admissions followed by 20261219115028_rush. The migration adds no pricing or instructor data. extra_lesson_price holds a single admin-approved rate and tax for new quotes. lesson_waitlist stores a learner's preferred start and instructor criteria. Both tables deny direct browser access. The schedule and notices functions scope watches to the authenticated learner.

bookings.instructor_preference records any, specific or woman. Only explicit instructors.ops.womanInstructor flags qualify. Inserting an approved leave runs firstgear_private.cover_leave under the booking lock. It preserves the vehicle and credit on reassignment, releases the credit on a school cancellation and flags lessons already underway for manual review.

Apply 20261219130001_watch_limit.sql after the previous migration. Permit updates to existing watches at capacity without opening an eleventh slot.

Apply 20261219130002_compliance.sql after the previous migration. Require valid vehicle records through the lesson's IST date and mileage below the service threshold.

Apply 20261219130003_delivery.sql after the previous migration. Lease due reminders briefly and isolate failed deliveries.

Apply 20261219130004_integrity.sql after the previous migration. Reject invalid scheduling state on writes without rewriting historical rows.

Existing sites should review historical booking, enrollment and vehicle values before validating booking_state_known, booking_kind_known, enrollment_state_known and vehicle_state_known with ALTER TABLE ... VALIDATE CONSTRAINT. New and modified rows are checked immediately. Schedule index creation outside peak hours.

Apply 20261219130005_limits.sql after the previous migration. Fixed-window counters shared across application instances. No raw tokens or addresses.

Apply 20261219130006_replay.sql after the previous migration. Track retry storage age and compact only after an operator sets an explicit retention window.

The database owner may schedule SELECT firstgear_private.compact_replays() after the school approves school.replay_days (minimum 30). Unset means no compaction. Each invocation removes at most 1,000 expired response bodies and replaces their hashes with a permanent conflict marker. This irreversibly ends successful replay for those keys. Never delete the keys. Old rows start aging on migration day. Monitor pg_total_relation_size('public.request_log') as keys still grow.

The reminder worker queues fleet date alerts at 30, 7, 1 and 0 days for staff and admins. Licence and fleet dates use Pune time. Breakdown notices can be delivered outside routine delivery hours. Pending pickups remain eligible for a compliant replacement until the lesson starts. RTO vehicles require manual review.

Admin and staff can register and update vehicles via POST /api/operations/vehicles. Staff receive vehicle records through the operations overview. The existing vehicle ops fields hold the paperwork dates and readings. Open breakdowns require repair first.

## Finish migrations

Apply after 20261219130006_replay. New files in order follow.

1. `20261219200001_category.sql`
2. `20261219200002_ll_reconcile.sql`
3. `20261219200004_expiry.sql`
4. `20261219200005_renewal.sql`
5. `20261219200006_supersede.sql`
6. `20261219200008_interruptions.sql`
7. `20261219200009_pickup.sql`
8. `20261219200010_classes.sql`
9. `20261219200011_papers.sql`
10. `20261219200012_movements.sql`
11. `20261219200013_identity.sql`
12. `20261219200014_series.sql`
13. `20261219200015_corrections.sql`
14. `20261219200016_dues.sql`
15. `20261219200017_shares.sql`
16. `20261220000001_invites.sql`

For an existing deployment, first verify a restorable backup and rehearse against a staging copy. Check for custom RPC changes because guarded function replacements abort on unexpected definitions. Run npm run db:check, inspect node scripts/release-db.mjs sql, then use npm run db:apply during a maintenance window, followed by npm run db:check. The server role must be able to access firstgear_private. Keep this schema outside the exposed API. Never run the seed against hosted data. Verify the owner, staff, teacher, learner and guardian accounts before enabling delivery.

Private tables store interrupted lessons, classroom resources, documents, seller identity, annual counters, corrections, instalments and hashed share tokens. The bills, cashbook and dues views calculate effective charges, net payments and installment balances. The public booking vehicle is nullable only for room sessions. Vehicle ops caches the earliest verified paper date. Archived learner licences preserve attempts. Existing invoice identities remain legacy references. The annual counter advances only on a successful insert.

No new NOT VALID checks were added. Inspect pg_constraint for unvalidated checks from 20261219130004_integrity. Resolve any historical exceptions with the owner, then validate booking_state_known and booking_kind_known on bookings, vehicle_state_known on vehicles and enrollment_state_known on enrollments using ALTER TABLE ... VALIDATE CONSTRAINT individually. Do not discard historical rows. Configure FIRSTGEAR_APP_URL before enabling setup emails.

Empty trial searches reuse vehicle_eligible and the current available fleet by category to explain missing time slots. No schema change is required.

### Learner account setup
After enrollment commits, the server requests Supabase email signup, checks the new Auth ID and signup challenge, and atomically creates a learner profile and links students.profile_id. The server DB role needs read access to auth.users. Existing identities and partial provisioning conflicts require manual review. The private invites table records request and recipient digests, enrollment, time and outcome. Only the server database role should have access. Enable email signup, confirmations and custom SMTP for customer delivery. Every deployment must configure FIRSTGEAR_APP_URL with their HTTPS origin and allow its /set-password URL. Keep the confirmation template link pointing to {{ .ConfirmationURL }}.

### Runtime and tooling settings

- VERCEL and VERCEL_ENV are platform metadata. VERCEL selects trusted platform IP handling. VERCEL_ENV no longer supplies a fallback redirect.
- NODE_ENV is set by Next.js. Demo data requires development mode.
- PGPORT and PGUSER select the local disposable PostgreSQL cluster for the rush test.
- FIRSTGEAR_PUBLIC_CA is injected by next.config.mjs from the bundled public certificate. Do not populate it with private key material.

For an enrollment missing terms.taxBasisPoints, the owner may supply the approved rate while issuing the first course invoice. The server locks the enrollment and saves the missing field and invoice in one transaction. Existing rates and invoiced terms cannot be overwritten. No schema migration is needed.
