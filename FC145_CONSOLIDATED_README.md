# FC 1.4.5 consolidated staging candidate (partial closure)
Apply over FC 1.3 or later after backing up independent changes. Includes cumulative dependency fixes and latest available source changes. Extract at project root. No changes to Firebase rules/indexes/config. Run npm run dev and npm run build locally. Do not deploy until staging UAT passes.
Current verification: node --test scripts/qa/fc*.test.mjs: 143 passed, 0 failed. Production build, JSX parsing and live Firebase/browser tests not verified in this turn.
Still pending: mixed/multi-destination redemption variance, charges and tax accounting, settlement, goal fulfilment, SWP, full UI restoration. Upcoming/overdue list is not a complete calendar. No claim of final closure. Version 1.5 remains on hold.
