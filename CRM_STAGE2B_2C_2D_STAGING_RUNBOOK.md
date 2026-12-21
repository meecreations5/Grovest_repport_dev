# GrowVest Report Tool — CRM Stage 2B–2D Staging Release

**Release date:** 27 November 2026  
**Base:** `GrowVest_ReportTool_CRM_Stage2A_Full_Staging_Source.zip` (Stage 2A, not the original unpatched v0.34.35 archive)  
**Status:** Development complete for the listed source-code changes; **STAGING ONLY, NOT PRODUCTION-APPROVED**.  
**Scope boundary:** Sales/CRM integration only. All existing portfolio valuations, NAV, monthly-close, report reconciliation, and PDF report calculation modules remain unmodified.

## 1. Delivered functions

### Stage 2B — Verified business fulfilment

- Existing-investor leads can request Admin verification against confirmed investment transactions, independently confirmed SIP registrations, existing issued insurance policies, endorsed insurance upgrades, and completed non-financial services.
- Sales submits documentary/source references through a request queue, but **cannot mark financial business Won or create portfolio transactions**. Only Admin can perform final verification.
- Investment source must belong to the linked investor, represent an external new-money purchase, have an explicit confirmed status, correct product classification, eligible effective date, and positive amount. Non-cash switches, PMS internal trades, withdrawals, refunds and unconfirmed transactions are rejected.
- Historical investments predating lead creation need a documented Admin exception. Cross-import purchase identity and source-claim records block common duplicate credits; ambiguous duplicate purchases require manual reconciliation rather than automatic acceptance.
- SIP registrations are separately measured as **SIP commitment/registration amounts**, not as realised invested cash. A portfolio-inferred SIP reminder is *not* registration proof. Registration reference, status, date and matched confirmed purchase are required.
- Existing issued-policy confirmation uses the existing source policy as evidence. Insurance upgrades use a separate pending endorsement record, verified document and **independent second Admin** to approve the update. Only incremental premium is credited; annual/monthly/quarterly premium values are reported separately.
- Completed non-financial additional services are tracked as verified business activities **without fabricating revenue**. A paid service needs a separate receipt/revenue source before monetary reporting is approved.
- Verified conversion, source claim, Admin review status, audit entry, consultant-referral outcome and non-delivering event contract are recorded transactionally wherever supported by the current source workflow.

**Important external data dependencies:** the imported portfolio's actual transaction classification may not yet supply sufficiently strict external-cash evidence; SIP registration confirmation properties are not automatically created by the existing SIP reminder process; PMS/AIF capital-contribution evidence must be independently available. Such cases should correctly remain **pending verification**, not force conversion.

### Stage 2C — Meetings, MOM, follow-ups, notifications

- Scoped server-backed lead follow-ups are idempotent and include a due date, note, ownership audit and normal lead next-action fields.
- Sales-only users can request an Advisor meeting; this does not create or publish an investor meeting. An in-app notification is created for the Relationship Advisor.
- An authorised Advisor can create a lead-linked meeting; for an existing-investor lead, the meeting and its minutes retain the Lead ID and Investor ID. The meeting is **not investor-visible by default**.
- A coordination resolution endpoint links a saved meeting to the matching request. Ambiguous multiple requests require explicit selection. If meeting coordination fails after a meeting saves, the UI informs the user rather than implying the meeting was rolled back.
- A bounded, appropriately redacted lead-activity timeline exposes follow-ups, scheduling, and MOM existence but not sensitive investor financial fields or MOM body text.
- Event contract records exist in `crmNotificationOutbox` with `deliveryStatus: awaiting_ops_v2_mapping`, `channelPolicy: internal_only`, and `clientDeliveryAllowed: false`. **No live WhatsApp/email/SMS sending from these records is implemented.** External GrowVest Ops Tool Notification Engine V2 mappings, consent checks, recipients, scheduled jobs, delivery retries and templates must be integrated and UAT-approved separately.

### Stage 2D — Business performance and reporting

- Access-scoped performance summary distinguishes new-prospect leads, existing-investor leads, verified business conversions and unique new investor acquisitions.
- Sales Head scope includes personally owned leads and active direct reports; standard employees receive only their authorised scope. Admin may view company-wide data.
- Performance counts and product/business-nature summaries track Sales ownership and introducer contribution separately without adding duplicate leads to company totals.
- Product-wise **verified investment inflows, SIP registrations and insurance premiums** remain distinct; insurance amounts retain billing frequency. No combined AUM/revenue metric is invented.
- Sales-only financial values are restricted to Admin in this implementation. Investor names, contact details, portfolios, KYC and documents are not included in the response of the analytics endpoint.
- Read limits are explicit: an authorised report can be truncated at 10,000 records and displays an incomplete-data warning. Consultant dashboard counters represent **loaded referral pages only**.

## 2. Changes and boundary protection

- **26 application/test files** were changed or added relative to Stage 2A before this release-note file. A final patch manifest is included in the ZIP.
- Core investor portfolio, NAV, snapshots, monthly close, Monthly Wealth Review financial reconciliation, and PDF report calculation modules are **byte-for-byte unchanged** from Stage 2A.
- Direct Firestore client access is denied for CRM evidence claims, evidence fingerprints, proposed endorsements, request queues, meeting requests and disabled event outbox. Server routes enforce role and lead assignment access.
- Original Stage 2A Role Manager, Sales-only and Business Consultant policies are not replaced.
- These changes do **not** solve previously deleted October 2026 month-end evidence after a historical portfolio reset. That separate stabilisation issue stays on the release-blocker register.

## 3. Verified offline checks

| Check | Result | Limits |
|---|---|---|
| Existing release assertions (`npm run qa`) | **578/578 passed** | Static release logic |
| Full offline regression suites (`npm run qa:full-fixtures`) | **36/36 passed** | Uses fixture/mocked data; not live Firebase |
| New Stage 2B–D business lifecycle checks | **82/82 passed** | In-memory Firestore simulation |
| New Stage 2C coordination checks | **36/36 passed** | In-memory Firestore simulation |
| JavaScript/JSX syntax parsing | **556 files, 0 issues** | Does not prove full Next.js build |
| Protected finance-file comparison | **0 changed** | Proves source integrity, not functional parity of all live inputs |

**Not executed or not validated:** full production Next.js build (dependencies not installed), Firestore security-rule emulator, Microsoft identity access in staging, real investment/import data, live Ops Tool V2 delivery, report render on deployed staging, and full end-to-end GrowVest application UAT. Do not treat offline test results as production certification.

## 4. How to test in staging

1. Keep the currently working production deployment and database untouched. Use a separate Vercel deployment and isolated Firebase staging project, with **synthetic financial data** and test identities.
2. Deploy the **full staging source** package against a known matching Stage 2A codebase, not a previous original v0.34.35 installation. Set staging-only credentials and service accounts through deployment secrets (not ZIP contents).
3. Build the application using your normal Next.js 16 CI, deploy security rules only to the staging project, then run `npm run qa`, `npm run qa:full-fixtures`, `npm run qa:stage2bd`.
4. Create role fixtures: Super Admin, Admin A, Admin B, Sales Head, Sales Executive, Sales-only member, Relationship Advisor, Business Consultant, other-team Sales member and investor portal user.
5. Import or create **fake** investor holdings, insurance policies, SIP schedules, source transactions, lead referrals and service actions. Avoid genuine client financial data outside your controlled production setup.
6. Execute the acceptance scenarios below and record each result with screenshot, backend audit entry, and source-record reconciliation.
7. On ANY evidence or access discrepancy, stop the release. Do not manually patch live investor balances or bypass verification gates.

### Detailed UAT acceptance scenarios (all **NOT YET RUN**)

| ID | Functionality | Required outcome |
|---|---|---|
| B01 | Existing MF investor, positive confirmed new-money purchase | Admin can verify one lead once; holdings unchanged |
| B02 | Same source transaction reused for another lead | Reject 409, no duplicate credit |
| B03 | Same purchase imported through another source | Detect and block duplicate credit or mark for manual reconciliation |
| B04 | Different investor transaction | Reject, no lead conversion |
| B05 | Purchase pending/failed or status missing | Reject, no lead conversion |
| B06 | MF switch or withdrawal | Reject financial credit |
| B07 | PMS internal security trade | Reject as new-money business |
| B08 | PMS/AIF absent independent capital evidence | Stay pending, no fabricated inflow |
| B09 | SIP reminder without independent mandate confirmation | Reject SIP registration credit |
| B10 | Confirmed SIP registration and matching purchase | Credit scheduled SIP amount separate from cash inflow |
| B11 | Pre-lead purchase without exception | Reject; only Admin may approve fully documented exception |
| B12 | Admin evidence review queue request | Pending review visible to authorised Admin only |
| B13 | Admin evidence rejection | Audit reason, re-submission possible, no portfolio update |
| B14 | Valid newly issued insurance policy | Convert single existing-investor lead, no duplicate policy record |
| B15 | Insurance upgrade without valid endorsement | Reject; unchanged policy/premium |
| B16 | Insurance upgrade with endorsement and independent Admin | Update policy and record incremental premium only |
| B17 | Same Admin attempts both endorsement steps | Reject second approval |
| B18 | Missing/mismatched investor document | Reject insurance upgrade |
| B19 | Completed additional non-financial service | Verified completion, no fabricated revenue or investment inflow |
| B20 | Retries after successful Admin verification | Idempotent response, no double-credit |
| B21 | Conversion linked to Business Consultant introduction | Consultant gets status attribution only, not monetary details |
| C01 | Sales-owned lead follow-up | Due date, next-action and activity audit saved |
| C02 | Repeated follow-up request with same nonce | No duplicate activity |
| C03 | Cross-team Sales attempts follow-up | Server returns 403 |
| C04 | Business Consultant tries investor meeting creation | No investor meeting created without Advisor permission |
| C05 | Sales-to-Advisor meeting request | One request plus private in-app Advisor notification |
| C06 | Advisor creates a meeting from linked investor lead | Both Lead ID and Investor ID; investor-visibility off |
| C07 | Advisor creates MOM for lead-linked meeting | Correct parent Lead ID/Investor ID, no unapproved portal exposure |
| C08 | Meeting request resolution matching IDs | Request marked scheduled and audited |
| C09 | Multiple pending meeting requests | No arbitrary resolution; explicit request selection required |
| C10 | Meeting saved but coordination update fails | Meeting retained; user shown warning |
| C11 | Lead timeline for authorised staff | Redacted events visible, no private MOM body or financial records |
| C12 | External notification outbox | No client delivery; remains awaiting Ops V2 mapping |
| D01 | Sales Head own leads | Own pipeline visible, regardless of direct report workload |
| D02 | Sales Head team view | Own plus active reporting Executive, deduped |
| D03 | Sales Executive checks different Sales Head | Cross-team access rejected |
| D04 | Sales-only analytics | Totals but no investor PII or monetary financial metrics |
| D05 | Consultant referral status | Only their own attribution and status, no investor data |
| D06 | New investor acquisition vs cross-sell | Only true acquisition counts as new investor |
| D07 | Premium Monthly + Annual | Display separately; never aggregate as equivalent |
| D08 | SIP registration vs investment inflow vs revenue | Independent reporting measures; no false AUM uplift |
| D09 | Lead list exceeds limits | Truncation warning; users know numbers are incomplete |
| D10 | Admin company-wide pipeline | Financial/source values displayed only to authorised Admin |
| R01 | Existing prospect lead converted via original path | No regression in investor onboarding |
| R02 | Original adviser reassignment | Sales ownership does not change investor relationship advisor |
| R03 | Daily manual/Fundbazaar upload | Original import and holdings valuation unchanged |
| R04 | Monthly Wealth Review for clean historical test month | Calculation and report generation unchanged |
| R05 | Birthday, anniversary, reminders and service workflow | No regression with Stage 2B–2D deployment |
| R06 | Investor/family revocation and role checks | Restricted data remains inaccessible |

### Release-blocking external gates

- Approved GrowVest Ops Tool V2 event mapping, approved templates and channel consent; external sending must remain OFF until verified.
- Verified source record schema for new money, SIP mandate and premium frequency; realistic provider data may need mapping enhancements.
- Firestore composite indexes for paged queries and claim/review paths, security-rule emulator and race/concurrency tests.
- Next.js production build and preview deployment in your actual CI environment.
- Complete Stage 2A access UAT and Stage 2B–D acceptance scenarios above.
- Finance baseline: reconcile daily holdings, investor portal, historical months and report PDFs; no new report calculation revisions.
- Remaining historical-data recovery after prior reset requires separate treatment; **do not claim it was fixed here**.

## 5. Rollback and audit

- Retain the Stage 2A artifact, source hash, Firebase staging snapshot and deployment identifier.
- First release into staging only. Do not copy a staging Firebase database into production.
- If staging fails, redeploy Stage 2A source and restore only **verified affected staging records**. Do not delete real investor portfolios or monthly closings.
- New collections are additive. If reverting, stop use of new CRM routes rather than deleting their source evidence or audit records.
- If business has been verified during UAT, reconcile claims and lead status before retries; never bypass duplicate checks.

## 6. Deployment recommendation

**Not production-approved.** The delivered implementation establishes the business-conversion, coordination and analytics layers and keeps financial calculations unchanged, but it is not a claim that all external integrations or live workflows have been validated. Maintain the stabilisation release gate and run a full, role-specific staging UAT before production sign-off.
