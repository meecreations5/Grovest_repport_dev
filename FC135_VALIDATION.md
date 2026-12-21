# GrowVest Financial Core 1.3.5 - Admin experience development hotfix

Baseline: Financial Core 1.3 Admin Candidate, then hotfixes 1.3.1 through 1.3.4 in sequence. Extract the changed-files ZIP at the application root over 1.3.4. Existing environment and single default Firestore database remain unchanged. No live data was accessed or changed.

## Delivered
- `/portfolio/administration`: global financial summary, product breakdown, desktop table, responsive cards, filters and search, direct actions.
- Accessible native dialog side panels for Add Investment, Add Funds and Update NAV/Value, also in investor Portfolio. Retains two-stage preview/confirmation and existing transaction reference requirement.
- Investor-owned Bucket List dropdown at manual investment creation, with server validation and atomic allocation write in the same transaction as new holding. General Wealth is empty allocation. Existing allocation is never overwritten by creation.
- `/portfolio/daily-update`: valuation comparison counters, manual update and recent operation views, statement upload anchor. Existing Fundbazaar and manual file tools retained.
- Common NAV entry for manual unit-based Mutual Fund holdings sharing the same normalized, syntactically valid ISIN. It populates the explicit selected batch, does not independently look up NAV or verify ISIN against a provider. Only use a confirmed correct ISIN. Existing preview and server valuation checks remain. Maximum 100 holdings per operation; not a background all-investor job.
- Admin investor Portfolio: product distribution, overall wealth history, Bucket List filter, source/product/mode/search, side panel actions. History is based on complete recorded dates with all eligible holdings and known opening dates. No extrapolated or migrated history. Holdings with missing valuation dates prevent those dates from appearing, including redeemed holdings if no subsequent valuation record exists. Per-holding chart and dated transaction references.
- Existing GrowVest theme variables and responsive layout used. Investor login unchanged.

## Validation and limits
- `node --test scripts/qa/fc*.test.mjs`: 96 passing (92 existing + 4 new pure-function tests). Tests cover grouped NAV eligibility, complete-date aggregation, unknown opening dates, goal ownership validation. This is not a live transactional integration test.
- TypeScript JSX parser: changed JavaScript files parsed without diagnostics. Node syntax checks for new pure module and server files.
- `npm run build` attempted: unavailable (`next: not found`). No dependency installation or browser/Firebase integration testing performed. Desktop/mobile/dark-mode visual acceptance remains pending.
- No Firestore rules or indexes changed. Test with local/staging credentials before production. Existing global workspace limits and batch caps retained. Global list filters investor, source, product and mode; goal filter is investor-scoped. Recent operations list is limited by existing API to 20; statement upload counters can be refreshed via Refresh. Initial allocation preview and commit should be tested end-to-end with a real investor goal and stale/invalid goal.
- No withdrawal/trading/monthly-report redesign included. Legacy financial tools remain collapsed for compatibility. Common NAV is a bulk-entry convenience, not a fully automated NAV feed. Overall history only plots complete dates, so may be sparse.

## UAT
1. Open Investment Management, search by investor, product and folio. Test desktop and mobile, light and dark themes.
2. Add value-based PMS, assign an existing investor goal, preview and confirm. Verify holding, goal and audit records; refresh investor Portfolio. Try invalid goal via API in staging and ensure no write.
3. Add a unit-based manual Mutual Fund, then Add Funds with a real confirmed reference. Verify dated history and units. Repeat same reference and ensure duplicate prevented.
4. Open Daily Portfolio Updates. For two manual holdings with identical correct ISIN, enter common NAV once, preview both rows and confirm. Ensure unrelated and Fundbazaar holdings remain untouched. Check cost and units unchanged, dated valuations preserved, no new purchase created.
5. Upload Fundbazaar file with existing workflow and refresh. Verify existing allocation retained and no duplicate contribution.
6. In investor Portfolio verify wealth chart on complete recorded dates; incomplete dates are not plotted. Check per-holding history and empty states. No investor-facing UI changes.
