# FirstGear Driving School Management System

Start with the [Codex contributor guide](AGENTS.md) and [12-hour team plan](docs/TEAM_TASKS.md).

FirstGear needs a shared timetable for 10 instructors, 12 cars and 6 scooters. The planned application will connect lesson bookings with learner progress, licence appointments, vehicle availability and billing.

## Run the planner

Use Node 24. Run `npm ci` and then `npm run demo`. Open the printed localhost URL. This development-only mode uses an in-memory PGlite database with a fictional admin, three learners and 31 days of shifts. Restarting the process resets all data. Select a learner, date, time and vehicle, then book, move or cancel a lesson.

For a new Supabase project, apply all SQL migrations in filename order through 20261220000001_invites. Configure FIRSTGEAR_APP_URL for setup emails. The tracked seed.sql contains fictional fixtures for local execution only. Never apply it to a hosted database. Set the approved course tax in FIRSTGEAR_COURSE_TAX_BPS (0–10000 basis points) or the school.course_tax_bps database setting before enrollment and set instructor hourly rates in Operations.

Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and server-only DATABASE_URL for the same project. The server needs a trusted Postgres connection for admissions, operations, trials and attendance. Practical scheduling and dashboards use authenticated Supabase RPCs. Keep FIRSTGEAR_DEMO off and run npm run dev. Only legacy bucket downloads require server-only SUPABASE_SERVICE_ROLE_KEY. Provision a matching profiles row for each Auth account.

With the same project's verified TLS database URL (`sslmode=verify-full`) in .env.local, use `npm run db:check` to verify the release. The server and release script use the [Supabase public root CA](https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt) bundled at `supabase/prod-ca-2021.crt` for verified Supabase connections. Run from the project root. To rotate the certificate, replace it with the current certificate from Database Settings or specify an explicit `sslrootcert` path. Keep `sslmode=verify-full` enabled.

For an existing 001–004 database, review `node scripts/release-db.mjs sql` and run `npm run db:apply` once from a network with PostgreSQL access. This transaction checks prerequisites, skips installed steps, checks permissions and reloads the API schema. It excludes demo data and legacy bucket provisioning. Confirm the database is reachable from the application server before release.

Run npm test, npm run typecheck and npm run build. Tests use disposable PGlite databases and simulated sessions. Concurrent requests to PGlite share one connection.

## Dashboard access

After sign-in, admin, staff, instructor, learner and guardian accounts open /admin, /staff, /instructor, /student and /parent respectively. The firstgear_dashboard function uses the authenticated identity. Link instructors and students with profile_id and guardians with guardian_links. Only staff, admins and learners can open the planner. Local demo mode runs as the fictional admin.

## Current scope

Use /students to record an enquiry, schedule a trial, enroll, manage licences and record attendance. Admins and assigned instructors can save drafts before a lesson ends and publish attendance afterward. Practical lessons use one reserved credit. An absence uses that credit without creating payroll. /operations manages billing, resources, payroll and reports. A breakdown replaces compatible future lesson vehicles where possible and leaves test vehicles for manual review.

See [API contracts](docs/API_CONTRACTS.md) for scheduling and retries. After 012, apply 20261219111739_admissions and 20261219115028_rush, then all six 20261219130001–20261219130006 migrations in order, followed by the [finish migrations](docs/DATABASE.md#finish-migrations) before deploying this release. Verify policy numbers, odometers, service thresholds and dates in Fleet first. Missing compliance records block new bookings.

## Enquiries, documents and phone signing

In /students, save enquiries even before a birthday is known. FirstGear requires age 18 in Pune for trials and enrollment. Use Edit / enroll on the original enquiry to keep the same learner, or search by phone before creating a record. Guardian contact details are independent of administrator-approved account links.

In Documents, proofs and photos follow the learner. Choose Signature for each enrollment and sign on the touch pad or generate a single-use link for the learner. A link expires after 15 minutes and a new link replaces it. Share privately. A phone needs a reachable HTTPS origin. Localhost links only work on the same device. Check signature status after signing. New files use private Postgres storage and count toward database usage. Use fictional files for demonstrations.

## Pickup, billing and reminders

- Enter a pickup location for a car learner to reserve travel time before new lessons and trials. Set pickup minutes on the learner intake form to override the 15 minute default. Set the database parameter `school.pickup_minutes` to 0–120 minutes to change it. Existing reservations keep their original start. Choose an instructor in the planner to limit results to that person.
- Admins can set the approved price in rupees and tax in basis points under Operations → Billing → Extra lesson pricing. This overrides the legacy `school.extra_paise` setting. The local demo uses ₹450. Billing offers an extra lesson when no credits are available, a tax rate is configured and no extra invoice is pending. Confirm consent, issue the separate invoice and record receipts. Full settlement grants one credit. For a completed enrollment the latest RTO attempt must be a failure decided since enrollment. Full payment reopens that enrollment.

### Reminder worker

- **Inspect** — npm run reminders checks the configured database for an existing due, retry-eligible notification. This dry run includes routine work even outside sending hours. It does not generate fleet notices, claim rows, update retries, check provider credentials or contact the provider. An empty result only describes the current queue.
- **Deliver** — schedule npm run reminders -- --send every five minutes in a configured environment. It generates fleet notices and processes up to 100 notifications per run. Routine delivery runs 08:00 inclusive to 20:00 exclusive IST. Licence messages with relative dates expire at IST midnight. Fleet notices can catch up within 48 hours. Breakdown and vehicle alerts bypass quiet hours for 24 hours. In configured non-demo mode the breakdown API also attempts urgent delivery after responding, independently of the CLI.
- The worker needs DATABASE_URL. Sending also requires REMINDER_WEBHOOK and REMINDER_TOKEN. The trusted HTTPS receiver must validate bearer credentials, deduplicate by Idempotency-Key, resolve recipient UUID and accept id, recipient, startsAt and message. Return 2xx only after accepting delivery.
- Retry delays are 5, 10, 20 and 40 minutes. After five failures, investigate notifications.failed_at and the receiver before requeuing still-relevant unsent rows. Clear failed_at and retry_at and reset attempts to zero only for reviewed rows. Monitor nonzero exits.

## Course catalogue

| Course | Fee | Practical lessons | Additional services |
| --- | ---: | --- | --- |
| Two-Wheeler | ₹3,500 | 10 × 30 minutes | Road signs class |
| Car Learner | ₹7,500 | 20 × 45 minutes | Home pickup, theory and four simulator sessions |
| Car + Licence | ₹10,500 | 20 × 45 minutes | Car Learner services, licence paperwork, RTO booking and test vehicle |
| Refresher | ₹700 per lesson | 60 minutes each | For licence holders |

## First demo

Enroll a learner, reserve a car and instructor, then attempt an overlapping booking. The system should reject the conflict and offer a free slot. After the lesson, the instructor records feedback that the learner and their next instructor can see.

Use fictional learner records for demos. Keep credentials, signatures and identity documents out of Git.

## Monday rush check

Use a linked learner with an active enrollment and credits. In Operations, verify shifts and qualifications and mark only instructors who opt into woman instructor requests. In the planner choose Monday, 07:00 IST and the preference. If the time is full, choose a later opening or watch that time on the dashboard. A watch never books automatically. Lesson reminders appear in the dashboard from 24 hours before the start.

Run `node scripts/rush-check.cjs` against a disposable local PostgreSQL cluster with the anon, authenticated and service_role roles, using a database administrator with permission to create databases and assume authenticated. The script uses 127.0.0.1, PGPORT, PGUSER and standard PostgreSQL authentication. It creates and drops its own database and races 15 independent sessions for four instructor slots with one sickness and one unavailable car.

## Request limits

The API proxy needs the migrated database. On Vercel it uses the platform client IP. On other hosts set FIRSTGEAR_TRUSTED_IP_HEADER only to a header overwritten by your reverse proxy, and block direct origin access. Without a trusted address the fallback groups API calls by bearer credential, with shared budgets for anonymous requests and signing. Use upstream protection for traffic spikes and configure Supabase Auth limits separately.

The reminder worker queues fleet date alerts at 30, 7, 1 and 0 days for staff and admins. Licence and fleet dates use Pune time. Breakdown notices can be delivered outside routine delivery hours. Pending pickups remain eligible for a compliant replacement until the lesson starts. RTO vehicles require manual review.

## Operations walkthrough

Run npm ci and npm run demo with Node 24. Use fictional data only. In Operations, expand **Classes, vehicle records and finance**. Register a room and allocate a learner to a teacher on shift. Record actual minutes after class. In the same panel, upload and check vehicle documents, attribute fines, or manage finance. Owners should configure business identity before issuing a bill. The itemised form issues a course bill, while Billing takes payments and prints the invoice and receipts. Use the owner overview for date filters and CSV or Print / Save as PDF. Create a time-limited summary link in the records panel and keep it private. On the learner licence timeline, open the application checklist to print the helper.

See [handoff](docs/FINISH.md) for test coverage and remaining verification. No additional environment variables are required.
