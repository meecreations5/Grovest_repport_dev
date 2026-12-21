# GrowVest CRM Stage 2F - Business Experience and Withdrawal Evidence Preview

Date: 30 November 2026
Baseline: GrowVest_ReportTool_CRM_Stage2E_Full_Staging_Source.zip
Release state: STAGING CANDIDATE ONLY. Not deployed. Not production-certified.

## Scope delivered

1. Business navigation now separates the reporting-centric Business Overview (`/sales`) from the action-centric My Workspace (`/business-workspace`). Full Lead Management navigation is shown only to roles allowed its screen; Business Consultants and Sales-only users stay in their restricted workflow.
2. The Workspace header has readable contrast on white, compact mobile-friendly spacing, a My Day section based only on currently loaded authorised leads, and an accessible list of due follow-ups. Page-limited counts are clearly labelled to prevent presenting them as full-company totals.
3. Admin fulfilment approvals, staff introductions, referral reviews and the new business-introduction form remain available but are collapsed by default. The pipeline supports searching loaded leads, viewing active/all/due leads, and a bounded scrollable list.
4. Selecting a lead opens grouped Work & Follow-ups, Proposals, Notes & History, and (where authorised) Business Verification tabs. Existing API actions, audit history, and proposal lifecycle are unchanged. Business Consultants only see their permitted notes and proposals, never full finance-related actions.
5. Business Overview keeps business metrics and product visualisations; its supporting list of leads is an optional drill-down, not a duplicate daily-work screen. Daily follow-up attention is in Workspace.
6. Role Manager now defaults to assignment of built-in Sales-only and Business Consultant roles. Custom restricted profiles are optional, and approval reasons appear next to the action requiring them. No server-side role ceiling or Microsoft login code has been modified.
7. Daily Portfolio Update preview now includes read-only withdrawal evidence for eligible source files. Evidence is identified only from actual dated source transaction entries, and distinguishes source-reported redemptions, incomplete rows needing review, and files without withdrawal evidence. It NEVER interprets a NAV decrease, stock sale, switch-out or missing holding as proof of external withdrawal.
8. To avoid incorrect cash values: Fundbazaar 'Purchase Amount' is NOT displayed as redemption proceeds. Explicit redemption or external-cash fields are displayed when present; missing payout amounts are flagged for separate reconciliation. The indication is not a confirmation of bank settlement.

## Protected boundaries

- No portfolio position, cash-flow ledger, NAV, Fundbazaar commit, manual investment commit, monthly close, Monthly Wealth Review reconciliation or PDF calculation modules were modified.
- The only changed daily-import server file is the PREVIEW response: `src/app/api/portfolio/imports/preview/route.js`. It adds a derived, read-only evidence summary. It does not alter import/commit, holdings or snapshots.
- New logic does not create cash-flow records, send notifications, update leads or automatically change investor financial balances.
- Existing restricted roles remain enforced server-side by the previously approved Stage 2A-2E policies; navigation hiding is not an authorisation mechanism.
- Proposal uploads are still lead-scoped and manual share status is not automated WhatsApp/email delivery.

## Local automated checks (offline)

- `npm run qa` - 578/578 release assertions passed.
- `npm run qa:crm` - 37/37 CRM safeguards passed.
- `npm run qa:manual-upload` - 22 manual-import safeguards passed.
- `npm run qa:stage2a` - 98/98 security assertions and 20/20 referral tests passed.
- `npm run qa:stage2bd` - 82/82 business assertions and 36/36 coordination tests passed.
- `npm run qa:stage2e` - 31/31 safeguards and 22/22 proposal mocked-lifecycle tests passed.
- `npm run qa:stage2f` - 17/17 UI/evidence assertions passed.
- `npm run qa:full-fixtures` - 39/39 regression suites passed.
- Additional daily-import, PMS-withdrawal, monthly-engine, portfolio reconciliation, stabilisation and manual-import tests passed.
- 568 JavaScript, JSX and MJS files parsed without syntax errors.

These are offline checks. A full Next.js build, lint, Firebase emulator, real Microsoft sign-in, production-like documents and live business acceptance testing HAVE NOT BEEN EXECUTED here because package dependencies and a staging environment are unavailable.

## Staging acceptance scenarios

### A. Business Workspace and Overview
1. Super Admin opens `/business-workspace`; readable page header, My Day, compact lead list and separate Business navigation appear. The page must not duplicate the four financial/reporting KPI sections from `/sales`.
2. Sales Head sees authorised own/team records, correct current owners, and due follow-ups. Count label says "currently loaded"; pagination does not invent company-wide totals.
3. Sales Executive views only permitted leads. Search, Active, All and Due filters act on the loaded list without changing company totals or server records.
4. Selecting a lead shows work, proposal and note tabs. Stage updates, follow-up, meeting requests, proposal version upload, and authorised business verification produce the same records as Stage 2E.
5. Admin verification queue can expand. A record can be selected and shows the business verification tab; an unauthorised user cannot see Admin review controls.
6. Business Consultant sees assigned leads and their own proposals/notes, not the company-wide overview, confidential investor directory, portfolio, KYC, bank records, history or Monthly Wealth Reviews.
7. Browser back/forward and mobile viewport 375px/768px/1280px preserve usable navigation. Screen title is legible on light background.
8. Overview `/sales` reports CRM closures, source-verified business and acquisitions separately. Optional detailed lead drill-down is collapsed by default.

### B. Role Manager
9. Super Admin opens `/users` -> Role Manager, assigns built-in consultant or Sales-only access with a documented reason, previews effective permissions and confirms scope.
10. Advanced custom profiles remain hidden unless explicitly opened. When opened, versioning, publishing, approval reasons and editing work unchanged.
11. Consultant cannot use direct URLs or proposal APIs for other employees' leads. Hiding navigation is insufficient; verify server-side 403.
12. A role reassignment does not modify investor Relationship Advisor, reporting manager or historical lead owner records.

### C. Daily Portfolio withdrawal review
13. Upload a fictional Fundbazaar Client Wise Valuation containing a dated Redemption row: preview identifies a source-reported redemption but does not assert bank settlement. If the only source amount is 'Pur Amt', the preview MUST NOT present it as redemption proceeds.
14. Upload a file with an explicitly dated external withdrawal amount: correct source amount appears in the preview; user reconciles it with provider/bank statement before final reports.
15. Upload a file with Switch Out and Switch In: no external withdrawal is indicated just because units moved internally.
16. Upload a file with portfolio value falling because NAV falls and no withdrawal transactions: preview states "Not evidenced in this file" and warns this is NOT proof that no withdrawal occurred.
17. Upload pending/cancelled redemptions, a missing date, or an invalid date: preview marks Review required; it must not classify these as confirmed external cash movements.
18. Re-import the same file and verify dedupe/commit behaviour remains unchanged. Check UI against underlying confirmed transaction ledger and the investor's real cash-flow statement.
19. Fundbazaar Portfolio Ledger remains unsupported for daily import; Client Wise Valuation is the accepted Fundbazaar format. Do not weaken parser safeguards or force a ledger into daily portfolio.

### D. Financial regressions and go/no-go
20. Confirm existing investor onboarding, sales assignment and consultant referral records remain intact.
21. Run first-time manual investments, Fundbazaar daily refresh, PMS withdrawal and delivered-stock transactions against control data in the staging Firebase project.
22. Compare September/October approved Wealth Reviews, frozen snapshots and NAV values against a pre-release fixture, including special trading days. No live customer data should be used for destructive testing.
23. Validate missing historical data after full reset remains an explicit recovery blocker; THIS release does not reconstruct deleted October evidence.
24. Confirm private proposal PDFs, revocation after role change, notifications, birthdays, anniversary and servicing flows against existing Stage 3 UAT.
25. Complete `npm ci && npm run lint && npm run build` in staging CI, deploy and test Firestore/Storage rules in Firebase emulator, exercise Microsoft login by staff role, and capture approved evidence before any production release.

## Rollback

This release is additive UI and read-only preview code. Restore the exact Stage 2E source package to revert without deleting CRM documents, proposal files, customer history, or investor data. Any database changes made in staging testing must be reconciled separately; do not run destructive production resets.

## Known outstanding work

- Full Lead 360 dedicated workflow, advanced dashboard trend analytics and external WhatsApp/email proposal delivery are NOT part of this targeted Stage 2F patch.
- Withdrawal evidence from imported transactions does not establish bank payout and does not detect withdrawals missing from source reports.
- October 2026 Monthly Wealth Review recovery after earlier portfolio reset remains independent and unresolved.
- No complete Next.js production build or live staging UAT has been performed.
