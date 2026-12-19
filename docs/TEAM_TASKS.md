# Parallel work plan

| Owner | Branch | Primary folders under src/features |
| --- | --- | --- |
| Athmaj | `feat/athmaj-core` | auth, bookings, notifications |
| Athul | `feat/athul-learning` | enquiries, students, courses, enrollment, training, examinations, licence, student-dashboard |
| Anwin | `feat/anwin-operations` | instructors, vehicles, maintenance, finance, payroll, analytics, instructor-dashboard |

Athmaj coordinates the app shell, shared components, dependencies, database migrations, integration and deployment. Each owner builds their screens, services, tests and proposed schema changes. These are assignments, not a list of existing branches.

## First hour

- Athmaj scaffolds the app, publishes shared types and session helpers, and provides a minimal dashboard shell.
- Athul prepares a fictional learner, trial and enrollment using the course catalogue.
- Anwin prepares two compatible cars, a scooter, instructors, shifts and an invoice fixture.
- Agree on fixture IDs and merge the common foundation before building on it.

## Integration checkpoints

| Hour | Demonstrable outcome |
| --- | --- |
| 2 | Sign in, open role dashboards and verify a preview deployment |
| 4 | Enroll a learner, list resources and create a booking |
| 6 | Reject a collision, complete a lesson, view progress and reconcile a payment |
| 8 | Demonstrate breakdown recovery and licence tracking. Freeze features |
| 9–10 | Test cross-role access, concurrent requests, mobile layouts and deployment |
| 11–12 | Rehearse the [demo](PROJECT.md), reset fixtures and document limitations |

## Handoffs

Athul supplies enrollment IDs and assessment payloads to Athmaj. Anwin supplies shift and vehicle availability. Athmaj owns booking state changes, including those initiated from training, RTO and breakdown screens. Anwin reads completed teaching minutes for payroll.

Start from current main. On your own branch with a clean working tree, run `git fetch origin` then `git merge origin/main`. Create your assigned branch from origin/main only if it does not already exist locally or remotely. Push small changes and open pull requests into main every 60–90 minutes. Include affected contracts, migrations, checks and anything another developer needs.
