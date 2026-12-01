"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { ActionError, runAction, type ActionResult } from "@/lib/actions";
import { logActivity } from "@/lib/activity-log";
import { todayInResort } from "@/lib/dates";
import { parseExtras, parseMainGuest } from "@/lib/register/schema";
import { countPurgeable, purgeCutoff, purgeRegister, revealIdNumber, saveRegistration, skipRegistration } from "@/lib/register/service";

const idSchema = z.string().trim().min(1).max(64);

function revalidate() {
  revalidatePath("/admin");
  revalidatePath("/admin/bookings", "layout");
  revalidatePath("/admin/guests", "layout");
}

const formValues = (formData: FormData) => Object.fromEntries([...formData.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]));

/**
 * Saves the register entry for a stay. Anyone who can check guests in may complete it; an existing entry may be
 * edited (a blank ID number keeps the saved one). Values never reach the activity log.
 */
export async function saveRegistrationAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requirePermission("bookings.changeStatus");
    const values = formValues(formData);
    const reservationId = idSchema.safeParse(values.reservationId);
    if (!reservationId.success) throw new ActionError("That booking could not be found.");

    const existing = await db.guestRegistration.findUnique({ where: { reservationId: reservationId.data }, select: { idNumber: true } });
    const main = parseMainGuest(values, { keepIdNumber: Boolean(existing?.idNumber) });
    const extras = parseExtras(values.extras);
    if (!main.ok || !extras.ok) {
      throw new ActionError("Please fix the highlighted fields.", { ...(main.ok ? {} : main.errors), ...(extras.ok ? {} : extras.errors) });
    }
    const saved = await db.$transaction((tx) => saveRegistration(tx, { reservationId: reservationId.data, actorId: actor.id, main: main.data, extras: extras.data }));
    revalidate();
    return { ok: true, message: saved.updated ? "Register updated." : "Register saved." };
  });
}

const skipSchema = z.object({ reservationId: idSchema, reason: z.string().trim().min(3, "Give a reason.").max(300) });

/** Admin and Superuser only: the emergency way past the check-in rule. */
export async function skipRegistrationAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requirePermission("guestRegister.skip");
    const parsed = skipSchema.safeParse(formValues(formData));
    if (!parsed.success) throw new ActionError("Give a reason for skipping the register.", { reason: parsed.error.issues[0]?.message ?? "Give a reason." });
    await db.$transaction((tx) => skipRegistration(tx, { ...parsed.data, actorId: actor.id }));
    revalidate();
    return { ok: true, message: "Register skipped. The reason is recorded." };
  });
}

const revealSchema = z.object({ kind: z.enum(["main", "extra"]), id: idSchema });

export type RevealResult = { ok: true; value: string } | { ok: false; error: string };

/** Admin and Superuser: the plain ID number for one entry. Logged (which entry, never the value). */
export async function revealIdNumberAction(kind: "main" | "extra", id: string): Promise<RevealResult> {
  const result = await runAction(async () => {
    const actor = await requirePermission("guestRegister.reveal");
    const parsed = revealSchema.safeParse({ kind, id });
    if (!parsed.success) throw new ActionError("That entry could not be found.");
    const value = await db.$transaction((tx) => revealIdNumber(tx, { ...parsed.data, actorId: actor.id }));
    return { ok: true, message: value } as ActionResult;
  });
  return result.ok ? { ok: true, value: result.message } : { ok: false, error: result.error };
}

const retentionSchema = z.object({ retentionMonths: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().int().min(1).max(600).nullable()) });

export async function saveRetentionAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requirePermission("guestRegister.report");
    const parsed = retentionSchema.safeParse(formValues(formData));
    if (!parsed.success) throw new ActionError("Enter a whole number of months, or leave it blank for no limit.", { retentionMonths: "Enter a whole number of months." });
    const months = parsed.data.retentionMonths;
    await db.$transaction(async (tx) => {
      await tx.registerSettings.upsert({ where: { id: 1 }, create: { id: 1, retentionMonths: months }, update: { retentionMonths: months } });
      await logActivity(tx, { userId: actor.id, action: "register.retentionChanged", entityType: "RegisterSettings", entityId: "1", details: { months } });
    });
    revalidatePath("/admin/guests/register");
    return { ok: true, message: months ? `Retention set to ${months} months.` : "Retention cleared: nothing is purged unless you choose to." };
  });
}

/** Deletes register entries for stays that ended before the retention cutoff. Needs the confirm box; logged with counts only. */
export async function purgeRegisterAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requirePermission("guestRegister.report");
    if (formData.get("confirm") !== "on") throw new ActionError("Tick the box to confirm the purge.", { confirm: "Tick the box to confirm." });
    const settings = await db.registerSettings.findUnique({ where: { id: 1 } });
    if (!settings?.retentionMonths) throw new ActionError("Set a retention period first.");
    const cutoff = purgeCutoff(todayInResort(), settings.retentionMonths);
    const counts = await db.$transaction((tx) => purgeRegister(tx, { cutoff, months: settings.retentionMonths!, actorId: actor.id }));
    revalidatePath("/admin/guests/register");
    return { ok: true, message: `Purged ${counts.registrations} register ${counts.registrations === 1 ? "entry" : "entries"} and ${counts.extraGuests} extra ${counts.extraGuests === 1 ? "guest" : "guests"}.` };
  });
}

/** How many entries a purge would remove right now (no change is made). */
export async function previewPurge(months: number) {
  await requirePermission("guestRegister.report");
  return countPurgeable(db, purgeCutoff(todayInResort(), months));
}
