# GrowVest Financial Core 1.5.0 — Monthly Wealth Review 2.0

## Install
Cumulative changed-files hotfix based on FC 1.4.9.7.1. Back up the current GrowVest source, extract into the project root containing package.json, overwrite existing files, run npm ci and npm run build on your staging environment, then deploy to staging first. Never replace or reset production data. No new npm dependency, database migration, Firestore composite index, rules change, or automatic provider trade is required by this hotfix. Existing FC collections and private Storage rules are used.

## Simple workflow
- Reports → Monthly Wealth Reviews → select a completed reporting month → Check readiness.
- Ready: preview the figures and create a draft individually or select ready investors to create drafts. Needs attention: read the specific investment/date discrepancy; resolve the underlying evidence, not the report figure.
- Draft: open report, download the branded draft PDF (marked DRAFT), optionally enter the advisor note, approve. Bulk approve/publish is available for explicitly selected eligible reports; each result is independently processed.
- Approved: preview again and publish explicitly. The server recomputes dated financial evidence at generation, approval and publication; a stale draft must be refreshed and reapproved. PDF must be generated and privately stored before publication.
- Published: investor can review the frozen figures and download the exact saved PDF from their own investor portal; admin can create a new revision, approve and publish. Earlier published versions remain accessible. Investor receives one in-app notification per published version when a portal UID exists. No external email/WhatsApp delivery is added in this release.
- Discard an unpublished draft if it is no longer needed (audit event recorded; portfolio unchanged). Published report history cannot be deleted by this workflow; existing reset/withdrawal correction safeguards remain active. Avoid publishing test reports against production investors.
- Existing legacy reports whose completed/visible record points to a supported private archived PDF remain read-only. Legacy reports do not seed new Financial Core calculations.

## Calculation rules
- Calendar month in Asia/Kolkata; actual valuation/transaction date, never upload or publication date. Current/future month is preview-only; generation begins after calendar month-end. Normal operating target 1–7 of next month; late generation allowed.
- Opening = eligible previous-month closing valuation plus confirmed pending reinvestment cash. If initial/new-investor opening registrations are dated within the first reporting period, show actual registered opening balances and coverage. Where those dates are staggered or late, the review reports observed movement, not full-month return. No historical investment date is invented. A missing prior balance for an existing investor is a genuine blocker.
- Closing = sum of dated active holding values and remaining confirmed reinvestment cash. Closed holdings may remain zero without requiring a new NAV after full redemption. New holdings supported by confirmed purchases start at zero.
- Default final date is calendar month-end. Where an AMC/provider/market legitimately publishes earlier, the admin records a source/product-specific actual closing date and evidence reference. Previous-month eligibility uses the prior month's policy. Weekend/special trading sessions are accepted on their actual date; no automatic weekday assumptions or external holiday calendar feed.
- External contributions/withdrawals use confirmed effective transactions, gross before unspecified charges, including actual SIP purchases. SIP stop/pause/cancel/resume alone is not cash flow. Internal reallocations do not count as investor flow; pending cash is included in managed wealth, and source/destination internal movement is shown separately.
- Gain/loss = closing − opening − external contributions + external withdrawals. Modified Dietz = gain / (opening + sum of dated net flows weighted by fraction of period remaining). Returns are N/A when a positive weighted base or complete opening coverage is absent. Fund/product returns use gross movements, including internal transfers; calendar YTD compounds verified monthly returns only (otherwise N/A).
- Cost/units roll-forward, actual date, ambiguous versions, invalid amounts, pending cash and settlement movement checks protect publication. A stale earlier closing value or unconfirmed capital/units change is not treated as performance. Missing optional SIP instructions/goals/previous report/YTD do not block. Dated goals/active SIP records shown only when available; undated/changed instruction history is not reconstructed. Intraday net P&L separate from managed wealth. Insurance/protection and unsupported fees/dividends/corporate actions are not invented as portfolio holdings or cash flows; where evidence shows unexplained change, review the actual transaction. Fund names/product labels reflect available FC classification (no historical taxonomy backfill).
- The branded Signature cover and document chrome are reused. New financial movement, transaction dates, optional verified allocation, separate trade metrics, and report information pages replace legacy sections that could otherwise present inferred values. Draft preview files are marked not approved for sharing.

## UAT matrix (separate QA environment, dated evidence)
As of 21 Dec 2026, December is open. The current Suraj Test December 10–18 history can be previewed but not published as a complete December review yet. To test publication now, use a separate staging dataset with a completed month and suitable commencement (do not change locked production commencement). For a December report, perform final closing uploads and test on/after 1 Jan 2027.
| Scenario | Expected result |
|---|---|
| Opening 100,000, closing 110,000, no external movement | Gain 10,000, monthly return 10% |
| Add 10,000 on Dec 15, close 120,000 | Gain 10,000, weighted return below 10% |
| Withdraw 20,000, release cost 15,000, close 90,000 | Gain 10,000, withdrawal 20,000, remaining cost 85,000 |
| Redeem full holding for 105,000, release cost 100,000 | Closing 0, gain 5,000, withdrawal 105,000 |
| Reallocate full 105,000 internally, pending 105,000 | Managed closing 105,000, external withdrawal 0, gain 5,000 |
| Mixed redemption 30,000: external 10,000, internal 20,000; reinvest 15,000 | Pending 5,000; external withdrawal 10,000; no external contribution from reinvestment |
| Existing month-end portfolio, missing purchase date | Not a blocker, if opening/closing and confirmed movements reconcile |
| First opening registration after commencement | Actual registration date shown, no full-month return inferred |
| New holding without confirmed purchase in an established portfolio | Needs attention |
| No prior report, optional goal/SIP/YTD missing | Ready if dated financial evidence is adequate |
| SIP pause or stop, no purchase | No invented cash flow |
| Manual PMS/AIF value-only and Fundbazaar units/NAV | Same cash-flow rules, unit reconciliation only where units exist |
| Legitimate previous published NAV date | Ready after verified source/product closing-date exception |
| Missing month-end valuation or unconfirmed capital/units change | Needs attention with exact reason |
| New transaction after recorded close | Needs attention until updated valuation |
| Same date / conflicting valuation evidence | Needs attention |
| Upload later with effective date inside reporting month | Included if confirmed and reconciled |
| Effective transaction after month-end | Excluded from previous month |
| Ready draft with revised historical financial evidence | Stale; must regenerate and reapprove |
| Approve before draft, publish before approval | Blocked |
| PDF failure | Not published; no notification |
| Repeat publication | Same version; no duplicate publication/notification |
| Investor opens another investor's PDF or draft | Denied |
| New version published | Initial version unchanged and downloadable |
| Discard draft | No portfolio mutation; earlier published versions retained |
| Intraday realised gain or charges | Report separately; do not alter managed wealth |

## Test execution
See FC150_TEST_RESULTS.txt. Automated tests and mocked Firestore/API lifecycle fixtures passed. Actual existing branded PDF renderer generated a multi-page PDF and pdf-lib reopened it. JSX was compiled using real Babel. Date-dependent FC1493 regression fixture corrected to use the effective date of its same holding, avoiding a legitimate older-date rejection masking its capital-change assertion (no production upload change).
Full dependency install was attempted offline and failed because the scheduler package was not cached. Therefore full Next.js production build, real Firebase/Storage credentials, browser interaction, live notification delivery, and production end-to-end tests are not certified. Run the staging UAT matrix before production deployment. This release does not execute live transactions, publish real reports, or alter deployed data.
