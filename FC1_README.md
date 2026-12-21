# FC1 - Single database cleanup (development only)

Uses the existing default Firestore database and new fc_ collections. No migration, fallback or live writes. The second database is unused. New collection access is server-only; authenticated and authorised APIs still need to be built. Do not deploy this snapshot or upload real data.

The earlier retired route stubs remain intentionally fail-closed. Shared legacy services, old rules/indexes and tests remain where referenced by retained features. The old snapshot notification trigger was removed from source; the deployed trigger is unchanged and needs controlled retirement at cutover. Generic push remains. No cloud changes were made. Do not deploy functions or rules from this staging snapshot.

Next: replace shared financial dependencies in the retained dashboard, CRM, investor actions, goal and reporting features; remove legacy services/rules/indexes and replace old financial tests. Run a full build and regression suite, then test with Firebase before deploying. Existing PDF design remains.

See FC1_SINGLE_DATABASE_MANIFEST.json for this pass. Original ZIP and previous cleanup package remain untouched. Configure secrets locally, never commit them.

## Dependency cleanup pass
Removed disconnected old financial source modules and old financial-only test fixtures. The original supplied archives retain these files. Preserved PDF rendering and visual components. See FC1_DEPENDENCY_CLEANUP_MANIFEST.json for exact deletions and remaining literal legacy collection references. Static application import resolution was checked; this is not a production build or an exhaustive runtime dependency audit. Shared investor dashboards, CRM verification, actions, and client services still require replacement against FC collections. Rules, indexes, dependencies and mixed regression fixtures are not yet certified. The previous release check scripts have been retired because they target the prior architecture; do not interpret this as passing tests. Do not deploy.
