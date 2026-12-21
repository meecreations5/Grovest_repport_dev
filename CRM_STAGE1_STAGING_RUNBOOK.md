# GrowVest CRM | Unified Lead Management - Stage 1 Staging Runbook

**Release:** CRM Stage 1, based on GrowVest Report Tool v0.34.35 Stabilisation RC1  
**Prepared:** 26 November 2026  
**Status:** **STAGING CANDIDATE ONLY - NOT APPROVED FOR PRODUCTION**  
**Reference:** `GrowVest_CRM_Reconciled_Scope_2026-11-24.md` (Scope v1.0)

## 1. Business objective and agreed decisions

GrowVest will use **one Lead Management module** for both a new prospect and additional business from an existing investor. A single investor may have multiple leads for insurance, new needs, cross-sell and upsell without generating a duplicate investor record. A **Sales Head** can own clients and close deals personally while supervising a reporting **Sales Executive**. The **Sales Owner** is independent of the investor's **Relationship Advisor**; lead reassignment must never change the investor advisor. Team rollups count each verified lead once. Servicing requests remain separate from sales. The portfolio and Monthly Wealth Review engines are out of scope.

## 2. Implemented in this staging candidate

| Component | Implemented change | Safety control |
|---|---|---|
| Lead classification | `new_prospect` and `existing_investor` with business nature `cross_sell`, `upsell` or `new_requirement` | Legacy leads default to new prospect; no auto-linking by names |
| Investor-linked lead creation | Search/select an existing investor or launch Create Lead from Investor Profile | Server verifies active investor, authorisation and immutable investor ID |
| Sales Owner | Separate `salesOwnerUid` from existing `assignedAdvisorUid`; capture originator and reporting manager | Only qualified owners can be assigned; creation and reassignment audited |
| Team structure | Additive `salesEnabled`, `salesDesignation` and `reportsToUid` staff fields | Does not create new login identities or replace existing top-level roles |
| Sales reassignment | Dedicated server route and Lead Detail control | Does not write to the investor's assigned advisor or historical portfolio |
| Lead / Investor screens | Lead Type selection, linked investor view and opportunity history panel | Investor picker has server-side scoped search |
| Team Sales Workspace | Head's own and direct-report pipeline; deduplicate by lead ID | Does not grant team-wide investor portfolio / KYC access |
| Existing investor conversion | Issued **insurance policy** verified by Admin and linked to the same investor; idempotent policy claim and verified outcome | No new investor created; no portfolio write; cannot double-credit one policy |
| New prospect path | Existing assessment and first-time conversion retained | Existing-investor leads are blocked from new-investor conversion |
| Data rules | Extend Firestore authorization and relevant query indexes | Existing-investor verification fields cannot be rewritten directly by a browser, including Admin users |
| Tests | Offline CRM assertions and existing regression fixtures | Monthly reporting and portfolio source files unchanged |

**Supported Stage 1 product closure:** **New issued insurance business only**, with policy record and authorised verification. A recorded insurance policy is not independent proof of insurer settlement, and premium is a product premium figure, **not GrowVest revenue**. The system records actual business as a policy premium, without claiming commission earned or investment inflows.

## 3. Outstanding scope - DO NOT describe as completed

1. **Sales-only employees:** Current application roles are `super_admin`, `admin` and `advisor`; the existing Advisor role itself allows investor/financial access. This stage uses additive Sales responsibilities for **existing authorised staff**. A true Sales-only person who must own leads but must not access portfolios requires role / permission redesign across all APIs and Firebase rules, including the Microsoft authorisation path.
2. **Canonical hierarchy:** The separate GrowVest Ops Tool codebase was not inspected. If it owns the Sales Head -> Sales Executive reporting hierarchy, it must be the staff source of truth; avoid creating conflicting records in two apps.
3. **Other fulfilment types:** SIP increases, additional MF purchases, PMS/AIF, other services, policy upgrade endorsements and policy renewal incremental credit require corresponding verified execution evidence; Stage 1 deliberately does **not** auto-close or post these as business.
4. **Meeting / MOM integration:** Meeting and minutes records still need full dual-link (Lead ID **and** Investor ID) and Sales Owner visibility/permissions for delegated opportunities.
5. **Notifications:** Integrate the canonical Notification Engine V2 / CRM event delivery with consents; avoid duplicate communication engines.
6. **Pagination:** The existing leads listing still has 100-row query limits. This stage's team endpoint is a limited operational view and is not a fully scalable management-reporting backend.
7. **Sales reporting:** Full credited revenue, product-specific metrics, forecasts, quarterly targets, export and official commission accounting are not implemented. Do not add insurance premium to AUM or call it firm revenue.
8. **Live security / runtime:** No Next.js production build, Firestore emulator tests, Microsoft tenant integration tests, staging UAT, production database reconciliation or actual deployment has been executed.
9. **Existing unresolved production issue:** Historical October Monthly Wealth Review creation after a full portfolio reset requires a separate data recovery process; this CRM change does **not** repair deleted October closing data.

## 4. Exact compatibility and protected files

The Stage 1 full ZIP is based on **GrowVest Report Tool Stabilisation RC1 Full v0.34.35**, not the original unpatched v0.34.35 ZIP. The changed-files ZIP must be applied **only to that RC1 base**; never to an unknown or newer working tree without a verified merge.

The following financial core files were compared byte-for-byte with RC1 and are **unchanged**:

- `src/services/reportService.js`
- `src/services/portfolioService.js`
- `src/lib/portfolioPeriodCoverage.js`
- `src/components/reports/ReportForm.js`

No original source file was deleted. Do not infer from unchanged code that production data or monthly report behaviour has been verified live.

## 5. Staging installation sequence

1. **Preserve the baseline:** Tag and archive the current production commit and deployment artifact; preserve the working RC1 base separately. Record source hashes and freeze unrelated changes.
2. **Backup before any rule change:** Take an access-controlled Firestore export and snapshot current Firebase rules, indexes, staff configuration and investor security mappings. Confirm a restore can be performed into an isolated project. Do not use real client records in publicly shared files.
3. **Create isolated staging:** Copy only necessary anonymised/test records and configure a separate Firebase project / auth credentials. Verify the staging environment cannot send real client emails, WhatsApp messages, SMS or push notifications.
4. **Use one matching package:** Deploy full Stage 1 source to staging, or apply the changed-files ZIP to the exact Stabilisation RC1 base. Do not stack both packages over each other.
5. **Install dependencies and build:** Run the project's normal dependency installation, `npm run qa`, `npm run qa:crm`, `npm run qa:full-fixtures` and `npm run build`. Resolve any build issues before continuing.
6. **Review and deploy rules:** Have a security reviewer examine the new Firestore rules, run rules-unit tests in the Firebase emulator and deploy the matching composite indexes **to staging**. Confirm no existing rules or indexes were lost.
7. **Configure representative staff accounts:** One Sales Head with Sales enabled and approved Advisor access; one Executive directly reporting to Head, with approved Advisor access; one Advisor-only account, one Admin, one unauthorised staff user and one investor portal user. **Do not provision a true Sales-only login under an Advisor role** just to make the test pass.
8. **Run UAT below:** Test workflows and direct API/rules denial, not just page visibility. Reconcile every verified sale to its source policy and investor identity.
9. **Verify general regression:** Test existing lead -> assessment -> investor conversion, birthday/anniversary workflows, meetings, servicing, insurance, portfolio import, historical closing, monthly reports and PDF downloads. Verify investor access isolation.
10. **Release gate:** Any failing security, duplicate investor, double-credit, advisor reassignment, historic-report or financial-integrity test blocks production. Obtain accountable business, security and engineering approvals before rollout.

## 6. Business UAT matrix (all currently NOT RUN against a live staging application)

| ID | Scenario | Pass requirement |
|---|---|---|
| CRM-01 | Create a new prospect lead | Existing lead stages and first-time assessment unchanged |
| CRM-02 | Convert qualified new prospect | Exactly one investor profile; valid assessment and audit retained |
| CRM-03 | Head creates lead for own investor | Existing Investor and Investor ID correctly attached |
| CRM-04 | Executive creates lead for own investor (Advisor enabled) | Allowed within adviser scope; one existing investor remains |
| CRM-05 | Executive attempts lead for unrelated investor | Denied by server API and Firestore rules |
| CRM-06 | Head delegates existing-investor lead to direct report | Sales Owner changes; Relationship Advisor is **unchanged** |
| CRM-07 | Executive attempts to reassign Head's lead | Denied unless separately authorised |
| CRM-08 | Head attempts reassignment to unrelated team | Denied |
| CRM-09 | Investor has two simultaneous business leads | Two distinct lead IDs, same Investor ID, separate statuses |
| CRM-10 | Create lead from investor profile | Link prefilled; no duplicate client/account |
| CRM-11 | Existing Client lead source with no Investor ID | Source alone does not make a lead existing-investor; legacy compatibility preserved |
| CRM-12 | Reject missing investor / incorrect advisor linkage | No lead created; clear error |
| CRM-13 | Set insurance lead to COMMITTED - PENDING | Accepted proposal remains **not converted** |
| CRM-14 | Verify issued policy for same investor as lead | Admin verification succeeds, status becomes converted once |
| CRM-15 | Attempt another lead with already-credited policy | Rejected; no duplicate credit |
| CRM-16 | Repeat verification on same lead and same policy | Idempotent response; no extra business |
| CRM-17 | Verify policy belonging to a different investor | Rejected |
| CRM-18 | Attempt conversion without issued policy | Rejected |
| CRM-19 | Attempt client-side conversion (including Admin) bypassing verification | Denied by Firestore rules |
| CRM-20 | Attempt upgrade of existing policy without incremental endorsement evidence | Rejected, existing policy untouched |
| CRM-21 | SIP, PMS or service opportunity accepted without execution | Does not become verified AUM/cash/revenue |
| CRM-22 | Access team lead without direct-report relationship | Denied by API and rules |
| CRM-23 | Try Sales-only test user without Advisor permissions | Must **not** be granted portfolio, statement or KYC access; currently release-blocking pending role refactor |
| CRM-24 | Team Head pipeline includes own and reporting Executive's leads | Unique lead IDs, no double counting |
| CRM-25 | Old lead without any new CRM fields | Readable, editable through supported existing path |
| CRM-26 | Lead list with 101+ records | No hidden leads; currently release-blocking pagination work |
| CRM-27 | Monthly report for known-good historical investor | Source figures and existing PDFs unchanged |
| CRM-28 | Full reset vs historical reports | History protection/recovery verified independently; existing October issue is open |
| CRM-29 | Meetings, MOM, birthdays, anniversaries, service requests and email | Existing functions unchanged and accessible |
| CRM-30 | Invalid Microsoft/Firebase sessions and staff status | All sensitive CRM APIs reject access |

## 7. Test evidence already available

- `npm run qa`: **577/577 release assertions passed**.
- `npm run qa:crm`: **37/37 offline CRM safeguard assertions passed**.
- `npm run qa:full-fixtures`: **32/32 offline fixture suites passed**, including the CRM scenario fixture.
- Source JavaScript/JSX syntax scan: **no parse errors** in available source scan.
- **Not performed:** Dependency-backed Next.js build, Firestore rules parser/emulator, Firebase live integration, external notification engine integration, browser UAT, performance/load test, data migration test, production deploy.

The offline assertions are not proof that all workflows are end-to-end correct. In particular, the Firestore rules changes must be tested in an emulator before they are deployed anywhere.

## 8. Release / rollback controls

**Production go/no-go:** Currently **NO-GO**. Change this only after every P0 security, ownership, client duplication, financial and historical-report scenario passes in staging, and the unresolved Sales-only and pagination blockers are addressed or explicitly removed from the release scope with risk sign-off.

**Rollback:** Roll back to the last known-good application/rules/index configuration using the preserved deployment artifact, and only restore Firestore data from a verified backup after auditing whether Stage 1 writes have occurred. Never roll back code while blindly overwriting newer investor transactions, reports or client changes. Export and reconcile records before any restore.

## 9. Responsible scope boundaries

- This Stage 1 package is **not** the complete reconciled Scope v1.0.
- No new independent Opportunities module, no new investor accounts, no second notification engine, no changing monthly report math.
- The next build should validate the source-of-truth Sales hierarchy in GrowVest Ops Tool, design truly Sales-only permissions, connect verified investment/insurance upgrades, meetings and notifications, and implement complete reporting and pagination.
