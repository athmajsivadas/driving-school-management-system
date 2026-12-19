# Implementation checklist

## 1. Book a lesson

- [ ] Give staff, learners, instructors and authorised guardians appropriate access.
- [ ] Convert enquiries and trials into enrollments without retyping contact details.
- [ ] Store documents and mobile signatures privately.
- [ ] Show slots between 6 AM and 8 PM based on course duration, instructor shifts, leave, vehicle type, pickup time and learner preferences.
- [ ] Prevent overlapping reservations for any learner, vehicle or instructor, including concurrent requests.
- [ ] Support rescheduling, day-before reminders, credit tracking and paid extra lessons.

### Booking acceptance tests

| Scenario | Expected result |
| --- | --- |
| Two people simultaneously request the same car at 7 AM | Only one booking succeeds |
| A 7 AM car lesson ends at 7.45 AM | A 7.30 AM booking conflicts. A 7.45 AM booking can proceed if no travel time is needed |
| Learner cancels a 10 AM lesson at 7 AM | Release the credit |
| Learner cancels a 10 AM lesson at 7.01 AM | Consume one credit |
| All remaining credits are reserved | Offer a paid extra lesson before confirming |

## 2. Track training and licensing

- [ ] Record attendance, skills, feedback, theory and simulator sessions.
- [ ] Show progress to learners, instructors and linked guardians.
- [ ] Add road sign and traffic rule quizzes with readiness reports.
- [ ] Track documents, the brief's 30-day waiting period, six-month expiry and reminders.
- [ ] Reserve the practice vehicle for the RTO test. Handle retests, extra training, reviews and course recommendations.

## 3. Manage the fleet

- [ ] Track vehicle papers, fuel, services, driving history and fines.
- [ ] On breakdown, block the vehicle, alert staff, reassign affected lessons where possible and notify learners.

## 4. Reconcile payments and report results

- [ ] Support partial cash, card and UPI payments, GST invoices and separate government fee lines.
- [ ] Calculate instructor payouts from actual teaching hours.
- [ ] Export daily, weekly and monthly reports on course income, dues, vehicle costs, breakdowns, first-attempt passes and enquiry conversions.
