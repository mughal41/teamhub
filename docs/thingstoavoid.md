# Implementation mistakes to avoid

- Keep policy out of React role names, route prefixes and button handlers. Send scoped capabilities for display and enforce capabilities on the API.
- Use stable IDs and effective dates for people, teams and assignments. Display names and email addresses can change and collide.
- Keep reports and dashboard totals on the same policy-scoped query as their drill-down. Avoid leaking excluded records through counts, filters, autocomplete or errors.
- Preserve workflow history when a person changes team or a policy revision changes. Resolve current actor authority at each decision and keep immutable decision history.
- Keep tenant-specific variance in supported configuration instead of customer branches, dynamic code or a generic permissions override.
- Keep local calendar dates distinct from instants. Use IANA zones, exact decimal money, explicit currency and rules for rounding, partial days, overnight shifts and daylight-saving transitions.
- Keep drafts, live records and historical snapshots distinct. Treat imported text as data. Validate size, formula cells, duplicates, required fields and file metadata before applying any change.
- Cap page sizes, bulk jobs, upload size and retry budgets. Use specific validation states and surface partial import results per row.
- Preserve UI filters and drafts on recoverable errors. Invalidate identity-scoped state on account or organization changes. Use stable, accessible dialog focus and state transitions.
- Commit generated client changes with the contract that produced them. Keep fixtures synthetic and source scans and test logs bounded.
