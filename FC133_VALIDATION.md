FC 1.3.3 incremental Admin hotfix (apply after 1.3.2).
- Download blank XLSX template with parser-compatible headers and catalog instructions (no sample financial rows).
- NAV update preselects existing holding and hides identity/cost/unit editing; recalculates value on NAV change. Server still validates preview and confirmation.
- Per-investor active SIP schedule shows stored next due dates up to 30 days ahead and past dates requiring verification. Does not mark missed instalments or advance due dates automatically.
- 89 financial unit tests pass; changed JSX parsed with TypeScript. Production build attempted: next not installed. No browser or live Firebase testing.
- Not a complete release: multi-file upload, provider provenance hardening, full transaction reconciliation, financial corrections, XIRR, global SIP calendar, reminders, reporting, withdrawals and legacy cleanup remain outstanding. No database/rule changes.
