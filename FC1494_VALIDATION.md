# GrowVest Financial Core 1.4.9.4 — UI/UX alignment

## Intent
Align the Financial Core with the existing GrowVest interface, not redesign the platform. Reuse the established theme, League Spartan/Open Sauce typography, Card, Button, PageHeader, SectionHeader, SegmentedTabs, StatusBadge and Skeleton components. CSS additions are scoped to Financial Core. No new dependencies.

## Visible changes
- Overall wealth progress and holding history share a responsive value-versus-invested balance chart with INR axis labels, actual date labels, selected date values, pointer/touch and keyboard exploration, and 30/90/180/365-day and all-recorded filters on the overall chart. Filters end at the latest recorded date.
- Historical valuation chart uses the same visual system. Missing evidence is not plotted as zero and explicitly missing days break a line. Carried/incomplete records are differentiated by dashed blue segments and selected-date badges. No artificial financial records. The axis is fitted to the available recorded data; read the labeled scale.
- Upload queue: shared status badges, more obvious file picker, branded drag/drop area, actual Manual date field when Manual is selected, distinct file states, readiness counts and visible queue-limit feedback. Warning acknowledgment and server-side validation are unchanged.
- Investment screens: established page headers, tabs, portfolio cards, controls, mobile wrapping and table styles. Consistent input fields and drawer close action. Historical tables have readable dates; original export data and date semantics are unchanged.
- Upload history: readable valuation/recorded timestamps, existing archive actions, status badges and empty state.
- Withdrawal, trading, product setup, portfolio reset, correction, existing monthly preview and related workspaces receive scoped presentation styling. Monthly reporting logic and eligibility have not been redesigned or implemented in this release.

## Installation
This cumulative changed-files hotfix supersedes FC1493 and includes previous FC146–FC1493 patch files. Back up the existing source, extract into the root containing package.json, replace matching files, install normal project dependencies, and build/test in staging before deploying. No portfolio reset, database migration, or template change is required.

## Staging visual and workflow checklist
1. At desktop and mobile widths (320/390/768/1440px), inspect the investor portfolio and overall wealth trend with 0, 1, 2 and many dates. Try all filters, pointer/touch selection, keyboard range selection and light/dark theme. Check large currency amounts, no overflow, and original actual valuation values.
2. Open holding history and switch between transactions and valuations. View all historical portfolio dates and verify missing/carried status. Export Excel and confirm exact raw data still matches the selected range.
3. Open Portfolio Updates. Confirm daily valuation, upload history and historical tabs work. Click the statement-upload anchor. Select Manual and Fundbazaar files, drag/drop more than 30, remove entries and review mappings.
4. Test a mixed batch: good, suspicious, invalid, duplicates. Verify per-file warning acknowledgment, independent confirmation, actual date, original-file archive/download and historical balances. Compare previous FC1493 behavior.
5. Test existing add-funds, update-value, withdraw, SIP, trading, product master, allocation, and reset UI on test data only. Do not reset any production data.
6. Review Monthly Wealth Review's existing evidence preview. No new report-generation or eligibility rules have been added; FC1.5.0 remains the next phase.

## Validation boundary
261 local automated tests passed (253 existing and 8 new chart-presentation tests). Five existing mock API/service fixtures passed. JSX parsed successfully for the 21 financial-core components. All prior packaged financial/API/engine files remain byte-identical to FC1493. Full installed Next.js production build and actual browser/Firebase visual/functional UAT are pending because dependencies (Next.js) are not installed in the source workspace. No production deployment performed.
