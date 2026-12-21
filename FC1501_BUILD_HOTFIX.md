# GrowVest FC 1.5.0.1 — Firebase Storage build initialization hotfix

## Reported failure
Vercel Next.js build compiled successfully but failed at page data collection for /_not-found with firebase-admin storage/invalid-argument: Bucket name not specified or invalid.

## Root cause and resolution
The root layout imports server branding settings, which load firebaseAdmin.js. The previous shared Admin module called adminStorage.bucket() at import time even for workflows that never accessed Storage. When the configured bucket name was absent/invalid, Next.js failed before serving any request.

FC1501 resolves the configured bucket only when an authorized PDF, investor document, proposal or original statement file operation needs Storage. The existing explicit server bucket has precedence over the public Firebase bucket fallback when initializing the Admin app; the existing app's explicit bucket is preserved if already initialized. Whitespace is removed. Missing/invalid runtime bucket settings produce a controlled HTTP 503 error in the Financial Core API, not an import-time crash. No bucket is guessed or created, and no security rule, authentication requirement, financial calculation, archive integrity validation, database record or report lifecycle is changed.

## Apply
1. Back up the repo, extract the cumulative ZIP over the project root containing package.json and commit/push (there are no new dependencies).
2. Verify Vercel's environment variables in the deployment environment (Production and/or Preview as applicable). In the existing Firebase project's Storage console identify the actual existing bucket name, for example a Firebase-provided name ending in .firebasestorage.app or .appspot.com. Use its exact bare name, not the example, gs:// URI, URL, path, or project ID.
3. Set FIREBASE_ADMIN_STORAGE_BUCKET to that name (server-side). Verify NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET matches the actual storage configuration for the existing web app. Keep other Firebase credentials and env settings unchanged. Do not create a new bucket or reset portfolio data.
4. Redeploy and confirm compilation, page collection and the full deployment complete. Check login, existing dashboard, original statement upload/download, and monthly draft/approved PDF flows. Missing Storage configuration still prevents file operations; a successful build alone is not evidence that real Storage requests work.

## Validation and known limits
- 345/345 existing Financial Core automated tests passed.
- 8/8 new VM-based storage initialization fixture tests passed, including actual firebaseAdmin.js+settingsServer.js import, admin/public priority, blank/malformed config, pre-existing app, SDK errors and lazy file access.
- Actual Manual/Fundbazaar upload API and service fixtures (mock storage/Firestore) passed including archive, duplicate and financial warning safeguards.
- FC150 monthly API/service and existing CRM proposal fixture passed (22/22 proposal checks).
- An old, pre-Financial Core report delivery cron recovery fixture still expects 200 from the deliberately retired legacy /api/cron/report-deliveries route. The unchanged route returns 410, so that legacy fixture fails. No old delivery system was re-enabled.
- Syntax checked all three production changes. Full local Next.js build cannot be verified because npm ci --offline lacks the scheduler package. Real Vercel build and Firebase credentials/permissions remain to be verified by redeploying. No actual Firebase operations or deployments were performed here.
