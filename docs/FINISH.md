# FirstGear finish handoff

Branch `feat/finish-2026-12-19` starts at `c49011a`. Local verification used fictional records only. No deployment, live migration, provider call or change to editor settings. The problem statement placeholder contained no additional owner narrative, so the numbered requirements govern the implementation.

## Verification

Baseline and final runs passed npm ci, npm run lint, npm run typecheck, npm test, npm run build and npm audit. The suite went from 55 to 76 passing tests, zero skipped, zero vulnerabilities. The clean tracked-file copy excluded .env.local. Clean replay and existing-database upgrade are covered by schedule and release tests and the local PostgreSQL rebuild. git diff --check passed. GitHub-hosted CI is separate.

Local PostgreSQL, 15 simultaneous requests at 07:00 IST with leave and maintenance, produced four distinct vehicles, four teachers, four credits and four reminders. Eleven conflicts had a later alternative. The final artificial 100 ms exclusive lock hold measured 103 ms elapsed on a second connection. This measures waiting on one local lock, not production throughput. The global lock remains.

## Requirements

The initial finding describes the missing part on the base branch. DONE means implemented locally. Direct browser and hosted checks remain outstanding. Paths below omit src/features, tests and the migration timestamp prefix. The shared desk files are finance/desk.ts and finance/RecordsPanel.tsx. The desk tests are tests/desk.test.ts.

| # | Initial finding | Status | Implementation | Evidence and limits |
|---|---|---|---|---|
|1|STILL OPEN|DONE|category.sql, bookings/service.ts, lib/db.ts|schedule.test.ts rejects missing dual controls in both planners|
|2|STILL OPEN|DONE|ll_reconcile.sql|finish.test.ts resaves after delivery and denies unrelated caller|
|3|STILL OPEN|DONE|finance/database.ts, licence/Timeline.tsx|finish.test.ts checks failed versus no attempt, rush.test.ts covers extra pricing|
|4|STILL OPEN|DONE|expiry.sql, licence/dates.ts, Timeline.tsx|students/rules.test.ts inclusive expiry and waiting period|
|5|STILL OPEN|DONE|renewal.sql|finish.test.ts retains earlier attempt and rejects same-date replacement|
|6|STILL OPEN|DONE|supersede.sql, bookings/reminders.ts, finance/http.ts, scripts/reminders.ts|integration.test.ts mock deliveries, retry and queue tests. No production provider|
|7|STILL OPEN|DONE|instructors/Directory.tsx, finance/database.ts|vehicle-desk.test.ts and integration.test.ts. Manual review remains for RTO and started lessons|
|8|STILL OPEN|DONE|interruptions.sql, vehicles/Breakdown.tsx, finance/database.ts|finish.test.ts checks excess time and concurrent close, payroll and credit. Replace and reschedule branches lack separate end-to-end tests|
|9|STILL OPEN|DONE|pickup.sql, enquiries/Intake.tsx, students/model.ts|finish.test.ts checks learner override, scooter exemption and upper bound|
|10|STILL OPEN|DONE|schedule.test.ts, scripts/rush-check.cjs|Both practical schedulers tested at exactly 180 minutes, retry, conflict, move, notification and credit. Trial belongs to server integration.test.ts and watch to SQL rush.test.ts|
|11|STILL OPEN|DONE|README, students/INTEGRATION.md, scripts/reminders.ts, finance/overview.ts|Existing operations and reminder suites, type check. No real worker run|
|12|STILL OPEN|DONE|classes.sql, desk, bookings/service.ts|Desk race, cancellation, attendance, duplicate and payroll tests|
|13|STILL OPEN|DONE|papers.sql, desk, bookings/reminders.ts|Desk invalid file, unrelated download and verified expiry tests. Private database bytes, no public URL|
|14|STILL OPEN|DONE|movements.sql, desk|Desk interval overlap, attribution, queue and denial tests|
|15|STILL OPEN|DONE|licence/application.ts, Timeline.tsx|Desk helper distinguishes verified and missing evidence. Physical print layout unverified|
|16|STILL OPEN|DONE|integration.test.ts, vehicle-desk.test.ts|Odometer reason and unchanged row, replacement compliance, reserved credit and fake delivery recipients|
|17|STILL OPEN|DONE|identity.sql, desk, finance/database.ts|Desk owner settings and invalid state, staff rejected|
|18|STILL OPEN|DONE|series.sql, finance/ledger.ts, Billing.tsx, desk|Desk transaction rollback, concurrent issue, local and interstate GST, pass-through. Browser PDF printing|
|19|STILL OPEN|DONE|corrections.sql, finance/database.ts, students/billing.ts, desk|Desk concurrent refund, forbidden void, full credit and preserved original. No partial credit notes|
|20|ALREADY FIXED for part payments and receipts, STILL OPEN for plans and warning|DONE|dues.sql, desk, licence/Timeline.tsx|Desk plan date and sum checks, finance/operations.test.mjs retries and overpayments|
|21|STILL OPEN|DONE|dues.sql, desk, bookings/reminders.ts|Desk duplicate reminders and authorization. Filtered CSV requires browser check|
|22|ALREADY FIXED for earnings, STILL OPEN for monthly settlement|DONE|desk, payroll/earnings.ts reused|Desk actual minutes, unrelated instructor, duplicate settlement|
|23|STILL OPEN|DONE|analytics/report.ts, finance/overview.ts|Desk raw reconciliation, IST rollover, undefined denominators, government exclusion|
|24|ALREADY FIXED for report CSV and print, STILL OPEN for sharing|DONE|shares.sql, analytics/sharing.ts, app/shared, api/shared|Desk forged token, aggregate keys, limits, expiry and revocation|
|25|STILL OPEN for new paths|DONE|api/desk, api/shared, finance/desk-http.ts, students/billing.ts|Desk HTTP fake sessions, forged role, capability checks, linked and unrelated guardians, staff and instructor exclusions|

## Rollout and defaults

Read [the migration order and existing-project procedure](DATABASE.md#finish-migrations), [chosen business defaults](BUSINESS_RULES.md#finish-defaults) and [desk contract](API_CONTRACTS.md#finish-workflows). See .env.example and DATABASE.md for learner setup and delivery settings. Validate the four earlier NOT VALID state and kind checks after inspecting historical data. Rehearse restoration before applying anything to an existing project.

## Limits

No real Supabase project, live roles, hosted storage uploads, real notification providers, mobile signing on phones, browser printing, production-scale load or GST legal review. Ask a chartered accountant to confirm tax setup. No live financial transactions. No gateway, direct WhatsApp API, government portal integration or GPS, as requested. The automated checks cover core success and rejection paths but do not exercise every form or branch in a browser. No manual changes to shared history or main.

## Commits through the implementation and rollout notes

```text
949b61a Enforce category and dual controls in both planners and vehicle substitutions
2f49e2c Preserve delivered reminders when editing a learner licence
c4f8e8f Allow extra training after a failed test and reopen on full payment
6c1afa1 Include the full Pune expiry day in licence eligibility
dfa9f78 Archive renewed licences and retain the learner's attempt sequence
e9c0e87 Dispatch urgent breakdown notices after commit and expire stale vehicle messages
00bd84a Preview vehicle edits and reassign only reviewed eligible lessons atomically
b7e51dd Record owner decisions for interrupted practical lessons
aae3e83 Allow bounded per-learner car pickup travel minutes
f7c6a68 Compare scheduler contracts and measure contention under a held booking lock
a4a26a3 Avoid loading instructor roster for staff and clarify dry runs
a7b57b9 Allocate exclusive classroom and simulator sessions and record attendance through payroll
6521a49 Verify private vehicle papers and apply their independent reminder and expiry dates
31b8d02 Trace fleet fines to verified movements and resolve cost responsibility
1841f04 Print an unofficial licence summary with evidence status
8024a4f Manage owner business identity and freeze seller details on issue
0e8fa66 Number invoices after insert per financial year and split GST and pass-through fees
d79e2d7 Audit full credits, voids and cash refunds without changing original bills
ab9478f Allocate course balances to two dated instalments and warn on RTO booking
cc119c3 Filter and export aged dues and deduplicate learner notices
cf7aa2d Show monthly instructor statements and restrict settlement to owners
2018254 Measure contention after authenticated scheduling checks
e423b4f Include school fines, vehicle unit costs, revenue categories and actual payroll in owner reports
007e0ab Create aggregate-only snapshots with hashed, expiring and revocable links
9d75a55 Exercise exact cancellation boundary and concurrent interruption decisions
fc3c2be Enforce desk attendance roles and verify linked guardian access
7705db4 Check verified paper limits and travel intervals during vehicle changes
3ed5596 Run urgent delivery after response without holding up breakdown reports
aaf54a4 Refresh operations after desk edits and isolate printed records
68c21c8 Reconcile dashboard totals and chart groups against raw database rows
c13c7c0 Verify desk and shared report HTTP boundaries with isolated sessions
79530d9 Format new records workflows and tests for review
7f3d87a Document operating defaults, desk contracts, rollout and validation steps

```
