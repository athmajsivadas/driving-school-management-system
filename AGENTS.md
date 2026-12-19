# FirstGear contributor instructions

Start with `git status -sb`. Confirm the checkout and task before editing. Keep unrelated changes intact. Never switch a teammate's branch, rewrite shared history or push to main unless the current request authorizes it.

## Find the right context

- Read [project scope](docs/PROJECT.md) and [team assignments](docs/TEAM_TASKS.md) before choosing work.
- Follow [architecture](docs/ARCHITECTURE.md) for folders and access boundaries.
- Check [business rules](docs/BUSINESS_RULES.md) and the [roadmap](ROADMAP.md) for acceptance cases.
- Use the [database plan](docs/DATABASE.md) and [API contracts](docs/API_CONTRACTS.md) together. Update both when a shared contract changes.
- Use the [design system](docs/DESIGN_SYSTEM.md) for every screen.

These files describe the target application. Inspect the checkout for actual migrations, dependencies and scripts. Do not assume endpoints or infrastructure exist.

## Working agreements

1. Keep feature work in its assigned folder. Coordinate changes to shared routes, dependencies and migrations with the team lead. Avoid duplicate auth clients, calendars or schema definitions.
2. Use TypeScript, database-backed state and server-side authorization. Treat availability shown in the UI as provisional. Reserve resources and credits atomically.
3. Use fictional demo data. This repo is public. Keep credentials, real IDs, signatures, student records and private uploads out of Git, logs and screenshots. Keep privileged keys server-only.
4. Test the changed workflow and a failure case. For booking changes, test concurrent requests against a test database. For access changes, test an unrelated account.
5. Inspect package.json and the lockfile. Run applicable lint, type, test and build scripts that exist. Review `git diff --check` and staged files. Report skipped checks, missing dependencies and integration changes in the handoff. Never claim a simulated workflow is live.
