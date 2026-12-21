# GrowVest Financial Core 1.4.9 — Withdrawal simplification & calendar-date accuracy

## Installation
This consolidated changed-files hotfix builds on the same Dev.zip (0.34.35) and includes the previous FC146–FC148 consolidated changes. Extract into the project root containing package.json, replacing matching files. No new dependencies, collection, indexes, database rules or storage changes. Back up source and data, then compile and test on staging before deployment. No live Firebase mutation or trading order is performed by installing these files.

## Direct confirmed withdrawal
Open **Withdrawals & Reallocation**, select the investor, then **Record withdrawal**. Default is partial / enter gross amount. Other options: partial / enter units, or full withdrawal. Choose the holding, recording date, actual provider NAV/rate (same-day recorded mutual fund NAV allowed when it matches confirmation), provider reference, withdrawal purpose, documented consent and provider confirmation. Click Review withdrawal; check gross, units, released capital, realised gain before charges, remaining balance and value. Confirm once.
- Unit-based: amount divided by actual NAV derives units; units or full holding derive gross proceeds. Verified mutual fund purchase lots use the existing FIFO calculation. Incomplete acquisition evidence or non-MF partial redemption requires provider-confirmed released cost. Full closure releases all remaining cost. For value-only PMS/AIF etc., enter actual gross proceeds, confirmed remaining value and released cost where applicable; no imaginary units/NAV.
- The existing Financial Core movement service writes holding, dated valuation, transaction, completed external withdrawal record, and audit event together in one transaction. Duplicate provider references, exact replay, stale previews, wrong investor, insufficient units, overlapping approved plans, or missing evidence are rejected or safely recognised. No re-upload is mandatory after confirmed direct withdrawal. Any later upload must match the confirmed position.
- The detailed Plan withdrawal / reallocation flow, approvals, linked transactions, goals, SIPs, internal reinvestment, existing plans and all other financial functions remain. If a holding has an already approved plan, execute through the existing plan, not the direct option. Direct records actual completed external withdrawals only; it does not place trades. Charges are not invented or netted; gross and realised gain before charges are shown, matching the existing engine.
- Historical valuations now have human-readable column headings. Exports retain existing stable column keys.

## Date correction
Excel date columns are read as calendar values, never converted through the server local timezone. Both 1900 and 1904 Excel serial epochs are supported; OOXML ISO-typed dates are preserved from the original worksheet XML, including renamed sheets. Text dates and blank investment date behaviour are retained. Manual valuation date remains independently selected, upload timestamp stays separate. Fundbazaar NAVDATE and TRANDATE remain distinct.
**Important:** This is a source ingestion correction for new uploads, not an automatic historical data migration. Previously persisted misdated transactions, embedded lot dates or opening dates (e.g. the Suraj test contributions on 13/16/17 Dec rather than 14/17/18 Dec) remain as recorded until reviewed and corrected from original statement evidence. Do not reset live investor data or blindly re-upload corrected files over historical records. Do not approve December reports until existing incorrect dates have been reconciled. A corrected file with an unchanged holding balance but different purchase-lot dates is blocked for reconciliation rather than silently rewriting the holding entries. A separately reviewed, audited data correction is needed for already affected investors; no blanket day shift can be justified because valid dates and opening balances may coexist. Portfolio valuation dates shown in the screenshot were correct.

## Test instructions
After npm ci (or normal installed project dependencies):
- `node --test scripts/qa/fc*.test.mjs`
- `node --experimental-vm-modules scripts/qa/fc148-service-fixture.mjs`
- `node --experimental-vm-modules scripts/qa/fc149-service-fixture.mjs`
- `TZ=Asia/Kolkata node scripts/qa/fc149-real-workbook.mjs`
- `TZ=America/New_York node scripts/qa/fc149-real-workbook.mjs`
- `npm run build`
Use the included synthetic QA fixtures to check actual SheetJS integration. Verify login and consent handling on staging; no real funds are moved.

## Staging UAT
- New isolated test investor (do not reset any live portfolio): upload dated sample 04 on 14 December. Check contribution recorded on 14 Dec and not 13 Dec. Test Fundbazaar with samples 43/44 using the actual NAVDATE/TRANDATE. Check a first-of-month transaction and monthly period boundaries.
- Existing Suraj Test: if the earlier partial withdrawal is already confirmed, **do not repeat it**. Use another QA holding, or the pending full withdrawal of GV QA Dated Equity if it remains open and there is no approved plan. Actual 18 Dec, 200 units at 104 = 20,800 gross, 20,000 released cost, zero remaining. Verify prior historical balance is unchanged and 18 Dec includes one redemption. The original test profile may still have historical date mismatches which need correction separately.
- Partial: QA holding 100 units, cost 25,000, same-date confirmed price 268, enter amount 5,360. Expect 20 units redeemed, cost 5,000 when verified or provider-supplied, value 21,440, realised gain 360 before charges. Repeat reference and confirm no second deduction. Try stale preview, missing consent, incorrect owner, oversized withdrawal and approved conflicting plan.
- Test PMS partial/full value-only confirmed amounts and existing planned external, mixed and internal reallocation paths. Verify investor app, monthly preview, historical valuation filters, exports, and statements.
- Do not publish a monthly report until existing misdated transaction history has been reconciled.

## Local verification
See FC149_TEST_RESULTS.txt. The local source and fixtures are tested with the in-memory transaction service and simulated XLSX reader. Production dependencies are not installed here; Next.js build and actual SheetJS integration are pending in the installed environment, as are live Firebase/browser/staging UAT. No production readiness certification.
