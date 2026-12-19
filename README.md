# FirstGear Driving School Management System

Start with the [Codex contributor guide](AGENTS.md) and [12-hour team plan](docs/TEAM_TASKS.md).

FirstGear needs a shared timetable for 10 instructors, 12 cars and 6 scooters. The planned application will connect lesson bookings with learner progress, licence appointments, vehicle availability and billing.

## Run the planner

Use Node 24. Run `npm ci` and then `npm run demo`. Open the printed localhost URL. This development-only mode uses an in-memory PGlite database with a fictional admin, three learners and 31 days of shifts. Restarting the process resets all data. Select a learner, date, time and vehicle, then book, move or cancel a lesson.

For a new Supabase project, apply migrations 001 through 010 in order in one transaction. On an existing project with 001 through 004, review and apply only 005 through 010. Keep seed.sql local. Verify the private bucket policies in src/features/enrollment/storage.proposal.sql before enabling uploads. Use an approved school.course_tax_bps database setting before enrollment and set instructor hourly rates in Operations.

Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and server-only DATABASE_URL for the same project. The server needs a trusted Postgres connection for admissions, operations, trials and attendance. Practical scheduling and dashboards use authenticated Supabase RPCs. Keep FIRSTGEAR_DEMO off and run npm run dev. Only configure SUPABASE_SERVICE_ROLE_KEY on the server when using private uploads. Provision a matching profiles row for each Auth account.

Run npm test, npm run typecheck and npm run build. Tests use disposable PGlite databases and simulated sessions. Concurrent requests to PGlite share one connection.

## Dashboard access

After sign-in, admin, staff, instructor, learner and guardian accounts open /admin, /staff, /instructor, /student and /parent respectively. The firstgear_dashboard function uses the authenticated identity. Link instructors and students with profile_id and guardians with guardian_links. Only staff, admins and learners can open the planner. Local demo mode runs as the fictional admin.

## Current scope

Use /students to record an enquiry, schedule a trial, enroll, manage licences and record attendance. Admins and assigned instructors can save drafts before a lesson ends and publish attendance afterward. Practical lessons use one reserved credit. An absence uses that credit without creating payroll. /operations manages billing, resources, payroll and reports. A breakdown replaces compatible future lesson vehicles where possible and leaves test vehicles for manual review.

See [API contracts](docs/API_CONTRACTS.md) for scheduling and retries. For databases already on 008, apply 009 and 010 together before starting this release.

## Pickup, billing and reminders

- Enter a pickup location for a car learner to reserve travel time before new lessons and trials. The default is 15 minutes. Set the database parameter `school.pickup_minutes` to 0–120 minutes to change it. Existing reservations keep their original start. Choose an instructor in the planner to limit results to that person.
- Set `school.extra_paise` to the approved base price in paise. The local demo uses ₹450. Billing offers an extra lesson when no credits are available, the enrollment has a tax rate and no extra invoice is pending. Confirm consent, issue the separate invoice and record receipts. Full settlement grants one credit.
- Run `node --import tsx scripts/reminders.ts` with DATABASE_URL for a read-only check. Schedule the same command with `--send` every five minutes only after setting REMINDER_WEBHOOK and REMINDER_TOKEN on the server. The trusted HTTPS endpoint must accept a bearer token, deduplicate by Idempotency-Key and resolve the recipient profile UUID. JSON contains id, recipient, startsAt and message. Return 2xx only after accepting delivery. Each run handles up to 100 due lessons and stops on failure. Monitor nonzero exits and retry. No messages go out by default.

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
