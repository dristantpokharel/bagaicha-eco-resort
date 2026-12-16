import { SITE } from "@/config/site";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/activity-log";
import { deriveReservationStatus } from "@/lib/booking/reservation-status";
import { ENQUIRY_TYPE_LABELS } from "@/lib/booking/labels";
import { formatEnquiryAlert, formatReservationAlert, TEST_MESSAGE, type AlertEvent } from "./format";
import { sendTelegram, telegramConfigured, type TelegramResult } from "./telegram";

export type { AlertEvent } from "./format";

const adminUrl = (path: string) => new URL(path, SITE.url).toString();

/** Builds the message from the database, or null when it no longer applies. */
async function buildMessage(event: AlertEvent, id: string): Promise<{ text: string; entityType: string } | null> {
  if (event === "enquiry") {
    const e = await db.enquiry.findUnique({ where: { id }, select: { name: true, type: true } });
    if (!e) return null;
    return { entityType: "Enquiry", text: formatEnquiryAlert({ guestName: e.name, typeLabel: ENQUIRY_TYPE_LABELS[e.type], url: adminUrl("/admin/enquiries") }) };
  }
  const r = await db.reservation.findUnique({
    where: { id },
    select: { reference: true, guestName: true, checkIn: true, checkOut: true, bookings: { select: { status: true, totalPriceNpr: true } } },
  });
  if (!r) return null;
  // A cancellation alert is for a reservation with nothing left; a partial cancel is not one.
  if (event === "cancellation" && deriveReservationStatus(r.bookings) !== "CANCELLED") return null;
  return {
    entityType: "Reservation",
    text: formatReservationAlert(event, {
      reference: r.reference,
      guestName: r.guestName,
      checkIn: r.checkIn,
      checkOut: r.checkOut,
      rooms: r.bookings.length,
      totalPriceNpr: r.bookings.reduce((sum, b) => sum + b.totalPriceNpr, 0),
      url: adminUrl(`/admin/bookings/${id}`),
    }),
  };
}

/** Failures go to the activity log: which event, and the reason. No token, no message text. */
async function logFailure(event: string, entityType: string, entityId: string | undefined, result: Extract<TelegramResult, { ok: false }>) {
  await db
    .$transaction((tx) =>
      logActivity(tx, {
        userId: null,
        action: "telegram.failed",
        entityType,
        entityId,
        details: { event, reason: result.reason, ...(result.status ? { status: result.status } : {}), ...(result.description ? { description: result.description } : {}) },
      }),
    )
    .catch(() => undefined);
}

/**
 * Sends the Telegram alert for one event. Call it after the transaction has committed. It never throws, and it
 * does nothing at all (no query, no request) when the Telegram variables are missing.
 */
export async function notifyTelegram(event: AlertEvent, entityId: string): Promise<"sent" | "failed" | "skipped"> {
  try {
    if (!telegramConfigured()) return "skipped";
    const built = await buildMessage(event, entityId);
    if (!built) return "skipped";
    const result = await sendTelegram(built.text);
    if (!result) return "skipped";
    if (result.ok) return "sent";
    await logFailure(event, built.entityType, entityId, result);
    return "failed";
  } catch {
    return "failed";
  }
}

/** The admin's test button: sends a test message and returns Telegram's answer so the problem is visible. */
export async function sendTestMessage(): Promise<TelegramResult | null> {
  const result = await sendTelegram(TEST_MESSAGE);
  if (result && !result.ok) await logFailure("test", "Telegram", undefined, result);
  return result;
}
