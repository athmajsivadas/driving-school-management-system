# Implementation checklist

## 1. Book a lesson

- [x] Give staff, learners, instructors and authorised guardians appropriate access.
- [x] Convert enquiries and trials into enrollments without retyping contact details.
- [x] Store documents and mobile signatures privately.
- [x] Show slots between 6 AM and 8 PM based on course duration, instructor shifts, leave, vehicle type, pickup time and learner preferences.
- [x] Prevent overlapping reservations for any learner, vehicle or instructor, including concurrent requests.
- [x] Support rescheduling, day-before reminders, credit tracking and paid extra lessons.

### Booking acceptance tests

| Scenario | Expected result |
| --- | --- |
| Two people simultaneously request the same car at 7 AM | Only one booking succeeds |
| A 7 AM car lesson ends at 7.45 AM | A 7.30 AM booking conflicts. A 7.45 AM booking can proceed if no travel time is needed |
| Learner cancels a 10 AM lesson at 7 AM | Release the credit |
| Learner cancels a 10 AM lesson at 7.01 AM | Consume one credit |
| All remaining credits are reserved | Offer a paid extra lesson before confirming |

## 2. Track training and licensing

- [x] Record attendance, skills, feedback, theory and simulator sessions.
- [x] Show progress to learners, instructors and linked guardians.
- [x] Add road sign and traffic rule quizzes with readiness reports.
- [x] Track documents, the brief's 30-day waiting period, six-month expiry and reminders.
- [x] Reserve the practice vehicle for the RTO test. Handle retests, extra training, reviews and course recommendations.

## 3. Manage the fleet

- [x] Track vehicle papers, fuel, services, driving history and fines.
- [x] On breakdown, block the vehicle, alert staff, reassign affected lessons where possible and notify learners.

## 4. Reconcile payments and report results

- [x] Support partial cash, card and UPI payments, GST invoices and separate government fee lines.
- [x] Calculate instructor payouts from actual teaching hours.
- [x] Export daily, weekly and monthly reports on course income, dues, vehicle costs, breakdowns, first-attempt passes and enquiry conversions.

## Release checks still open

The checklist above tracks local implementation. Before release, verify authenticated roles and private files in staging, document reminders with a test recipient, browser print layouts, phone signing, concurrent production workload and tax treatment. See [finish report](docs/FINISH.md).
