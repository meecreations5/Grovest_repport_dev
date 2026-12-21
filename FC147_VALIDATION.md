# Financial Core 1.4.7 — Historical Valuations & Financial Data Centre

Baseline: user-uploaded Dev.zip (application package 0.34.35), plus FC146 Automatic Withdrawal Linking. This hotfix includes the FC146 changed files so it can be applied directly to that Dev.zip or to the corresponding FC146 installation. It does not include .env.local, credentials, node_modules, or a full source tree.

## Changes
- Daily update screen: valuation update threshold wording; historical valuations and upload history tabs.
- Fundbazaar and manual statement upload: multi-file picker/drop zone, individual source and manual valuation date, existing exact-name matching and explicit mapping, per-file financial preview and confirmation. Up to 30 files in a queue; 5 MB per file, existing 100 consolidated holdings per file. Valid files are confirmed sequentially; stale/overlapping previews require a new preview. Existing operation-level duplicate prevention retained. Duplicate operations do not create another archive.
- Confirmed statements: original bytes stored server-side in the configured Firebase Admin Storage bucket at financial-core-statements/{operationId}/{sha256}. Metadata links the existing upload record to the object; actual valuation range and record timestamp are distinct. Preview is bound to both the financial preview and original byte digest. Downloads require admin/super_admin authentication, existing non-reset upload metadata and SHA-256 integrity verification. No public link/token is generated. No new Firestore collection.
- Upload history: paginated 50 records, original download where present, export recorded valuations to XLSX (including manual entry updates), source, date, upload timestamp, operator ID, count and status. Original files from before the release cannot be reconstructed. Failed or duplicate files are not shown as successful archive records.
- Historical valuations: investor or overall GrowVest, custom dates up to 366 days, daily series, latest recorded valuation on/before the date, stale and missing evidence indicators, closing holdings/investor/product/fund summaries, confirmed contributions/withdrawals, pending reinvestment, XLSX export with separate sheets. Financial records are not duplicated. Current product/name metadata is used for historical categorisation. Reset-deleted history is not recreated. The overall view uses existing financial records; trading P&L is not counted as portfolio wealth. Data before first recorded evidence is explicitly marked as unavailable.

## Installation
Back up local source and apply ZIP at project root. Run `node --test scripts/qa/fc*.test.mjs` and `npm run build`. The project already depends on xlsx and Firebase Admin; no new dependency or schema/index deployment is included. Confirm the configured Storage bucket exists, server credentials can create/read objects, and bucket IAM does not grant public access. The existing Storage rules default-deny unmatched paths. No rules change is included. Never publish the uploaded statements or signed public links.

## Validation in this environment
- 160/160 Financial Core unit tests passed (151 previous + 9 new historical calculation tests).
- Changed route, service, and JSX files parsed without syntax diagnostics using TypeScript parser.
- `npm run build` attempted: blocked because Next.js is not installed in the supplied source environment (`next: not found`).
- No real Firestore/Storage or browser UAT was performed. Archive permissions, upload/download, workbook export, and multiple-file workflow require staging verification. No production data modified.

## UAT
1. Select a dedicated test investor. Upload actual-format Fundbazaar .xls and manual .xlsx using the new multi-file queue. Verify mappings, dates and per-file preview. Confirm both. Check all holding values against sample expected amounts.
2. Upload the same file again, with same mapping/date. Confirm duplicate result, no duplicated financial records. Try one invalid file along with a valid non-overlapping file; valid file should save and failed row should show its own reason. If two files modify the same holding, preview again after the first save.
3. Open upload history; download each original and compare bytes (PowerShell Get-FileHash). Export a recorded manual valuation update. Try download as non-admin; must fail. Original links for old updates and reset-restricted records must remain unavailable.
4. Open historical valuations, select Suraj Test, 11–12 Dec 2026. Compare each holding's actual date and values. Verify overall view and investor/product/fund totals plus pending reinvestment. Export XLSX and compare with screen. Verify no future valuation used for an earlier date.
5. Run existing withdrawal and reset tests. Use staging only for destructive tests. Check that a shared partially reset operation cannot be downloaded.

## Known boundaries / operational considerations
- Storage and Firestore are separate services: the immutable original is written first; if the financial commit fails, an unreferenced archive object can remain. It cannot be downloaded via the API because no confirmed upload reference exists. Reset removes/flags upload metadata and therefore blocks API download, but does not physically erase the archived Storage bytes; a retention/cleanup policy is still required. Do not configure blanket deletion of confirmed archive objects.
- Historical API reads up to 20,000 records per collection and returns a clear error beyond that limit; use an investor filter when overall history grows. History reflects retained records, not reconstructed deleted data. Current labels may differ from historical classifications. An operation with missing valuation records can export an empty sheet.
- Existing financial transaction and valuation history retained. This release does not create a historical Bucket List allocation ledger or backfill historical classification/assignment changes. No public or investor-facing archive access.
- Batch preview is a review of independent operations, not an all-or-nothing combined transaction. File queue is limited to 30. Confirmation is per file. Failure rows can be corrected and re-previewed.
