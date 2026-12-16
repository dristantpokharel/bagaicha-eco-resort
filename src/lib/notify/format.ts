import { describeRange } from "@/lib/booking/dates";
import { formatNpr } from "@/lib/money";

/**
 * What goes in a Telegram alert. Deliberately small: there is no field for a phone, email, ID, address,
 * special request or note, so none can leak into a message.
 */
export type AlertEvent = "request" | "enquiry" | "cancellation";

export type ReservationAlert = {
  reference: string;
  guestName: string;
  checkIn: Date;
  checkOut: Date;
  rooms: number;
  totalPriceNpr: number;
  url: string;
};

export type EnquiryAlert = { guestName: string; typeLabel: string; url: string };

const TITLES = { request: "New booking request", cancellation: "Booking cancelled", enquiry: "New enquiry" } as const satisfies Record<AlertEvent, string>;

/** The first word of the name, on one line, at most 30 characters. */
export function firstName(name: string): string {
  const word = name.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ").trim().split(/\s+/)[0] ?? "";
  return word.slice(0, 30) || "Guest";
}

export function formatReservationAlert(event: "request" | "cancellation", d: ReservationAlert): string {
  const rooms = `${d.rooms} room${d.rooms === 1 ? "" : "s"}`;
  const body = [firstName(d.guestName), describeRange(d.checkIn, d.checkOut), rooms, formatNpr(d.totalPriceNpr)].join(" · ");
  return `${TITLES[event]} ${d.reference}\n${body}\n${d.url}`;
}

export function formatEnquiryAlert(d: EnquiryAlert): string {
  return `${TITLES.enquiry} (${d.typeLabel})\nFrom ${firstName(d.guestName)}\n${d.url}`;
}

export const TEST_MESSAGE = "Test message from the Bagaicha admin. If you can read this, alerts are working.";
