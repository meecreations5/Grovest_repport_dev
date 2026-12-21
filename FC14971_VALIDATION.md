# GrowVest Financial Core 1.4.9.7.1 — Amount-First Multiple Investment Withdrawal

Cumulative changed-files hotfix based on the verified FC1497 archive. Back up your working source, extract into the project root containing package.json, overwrite existing files and build/deploy to staging. No data reset, migration, provider action, new dependency or Firebase rules change is required.

## Simple workflow
1. Open Withdrawals & Reallocation or the investor profile withdrawal tab and select the investor.
2. Record withdrawal: optionally enter the total required gross redemption amount. Use Select investments to search and select multiple distinct existing holdings in a single picker (maximum 20). Click Done.
3. Allocate the gross amount directly beside each selected holding. Choose a holding name to enter its actual execution date, applicable type (partial/full/units), NAV/rate and provider reference. Complete additional provider evidence only where the original engine requires it. The remaining-to-allocate amount updates immediately. For full/units mode, the total uses actual confirmed NAV or the eligible exact-date recorded NAV, never a stale or guessed valuation. Gross figures exclude charges.
4. Consent and execution evidence apply to all selected investments. Review only when the target is balanced and every unresolved holding has its original required evidence. Final confirmation is enabled only when the server-validated proceeds still match the target. An already-recorded reference during target-mode preview is flagged rather than treated as a new deduction. Resolve the line or remove it before continuing.
5. Confirm the batch. Existing independently atomic per-holding transactions are unchanged. If an individual confirmation fails, previously saved holdings remain saved/locked; review and retry only the unresolved items. A duplicate arising after valid preview is identified as already recorded, not deducted again. A confirmed batch is not an all-or-nothing cross-holding transaction.
6. Plan withdrawal/reallocation: optional total planned gross amount at the top; existing multi-selection list, allocation, consent, mixed/internal targets, plan creation and execution remain intact. Planned gross is not net external proceeds for a mixed or internal plan. No portfolio changes during plan creation.

Total input is optional (single and multiple investment legacy paths remain available), is a UI allocation check rather than a new persisted Financial Core field, and does not execute provider orders. The correction drawer retains its single previously recorded reference workflow. Actual balances remain under the unchanged server financial engine. The system does not recommend which investments to sell or automatically assign amounts.

## Regression and verification
- 309 financial core tests passed, 0 failures or skips. Six existing service/API fixtures and both UI component fixtures passed.
- Additional amount-target tests cover exact ₹1 lakh allocation, invalid/under/over/unallocated amounts, decimal paise rounding, full/units exact-date NAV, authoritative preview amount and retry, multi-selection uniqueness and 20 holding limit.
- Extended UI fixture covers original single/multiple workflows, multi-picker, direct inline allocations, target guards including no request on mismatch, two preview and confirmation requests, partial retry, existing reference detection, planned target and unchanged correction path.
- Six source/test files differ from FC1497. All prior server, route, ledger, history, financial calculations, classification, report, account/portfolio, archive and daily upload source files are byte-identical.
- No live investor data modified. Production Next.js build attempted but could not run because project dependencies are not installed. Real browser, real provider, deployed Firebase and Excel UAT remain required.

## Staging UAT (Suraj Test only)
1. Record withdrawal; enter ₹10,000 gross total. Select two holdings with adequate value and distinct actual test transaction references. Allocate ₹4,000 and ₹6,000; check ₹10,000 allocated and ₹0 remaining. Use actual/simulated provider evidence for this test portfolio only.
2. Change allocations to ₹4,000 and ₹5,000; Review disabled, ₹1,000 remaining. Change to ₹4,000 and ₹7,000; Review disabled, ₹1,000 excess. Restore ₹4,000/₹6,000.
3. Click each investment name, set confirmed transaction evidence (rates and dates, distinct references) and consent. Check the individual preview and combined gross ₹10,000. Confirm, verify both transactions and historical and overall portfolio impact. Do not resubmit saved items.
4. Repeat with a manual value-only holding, full withdrawal with confirmed NAV/proceeds, units-based redemption and an already-recorded reference; verify evidence and duplicate safeguards.
5. Verify existing single withdrawal without target, administrator correction, planned external withdrawal with target (under and over blocked), planned switching/reinvestment and existing daily upload and monthly preview.
