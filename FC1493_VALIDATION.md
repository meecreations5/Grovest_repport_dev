# GrowVest Financial Core 1.4.9.3 — Intelligent Financial Data Validation

## Installation
This cumulative changed-files hotfix supersedes FC1492 and carries forward the FC146–FC1492 patch files. Back up the existing project, extract into the project root containing package.json, replace matching files, install the project's normal dependencies, and build and verify on staging before deployment. No new package dependency or database migration is required. Do not reset portfolios as part of installation.

## Manual and Fundbazaar upload
- Review investor matches and preview as usual. Financial errors identify the table, row and holding and give specific guidance. Errors prevent confirmation until the source is corrected and previewed again.
- The existing units × current NAV consistency rules are retained. Potential swapped units/purchase NAV and factor-of-ten errors receive conditional correction suggestions, not automatic changes.
- Mathematically valid but suspicious valuations require an explicit review checkbox for each file. Verify actual purchase/valuation records before accepting genuine exceptions. Acknowledgment is enforced by the API and captured with diagnostic codes and count in the upload/audit records. PAN matching rules and authoritative transaction checks remain in effect.
- Default review thresholds: return at or below -50% or at or above +100%; values approximately 0.001, 0.01, 0.1, 10, 100 or 1000 times invested cost (within 20% of factor); purchase cost discrepancies outside the rounding/cost tolerance; zero values/cost/NAV/units where suspicious; change of at least 30% relative to an existing confirmed holding within 1–7 calendar days, when invested amount and units are unchanged. These thresholds are heuristics, not proof of error. Valid large gains and losses remain confirmable after verification.
- Missing Manual units or current value continue to be derived only when the existing parser allows it. These calculations are shown as information. Value-based holdings and optional unknown investment dates remain supported.
- No change to the official template, existing PAN matching, original-file archive/download, duplicate checks, historical valuation date, withdrawal handling, or transaction controls. Valid files in a mixed batch may be saved independently. Changing mappings, date or source requires a new preview and review.
- If a file exceeds the diagnostic limit, split it into smaller files and review each. Original uploaded financial values are not rewritten automatically.

## Staging checks
1. Load a valid official Manual worksheet with a known PAN and ordinary units/NAV values. Confirm; test a subsequent valuation with unchanged units/cost and actual valuation date.
2. Test a swapped purchase NAV/units and an inconsistent current value. Verify row-level diagnostics, correction suggestions, zero writes and no confirmation. Correct against source and retry.
3. Enter a mathematically consistent tenfold loss or gain. Check warning and conditional correction guidance. Confirm before acknowledgment must not save. A genuine exception may be acknowledged and saved with values unchanged.
4. Try missing or bad numeric entries, dates, legitimate blank dates, value-only products, zero values, legacy 13-column worksheets, and Fundbazaar HTML/binary workbooks.
5. Preview several files: valid, warning, blocked, and duplicates. Test partial confirmation, mapping changes, date changes, stale previews, ambiguous/mismatched PAN and original-file downloads.
6. Test capital or unit changes without transactions (blocked) then record an actual purchase or withdrawal and retry. Check historical valuations and monthly report reconciliation.
7. Verify Kshitij and Bhagyashree corrected files against actual source records before live upload. Existing data is not retroactively repaired by this hotfix.

## Tests
See FC1493_TEST_RESULTS.txt. Full local Financial Core regression and mock API/service fixtures passed. Installed Next.js production build, actual binary SheetJS integration, browser and live/staging Firebase verification are pending.
