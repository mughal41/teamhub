---
name: execute-phase
description: Execute the next incomplete TeamHub implementation phase from docs/tasks.md, verify its tasks and browser behavior, and record reproducible evidence in docs/progress.md.
---

# Execute the next TeamHub phase

1. Read root `AGENTS.md`, `docs/design.md`, `docs/plan.md`, `docs/tasks.md`, `docs/architecture.md`, `docs/thingstoavoid.md` and `docs/blunderstoavoid.md`. Read the latest relevant `docs/progress.md` entry if that file exists. Check workspace status and preserve unrelated edits.
2. Choose the earliest phase with an unchecked item. Check its prerequisites, scope, dependencies and required decisions. Work through tasks in order. Split oversized tasks into consecutive independently verifiable items. Keep blocked tasks unchecked and continue independent work in the phase when possible. If every phase is done, report the latest recorded evidence.
3. For each task, inspect only the needed source and contracts. Implement the smallest complete slice, including relevant authorization and failure cases. Run its stated check. For missing prerequisites, establish the documented toolchain before interpreting failures. Record recovery attempts and blockers.
4. Run `npm run build`, `npm run lint` and the relevant frontend and backend tests. For backend phases run Ruff and migration drift checks. In `/browser`, open the local app and test changed routes and dialogs using synthetic users. Check affected roles, denied deep links, empty/loading/error states, keyboard and responsive views for relevant work. Verify zero console errors in the exercised browser run and capture unexpected network failures. For backend-only work run a UI smoke and the focused API checks. If `/browser` is unavailable, record the limitation and leave its gate open.
5. Check off only tasks with passing evidence. Append a dated entry to `docs/progress.md` containing phase and task names, files changed, exact commands and results, browser roles/routes/dialogs and console outcome, decision references, unresolved blockers and the next unchecked item. Create the log if it does not exist. Keep personal data and secrets out of the log.
6. Close the phase only when its plan gates pass. Stop at the phase boundary and report the work and evidence. Keep changes local unless the user authorized further actions.

[Antigravity skills](https://antigravity.google/docs/skills/) · [Browser command](https://antigravity.google/docs/commands/browser/)
