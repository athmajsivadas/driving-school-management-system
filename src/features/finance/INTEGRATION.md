# FirstGear operations on Athmaj’s planner

Run Node 24 and npm ci, then npm run demo. Open the planner and choose Operations, or visit /operations. The shared development-only PGlite fixture resets on restart. It supplies three instructors, three vehicles and three learners. The larger fictional roster stays separate to avoid duplicating the shared seed. The first demo operations request initializes the extension tables and sets an illustrative ₹300 hourly rate. Demo invoices use zero tax if no rate is specified.

## Reproduce

    npm test
    node --test src/features/finance/operations.test.mjs
    npm run typecheck
    npm run build

The integration suite runs on disposable PGlite using the planner fixture. It covers the booking service, leave approval, payment replay, changed requests, overpayment, a breakdown, duplicate reports, credit protection, repair and fleet expenses. Test concurrent independent sessions, Supabase credentials and production permissions in a separate test project.

## Shared database and routes

Review proposal.sql with Athmaj after migrations 001 through 003. It extends the planner tables, enables RLS on the new tables and uses the server-only DATABASE_URL connection in src/lib/db.ts with a trusted table owner. The planner uses its own firstgear_schedule HTTPS function for live scheduling. The operations routes need DATABASE_URL in addition to the public Supabase settings. Production never installs these extensions automatically. No central migration or seed is changed. Set the approved integer taxBasisPoints on enrollment terms before issuing a production invoice. The current issuing workflow bills the course only. Review the agreed fee and tax split before real billing.

The planner and /operations use the same sign-in and server bearer verification. GET /api/operations reads the role-specific snapshot. Admin manages operations, staff receives billing, and instructors need a linked instructors.profile_id. GET /api/resources returns provisional resources to admin and staff. POST /api/invoices/[id]/payments and /api/vehicles/[id]/breakdowns use the team contracts. Other form actions POST to /api/operations/[action]. Writes use the planner transaction, booking lock and actor-scoped request log. Retry keys survive retries while the form stays mounted.

Pending leave stays outside the planner leaves table until approval. Absence blocks immediately. Inactive instructors keep their qualifications in metadata and offer none to the booking engine. Shifts are created one week at a time. Staff review notices are queued in notifications. The core only has a learner move that can consume credits, so every confirmed affected booking stays intact for manual review. Replace the reassign callback with the central school-initiated replacement hook when available.

## Remaining handoffs

The shared core has no completion, attendance, assessment or reassignment endpoint. Connect Athul’s attendance and feedback and snapshot actual completed minutes and the instructor rate into payroll once per booking at completion. Salary screens read recorded payroll only. Vehicle usage needs actual driver records. Licence expiry, pass rate and utilization show unavailable until their source records and capacity contract are connected. Private breakdown photographs, direct PDF generation, extra invoice lines, reminder delivery and settlement controls remain pending. Browser printing supports saving as PDF.
