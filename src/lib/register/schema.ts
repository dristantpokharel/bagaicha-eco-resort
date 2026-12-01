import { EXTRA_GUEST_FIELDS, HOME_NATIONALITIES, MAIN_GUEST_FIELDS, MAX_EXTRA_GUESTS_PER_ROOM, type RegisterField } from "@/config/guest-register";
import { parseDateOnly } from "@/lib/booking/dates";

/** True for a typed nationality that isn't one of the home nationalities. A blank counts as not yet known (not foreign). */
export function isForeign(nationality: string | null | undefined): boolean {
  const n = (nationality ?? "").trim().toLowerCase();
  return n !== "" && !HOME_NATIONALITIES.includes(n);
}

export type EntryValues = {
  nationality: string | null;
  idType: string | null;
  /** The plain number as typed; null when left blank. */
  idNumber: string | null;
  details: Record<string, string>;
};

type Check<T> = { ok: true; data: T } | { ok: false; errors: Record<string, string> };

function checkField(field: RegisterField, raw: string, errors: Record<string, string>): string | null {
  const value = raw.replace(/\s+/g, " ").trim();
  if (!value) return null;
  if (value.length > field.max) errors[field.name] = `At most ${field.max} characters.`;
  else if (field.kind === "select" && !field.options?.some((o) => o.value === value)) errors[field.name] = "Choose one of the options.";
  else if (field.kind === "date" && !parseDateOnly(value)) errors[field.name] = "Enter a valid date.";
  return value;
}

/**
 * Validates one entry against a field list. Foreign-only fields are asked of foreign nationals only (and dropped for
 * others). `keepIdNumber` allows a blank ID number when one is already stored (editing an entry).
 */
export function parseEntry(
  fields: readonly RegisterField[],
  input: Record<string, string | undefined>,
  options: { keepIdNumber?: boolean } = {},
): Check<EntryValues & { name?: string }> {
  const errors: Record<string, string> = {};
  const foreign = isForeign(input.nationality);
  const out: EntryValues & { name?: string } = { nationality: null, idType: null, idNumber: null, details: {} };

  for (const field of fields) {
    if (field.foreignOnly && !foreign) continue;
    const value = checkField(field, input[field.name] ?? "", errors);
    const missing = value === null;
    const mayBeBlank = field.column === "idNumber" && options.keepIdNumber;
    if (missing && field.required && !mayBeBlank && !errors[field.name]) errors[field.name] = `${field.label} is required.`;
    if (value === null || errors[field.name]) continue;
    if (field.name === "name") out.name = value;
    else if (field.column) out[field.column] = value;
    else out.details[field.name] = value;
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, data: out };
}

export const parseMainGuest = (input: Record<string, string | undefined>, options?: { keepIdNumber?: boolean }) => parseEntry(MAIN_GUEST_FIELDS, input, options);

export type ExtraInput = { id?: string; bookingId: string } & Record<string, string | undefined>;

/** Extra guests arrive as a JSON list from the form. Each needs a room (bookingId) and a name. */
export function parseExtras(json: string | null | undefined): Check<{ id?: string; bookingId: string; name: string; values: EntryValues; keepIdNumber: boolean }[]> {
  let list: unknown;
  try {
    list = JSON.parse(json || "[]");
  } catch {
    return { ok: false, errors: { extras: "The extra guests could not be read." } };
  }
  if (!Array.isArray(list)) return { ok: false, errors: { extras: "The extra guests could not be read." } };
  const perRoom = new Map<string, number>();
  const errors: Record<string, string> = {};
  const result: { id?: string; bookingId: string; name: string; values: EntryValues; keepIdNumber: boolean }[] = [];
  list.forEach((item, i) => {
    const row = (item ?? {}) as ExtraInput;
    const bookingId = typeof row.bookingId === "string" ? row.bookingId : "";
    if (!bookingId) return void (errors[`extras.${i}`] = "Choose the room for each extra guest.");
    perRoom.set(bookingId, (perRoom.get(bookingId) ?? 0) + 1);
    if ((perRoom.get(bookingId) ?? 0) > MAX_EXTRA_GUESTS_PER_ROOM) return void (errors[`extras.${i}`] = `At most ${MAX_EXTRA_GUESTS_PER_ROOM} extra guests per room.`);
    const keepIdNumber = typeof row.id === "string" && row.id !== "";
    const parsed = parseEntry(EXTRA_GUEST_FIELDS, row, { keepIdNumber });
    if (!parsed.ok) return void Object.entries(parsed.errors).forEach(([k, v]) => (errors[`extras.${i}.${k}`] = v));
    const { name, ...values } = parsed.data;
    result.push({ id: keepIdNumber ? row.id : undefined, bookingId, name: name ?? "", values, keepIdNumber });
  });
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, data: result };
}
