import { ID_TYPE_OPTIONS, MAIN_GUEST_FIELDS, REGISTER_EXPORT } from "@/config/guest-register";
import { nightsBetween, parseDateOnly } from "@/lib/booking/dates";
import { toCsv } from "@/lib/csv";
import { displayIdNumber } from "./mask";
import type { ReportRow } from "./service";

const label = (options: readonly { value: string; label: string }[], value: string | null | undefined) =>
  options.find((o) => o.value === value)?.label ?? value ?? "";

/** The columns after the stay columns, from the field config (so a new field shows up here too). */
const extraFields = MAIN_GUEST_FIELDS.filter((f) => !f.column);

/** A cell for one configured field of a row. */
export function fieldText(row: Pick<ReportRow, "nationality" | "idType" | "details">, name: string): string {
  if (name === "nationality") return row.nationality ?? "";
  if (name === "idType") return label(ID_TYPE_OPTIONS, row.idType);
  const field = MAIN_GUEST_FIELDS.find((f) => f.name === name);
  const value = row.details[name] ?? "";
  return field?.options ? label(field.options, value) : value;
}

export const REPORT_HEADER = [
  "Booking",
  "Guest",
  "Check-in",
  "Check-out",
  "Nights",
  "Rooms",
  "Role",
  "Nationality",
  "ID type",
  "ID number",
  ...extraFields.map((f) => f.label),
  "Register note",
] as const;

/** One line per person: the main guest, then any extra guests of the stay. */
export function reportCells(row: ReportRow, full: boolean): string[][] {
  const main = [
    row.reference,
    row.guestName,
    row.checkIn,
    row.checkOut,
    String(row.nights),
    row.rooms,
    "Main guest",
    fieldText(row, "nationality"),
    fieldText(row, "idType"),
    displayIdNumber(row.idNumber, full),
    ...extraFields.map((f) => fieldText(row, f.name)),
    row.status === "SKIPPED" ? `Register skipped: ${row.skipReason ?? ""}` : "",
  ];
  const extras = row.extras.map((e) => [
    row.reference,
    e.name,
    row.checkIn,
    row.checkOut,
    String(row.nights),
    e.room,
    "Extra guest",
    e.nationality ?? "",
    label(ID_TYPE_OPTIONS, e.idType),
    displayIdNumber(e.idNumber, full),
    ...extraFields.map(() => ""),
    "",
  ]);
  return [main, ...extras];
}

/** The register as CSV. ID numbers are masked unless `full`. */
export function registerCsv(rows: readonly ReportRow[], full: boolean): string {
  return toCsv(REPORT_HEADER, rows.flatMap((r) => reportCells(r, full)));
}

export type ReportRange = { from: string; to: string; fromDate: Date; toDate: Date };

/** `from` and `to` (ISO dates, inclusive). Missing or bad values fall back to `fallback`; a long range is refused. */
export function parseReportRange(from: string | undefined, to: string | undefined, fallback: { from: string; to: string }): { ok: true; range: ReportRange } | { ok: false; error: string } {
  const f = from ? parseDateOnly(from) : parseDateOnly(fallback.from);
  const t = to ? parseDateOnly(to) : parseDateOnly(fallback.to);
  if (!f || !t) return { ok: false, error: "Enter valid dates." };
  if (t < f) return { ok: false, error: "The end date is before the start date." };
  if (nightsBetween(f, t) + 1 > REGISTER_EXPORT.maxRangeDays) return { ok: false, error: `Choose at most ${REGISTER_EXPORT.maxRangeDays} days at a time.` };
  return { ok: true, range: { from: f.toISOString().slice(0, 10), to: t.toISOString().slice(0, 10), fromDate: f, toDate: t } };
}
