# GrowVest Financial Core 1.4.9.2 — PAN-first investor matching

## Installation
This consolidated changed-files hotfix includes FC1491 and the previous FC146–FC149 changes. Extract into the existing project root containing package.json, replacing matching files. Back up source and data, install normal project dependencies, build and verify staging before deployment. No dependencies, database collections, rules, indexes, or investor data migrations are introduced.

## Upload behavior
- Manual and Fundbazaar use the PAN already recorded in the investor directory (panNumber / panNormalized) to suggest the registered investor. No external PAN lookup, PAN verification service, or KYC change is performed. Case and whitespace are normalized.
- PAN is optional. Recognized row-level column headers include PAN, PAN No., PAN Number, Client PAN / Client PAN No. / Client PAN Number, Investor PAN / Investor PAN No. / Investor PAN Number. Old statements with no PAN column continue to use unique exact-name matching. Existing headers and valuation dates remain unchanged.
- A valid unique PAN automatically suggests the registered name, including when the source uses a different spelling, a longer name, or a blank name cell. If the source name exactly matches another profile, explicit selection of the PAN owner is required. An unrelated investor cannot override a known PAN.
- Identical names with different PANs are kept as separate statement identities. Multiple rows with the same name and PAN share an identity. When the same name also appears without PAN, explicit review is required for the rows without PAN. Rows for two different people with identical names and no PAN cannot be safely distinguished; use their verified PANs or separate statements.
- A duplicated PAN requires selecting one of its active matching profiles. An inactive-only PAN or inconsistent registered PAN fields blocks mapping. An unknown valid PAN permits explicit mapping only to an active profile without a recorded PAN; a profile with a different known PAN is ineligible. No profile is changed. A malformed PAN requires correcting the source (or leaving it blank only if genuinely unavailable); a masked PAN requests manual review.
- PAN hints show only the final four characters for staff review. Full PAN values stay server-side in the matching step; generic investor directory response remains name/id only. Original statements are still archived securely by the existing Financial Core flow.
- A financial preview is tied to exact file bytes, selected validated identities and financial state; on confirmation the API reads the directory and matches again. If investor identification changed since preview, review and preview again. No changes to holding identity, product classification, withdrawals, historical valuations, transaction safeguards or monthly review were made.

## Staging user checks
1. Select an existing authorized test investor with a verified PAN. Use the official 13- or 15-column Manual template and a different spelling of the registered name while retaining the matching PAN. Review investor matches: the correct registered name is suggested, with a warning if names differ. Confirm after financial preview.
2. Test Fundbazaar with an actual provider valuation statement containing a row-level PAN column; the same PAN matching applies. If the provider does not supply PAN, the existing exact-name workflow remains.
3. Test correct PAN with another investor's exact registered name, a duplicate PAN, masked PAN, invalid PAN, unknown PAN, inactive investor, missing PAN, and two investors with identical names and different PANs. Confirm only eligible profiles can be selected.
4. Verify a saved opening holding updates on a later valuation date without a duplicate. Check original statement download and historical value; the previous FC1491 legacy PMS/AIF label remains accepted.
5. Test several files in one batch, mixed valid/invalid mappings, refreshed previews, and exact duplicates. No live portfolio reset is required.
6. Confirm direct withdrawal and monthly reporting on staging with previously reconciled actual transaction dates. Prior FC149 date-correction requirements still apply.

## Local tests
Run:
- `node --test scripts/qa/fc*.test.mjs`
- `node --experimental-vm-modules scripts/qa/fc148-service-fixture.mjs`
- `node --experimental-vm-modules scripts/qa/fc149-service-fixture.mjs`
- `node --experimental-vm-modules scripts/qa/fc1491-service-fixture.mjs`
- `node --experimental-vm-modules scripts/qa/fc1492-api-fixture.mjs`
- `npm run build` in the installed project.

The API fixture exercises the actual API and actual financial service with mock Firestore/storage and mock XLSX reader for the binary workbook. Fundbazaar HTML is parsed by the actual HTML reader. No live investor data was altered. Production Next.js build, actual binary SheetJS integration, browser and Firebase staging UAT remain pending in the installed environment. See FC1492_TEST_RESULTS.txt.
