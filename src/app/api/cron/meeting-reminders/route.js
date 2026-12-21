import { createHash } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { secureSecretMatch } from "@/lib/server/secureCompare";
import { adminDb } from "@/lib/server/firebaseAdmin";
import { sendTransactionalEmail } from "@/lib/server/brevoMailer";
import { createMeetingIcs } from "@/lib/server/ics";
import { meetingEmailContent } from "@/lib/server/emailTemplates";
import { getAdvisorEmailProfile, getServerBranding, getServerCommunicationSettings } from "@/lib/server/settingsServer";

function authorised(request) {
  const configured = String(process.env.CRON_SECRET || "").trim();
  if (!configured) return false;

  const header = String(
    request.headers.get("x-cron-secret")
      || request.headers.get("authorization")?.replace(/^Bearer\s+/i, "")
      || ""
  ).trim();

  return secureSecretMatch(header, configured);
}

function primaryClientRecipient(meeting) {
  const email = String(meeting.investorEmail || meeting.leadEmail || "").trim();
  if (email) {
    return {
      name: meeting.investorName || meeting.leadName || "",
      email,
      type: meeting.investorId ? "investor" : "lead"
    };
  }

  const attendee = (meeting.attendees || []).find((item) => {
    const type = String(item?.type || "").toLowerCase();
    return item?.email && ["investor", "lead", "primary_client"].includes(type);
  });

  return attendee
    ? { name: attendee.name || "", email: attendee.email, type: meeting.investorId ? "investor" : "lead" }
    : null;
}

async function logCommunication(payload) {
  await adminDb.collection("communicationLogs").add({
    ...payload,
    createdAt: new Date(),
    updatedAt: new Date()
  });
}

async function sendReminderEmail(meeting, recipient, recipientType, reminderKey) {
  if (!recipient?.email) return { status: "skipped", reason: "Recipient email is missing" };

  const branding = await getServerBranding();
  const communicationSettings = await getServerCommunicationSettings();
  const advisor = await getAdvisorEmailProfile(meeting.advisorUid, { fullName: meeting.advisorName, email: meeting.advisorEmail, designation: meeting.advisorDesignation || "" });
  advisor.companyName = branding.companyName;
  advisor.defaultSenderName = communicationSettings.senderName;
  advisor.defaultSenderEmail = communicationSettings.senderEmail;
  advisor.replyToEmail = communicationSettings.replyToEmail;
  const content = meetingEmailContent(meeting, recipientType, "meeting_reminder", { branding, advisor });

  let result = null;
  let sendError = null;
  try {
    result = await sendTransactionalEmail({
      to: [{ name: recipient.name || "", address: recipient.email }],
      subject: content.subject,
      html: content.html,
      text: content.text,
      advisor,
      attachments: [{
        filename: `${meeting.meetingCode || "growvest-meeting"}.ics`,
        content: createMeetingIcs(meeting, "meeting_reminder"),
        contentType: "text/calendar; charset=utf-8; method=REQUEST"
      }]
    });
  } catch (error) {
    sendError = error;
  }
  const status = sendError ? "failed" : (result?.skipped ? "skipped" : "sent");
  // A communication-log failure must not misclassify a delivered message as
  // failed and trigger an unnecessary second email on the next cron attempt.
  try {
    await logCommunication({
      eventType: "meeting_reminder",
      reminderKey,
      channel: "email",
      provider: "brevo_smtp",
      recipientType,
      recipientName: recipient.name || "",
      recipientEmail: recipient.email,
      meetingId: meeting.id,
      investorId: meeting.investorId || null,
      leadId: meeting.leadId || null,
      advisorUid: meeting.advisorUid || null,
      status,
      providerMessageId: result?.messageId || null,
      failureReason: sendError?.message || result?.reason || null,
      sentByUid: "system",
      sentAt: status === "sent" ? new Date() : null
    });
  } catch (auditError) {
    console.error("Meeting reminder email audit log failed", { meetingId: meeting.id, reminderKey, recipientType, error: auditError });
  }
  return {
    status,
    email: recipient.email,
    messageId: result?.messageId || null,
    ...(sendError ? { error: sendError.message } : {}),
    ...(result?.reason ? { reason: result.reason } : {})
  };
}

function notificationId(meetingId, reminderKey, recipientUid) {
  return `meeting_reminder_${createHash("sha256").update([meetingId, reminderKey, recipientUid].join("|")).digest("hex").slice(0, 40)}`;
}

async function createReminderNotifications(meeting, reminderLabel, reminderKey) {
  const notifications = [];
  if (meeting.advisorUid) {
    notifications.push({
      recipientUid: meeting.advisorUid,
      recipientType: "advisor",
      title: `Meeting ${reminderLabel}`,
      message: `${meeting.title} with ${meeting.investorName || meeting.leadName || "the client"} starts at ${meeting.startTime}.`,
      eventType: "meeting_reminder",
      link: `/meetings/${meeting.id}`,
      investorId: meeting.investorId || null,
      leadId: meeting.leadId || null,
      meetingId: meeting.id,
      status: "unread",
      createdByUid: "system",
      createdAt: new Date(),
      readAt: null
    });
  }
  if (meeting.investorPortalUid && meeting.investorVisible) {
    notifications.push({
      recipientUid: meeting.investorPortalUid,
      recipientType: "investor",
      title: `GrowVest meeting ${reminderLabel}`,
      message: `Your ${meeting.title} starts at ${meeting.startTime}.`,
      eventType: "meeting_reminder",
      link: "/investor/meetings",
      investorId: meeting.investorId || null,
      meetingId: meeting.id,
      status: "unread",
      createdByUid: "system",
      createdAt: new Date(),
      readAt: null
    });
  }

  let created = 0;
  for (const data of notifications) {
    const reference = adminDb.collection("notifications")
      .doc(notificationId(meeting.id, reminderKey, data.recipientUid));
    try {
      // Firestore create() is atomic and refuses to overwrite a notification
      // that a user has already read during an earlier reminder attempt.
      await reference.create(data);
      created++;
    } catch (error) {
      if (error?.code === 6 || error?.code === "already-exists" || error?.code === "ALREADY_EXISTS") continue;
      throw error;
    }
  }
  return created;
}

async function claimReminder(reference, reminder, now, forcedReminder = "") {
  if (forcedReminder) return true;
  const claimKey = reminder.reminderKey;
  const claimField = `reminderClaims.${claimKey}`;
  const maxClaimAgeMs = 15 * 60 * 1000;

  return adminDb.runTransaction(async (transaction) => {
    const fresh = await transaction.get(reference);
    if (!fresh.exists) return false;
    const data = fresh.data() || {};
    if (data.reminders?.[reminder.field]) return false;
    const claimedAt = data.reminderClaims?.[claimKey]?.toDate?.() || (data.reminderClaims?.[claimKey] ? new Date(data.reminderClaims[claimKey]) : null);
    if (claimedAt && !Number.isNaN(claimedAt.getTime()) && now.getTime() - claimedAt.getTime() < maxClaimAgeMs) return false;
    transaction.update(reference, { [claimField]: now, lastReminderClaimAt: now, updatedAt: now });
    return true;
  });
}

function resolveReminder(meeting, minutes, forcedReminder) {
  if (forcedReminder === "24_hours") {
    return { reminderKey: "24_hours", reminderLabel: "tomorrow", field: "sent24HoursAt" };
  }
  if (forcedReminder === "1_hour") {
    return { reminderKey: "1_hour", reminderLabel: "starts in 1 hour", field: "sent1HourAt" };
  }

  if (
    meeting.communicationSettings?.reminder1Hour !== false
    && minutes > 0
    && minutes <= 75
    && !meeting.reminders?.sent1HourAt
  ) {
    return { reminderKey: "1_hour", reminderLabel: "starts in 1 hour", field: "sent1HourAt" };
  }

  if (
    meeting.communicationSettings?.reminder24Hours !== false
    && minutes > 75
    && minutes <= 1500
    && !meeting.reminders?.sent24HoursAt
  ) {
    return { reminderKey: "24_hours", reminderLabel: "tomorrow", field: "sent24HoursAt" };
  }

  return null;
}

async function processMeeting(snapshot, now, forcedReminder = "") {
  const meeting = { id: snapshot.id, ...snapshot.data() };
  if (meeting.remindersPausedByInvestorLifecycle === true) {
    return { meetingId: meeting.id, status: "skipped", reason: "Investor lifecycle has paused meeting reminders." };
  }
  if (!["scheduled", "rescheduled"].includes(meeting.status)) {
    return { meetingId: meeting.id, status: "skipped", reason: `Meeting status is ${meeting.status}.` };
  }

  const start = meeting.startAt?.toDate?.() || (meeting.startAt ? new Date(meeting.startAt) : null);
  if (!start || Number.isNaN(start.getTime())) {
    return { meetingId: meeting.id, status: "skipped", reason: "Meeting startAt is missing or invalid." };
  }

  const minutes = (start.getTime() - now.getTime()) / 60000;
  const reminder = resolveReminder(meeting, minutes, forcedReminder);
  if (!reminder) {
    return {
      meetingId: meeting.id,
      status: "not_due",
      minutesUntilMeeting: Math.round(minutes)
    };
  }

  const claimed = await claimReminder(snapshot.ref, reminder, now, forcedReminder);
  if (!claimed) {
    return { meetingId: meeting.id, status: "already_claimed", reminderKey: reminder.reminderKey, minutesUntilMeeting: Math.round(minutes) };
  }

  const results = [];
  const clientRecipient = primaryClientRecipient(meeting);
  const attempts = [
    meeting.communicationSettings?.sendInvestorEmail !== false && clientRecipient
      ? { key: "client", recipient: clientRecipient, type: clientRecipient.type } : null,
    meeting.communicationSettings?.sendAdvisorEmail !== false && meeting.advisorEmail
      ? { key: "advisor", recipient: { name: meeting.advisorName, email: meeting.advisorEmail }, type: "advisor" } : null
  ].filter(Boolean);

  for (const attempt of attempts) {
    const previous = meeting.reminderDeliveries?.[reminder.reminderKey]?.[attempt.key];
    const sameRecipient = String(previous?.email || "").trim().toLowerCase()
      === String(attempt.recipient.email || "").trim().toLowerCase();
    if (!forcedReminder && sameRecipient && previous?.status === "sent") {
      results.push({ status: "previously_sent", email: attempt.recipient.email, recipientType: attempt.type });
      continue;
    }
    const outcome = await sendReminderEmail(meeting, attempt.recipient, attempt.type, reminder.reminderKey);
    results.push({ ...outcome, recipientType: attempt.type });
    // Persist immediately after each attempt: a later recipient failure must
    // not cause the first recipient to be emailed again on the next run.
    await snapshot.ref.update({
      [`reminderDeliveries.${reminder.reminderKey}.${attempt.key}`]: {
        email: String(attempt.recipient.email || "").trim().toLowerCase(),
        status: outcome.status,
        messageId: outcome.messageId || null,
        error: outcome.error || outcome.reason || null,
        attemptedAt: new Date()
      },
      updatedAt: new Date()
    });
  }

  let notificationCount = 0;
  let notificationError = null;
  try {
    notificationCount = await createReminderNotifications(meeting, reminder.reminderLabel, reminder.reminderKey);
  } catch (error) {
    notificationError = error;
    console.error("Meeting reminder in-app notification failed", { meetingId: meeting.id, reminderKey: reminder.reminderKey, error });
  }
  const failed = results.filter((item) => item.status !== "sent" && item.status !== "previously_sent");
  const complete = failed.length === 0 && !notificationError;
  const update = {
    ...(complete ? { [`reminders.${reminder.field}`]: new Date() } : {}),
    ...(forcedReminder ? {} : { [`reminderClaims.${reminder.reminderKey}`]: FieldValue.delete() }),
    lastReminderAttemptAt: new Date(),
    lastReminderStatus: complete ? "sent" : "partial_or_failed",
    lastReminderError: [...failed.map((item) => item.error || item.reason || item.status), notificationError?.message].filter(Boolean).join(" | ") || null,
    updatedAt: new Date()
  };
  await snapshot.ref.update(update);

  return {
    meetingId: meeting.id,
    status: complete ? "sent" : "partial_or_failed",
    reminderKey: reminder.reminderKey,
    minutesUntilMeeting: Math.round(minutes),
    notificationCount,
    results
  };
}

export async function GET(request) {
  if (!authorised(request)) {
    return NextResponse.json({
      error: "Unauthorised. The x-cron-secret header must match CRON_SECRET."
    }, { status: 401 });
  }

  try {
    const url = new URL(request.url);
    const meetingId = url.searchParams.get("meetingId") || "";
    const forcedReminder = url.searchParams.get("force") || "";
    const validForce = ["", "24_hours", "1_hour"].includes(forcedReminder);

    if (!validForce) {
      return NextResponse.json({ error: "force must be 24_hours or 1_hour." }, { status: 400 });
    }

    const now = new Date();

    if (meetingId) {
      const item = await adminDb.collection("meetings").doc(meetingId).get();
      if (!item.exists) {
        return NextResponse.json({ error: "Meeting was not found." }, { status: 404 });
      }

      const result = await processMeeting(item, now, forcedReminder);
      return NextResponse.json({
        success: true,
        mode: forcedReminder ? "forced_test" : "single_meeting",
        now: now.toISOString(),
        processed: 1,
        results: [result]
      });
    }

    const max = new Date(now.getTime() + 26 * 60 * 60 * 1000);
    const snapshot = await adminDb.collection("meetings")
      .where("startAt", ">=", now)
      .where("startAt", "<=", max)
      .orderBy("startAt", "asc")
      .get();

    const results = [];
    for (const item of snapshot.docs) {
      try {
        results.push(await processMeeting(item, now));
      } catch (error) {
        results.push({ meetingId: item.id, status: "failed", error: error.message });
      }
    }

    return NextResponse.json({
      success: true,
      mode: "scheduled_scan",
      now: now.toISOString(),
      matchedMeetings: snapshot.size,
      processed: results.filter((item) => item.status === "sent" || item.status === "partial_or_failed").length,
      results
    });
  } catch (error) {
    console.error("Meeting reminder job failed", error);
    return NextResponse.json({ error: error.message || "Reminder job failed." }, { status: 500 });
  }
}
