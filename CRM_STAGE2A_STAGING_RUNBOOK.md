# GrowVest CRM Stage 2A (2A-1 to 2A-4)
**Release type:** staging-only, isolated from production  
**Date:** 26 November 2026  
**Source baseline:** GrowVest Report Tool v0.34.35, Stabilisation RC1, CRM Stage 1  
**Status:** implementation prepared; offline testing passed; **NOT approved for production**

## Summary
The existing unified Lead Management system is extended with two restricted identities (Sales Only and Business Consultant), a Super Admin controlled role-profile manager, dedicated client-safe business-workspace APIs, consent-based Consultant referrals, Sales Head/Executive reporting, and backend authorisation checks. The work is deliberately confined to CRM role/access controls and scoped lead workflows. Core portfolio valuation and Monthly Wealth Review engines have **not** been changed.

## Stage 2A-1: Backend permissions, security and restricted data

- The existing `verifyStaffRequest` remains limited to the legacy Super Admin, Admin, and Advisor identities. **Sales Only and Business Consultant cannot call broad legacy staff/portfolio APIs.**
- New `/api/crm/workspace/*` endpoints call `verifyCrmAction` on every request. This checks the current Firestore user status, verified Firebase UID, Microsoft provider/email for restricted identities, active role template (if assigned), action-level grants and record ownership.
- A role template can only **remove** actions within its identity's built-in ceiling. Neither a modified browser request nor a permission override can add KYC, PAN, Aadhaar, bank, investor directory, portfolio, AUM, policy document, monthly reports, revenue export, bulk import/reset or user-administration access to the restricted identities.
- Client Firestore permissions for `crmAccessProfiles`, `consultantReferrals` and `leadConsultantNotes` are read/write denied. Only limited audited server APIs can access them. Existing `isStaff()` rules continue to exclude restricted identities.
- ProtectedRoute denies restricted-identity navigation even through hidden legacy/deep-linked pages. Restricted global investor search is hidden.
- Legacy CRM endpoints for leads, investors, sales-owner assignment/verification and staff directories add server-side checks of configured module permissions, while preserving existing record-ownership requirements.
- Only Super Admin can publish restricted access profiles, assign them, create restricted staff invitations or activate/deactivate restricted accounts.
- Firestore rules prevent a Super Admin account from self-deletion or self-deactivation/demotion through direct browser writes; the corresponding server APIs do not permit self-role escalation.
- For added restricted account status updates, the server bumps `accessRevision` and writes an audit record.

**Important boundary:** This stage does not yet implement action-by-action permission-matrix enforcement for every historical API across the entire Report Tool. Those APIs remain governed by their existing role and investor ownership checks, and new restricted identities are barred from broad staff APIs. A full legacy API permissions retrofit requires a separately scoped regression release.

## Stage 2A-2: Role Manager, Business Consultant and Sales-only identities

- Existing **Users & Roles** includes **Role Manager**, enabling the Super Admin to create, review, publish, deactivate and version restricted access profiles under the base identities `sales` and `business_consultant`.
- Profiles have audited creation and change reasons, activation status, version checks against concurrent updates and a preview of effective rights.
- `Users → Authorise Staff User` includes **Sales Only** and **Business Consultant** identities. Identity and access are tied to a verified Microsoft invitation; no public registration or password-based consultant self-signup is added.
- Sales-only staff select a Head or Executive designation. Sales Executives and Consultants require an active Sales Head (`reportsToUid`).
- Super Admin can assign an active, compatible profile or use the restricted built-in default; an inactive/missing assigned profile results in **zero CRM actions**.
- Existing Advisor users can continue managing investors and separately hold Sales Head/Executive responsibilities. Restricted Sales-only identity never inherits Advisor financial access.
- Restricted-user profile edits are deliberately limited to status and access-profile changes using audited APIs. Do not use a legacy role-migration shortcut to turn an existing Advisor into Sales-only.

**Role Manager limitation:** This implementation permits *multiple configurable access profiles* within the two approved identity types. It does not allow arbitrary new system base-role values to be created from the browser. Adding another base identity requires code, data and security-rule review.

## Stage 2A-3: Consultant referrals and limited workspace

- `/business-workspace` supports consent-confirmed new-prospect referrals, existing-investor needs for verification, own referral-status tracking, Sales Head review, Sales assignment, role-scoped lead lists, follow-up progress and append-only assigned-lead notes.
- Consultant submitted referrals return *redacted status* (no contact or full financial data). Sales Head/Admin review receives the stated introduction contact details, not investor financial information.
- A pending referral becomes a new Lead in a Firestore transaction with an incremental lead code and separate fields: `introducedByUid`, `salesOwnerUid`, and `relationshipAdvisorUid`. It cannot be marked Converted without normal business verification.
- Referral creation, acceptance and assigned notes use stable idempotency keys; a repeat after a network error will not create another record. Workstation retries reuse the same nonce until content changes or a save succeeds.
- A Sales-only Head may accept new-prospect referrals by assigning an active Sales Owner and an already authorised Relationship Advisor. The Head does not gain portfolio/investor access by choosing the Advisor.
- **Existing-investor referrals must be linked by an authorised existing Relationship Advisor or Admin.** Sales-only Heads cannot inspect/search the investor directory or link the investor themselves. Admin can open incoming referrals across teams and complete the existing-investor verification; no duplicate investor record is created.
- Consultant follow-up delegation is explicit and immutable from routine Advisor browser updates. Assigned consultants see only redacted leads and their own notes.
- There is no insurance issuance or investment transaction creation from this workspace.

## Stage 2A-4: Sales Head/Executive hierarchy and regression

- Sales Head has both personally owned leads/investors (if Advisor-enabled) and reporting-team business.
- Sales Executive has own lead scope only; team visibility and reassignment belong to the Head or Admin.
- Sales Owner, original Introducer and Relationship Advisor are independent. Sales Owner reassignment writes an audit event but does not change the investor's Advisor.
- Staff and lead endpoints enforce active reporting-manager scope; the UI provides a team-owner selector and an Admin all-team view.
- Consultancies record their own introductions and cannot see another consultant's assigned leads or comments.

## Offline test evidence

The following tests were run against this staging source:

| Test | Outcome |
|---|---|
| Stage 2A access-policy and API sandbox | 98 / 98 checks passed |
| Stage 2A referral and assignment sandbox transactions | 20 / 20 checks passed |
| Existing Stage 1 CRM safeguards | 37 / 37 checks passed |
| Complete available offline fixture suites | 34 / 34 passed (includes both Stage 2A fixtures) |
| Release source assertions | 578 / 578 passed on the clean candidate |
| JavaScript/JSX parse scan | 502 source files parsed without syntax errors |
| Financial/reporting code modification | 0 changes to protected core report/portfolio service files |

Mocks verify many failure and retry cases but **are not substitutes** for a real Next.js build, Firebase security-rules emulator or end-to-end UAT.

## First staging deployment prerequisites

1. Use an isolated Firebase staging project, isolated Microsoft test accounts, non-production investor data and separate API credentials. Do not point the staging app at production Firebase.
2. Take a verified backup of the current production application source and Firestore data; document a restore procedure. Do not deploy to production from this archive.
3. Install dependencies from the *existing* `package-lock.json` with `npm ci`, then run `npm run lint`, `npm run build`, `npm run qa`, `npm run qa:stage2a`, and `npm run qa:full-fixtures`.
4. Deploy updated Firestore indexes and rules to **staging only**, with Firebase emulator verification of denied/allowed paths first. Wait for any composite indexes to become READY.
5. Run the test roles: Super Admin, Admin, Advisor-only, Advisor + Sales Head, Sales-only Head, Sales-only Executive, Business Consultant and investor portal user.
6. Create/publish a restricted profile, invite test users, verify Microsoft account linkage, activate/deactivate accounts, attempt access to forbidden endpoints and inspect Firestore audit records.
7. Execute lead creation/reassignment, consultant referral acceptance/rejection, team isolation, consultant notes, retry after transient failure, and existing-investor Admin linkage scenarios.
8. Re-run existing Lead → Assessment → Investor onboarding, Meetings/MOM, Birthdays, SIP reminders, insurance services, Daily Portfolio Upload and both published and new Monthly Wealth Review scenarios. Verify published PDFs and historical values are unchanged.
9. Get formal user acceptance and security signoff before production migration. Review the separate unresolved October-after-reset recovery issue; this release does not restore deleted historical records.

## Business acceptance scenarios (execute live in staging)

| ID | Action | Expected |
|---|---|---|
| A01 | Create Consultant under active Head | New Microsoft invitation, no investor access |
| A02 | Consultant signs in with wrong provider | Denied |
| A03 | Consultant opens `/portfolio`, `/investors`, `/reports`, `/users` directly | Denied |
| A04 | Consultant guesses investor/lead IDs in broad old APIs | Denied |
| A05 | Consultant submits referral without contact consent | Rejected, zero writes |
| A06 | Consultant submits valid new prospect | Own redacted receipt, Head notified in queue |
| A07 | Consultant retries identical request after network failure | Same referral ID, no duplicate |
| A08 | Sales Head accepts new referral for Exec with authorised Advisor | One lead created, correct ownership |
| A09 | Sales Head rejects another referral | Audited status, no lead |
| A10 | Sales-only Head tries linking existing investor | Denied with clear Admin-verification instruction |
| A11 | Admin verifies existing investor then accepts referral | Lead linked to same Investor ID |
| A12 | Sales Executive views another Head's lead | Denied |
| A13 | Sales Head views directly reporting Exec's lead | Allowed |
| A14 | Sales Head tries assigning outsider as owner | Denied |
| A15 | Head reassigns a lead within team | Sales Owner updates; Advisor unchanged |
| A16 | Consultant views undelegated lead or another Consultant's note | Denied |
| A17 | Consultant adds note to expressly delegated lead | Audited, limited to author |
| A18 | Retry the same note after network error | Exactly one note |
| A19 | Head tries bypassing verified business conversion | Denied |
| A20 | New prospect onboarding from original pipeline | Unchanged |
| A21 | Advisor personal investor portfolio and reports | Unchanged |
| A22 | Staff Microsoft invitation claim | Signed-in UID matches approved invitation role/profile |
| A23 | Super Admin creates role draft, publishes then deactivates | Versioned, reason audited, access revoked |
| A24 | Admin / Sales-only tries role publication | Denied |
| A25 | Restrict access profile with fewer grants | Actions removed immediately on new server request |
| A26 | Assign incompatible or inactive role profile | Rejected |
| A27 | Deactivate restricted employee | Existing tokens rejected by active-profile server checks |
| A28 | Deactivate reporting Head, attempt Consultant referral | New submission blocked until new active Head assigned |
| A29 | Existing user and investor UI regression | Navigation, permissions, communications intact |
| A30 | Firestore security emulator deny attempts | Zero legacy direct financial reads by restricted roles |
| A31 | October 2026 Wealth Review historical report | Existing data and pre-reset reports unchanged |
| A32 | Daily manual import and snapshot refresh | No side effects from CRM changes |
| A33 | SIP, insurance, birthday, MOM and reminders | Existing service flows still work |
| A34 | Run monthly Close financial fixtures | Reconciliation invariants unchanged |

## Known blockers / future work

- Firebase emulator security tests, full Next.js build, and the 34 staging scenarios above remain **not executed** in this environment.
- October 2026 historical-report recovery after a prior destructive reset remains a **separate unresolved** data-recovery task. Do not claim this CRM release solves it.
- GrowVest Ops Tool's existing Sales hierarchy requires live cross-system identity reconciliation. Until then, this release uses local Report Tool staff records (`users/{uid}`) as its current authority and must **not** blindly mirror/duplicate Ops identities.
- Complete granular configurable-permission enforcement across every older API is not implemented here. Restricted roles are hard-denied from broad staff endpoints, while legacy staff use existing controls and CRM module server checks.
- Consultant meeting scheduling is limited to lead coordination/notes; direct meeting creation and MOM integration belong to Stage 2C.
- SIP top-ups, insurance upgrades, PMS/AIF fulfilment, revenue recognition and cross-sell financial reporting belong to Stage 2B/2D. No investment/insurance service execution is built in this release.
- Invitation emails are not automatically sent by the new restricted invite endpoint; the approved Microsoft email must sign in using the existing invitation-claim process.
- No live credentials or Firebase project-specific secrets are included.

## Rollback / preservation

- Preserve a tested source+database backup before deployment.
- To stop new feature use, do not invite restricted staff, or deactivate their restricted identities and role profiles via Super Admin. Do not delete/overwrite verified investor records or monthly closing snapshots.
- To roll back the UI/API release, restore the previously approved staging application source and compatible Firestore rules; **never** roll back production rules without confirming the effects on new staff/lead records.
- Do not manually rewrite investor financial data, source dates, report snapshot IDs, financial statements or previously published report PDFs as part of CRM rollback.

**Decision:** Stage 2A is code-complete for staging evaluation, but production release is blocked pending live security, data-integrity and cross-module acceptance tests.
