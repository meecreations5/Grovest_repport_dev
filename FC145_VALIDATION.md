# FC 1.4.5 incremental withdrawal closure candidate
Baseline: FC 1.3 full source plus FC 1.4.4.1 cumulative dependency hotfix.
Adds optional documented all-proceeds consent for one full internal source and one destination, accepts actual proceeds above or below estimate, preserves approved estimate, requires zero remaining holding and unchanged approved cost/units, and updates destination cap. Existing mixed/multi-source/multi-destination variance remains restricted. No new reconciliation stage.
138 financial unit tests passed (134 baseline + 4). No browser, production build or Firebase testing performed. New destination execution, charges, settlement, allocation transfer, SWP, calendar, export, goal fulfilment and global/historical pending cash remain outstanding.
