# TeamHub agent constitution

TeamHub is a multi-tenant HR management system. Preserve the React product flows and deliver the Django backend one verified slice at a time. Read [design](docs/design.md), [architecture](docs/architecture.md), [plan](docs/plan.md), [tasks](docs/tasks.md), [implementation guardrails](docs/thingstoavoid.md) and [release blockers](docs/blunderstoavoid.md) before changing application code. Where prototype behavior differs, the approved production policy governs. Update the governing spec and tests together for an approved policy change.

## Stack

- Frontend stays in the repository root. Use Node.js 24 LTS, npm and its committed lockfile, React 19, TypeScript, Vite, Tailwind 4, React Router, TanStack Query 5 for API state, Vitest and Playwright. Reconcile the current manifest and lock in phase 0. Keep existing component libraries unless the task requires a change.
- Backend uses Python 3.13, Django 5.2 LTS, Uvicorn ASGI, PostgreSQL 17, psycopg 3 async connection pools, Pydantic 2 and OpenAPI 3.1. Use uv with a lockfile, Ruff, pytest, pytest-django, pytest-asyncio and HTTPX. Use latest supported patches within these lines and pin resolved versions.
- Use PostgreSQL for durable jobs and outbox, S3-compatible private storage, a local S3 emulator and Mailpit for development. Use async HTTP clients for production storage and email adapters. Deploy static frontend and API behind the same TLS origin. Run API and workers separately.

## Workspace

- `src/views/`, `src/components/`, `src/lib/` hold the existing frontend. Add `src/api/` for generated types, the client and query keys.
- `backend/config/` holds Django settings, URL registration and ASGI. `backend/apps/<domain>/` holds migration models, API schemas/handlers, policies, services and repositories. Add a file only when needed.
- `backend/tests/` holds DB-backed integration and contract tests. `tests/` holds Playwright specs. `infra/` holds the development Compose file. OpenAPI lives in `backend/openapi/v1.yaml`.
- `docs/tasks.md` tracks work. `docs/progress.md` is the executor's evidence log. `.agents/skills/execute-phase/SKILL.md` defines the execution loop.

## Commands

Run existing frontend commands from the root. Backend and Compose commands become available in phase 1.

| Purpose | Command |
| --- | --- |
| Dependencies | `npm ci` and `uv sync --project backend --locked` |
| Local services | `docker compose -f infra/compose.yaml up -d` |
| Frontend dev | `npm run dev -- --host 127.0.0.1` |
| Backend dev | `uv run --project backend uvicorn config.asgi:application --app-dir backend --host 127.0.0.1 --port 8000` |
| Migrate | `uv run --project backend python backend/manage.py migrate` |
| Worker | `uv run --project backend python backend/manage.py run_worker` |
| Build and type-check | `npm run build` and `npm run lint` |
| Frontend tests | `npm test` and `npm run test:e2e` |
| Backend lint and tests | `uv run --project backend ruff check backend` and `uv run --project backend pytest backend/tests` |
| Migration drift | `uv run --project backend python backend/manage.py makemigrations --check --dry-run` |

## Do

- Implement API handlers and workers with async I/O. Use one transaction per bounded command, typed DTOs, parameterized SQL, explicit tenant context and server-side authorization. Use migrations for every schema or policy change.
- Write the smallest vertical slice and run its focused tests. Add two organizations and allow/deny cases, including data projection and changed memberships. Verify retries, conflicts and worker redelivery for commands with side effects.
- Keep tenant configuration typed, versioned, effective-dated and audited. Escalate binding product decisions at the phase gates described in the plan.

## Do not

- Ship demo role switches, fixture login, browser-stored business records, dev reset controls or implicit grants.
- Bypass tenant scope, grant broad administrator access to sensitive business data, trust client-supplied permissions or let UI visibility substitute for authorization.
- Introduce WSGI, blocking database/HTTP in handlers, tenant-specific repo forks, executable tenant scripts or unapproved provider integrations.
- Run destructive migrations, modify production, send external messages or process real personnel data without authorized rollout scope.

[Antigravity workspace rules](https://antigravity.google/docs/rules/)
