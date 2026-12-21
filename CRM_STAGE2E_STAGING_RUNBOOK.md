# GrowVest Report Tool — CRM Stage 2E Staging Release

**Date:** 27 November 2026  
**Exact baseline:** `GrowVest_ReportTool_CRM_Stage2B_to_2D_Full_Staging_Source.zip`  
**Release state:** STAGING CANDIDATE ONLY. Not deployed; NOT production-certified.  
**Boundary:** CRM UX, access-profile UI, proposal/document coordination, business analytics. **No portfolio, NAV, daily-import, month-end, Monthly Wealth Review or PDF calculation source changes.**

## 1. Implemented in this branch

### 2E-1 · Business-reporting correction
- Existing CRM `CONVERTED` leads, true new investor acquisitions (`convertedInvestorId`) and **source-verified product business** (`fulfilmentStatus=verified` plus reference and date) are now separate reporting counters.
- The legacy `verifiedConversions` response property is preserved for backwards compatibility but is **not displayed as proof of financially verified business**. New properties: `crmConversions`, `verifiedBusinessConversions`, and `unverifiedConvertedLeads`.
- `open` and `pendingFollowUps` exclude `CONVERTED` leads even if their evidence is missing. The original approved financial calculations remain unchanged.
- Dashboard notes existing reporting caps, distinguishes different premium frequencies, and does not display restricted financial values to Sales-only staff.

### 2E-2 · Simpler internal employee/role UX
- Existing `Users, Roles & Permissions` now gives a short Role Manager guided layout: add employee, choose/assign existing role and preview effective access, optionally create a custom restricted profile.
- Human-readable permission labels replace technical access strings. Advanced permissions are collapsible.
- **Business Consultant is an internal GrowVest employee**, not an external partner or a public referral login; their Business Workspace headings and actions reflect internal collaboration.
- New `proposals.create/read/transition` actions are subject to existing CRM backend access ceilings, lead scope and disabled-account rules. **Already-active custom profiles do not silently inherit new proposal permissions; a Super Admin must explicitly approve them.**
- Role Manager does **not** change Microsoft 365 authentication or grant access to investor KYC, account details, holdings, AUM, historical reports or company revenue.

### 2E-3 · Proposal management MVP
- Private, versioned PDF uploads (up to 8 MB) for an authorised lead, with title, product classification and internal note.
- Version reservation via Firestore transaction, collision-resistant idempotency key and file SHA-256 comparison; interrupted files are not shown as available.
- Admin SDK only Firestore and Storage access; browser direct reads/writes denied by rules; authorised PDF downloaded as attachment via authenticated endpoint.
- Workflow: Draft → In Review → Approved → Manual Share Recorded → Investor Acceptance/other final status. Rejections, expiry and superseded versions are audit logged; rejection reason is required.
- Only Admin can approve. For Insurance, PMS/AIF and upgrades, a **different Admin** must approve the creator's proposal.
- Only assigned Sales/Advisors can access their lead. Consultants may access only their own proposals and only while explicitly delegated on that lead. After reassignment, current lead scope is re-evaluated.
- Recording sharing/acceptance **does not send email/WhatsApp**, does not verify client consent automatically, and **does not mark leads Won, create a new investor, create a policy or post financial transactions**. The status screen records reference and staff consent attestation for manual communication.
- In-app entry points are `Business Workspace → select lead → Proposals & Documents`; authorised Advisor and Admin also see it within `Lead Detail`.
- New backend resources: `crmProposals`, `crmProposalSequences`, private `crm-proposals/` files. Safe API endpoints:
  - `GET/POST /api/crm/workspace/leads/{leadId}/proposals`
  - `GET /api/crm/workspace/proposals/{proposalId}/file`
  - `POST /api/crm/workspace/proposals/{proposalId}/status`
  - `GET /api/crm/workspace/proposals/overview?scope=mine|company` (company is Admin only)

### 2E-4 · Business Overview and My Day
- `/sales` redesigned as **Business Overview** for authorised Sales and business-management users, with KPI cards, visual product pipeline, business nature, source-verified values (Admin only), auditable proposal status counts, compact lead list, stage/type search and due follow-up attention.
- `/business-workspace` remains the action centre for lead follow-ups, requests, notes and proposal work. Legacy large cards are condensed; new-introduction form collapses until needed.
- Sales-only `/sales` access is now allowed through the existing `businessWorkspace` permission; Business Consultants remain within their restricted My Business workspace and cannot enter the wider `/sales` analytics screen.
- **Reporting scope is explicit:** company-wide proposal counts are Admin only and capped at 2,000 versions; other staff see only their own upload counts capped at 500. The lead list is a limited page, and its filters do not change the full analytics totals.

### 2E-5 · Offline regression
- New Stage 2E proposal/permission/metric assertions plus mocked server lifecycle tests.
- Existing Stage 1, 2A, 2B-2D, stabilisation and Monthly Wealth Review fixture suites run unchanged.
- JavaScript/JSX is parser-validated; no full Next.js build was possible here because node_modules were absent and npm offline cache was incomplete.

## 2. Required LIVE UAT acceptance scenarios (all NOT YET EXECUTED)

**Reporting**
1. Admin sees original 80 leads/62 Converted CRM records and 0 financial conversions if no source evidence; labels must not imply 62 verified purchases.
2. One verified insurance or investment conversion increments source-verified count **once**; distinct new investor acquisition unaffected.
3. Sales-only sees total counts but no confidential financial amounts; cross-team details denied.
4. Company-wide and team owner performance deduplicate lead IDs. Reassigned leads and archived records handled correctly.
5. Report cap warnings appear when query limits are reached; no silently claimed complete totals.

**Roles and consultant**
6. Existing active custom Consultant role cannot use proposal APIs until Super Admin explicitly enables those grants.
7. Newly created consultant using approved built-in restricted role may upload only to an explicitly assigned lead.
8. Consultant cannot view another employee's proposal, investor list, portfolio, KYC, bank records, monthly reports or unassigned leads even by direct URL.
9. Sales-only user can view `/sales` and own Business Workspace, cannot reach portfolio, reports or investor-only routes.
10. Super Admin creates draft, reviews it, publishes it and assigns it; role changes appear in effective access preview and audit.
11. Role changes do not change the employee's reporting manager or Investor Relationship Advisor assignment.

**Proposal upload and approval**
12. Advisor uploads a valid 2 MB PDF against permitted lead; version 1 appears with status Draft.
13. Upload revision 2 and download both versions. Original remains intact.
14. Fake PDF signature, non-PDF file, >8 MB file and missing title are rejected.
15. Retry same upload with same nonce does not create a duplicate; changed content with same nonce returns conflict.
16. Cross-team Sales cannot upload, list or download another team's proposal.
17. Consultant's delegated access is revoked: future list/file/status requests denied.
18. Consultant only sees their own uploaded proposals, even under the same lead.
19. Sales moves Draft → In Review; Sales cannot approve; authorised Admin can.
20. Creator Admin cannot approve their own Insurance/PMS/AIF/upgrade proposal.
21. Rejected proposals require meaningful reason and maintain status audit history.
22. Mark Approved as Shared without communication reference: rejected. Record manual share with consent check and approved communication reference: accepted and audited.
23. Mark investor acceptance with reference; lead remains unconverted until separately verified business fulfilment completes.
24. Attempt direct browser Firestore or Storage access to proposal path: denied.
25. Upload outage after version reservation: fail clearly, incomplete proposal hidden and no published partial file.
26. Download after reassignment uses **current** lead permission, not old UID; revoked users denied.
27. Malware scanning and document retention/expiry policy validated with the organisation's security/compliance processes before production.

**User workflow and regression**
28. My Day lists overdue follow-ups from the visible page; owners with no records see an explicit empty state.
29. Lead type and stage filtering does not mutate the original leads or company totals.
30. Dashboard proposal status counts are marked as Company (Admin) versus My Uploads (staff), with truncation warnings.
31. New prospect creation → assessment → original first-time investor onboarding works.
32. Existing investor lead creation → Sales owner reassignment leaves Relationship Advisor and Investor ID unchanged.
33. Lead-to-proposal → review → follow-up → verified business conversion does not create a portfolio transaction twice.
34. Daily Fundbazaar/manual investment upload, financial snapshots and NAV updates match control investor fixtures.
35. Monthly Wealth Review, PDFs and historical closings produce identical values to pre-2E baseline, including weekend/special-session handling.
36. Meeting, MOM, birthday/anniversary, SIP reminders and service requests unaffected.
37. Permissions, Microsoft 365 login, Firestore/Storage rules and App Check validated using Firebase emulator and real staging roles.
38. Full Next.js `npm ci && npm run lint && npm run build` succeeds in staging CI.
39. Report the original **October-after-reset historical evidence issue** as a separate unresolved blocker: do not claim this CRM branch recovers deleted data.

## 3. Suggested staging test walkthrough

- Use isolated staging Vercel URL, staging Firebase project, fictional staff and investor data. First test Super Admin, Advisor+Sales, Sales Head, Sales Executive, Business Consultant, other-team Sales and investor logins.
- For the Role Manager, go to `/users` → Role Manager. Approve a Business Consultant proposal-upload permission only where required; preview employee's effective access.
- For business workspace, go to `/business-workspace` → choose an existing investor lead → `Proposals & Documents` → upload a PDF and submit for review. Switch to another Admin to approve high-risk proposal. Use a manual communication-log reference if the proposal was actually shared; **this stage does not deliver external notifications**.
- For metrics, go to `/sales` as Admin and Sales Head. Compare `CRM closures`, `New investors acquired`, `Verified product business` and actual source records. Do not accept a count alone as proof of financial purchase.
- Run `npm run qa && npm run qa:stage2a && npm run qa:stage2bd && npm run qa:stage2e && npm run qa:full-fixtures` followed by a full build in staging CI.

## 4. Explicit limitations and release blockers

- **No live deployment** or real database access was available in this environment; actual functionality in staging is NOT certified.
- No Firebase emulator, real Microsoft session, external Ops Tool V2 WhatsApp/email, malware scan or complete Next.js build executed here.
- The proposal upload uses server-side multipart PDF up to 8 MB. Verify the hosting provider's request-body limits, performance, file scanning and retention policy before release.
- Product suitability checks, product-specific regulatory approval, investor electronic acceptance, document signature workflow, delivery tracking and official messaging integration require separate approval.
- This release **does not solve the historical October 2026 report recovery after portfolio reset**.
- `crmProposals` Firestore documents and Storage files are additive; on rollback, redeploy the previous source and retain audit evidence. Do NOT delete private proposal files or prior investment records as a shortcut.

## 5. Release decision

**Staging candidate only.** Release to production only after all required tests pass, security/compliance review is complete and finance control totals reconcile. Existing portfolio/NAV/monthly report calculation files are protected and left unchanged.
