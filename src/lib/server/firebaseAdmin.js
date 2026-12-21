import { applicationDefault, cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getAppCheck } from "firebase-admin/app-check";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { getMessaging } from "firebase-admin/messaging";

function configuredStorageBucket() {
  return process.env.FIREBASE_ADMIN_STORAGE_BUCKET?.trim()
    || process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim()
    || undefined;
}

function createAdminApp() {
  if (getApps().length) return getApps()[0];

  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n");
  const storageBucket = configuredStorageBucket();

  if (projectId && clientEmail && privateKey) {
    return initializeApp({
      credential: cert({ projectId, clientEmail, privateKey }),
      projectId,
      storageBucket
    });
  }

  return initializeApp({
    credential: applicationDefault(),
    projectId,
    storageBucket
  });
}

export const adminApp = createAdminApp();
export const adminAuth = getAuth(adminApp);
export const adminAppCheck = getAppCheck(adminApp);
export const adminDb = getFirestore(adminApp);
export const adminStorage = getStorage(adminApp);
export const adminMessaging = getMessaging(adminApp);
// Next.js imports this module while collecting page data (including /_not-found
// through the branding layout). Storage is not needed for those imports.
// Resolve the actual bucket only when an authenticated server workflow uses it.
export function getAdminBucket() {
  const name = String(adminApp.options?.storageBucket || configuredStorageBucket() || "").trim();
  if (!name || !/^[a-z0-9][a-z0-9._-]{1,220}[a-z0-9]$/.test(name)) {
    throw new AppRequestError("Firebase Storage is not configured. Ask the administrator to check the Storage bucket settings.", 503, "storage_bucket_unconfigured");
  }
  try {
    return adminStorage.bucket(name);
  } catch (error) {
    if (error?.code === "storage/invalid-argument") {
      throw new AppRequestError("Firebase Storage bucket configuration is invalid. Ask the administrator to check the Storage bucket settings.", 503, "storage_bucket_invalid");
    }
    throw error;
  }
}

// Existing protected PDF, document and original-statement callers use file().
// Do not create a bucket or perform Storage operations at module import time.
export const adminBucket = Object.freeze({
  file(...args) {
    return getAdminBucket().file(...args);
  }
});

export class AppRequestError extends Error {
  constructor(message, statusCode = 500, code = "app_request_error") {
    super(message);
    this.name = "AppRequestError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function appRequestErrorStatus(error, fallback = 500) {
  const status = Number(error?.statusCode || 0);
  return status >= 400 && status <= 599 ? status : fallback;
}

function getBearerToken(request) {
  const authorization = request.headers.get("authorization") || "";
  return authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
}

export async function verifyAppRequest(request) {
  const token = getBearerToken(request);
  if (!token) throw new AppRequestError("Authentication token is missing.", 401, "auth_token_missing");

  let decoded;
  try {
    // checkRevoked=true ensures disabled/revoked sessions cannot continue to use
    // privileged server routes with an otherwise valid cached ID token.
    decoded = await adminAuth.verifyIdToken(token, true);
  } catch {
    throw new AppRequestError("Your session is invalid or has expired. Sign in again.", 401, "auth_token_invalid");
  }

  if (String(process.env.FIREBASE_APP_CHECK_ENFORCE_SERVER || "").toLowerCase() === "true") {
    const appCheckToken = String(request.headers.get("x-firebase-appcheck") || "").trim();
    if (!appCheckToken) throw new AppRequestError("Application verification is required. Refresh the app and try again.", 401, "app_check_missing");
    try {
      await adminAppCheck.verifyToken(appCheckToken);
    } catch {
      throw new AppRequestError("Application verification failed. Refresh the app and try again.", 401, "app_check_invalid");
    }
  }

  const profileSnapshot = await adminDb.collection("users").doc(decoded.uid).get();
  if (!profileSnapshot.exists) throw new AppRequestError("Application user profile was not found.", 403, "profile_missing");
  const profile = profileSnapshot.data();
  if (profile.status !== "active") throw new AppRequestError("Your GrowVest account is inactive.", 403, "account_inactive");

  const actor = { ...profile, uid: decoded.uid, authEmail: decoded.email || "", authSignInProvider: decoded.firebase?.sign_in_provider || "" };
  if (actor.role === "investor" && actor.portalEnabled !== false) {
    const primaryInvestorId = String(actor.investorId || "").trim();
    const requestedInvestorId = String(request.headers.get("x-growvest-investor-id") || "").trim();
    actor.primaryInvestorId = primaryInvestorId;

    if (requestedInvestorId && requestedInvestorId !== primaryInvestorId) {
      const membershipId = `${decoded.uid}__${requestedInvestorId}`;
      const membershipSnapshot = await adminDb.collection("investorAccessMemberships").doc(membershipId).get();
      const membership = membershipSnapshot.exists ? membershipSnapshot.data() : null;
      if (!membership || membership.status !== "active" || membership.uid !== decoded.uid || membership.investorId !== requestedInvestorId) {
        throw new AppRequestError("You are not authorised to view this Investor profile.", 403, "investor_context_denied");
      }
      const linkedInvestor = await adminDb.collection("investors").doc(requestedInvestorId).get();
      const linked = linkedInvestor.exists ? linkedInvestor.data() : null;
      if (!linked || linked.isDeleted === true || linked.portalEnabled === false
        || linked.status === "inactive" || ["disabled", "deleted"].includes(linked.lifecycleStatus) || ![linked.portalUid, linked.investorPortalUid].includes(decoded.uid)) {
        throw new AppRequestError("This Investor Portal access has been disabled or reassigned.", 403, "investor_membership_revoked");
      }
      actor.investorId = requestedInvestorId;
      actor.activeInvestorId = requestedInvestorId;
      actor.investorRelationship = membership?.relationship || "family";
      actor.investorPermission = membership?.permission || "full";
    } else {
      if (!primaryInvestorId) throw new AppRequestError("Investor profile is not assigned.", 403, "investor_primary_missing");
      const primaryRef = await adminDb.collection("investors").doc(primaryInvestorId).get();
      const primary = primaryRef.exists ? primaryRef.data() : null;
      if (!primary || primary.isDeleted === true || primary.portalEnabled === false
        || primary.status === "inactive" || ["disabled", "deleted"].includes(primary.lifecycleStatus) || ![primary.portalUid, primary.investorPortalUid].includes(decoded.uid)) {
        throw new AppRequestError("This Investor Portal access is no longer active.", 403, "investor_primary_revoked");
      }
      actor.activeInvestorId = primaryInvestorId;
      actor.investorRelationship = "self";
      actor.investorPermission = "full";
    }
  }

  return actor;
}

export async function verifyStaffRequest(request) {
  const profile = await verifyAppRequest(request);
  if (!["super_admin", "admin", "advisor"].includes(profile.role)) {
    throw new AppRequestError("You are not authorised to perform this staff action.", 403, "staff_role_required");
  }
  return profile;
}

export function canStaffAccessRecord(actor, record = {}) {
  if (["super_admin", "admin"].includes(actor.role)) return true;
  // Creator identity must not become a permanent authorisation path after an
  // Investor/record is reassigned. Advisor access follows current ownership.
  return [record.advisorUid, record.assignedAdvisorUid].includes(actor.uid);
}

export function canInvestorAccessReport(actor, report = {}) {
  if (actor.role !== "investor" || actor.portalEnabled === false) return false;
  // A historical UID copied into a report is NOT current authorization.
  // verifyAppRequest validates the current Investor context and membership.
  return Boolean(
    report.investorVisible === true
    && report.status === "completed"
    && actor.activeInvestorId
    && String(report.investorId || "") === String(actor.activeInvestorId)
  );
}
