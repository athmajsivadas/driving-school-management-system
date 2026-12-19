# FirstGear operations on Athmaj’s planner

Run Node 24 and npm ci, then npm run demo. Open the planner and choose Operations, or visit /operations. The shared development-only PGlite fixture resets on restart. It supplies 10 instructors, 12 dual-control cars, 6 scooters and three learners. The shared demo fixture initializes the extension tables and sets an illustrative ₹300 hourly rate. Demo invoices use zero tax if no rate is specified.

## Reproduce

    npm test
    node --test src/features/finance/operations.test.mjs
    npm run typecheck
    npm run build

The integration suite runs on disposable PGlite using the planner fixture. It covers the booking service, leave approval, payment replay, changed requests, overpayment, a breakdown, duplicate reports, credit protection, repair and fleet expenses. Test concurrent independent sessions, Supabase credentials and production permissions in a separate test project.

## Shared database and routes

Apply migrations 001 through 012 as described in the [setup guide](../../../README.md). The operations routes need server-only DATABASE_URL in addition to the public Supabase settings. Configure the approved school.course_tax_bps before enrollment. Existing enrollment terms retain their tax snapshot. Issue extra lessons separately after consent. Full payment grants one extra credit.

The planner and /operations use the same sign-in and server bearer verification. GET /api/operations reads the role-specific snapshot. Admin manages operations, staff receives billing, and instructors need a linked instructors.profile_id. GET /api/resources returns provisional resources to admin and staff. POST /api/invoices/[id]/payments and /api/vehicles/[id]/breakdowns use the team contracts. Other form actions POST to /api/operations/[action]. Writes use the planner transaction, booking lock and actor-scoped request log. Retry keys survive retries while the form stays mounted.

Pending leave stays outside the planner leaves table until approval. Sickness and absence block immediately. The leave trigger handles future bookings, including pickup travel. It respects instructor preferences and releases the credit if no substitute qualifies. Inactive instructors keep their qualifications in metadata and offer none to the booking engine. Shifts are created one week at a time. Staff review notices are queued in notifications. Breakdowns automatically reassign compatible future lessons and queue notifications for linked learners. In-progress and RTO reservations require manual review. Attendance records payroll once with the current instructor rate. First-attempt results use the local decision date. Admins enter actual driver intervals and daily vehicle capacity in Fleet. Utilization covers only reported days. Payroll settlement records an existing payment. Dashboard reminders are in-app only. External reminders require the optional webhook worker. Direct PDF generation remains outside this integration.
