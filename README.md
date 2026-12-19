# FirstGear Driving School Management System

Start with the [Codex contributor guide](AGENTS.md) and [12-hour team plan](docs/TEAM_TASKS.md).

FirstGear needs a shared timetable for 10 instructors, 12 cars and 6 scooters. The planned application will connect lesson bookings with learner progress, licence appointments, vehicle availability and billing.

## Run the planner

Use Node 24. Run `npm ci` and then `npm run demo`. Open the printed localhost URL. This development-only mode uses an in-memory PGlite database with a fictional admin, three learners and 31 days of shifts. Restarting the process resets all data. Select a learner, date, time and vehicle, then book, move or cancel a lesson.

For a new Supabase project, run migrations 001–004 in order in one transaction. Skip projects already configured. Keep seed.sql local. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local and leave demo mode off. Run npm run dev. Live routes use HTTPS with the signed-in user token. No database password is required. Provision a Supabase Auth account and a matching profiles row with the same UUID and a school role. Learners need students.profile_id linked. The authenticated firstgear_schedule function checks ownership and serializes writes. Never grant anonymous execution.

Run `npm test`, `npm run typecheck` and `npm run build`. The tests use one embedded database. Verify parallel sessions separately before a live deployment.

## Dashboard access

After sign-in, admin, staff, instructor, learner and guardian accounts open /admin, /staff, /instructor, /student and /parent respectively. The firstgear_dashboard function uses the authenticated identity. Link instructors and students with profile_id and guardians with guardian_links. Only staff, admins and learners can open the planner. Local demo mode runs as the fictional admin.

## Current scope

Practical lessons only. GET /api/schedule supplies enrollments and upcoming lessons. See [API contracts](docs/API_CONTRACTS.md) for availability, booking, move and cancellation. Moves cancel and replace the original record atomically. Use the returned bookingId. Writes serialize on the bookings table. All writers must use the shared service. Reminder rows are queued for linked learners. Delivery, trials, pickup buffers, RTO reservations, attendance, breakdown recovery and paid extras remain open.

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
