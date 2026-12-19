# FirstGear Driving School Management System

Start with the [Codex contributor guide](AGENTS.md) and [12-hour team plan](docs/TEAM_TASKS.md).

FirstGear needs a shared timetable for 10 instructors, 12 cars and 6 scooters. The planned application will connect lesson bookings with learner progress, licence appointments, vehicle availability and billing.

**Project status** — Planning. The first milestone is a working lesson booking flow. See the [implementation checklist](ROADMAP.md).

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
