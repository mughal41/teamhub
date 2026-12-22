# Release-blocking failures

| Blocker | Required proof |
| --- | --- |
| A user receives another tenant's row, aggregate, file, task or export | Two-tenant tests cover list, detail, filters, relationships, async result and direct access. Runtime-role RLS and pool reuse tests pass. |
| A role receives salary, bank, tax, medical, review or document fields outside its policy | Field-level snapshots prove each intended projection, including related objects, dashboards, audit and exports. |
| A custom role escapes its parent ceiling or approves its own request | Delegation, self/related-party decisions, stale grants, acting scope, last administrator and conflicting roles are covered. |
| A retry duplicates a punch, payroll line, import row, invitation, reimbursement or external action | Concurrent requests, key reuse, worker crash, retry and uncertain provider outcomes preserve a single durable effect. |
| A finalized payroll run or decision is edited in place | State transition, period lock, snapshot freeze, correction and publish concurrency tests pass. |
| A role is revoked but keeps sensitive access via jobs, caches, session context or long-lived signed links | Revocation tests exercise worker execution, download, tenant switch and the signed URL expiry window. |
| A sensitive upload or export is publicly accessible | Storage policies, quarantine, file validation, short expiry, safe CSV output and redacted metadata are verified. |
| Production contains fixture auth, public HR data, seeded people or role switching controls | Production build and deployment checks verify real session behavior and demo exclusion. |
| A migration can strand records or prevent rollback | Rehearse deployment, data reconciliation and recovery on a production-shaped synthetic copy. |
| A request or worker blocks the event loop or exhausts the DB | Audit I/O, verify pool limits, use load/lag evidence and test noisy-neighbor controls. |
| A mandatory check has no reproducible result | Evidence includes command, case, result and known gaps. Release gates stay open while checks fail or are blocked. |
