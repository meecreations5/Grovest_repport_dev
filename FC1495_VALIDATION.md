# GrowVest Financial Core 1.4.9.5 — Simplified Daily Portfolio Update & Investor Profile

## Installation
Cumulative changed-files hotfix superseding FC1494, including the FC146–FC1494 patch files. Back up the source and data, extract into the project root containing package.json with replacement of matching files, install normal dependencies and build/verify in staging. No portfolio reset, migration, template change or new dependency required. No production deployment or live investor records were modified.

## Daily update experience
- One compact Portfolio Updates page with four sections: Upload statements (default), Manual update, Upload history, Historical valuations. Only the active section is visible. The upload queue stays mounted when changing tabs.
- Coverage summary includes investors with active holdings, fully updated/pending investors, and updated active Manual holdings. “Fully updated” means every active holding has a valuation on or after the selected check date. Closed holdings are excluded. Check date is not a valuation or upload date.
- Remember the last selected source on the device; actual Manual valuation date remains a separate editable field. Fundbazaar uses statement dates. Header distinguishes the last uploaded statement valuation date and upload timestamp.
- Select/drop files and automatically request a read-only financial preview. The existing API identifies investors by PAN/exact name, returns required mappings, checks warnings, duplicate and transaction rules. The automatic preview does not write/archive or confirm.
- Compact queue with statuses, filter, counts, file details drawer, explicit warning acknowledgement, file-by-file preview and remove, queue limit display, clear completed. Editing source/date/matches invalidates preview and review. Pending files can be revalidated.
- Sticky confirmation bar confirms only eligible previews, sequentially, after operator action. Existing server-side preview hash, identity matching, warning audit and transaction checks are unchanged. Conflicting overlapping files need a refreshed preview and explicit confirmation.
- Individual manual valuation/add investment, original statement history/download and Excel template download (including dynamic enabled catalog) are retained.

## Investor profile
This is the existing staff/admin investor profile, not a new investor app or reporting module.
- Compact identity header with original edit, lead, meeting, status and financial data centre actions, plus core advisor/portal/report details.
- Main sections shown directly and all remaining sections accessible from More sections. Overview uses current managed wealth, invested balance, latest holding valuation and completed report count rather than repeated unavailable monthly metrics. Monthly report metrics remain unavailable until reporting is implemented.
- Contact information, holding details, filter controls, product distribution, coverage history, and portfolio reset controls use expandable sections. All existing portfolio actions, history, allocation, edit and permissions remain available.

## Suraj Test valuation date issue
Previous profile chart called completeWealthHistory, which excludes any date where one or more effective holdings have no new valuation on that exact date. This is why a test containing later partial valuation uploads can have only 11 and 12 December in the profile chart even though the historical data centre has later dates.
- GET wealth-history preserves the existing strict history field and adds a timeline field.
- The profile defaults to As-of values, computed using the same historical-value aggregator as the date-range data centre. Only actual valuation or transaction observation dates are included, including dates before first valuation as no-evidence entries. No future value is backdated, no synthetic current NAV is produced, and no missing evidence is plotted as zero.
- Carried holdings retain their latest available value and are clearly labelled. Missing holdings are excluded from recorded totals and marked incomplete. Carry/missing segments are dashed. The latest observation and last fully recorded date are displayed; full coverage details are expandable.
- Fully recorded dates remains available, and original strict helper logic is unchanged. The existing date-range historical endpoint continues using daily calendar dates and its 366-day request limit; the profile observation view supports sparse dates over the retained history.
- The API is administrator-only, scoped to the investor, read-only, no-store, and retains existing history limits.
- Actual live Suraj Test records have not been inspected. A synthetic 10–18 December pattern reproduces strict dates 11/12 and verifies the as-of series against the historical data centre exactly. Final production values depend on the saved records.

## Staging checklist
1. Open Portfolio Updates on desktop and mobile; confirm only the selected tab displays, template downloads, queue remains when switching tabs, long file names wrap and the confirmation bar remains accessible.
2. Choose a known Manual or Fundbazaar file. Check automatic preview, correct identity, separate actual Manual date/statement date, zero writes before explicit confirmation, preview detail drawer, saved original download and audit.
3. Test ambiguous PAN/name, conflict, invalid row, suspicious warning, exact duplicate, mixed valid/invalid batch, multiple files with overlapping positions, 30-file limit, source/date changes, removal, clear completed, retry and explicit confirmation. Confirm no financial rule is bypassed.
4. Open existing investor profile as admin and advisor. Review main sections, more sections, profile details, holdings expansions, all original actions and role controls. Test mobile and dark mode.
5. Open Suraj Test → Portfolio → Overall wealth progress. As-of values should show all saved observation dates through 18 Dec if that date is confirmed. Compare selected 18 Dec managed wealth to Historical Valuations for Suraj Test, 10–18 Dec. Coverage table should show carry/missing flags and no invented 10 Dec value. Fully recorded dates may still show 11/12, correctly.
6. Check other investor histories, missing dates, duplicate records, pending reinvestment, full/partial withdrawals, month-boundary and prior FC1493 upload behavior.

## Test boundary
277 automated tests passed (261 previous + 16 additional); six actual API/service fixtures with mock Firestore/storage passed. JSX syntax passed for 26 component/API/page files. All previously packaged financial API/engine/service files byte-identical except the read-only historical valuation aggregation refactor. The core financial data mutation engine, upload endpoint, withdrawal endpoint, investor matching, validation and reporting rules are unchanged. Full Next.js build and application browser/Firebase staging UAT are pending because Next.js is not installed in the source workspace.
