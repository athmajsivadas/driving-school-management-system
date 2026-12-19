# Application architecture

Use one Next.js App Router application with TypeScript, Tailwind, shadcn/ui and Supabase JS for Postgres, Auth and private Storage. Target Vercel for the demo. These are planned choices. No provisioning is implied.

## Code layout

| Path | Responsibility |
| --- | --- |
| `src/app/` | Role dashboards, page composition and thin API route handlers |
| `src/features/<feature>/` | Domain components, validation, services and tests |
| `src/components/ui/`, `src/components/layout/` | Shared controls and navigation |
| `src/lib/`, `src/types/` | Supabase clients, session checks, time, money and contracts |
| `supabase/migrations/` | Ordered SQL changes, policies and transactional functions |
| `supabase/seed.sql` | Repeatable fictional fixtures for a development project |

## Request path

Browser → route handler → authenticated feature service → Postgres transaction → response. Validate input with Zod. Derive the caller from the session and verify both role and record ownership. Apply row-level security to exposed tables and private storage. Use a database function for multi-table writes. Persist notification events in that transaction and deliver after commit.

| Role | Allowed scope |
| --- | --- |
| Admin | School operations, configuration, finance and reports |
| Staff | Enquiries, documents, bookings, receipts and test records |
| Instructor | Assigned schedule, relevant training history, attendance, assessments and breakdowns |
| Learner | Own bookings, progress, quiz attempts, documents, licence and receipts |
| Guardian | Read progress for explicitly linked learners only |

## Local setup after scaffolding

Use the committed lockfile and package scripts. Keep NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local. Commit only blank placeholders in .env.example if needed. Never put a service key in a public variable. Apply reviewed migrations in order and seed only an isolated demo environment. Use a separate test database for destructive resets.
