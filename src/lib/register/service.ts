import type { Prisma } from "@/generated/prisma/client";
import { ActionError } from "@/lib/actions";
import { logActivity } from "@/lib/activity-log";
import { addDays, nightsBetween, toDateOnlyString } from "@/lib/booking/dates";
import { decodeIdNumber, encodeIdNumber } from "./id-storage";
import { parseExtras, type EntryValues } from "./schema";

type Tx = Prisma.TransactionClient;

/**
 * Guest register data access. Everything here keeps register values out of the activity log: log details carry
 * ids, counts and booking references only.
 */

export const REGISTER_MISSING =
  "Complete the guest register for this stay before checking in. An Admin can skip it with a reason in an emergency.";

/** The check-in rule: a COMPLETED or SKIPPED entry must exist for the stay. Called inside the check-in transaction. */
export async function assertRegisteredForCheckIn(tx: Tx, reservationId: string): Promise<void> {
  const entry = await tx.guestRegistration.findUnique({ where: { reservationId }, select: { status: true } });
  if (!entry) throw new ActionError(REGISTER_MISSING);
}

/** Pure form of the rule, for screens that already know the entry's status. */
export const needsRegister = (status: "COMPLETED" | "SKIPPED" | null | undefined): boolean => !status;

export type SaveInput = {
  reservationId: string;
  actorId: string;
  main: EntryValues;
  extras: NonNullable<ReturnType<typeof parseExtras> extends infer R ? (R extends { ok: true; data: infer D } ? D : never) : never>;
};

async function reservationFor(tx: Tx, reservationId: string) {
  const r = await tx.reservation.findUnique({
    where: { id: reservationId },
    select: { id: true, reference: true, guestId: true, bookings: { select: { id: true, status: true } } },
  });
  if (!r) throw new ActionError("That booking no longer exists.");
  return r;
}

/** Creates or updates the main guest's entry (COMPLETED) and replaces the extra guests with the submitted list. */
export async function saveRegistration(tx: Tx, input: SaveInput): Promise<{ id: string; updated: boolean }> {
  const reservation = await reservationFor(tx, input.reservationId);
  const roomIds = new Set(reservation.bookings.map((b) => b.id));
  if (input.extras.some((e) => !roomIds.has(e.bookingId))) throw new ActionError("An extra guest was added to a room that isn't part of this stay.");

  const existing = await tx.guestRegistration.findUnique({ where: { reservationId: reservation.id }, select: { id: true, idNumber: true } });
  const idNumber = input.main.idNumber ? encodeIdNumber(input.main.idNumber) : (existing?.idNumber ?? null);
  if (!idNumber) throw new ActionError("ID number is required.", { idNumber: "ID number is required." });

  const data = {
    status: "COMPLETED" as const,
    nationality: input.main.nationality,
    idType: input.main.idType,
    idNumber,
    details: input.main.details,
    skipReason: null,
    skippedById: null,
    completedById: input.actorId,
  };
  const entry = existing
    ? await tx.guestRegistration.update({ where: { id: existing.id }, data, select: { id: true } })
    : await tx.guestRegistration.create({ data: { ...data, reservationId: reservation.id, guestId: reservation.guestId }, select: { id: true } });

  // Extras: keep the ones submitted (an unchanged ID number is kept when left blank), drop the rest.
  const stored = await tx.registerExtraGuest.findMany({ where: { registrationId: entry.id }, select: { id: true, idNumber: true } });
  const keepIds = new Set(input.extras.map((e) => e.id).filter((id): id is string => !!id && stored.some((s) => s.id === id)));
  await tx.registerExtraGuest.deleteMany({ where: { registrationId: entry.id, id: { notIn: [...keepIds] } } });
  for (const extra of input.extras) {
    const row = {
      bookingId: extra.bookingId,
      name: extra.name,
      nationality: extra.values.nationality,
      idType: extra.values.idType,
      details: extra.values.details,
    };
    if (extra.id && keepIds.has(extra.id)) {
      const kept = stored.find((s) => s.id === extra.id)?.idNumber ?? null;
      await tx.registerExtraGuest.update({ where: { id: extra.id }, data: { ...row, idNumber: extra.values.idNumber ? encodeIdNumber(extra.values.idNumber) : kept } });
    } else {
      await tx.registerExtraGuest.create({
        data: { ...row, registrationId: entry.id, idNumber: extra.values.idNumber ? encodeIdNumber(extra.values.idNumber) : null },
      });
    }
  }

  await logActivity(tx, {
    userId: input.actorId,
    action: existing ? "register.updated" : "register.completed",
    entityType: "Reservation",
    entityId: reservation.id,
    details: { reference: reservation.reference, extraGuests: input.extras.length },
  });
  return { id: entry.id, updated: !!existing };
}

/** Admin and above, in an emergency: records that the register was skipped, and why. Never replaces a completed entry. */
export async function skipRegistration(tx: Tx, input: { reservationId: string; actorId: string; reason: string }): Promise<void> {
  const reason = input.reason.trim();
  if (reason.length < 3) throw new ActionError("Give a reason for skipping the register.", { reason: "Give a reason." });
  const reservation = await reservationFor(tx, input.reservationId);
  const existing = await tx.guestRegistration.findUnique({ where: { reservationId: reservation.id }, select: { id: true, status: true } });
  if (existing?.status === "COMPLETED") throw new ActionError("The register is already completed for this stay.");
  const data = { status: "SKIPPED" as const, skipReason: reason, skippedById: input.actorId };
  if (existing) await tx.guestRegistration.update({ where: { id: existing.id }, data });
  else await tx.guestRegistration.create({ data: { ...data, reservationId: reservation.id, guestId: reservation.guestId } });
  await logActivity(tx, {
    userId: input.actorId,
    action: "register.skipped",
    entityType: "Reservation",
    entityId: reservation.id,
    details: { reference: reservation.reference, reason },
  });
}

/** The plain ID number for one entry, for a person who clicked "Reveal". The log records which entry, never the value. */
export async function revealIdNumber(tx: Tx, input: { kind: "main" | "extra"; id: string; actorId: string }): Promise<string> {
  const row =
    input.kind === "main"
      ? await tx.guestRegistration.findUnique({ where: { id: input.id }, select: { idNumber: true, reservationId: true } })
      : await tx.registerExtraGuest.findUnique({ where: { id: input.id }, select: { idNumber: true } });
  if (!row?.idNumber) throw new ActionError("There is no ID number saved here.");
  await logActivity(tx, {
    userId: input.actorId,
    action: "register.idRevealed",
    entityType: "GuestRegistration",
    entityId: input.id,
    details: { entry: input.kind },
  });
  return decodeIdNumber(row.idNumber);
}

// ─── Retention ───────────────────────────────────────────────────────────────

/** Stays that ended before this date may be purged: `months` calendar months before today. */
export function purgeCutoff(today: Date, months: number): Date {
  const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - months, today.getUTCDate()));
  // Month-end rollover (31 Mar − 1 month) lands in the next month: step back to the last day instead.
  const expectedMonth = (((today.getUTCMonth() - months) % 12) + 12) % 12;
  return d.getUTCMonth() === expectedMonth ? d : new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 0));
}

export async function countPurgeable(tx: Tx, cutoff: Date): Promise<{ registrations: number; extraGuests: number }> {
  const where = { reservation: { checkOut: { lt: cutoff } } };
  const [registrations, extraGuests] = await Promise.all([
    tx.guestRegistration.count({ where }),
    tx.registerExtraGuest.count({ where: { registration: where } }),
  ]);
  return { registrations, extraGuests };
}

/** Deletes register entries (and their extra guests) for stays that ended before the cutoff. The log keeps counts only. */
export async function purgeRegister(tx: Tx, input: { cutoff: Date; months: number; actorId: string }) {
  const counts = await countPurgeable(tx, input.cutoff);
  await tx.registerExtraGuest.deleteMany({ where: { registration: { reservation: { checkOut: { lt: input.cutoff } } } } });
  await tx.guestRegistration.deleteMany({ where: { reservation: { checkOut: { lt: input.cutoff } } } });
  await logActivity(tx, {
    userId: input.actorId,
    action: "register.purged",
    entityType: "GuestRegistration",
    details: { before: toDateOnlyString(input.cutoff), months: input.months, registrations: counts.registrations, extraGuests: counts.extraGuests },
  });
  return counts;
}

// ─── Report ──────────────────────────────────────────────────────────────────

export type ReportRow = {
  reference: string;
  guestName: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  rooms: string;
  status: "COMPLETED" | "SKIPPED";
  skipReason: string | null;
  nationality: string | null;
  idType: string | null;
  idNumber: string | null;
  details: Record<string, string>;
  extras: { room: string; name: string; nationality: string | null; idType: string | null; idNumber: string | null }[];
};

/** Register rows for stays arriving in [from, to] (inclusive). ID numbers are returned in full: the caller masks them. */
export async function loadReportRows(tx: Pick<Tx, "guestRegistration">, from: Date, to: Date): Promise<ReportRow[]> {
  const rows = await tx.guestRegistration.findMany({
    where: { reservation: { checkIn: { gte: from, lte: to } } },
    orderBy: [{ reservation: { checkIn: "asc" } }, { createdAt: "asc" }],
    include: {
      reservation: { select: { reference: true, guestName: true, checkIn: true, checkOut: true, bookings: { select: { id: true, room: { select: { name: true } }, roomType: { select: { name: true } } } } } },
      extras: { select: { bookingId: true, name: true, nationality: true, idType: true, idNumber: true } },
    },
  });
  return rows.map((r) => {
    const roomOf = (bookingId: string) => {
      const b = r.reservation.bookings.find((x) => x.id === bookingId);
      return b ? (b.room?.name ?? b.roomType.name) : "";
    };
    return {
      reference: r.reservation.reference,
      guestName: r.reservation.guestName,
      checkIn: toDateOnlyString(r.reservation.checkIn),
      checkOut: toDateOnlyString(r.reservation.checkOut),
      nights: nightsBetween(r.reservation.checkIn, r.reservation.checkOut),
      rooms: r.reservation.bookings.map((b) => b.room?.name ?? b.roomType.name).join(", "),
      status: r.status,
      skipReason: r.skipReason,
      nationality: r.nationality,
      idType: r.idType,
      idNumber: r.idNumber ? decodeIdNumber(r.idNumber) : null,
      details: (r.details ?? {}) as Record<string, string>,
      extras: r.extras.map((e) => ({ room: roomOf(e.bookingId), name: e.name, nationality: e.nationality, idType: e.idType, idNumber: e.idNumber ? decodeIdNumber(e.idNumber) : null })),
    };
  });
}

/** The inclusive end date for a range of `days` days starting at `from`. */
export const rangeEnd = (from: Date, days: number) => addDays(from, days - 1);
