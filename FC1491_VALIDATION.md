# GrowVest Financial Core 1.4.9.1 — Legacy PMS / AIF upload compatibility

## What changed
- Legacy manual Excel files with **PMS / AIF**, including common whitespace/case variants, are accepted without changing the 13-column template.
- A new unmatched legacy holding is classified as **PMS / AIF (Legacy)** in the product master (stable product ID `PMS / AIF`). It is not guessed to be PMS or AIF. It appears once in portfolio and historical product totals.
- If an existing manual holding is already PMS or AIF and matches investor, provider, fund/instrument and folio, its existing specific product and PMS metadata are retained even when the original Excel says PMS / AIF. The existing holding ID, valuation history, allocations and transaction links are retained.
- If a subsequent file explicitly specifies PMS or AIF for an exactly matched legacy holding, normal preview/confirmation can update that holding's classification while retaining the ID. Historical product breakdowns use the current holding classification, so this explicit correction also changes how its earlier valuations are grouped. It does not change historical values.
- Previously saved 10-product catalogs remain readable; the compatibility entry is added to the validated catalog automatically, without a database migration or write on read. If either PMS or AIF was previously disabled, the new legacy category defaults to disabled; an administrator can explicitly enable it in Financial Product Master. Existing holdings retain the normal ability to receive valuations even when a product is disabled.
- Fundbazaar remains mutual-fund-only. Invalid product/source changes, ambiguous existing holdings, duplicate rows, conflicting dates, and unconfirmed capital/units changes remain blocked. All FC149 withdrawal/date fixes, original file archive, valuation and transaction history, and monthly report functionality are retained.

## Install
Consolidated changed-files ZIP: includes the FC149 patch plus this compatibility change. Extract into the same project root containing package.json, replacing the corresponding files. No new dependencies, database rules, indexes or collection migration. Back up source and data and rebuild in your normal installed environment before rollout.

## UAT (Sujata's original unchanged file)
1. Open Financial Data Centre / Portfolio Updates; choose Manual source and the actual portfolio valuation date (not necessarily upload date).
2. Select the original workbook. Review investor match; confirm the intended investor.
3. Preview all files. For a fresh portfolio with no overlapping holdings, expect 3 holdings, total capital ₹1,26,000.00 and current value ₹1,28,700.28. If already present, the same holdings should be matched, not added again. Existing balance/date safeguards may require separate review.
4. Confirm valid files. Upload a later valuation with only NAV/value changed; verify the holding count remains unchanged and the second dated valuation is preserved.
5. Verify duplicate prevention, investor portfolio and overall historical grouping. Keep investment dates blank where unknown; do not enter a guessed transaction date.
6. If both new PMS/AIF products were enabled, no catalog configuration change is required. Otherwise, enable PMS / AIF (Legacy) explicitly if appropriate.
7. Do not reset any live portfolio or repeat a previously confirmed transaction for testing.

## Validation
See FC1491_TEST_RESULTS.txt. Local financial-core regression and actual service code with mock persistence passed. The original workbook was read with cached cell values, parsed and run through the catalog/holding resolver locally, not uploaded to live Firebase. No production deployment or database change was performed. The production Next.js build and live SheetJS/browser/Firebase UAT still require the installed environment. FC149_VALIDATION.md continues to apply for all prior features, including prior misdated purchase evidence.
