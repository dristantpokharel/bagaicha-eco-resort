import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

// The service throws ActionError from @/lib/actions, which pulls in next-auth; the tests only need the class.
vi.mock("@/lib/auth/session", () => ({ AuthorizationError: class AuthorizationError extends Error {} }));
import type { Prisma } from "@/generated/prisma/client";
import { ActionError } from "@/lib/actions";
import { EXTRA_GUEST_FIELDS, MAIN_GUEST_FIELDS } from "@/config/guest-register";
import { can } from "@/lib/auth/permissions";
import { detailLines } from "@/lib/activity/present";
import { parseDateOnly } from "@/lib/booking/dates";
import { displayIdNumber, maskIdNumber } from "./mask";
import { decodeIdNumber, encodeIdNumber } from "./id-storage";
import { isForeign, parseExtras, parseMainGuest } from "./schema";
import { parseReportRange, registerCsv, reportCells } from "./report";
import { assertRegisteredForCheckIn, needsRegister, purgeCutoff, purgeRegister, REGISTER_MISSING, revealIdNumber, saveRegistration, skipRegistration, type ReportRow } from "./service";

const SECRET_ID = "AB1234567";
const SECRET_ADDRESS = "12 Hidden Lane, Somewhere";
const valid = { nationality: "Nepali", idType: "CITIZENSHIP", idNumber: SECRET_ID, address: SECRET_ADDRESS, purposeOfVisit: "HOLIDAY" };

// ─── A tiny in-memory database for the service ───────────────────────────────

type Row = Record<string, unknown>;
function fakeTx(seed: { registrations?: Row[]; extras?: Row[]; reservations?: Row[] } = {}) {
  const state = {
    registrations: seed.registrations ?? [],
    extras: seed.extras ?? [],
    logs: [] as Row[],
    reservations: seed.reservations ?? [{ id: "r1", reference: "BG-2026-000001", guestId: "g1", checkOut: parseDateOnly("2026-11-01"), bookings: [{ id: "b1", status: "CONFIRMED" }, { id: "b2", status: "CONFIRMED" }] }],
  };
  let n = 0;
  const reg = (id: string) => state.registrations.find((r) => r.id === id);
  const endedBefore = (cutoff: Date, reservationId: unknown) => (state.reservations.find((r) => r.id === reservationId)?.checkOut as Date) < cutoff;
  const tx = {
    reservation: { findUnique: async ({ where }: { where: { id: string } }) => state.reservations.find((r) => r.id === where.id) ?? null },
    guestRegistration: {
      findUnique: async ({ where }: { where: { id?: string; reservationId?: string } }) =>
        state.registrations.find((r) => (where.id ? r.id === where.id : r.reservationId === where.reservationId)) ?? null,
      create: async ({ data }: { data: Row }) => {
        const row = { id: `reg${++n}`, ...data };
        state.registrations.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Row }) => Object.assign(reg(where.id)!, data),
      count: async ({ where }: { where: { reservation: { checkOut: { lt: Date } } } }) => state.registrations.filter((r) => endedBefore(where.reservation.checkOut.lt, r.reservationId)).length,
      deleteMany: async ({ where }: { where: { reservation: { checkOut: { lt: Date } } } }) => {
        const cutoff = where.reservation.checkOut.lt;
        state.registrations = state.registrations.filter((r) => !endedBefore(cutoff, r.reservationId));
      },
    },
    registerExtraGuest: {
      findMany: async ({ where }: { where: { registrationId: string } }) => state.extras.filter((e) => e.registrationId === where.registrationId),
      findUnique: async ({ where }: { where: { id: string } }) => state.extras.find((e) => e.id === where.id) ?? null,
      create: async ({ data }: { data: Row }) => void state.extras.push({ id: `ex${++n}`, ...data }),
      update: async ({ where, data }: { where: { id: string }; data: Row }) => Object.assign(state.extras.find((e) => e.id === where.id)!, data),
      deleteMany: async ({ where }: { where: { registrationId?: string; id?: { notIn: string[] }; registration?: { reservation: { checkOut: { lt: Date } } } } }) => {
        if (where.registration) {
          const cutoff = where.registration.reservation.checkOut.lt;
          const gone = new Set(state.registrations.filter((r) => endedBefore(cutoff, r.reservationId)).map((r) => r.id));
          state.extras = state.extras.filter((e) => !gone.has(e.registrationId));
        } else state.extras = state.extras.filter((e) => !(e.registrationId === where.registrationId && !where.id!.notIn.includes(e.id as string)));
      },
      count: async ({ where }: { where: { registration: { reservation: { checkOut: { lt: Date } } } } }) => {
        const cutoff = where.registration.reservation.checkOut.lt;
        const ids = new Set(state.registrations.filter((r) => endedBefore(cutoff, r.reservationId)).map((r) => r.id));
        return state.extras.filter((e) => ids.has(e.registrationId)).length;
      },
    },
    activityLog: { create: async ({ data }: { data: Row }) => void state.logs.push(data) },
  };
  return { state, tx: tx as unknown as Prisma.TransactionClient };
}

const main = (over: Record<string, string | undefined> = {}) => {
  const parsed = parseMainGuest({ ...valid, ...over });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  return parsed.data;
};

describe("form config", () => {
  it("is the single field list: unique names, labels, and exactly three columns for the sensitive/core fields", () => {
    for (const list of [MAIN_GUEST_FIELDS, EXTRA_GUEST_FIELDS]) {
      expect(new Set(list.map((f) => f.name)).size).toBe(list.length);
      for (const f of list) expect(f.label).toBeTruthy();
    }
    expect(MAIN_GUEST_FIELDS.filter((f) => f.column).map((f) => f.column)).toEqual(["nationality", "idType", "idNumber"]);
    expect(MAIN_GUEST_FIELDS.filter((f) => f.sensitive).map((f) => f.name)).toEqual(["idNumber"]);
    expect(MAIN_GUEST_FIELDS.filter((f) => f.foreignOnly).map((f) => f.name)).toEqual(["visaNumber", "visaExpiry"]);
  });
});

describe("validation", () => {
  it("requires nationality, ID type and number, address and purpose", () => {
    const r = parseMainGuest({});
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["address", "idNumber", "idType", "nationality", "purposeOfVisit"]);
  });

  it("asks a foreign national for visa number and expiry, but not a Nepali", () => {
    expect(isForeign("Nepali")).toBe(false);
    expect(isForeign(" nepalese ")).toBe(false);
    expect(isForeign("Indian")).toBe(true);
    const foreign = parseMainGuest({ ...valid, nationality: "Indian" });
    expect(foreign.ok).toBe(false);
    if (!foreign.ok) expect(Object.keys(foreign.errors).sort()).toEqual(["visaExpiry", "visaNumber"]);
    const ok = parseMainGuest({ ...valid, nationality: "Indian", visaNumber: "V123", visaExpiry: "2027-01-31" });
    expect(ok.ok && ok.data.details).toMatchObject({ visaNumber: "V123", visaExpiry: "2027-01-31" });
    const home = parseMainGuest({ ...valid, visaNumber: "ignored" });
    expect(home.ok && home.data.details.visaNumber).toBeUndefined();
  });

  it("rejects a bad option or date, and allows a blank ID number only when one is already saved", () => {
    expect(parseMainGuest({ ...valid, idType: "WIZARD" }).ok).toBe(false);
    expect(parseMainGuest({ ...valid, nationality: "Indian", visaNumber: "V", visaExpiry: "31/12" }).ok).toBe(false);
    expect(parseMainGuest({ ...valid, idNumber: "" }).ok).toBe(false);
    expect(parseMainGuest({ ...valid, idNumber: "" }, { keepIdNumber: true }).ok).toBe(true);
  });

  it("extra guests need a room and a name; the rest is optional; the number per room is limited", () => {
    expect(parseExtras(JSON.stringify([{ bookingId: "b1", name: "Asha" }])).ok).toBe(true);
    expect(parseExtras(JSON.stringify([{ bookingId: "b1", name: "" }])).ok).toBe(false);
    expect(parseExtras(JSON.stringify([{ name: "Asha" }])).ok).toBe(false);
    expect(parseExtras("not json").ok).toBe(false);
    expect(parseExtras(JSON.stringify(Array.from({ length: 9 }, () => ({ bookingId: "b1", name: "X" })))).ok).toBe(false);
    expect(parseExtras("").ok).toBe(true);
  });
});

describe("required at check-in", () => {
  it("blocks check-in until an entry exists, with the Admin-skip hint", async () => {
    const { tx } = fakeTx();
    await expect(assertRegisteredForCheckIn(tx, "r1")).rejects.toThrow(REGISTER_MISSING);
    await expect(assertRegisteredForCheckIn(tx, "r1")).rejects.toBeInstanceOf(ActionError);
    expect(REGISTER_MISSING).toMatch(/Admin can skip/);
  });

  it("allows check-in once the register is completed", async () => {
    const { tx } = fakeTx();
    await saveRegistration(tx, { reservationId: "r1", actorId: "u1", main: main(), extras: [] });
    await expect(assertRegisteredForCheckIn(tx, "r1")).resolves.toBeUndefined();
  });

  it("allows check-in after an Admin skipped it (an emergency check-in is never blocked)", async () => {
    const { tx } = fakeTx();
    await skipRegistration(tx, { reservationId: "r1", actorId: "admin1", reason: "Late arrival, injured guest" });
    await expect(assertRegisteredForCheckIn(tx, "r1")).resolves.toBeUndefined();
  });

  it("the Today screen asks for the register only when there is no entry", () => {
    expect(needsRegister(null)).toBe(true);
    expect(needsRegister(undefined)).toBe(true);
    expect(needsRegister("COMPLETED")).toBe(false);
    expect(needsRegister("SKIPPED")).toBe(false);
  });

  it("the check-in action runs the rule inside its transaction", () => {
    const source = readFileSync("src/app/admin/bookings/actions.ts", "utf8");
    const body = source.slice(source.indexOf("export async function checkInLine"), source.indexOf("export async function checkOutLine"));
    expect(body).toContain("assertRegisteredForCheckIn(tx, line.reservationId)");
  });
});

describe("skip permission", () => {
  it("Admin and Superuser can skip, reveal and report; Staff can do none of them", () => {
    for (const permission of ["guestRegister.skip", "guestRegister.reveal", "guestRegister.report"] as const) {
      expect(can("SUPERUSER", permission)).toBe(true);
      expect(can("ADMIN", permission)).toBe(true);
      expect(can("STAFF", permission)).toBe(false);
    }
  });

  it("Staff can complete the register (they can check guests in)", () => expect(can("STAFF", "bookings.changeStatus")).toBe(true));

  it("a skip needs a reason, and never replaces a completed entry", async () => {
    const { tx } = fakeTx();
    await expect(skipRegistration(tx, { reservationId: "r1", actorId: "a", reason: " " })).rejects.toThrow(/reason/i);
    await saveRegistration(tx, { reservationId: "r1", actorId: "u1", main: main(), extras: [] });
    await expect(skipRegistration(tx, { reservationId: "r1", actorId: "a", reason: "because" })).rejects.toThrow(/already completed/);
  });

  it("a skip is recorded with who and why, and can be completed later", async () => {
    const { state, tx } = fakeTx();
    await skipRegistration(tx, { reservationId: "r1", actorId: "admin1", reason: "Medical emergency" });
    expect(state.registrations[0]).toMatchObject({ status: "SKIPPED", skipReason: "Medical emergency", skippedById: "admin1" });
    await saveRegistration(tx, { reservationId: "r1", actorId: "staff1", main: main(), extras: [] });
    expect(state.registrations).toHaveLength(1);
    expect(state.registrations[0]).toMatchObject({ status: "COMPLETED", skipReason: null, skippedById: null, completedById: "staff1" });
  });
});

describe("masking", () => {
  it("masks all but the last four characters, and short numbers entirely", () => {
    expect(maskIdNumber(SECRET_ID)).toBe("••••4567");
    expect(maskIdNumber("1234")).toBe("••••");
    expect(maskIdNumber("")).toBe("");
    expect(maskIdNumber(null)).toBe("");
    expect(maskIdNumber(SECRET_ID)).not.toContain("AB123");
  });

  it("shows the full number only when asked", () => {
    expect(displayIdNumber(SECRET_ID, false)).toBe("••••4567");
    expect(displayIdNumber(SECRET_ID, true)).toBe(SECRET_ID);
  });

  it("all ID numbers go through one encode/decode pair (the place to add encryption later)", async () => {
    expect(decodeIdNumber(encodeIdNumber(SECRET_ID))).toBe(SECRET_ID);
    const { state, tx } = fakeTx();
    await saveRegistration(tx, { reservationId: "r1", actorId: "u", main: main(), extras: [] });
    expect(state.registrations[0].idNumber).toBe(encodeIdNumber(SECRET_ID));
  });

  it("a blank ID number on an edit keeps the saved one", async () => {
    const { state, tx } = fakeTx();
    await saveRegistration(tx, { reservationId: "r1", actorId: "u", main: main(), extras: [] });
    const edited = parseMainGuest({ ...valid, idNumber: "", address: "New address" }, { keepIdNumber: true });
    if (!edited.ok) throw new Error("invalid");
    await saveRegistration(tx, { reservationId: "r1", actorId: "u", main: edited.data, extras: [] });
    expect(state.registrations[0].idNumber).toBe(SECRET_ID);
    expect((state.registrations[0].details as Record<string, string>).address).toBe("New address");
  });
});

describe("kept out of the activity log", () => {
  const extrasInput = () => {
    const r = parseExtras(JSON.stringify([{ bookingId: "b2", name: "Hidden Person", nationality: "Indian", idType: "PASSPORT", idNumber: "ZZ9998887" }]));
    if (!r.ok) throw new Error("invalid");
    return r.data;
  };

  it("saving, skipping, revealing and purging log ids and counts, never the values", async () => {
    const { state, tx } = fakeTx();
    await saveRegistration(tx, { reservationId: "r1", actorId: "u1", main: main(), extras: extrasInput() });
    await revealIdNumber(tx, { kind: "main", id: state.registrations[0].id as string, actorId: "admin1" });
    await revealIdNumber(tx, { kind: "extra", id: state.extras[0].id as string, actorId: "admin1" });
    await purgeRegister(tx, { cutoff: parseDateOnly("2027-01-01")!, months: 6, actorId: "admin1" });
    const logged = JSON.stringify(state.logs);
    for (const secret of [SECRET_ID, SECRET_ADDRESS, "Hidden Person", "ZZ9998887", "Indian", "Nepali"]) expect(logged).not.toContain(secret);
    expect(state.logs.map((l) => l.action)).toEqual(["register.completed", "register.idRevealed", "register.idRevealed", "register.purged"]);
  });

  it("returns the value to the person who clicked Reveal, and refuses when there is none", async () => {
    const { state, tx } = fakeTx();
    await saveRegistration(tx, { reservationId: "r1", actorId: "u1", main: main(), extras: [] });
    await expect(revealIdNumber(tx, { kind: "main", id: state.registrations[0].id as string, actorId: "a" })).resolves.toBe(SECRET_ID);
    await expect(revealIdNumber(tx, { kind: "extra", id: "nope", actorId: "a" })).rejects.toThrow(/no ID number/);
  });

  it("the Activity log page hides register keys even if one is ever logged", () => {
    const lines = detailLines({ idNumber: SECRET_ID, visaNumber: "V1", nationality: "Indian", purposeOfVisit: "x", reference: "BG-2026-000001" });
    expect(lines.find((l) => l.label === "Id number")?.value).toBe("[hidden]");
    expect(lines.find((l) => l.label === "Visa number")?.value).toBe("[hidden]");
    expect(lines.find((l) => l.label === "Nationality")?.value).toBe("[hidden]");
    expect(lines.find((l) => l.label === "Reference")?.value).toBe("BG-2026-000001");
  });
});

describe("kept out of search, emails and other exports", () => {
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.(ts|tsx)$/.test(e.name) && !/\.test\./.test(e.name) ? [join(dir, e.name)] : []));
  const mentions = (path: string) => /guestRegistration|registerExtraGuest|guest-register|lib\/register/.test(readFileSync(path, "utf8"));

  it("admin search and the guests list never touch register data", () => {
    for (const path of ["src/lib/admin/search.ts", "src/lib/admin/search-types.ts", "src/app/admin/search-actions.ts", "src/app/admin/guests/page.tsx"]) {
      expect(mentions(path), path).toBe(false);
    }
  });

  it("no email template or sender reads register data", () => {
    for (const path of [...files("src/lib/email"), ...files("src/lib/invoice")]) expect(mentions(path), path).toBe(false);
  });

  it("the only CSV exports are inventory and the register; no other export reads register data", () => {
    const routes = files("src/app").filter((p) => /route\.ts$/.test(p) && p.includes("export"));
    expect(routes.filter(mentions)).toEqual([join("src/app/admin/guests/register/export/route.ts")]);
  });

  it("the Activity log page and its filters don't read register tables", () => {
    for (const path of [...files("src/lib/activity"), "src/app/admin/activity/page.tsx"]) expect(mentions(path), path).toBe(false);
  });
});

describe("report and CSV", () => {
  const row: ReportRow = {
    reference: "BG-2026-000001", guestName: "Sita Rai", checkIn: "2026-11-01", checkOut: "2026-11-03", nights: 2, rooms: "Cottage 1", status: "COMPLETED", skipReason: null,
    nationality: "Indian", idType: "PASSPORT", idNumber: SECRET_ID, details: { address: SECRET_ADDRESS, purposeOfVisit: "HOLIDAY", visaNumber: "V1", visaExpiry: "2027-01-31" },
    extras: [{ room: "Cottage 1", name: "Asha Rai", nationality: "Indian", idType: null, idNumber: "ZZ9998887" }],
  };

  it("masks ID numbers unless full numbers are asked for", () => {
    const masked = registerCsv([row], false);
    const full = registerCsv([row], true);
    expect(masked).not.toContain(SECRET_ID);
    expect(masked).not.toContain("ZZ9998887");
    expect(masked).toContain("••••4567");
    expect(full).toContain(SECRET_ID);
    expect(full).toContain("ZZ9998887");
  });

  it("has one line for the main guest and one for each extra guest, with readable labels", () => {
    const cells = reportCells(row, false);
    expect(cells).toHaveLength(2);
    expect(cells[0]).toContain("Passport");
    expect(cells[0]).toContain("Holiday / leisure");
    expect(cells[1][6]).toBe("Extra guest");
  });

  it("notes a skipped register with its reason", () => {
    const [cells] = reportCells({ ...row, status: "SKIPPED", skipReason: "Emergency", idNumber: null, nationality: null, idType: null, details: {} }, false);
    expect(cells.at(-1)).toBe("Register skipped: Emergency");
  });

  it("defuses spreadsheet formulas typed into the register", () => {
    expect(registerCsv([{ ...row, guestName: "=HYPERLINK(\"x\")" }], false)).toContain("'=HYPERLINK");
  });

  it("limits the range", () => {
    const fallback = { from: "2026-11-01", to: "2026-11-30" };
    expect(parseReportRange(undefined, undefined, fallback).ok).toBe(true);
    expect(parseReportRange("2026-11-05", "2026-11-01", fallback).ok).toBe(false);
    expect(parseReportRange("2024-01-01", "2026-11-01", fallback).ok).toBe(false);
    expect(parseReportRange("junk", "2026-11-01", fallback).ok).toBe(false);
  });
});

describe("retention and purge", () => {
  it("the cutoff is the given number of months before today (month ends stay valid)", () => {
    expect(purgeCutoff(parseDateOnly("2026-12-01")!, 6).toISOString().slice(0, 10)).toBe("2026-06-01");
    expect(purgeCutoff(parseDateOnly("2026-03-31")!, 1).toISOString().slice(0, 10)).toBe("2026-02-28");
    expect(purgeCutoff(parseDateOnly("2026-01-15")!, 3).toISOString().slice(0, 10)).toBe("2025-10-15");
  });

  it("purges entries (and their extra guests) for stays that ended before the cutoff, and keeps newer ones", async () => {
    const old = parseDateOnly("2026-01-10")!;
    const recent = parseDateOnly("2026-11-10")!;
    const { state, tx } = fakeTx({
      reservations: [
        { id: "old", reference: "BG-1", guestId: "g", checkOut: old, bookings: [{ id: "bo", status: "CHECKED_OUT" }] },
        { id: "new", reference: "BG-2", guestId: "g", checkOut: recent, bookings: [{ id: "bn", status: "CHECKED_OUT" }] },
      ],
      registrations: [{ id: "regOld", reservationId: "old" }, { id: "regNew", reservationId: "new" }],
      extras: [{ id: "x1", registrationId: "regOld" }, { id: "x2", registrationId: "regOld" }, { id: "x3", registrationId: "regNew" }],
    });
    const counts = await purgeRegister(tx, { cutoff: parseDateOnly("2026-06-01")!, months: 6, actorId: "admin1" });
    expect(counts).toEqual({ registrations: 1, extraGuests: 2 });
    expect(state.registrations.map((r) => r.id)).toEqual(["regNew"]);
    expect(state.extras.map((e) => e.id)).toEqual(["x3"]);
    expect(state.logs).toHaveLength(1);
    expect(state.logs[0]).toMatchObject({ action: "register.purged", userId: "admin1", details: { before: "2026-06-01", months: 6, registrations: 1, extraGuests: 2 } });
  });

  it("the purge action needs the confirm box, a set retention period and the report permission", () => {
    const source = readFileSync("src/app/admin/guests/register/actions.ts", "utf8");
    const purge = source.slice(source.indexOf("export async function purgeRegisterAction"), source.indexOf("export async function previewPurge"));
    expect(purge).toContain('requirePermission("guestRegister.report")');
    expect(purge).toContain('formData.get("confirm") !== "on"');
    expect(purge).toContain("Set a retention period first.");
  });

  it("every register server action checks its permission first", () => {
    const source = readFileSync("src/app/admin/guests/register/actions.ts", "utf8");
    const bodies = source.split(/export async function /).slice(1);
    expect(bodies.length).toBeGreaterThanOrEqual(6);
    for (const body of bodies) expect(body, body.slice(0, 40)).toMatch(/requirePermission\("(bookings\.changeStatus|guestRegister\.(skip|reveal|report))"\)/);
  });
});
