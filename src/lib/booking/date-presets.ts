import { addDays, nightsBetween, parseDateOnly, toDateOnlyString } from "./dates";

/**
 * Quick date choices and typed-date parsing for the admin date-range picker. All dates are date-only
 * ISO strings ("2026-12-01"); `today` is the date in Asia/Kathmandu (todayInResort()).
 */

export type DatePreset = { id: string; label: string; checkIn: string; checkOut: string };

const iso = (d: Date) => toDateOnlyString(d);

/** Friday-to-Sunday of the coming weekend; on Saturday or Sunday, the rest of the current one. */
export function weekendRange(today: string): { checkIn: string; checkOut: string } | null {
  const date = parseDateOnly(today);
  if (!date) return null;
  const day = date.getUTCDay(); // 0 Sun … 6 Sat
  if (day === 6) return { checkIn: iso(date), checkOut: iso(addDays(date, 1)) };
  if (day === 0) return { checkIn: iso(date), checkOut: iso(addDays(date, 1)) };
  const friday = addDays(date, (5 - day + 7) % 7);
  return { checkIn: iso(friday), checkOut: iso(addDays(friday, 2)) };
}

/**
 * The presets. "Tonight" always starts today. The N-night ones start at the chosen check-in when there
 * is one (so they extend what staff already picked) and otherwise today.
 */
export function datePresets(today: string, checkIn?: string): DatePreset[] {
  const t = parseDateOnly(today);
  if (!t) return [];
  const start = (checkIn && parseDateOnly(checkIn)) || t;
  const nights = (n: number): DatePreset => ({
    id: `nights-${n}`,
    label: `${n} nights`,
    checkIn: iso(start),
    checkOut: iso(addDays(start, n)),
  });
  const weekend = weekendRange(today);
  return [
    { id: "tonight", label: "Tonight · 1 night (today → tomorrow)", checkIn: iso(t), checkOut: iso(addDays(t, 1)) },
    nights(2),
    nights(3),
    ...(weekend ? [{ id: "weekend", label: "This weekend", ...weekend }] : []),
  ];
}

/** Block-dates wording for the same presets ("Tonight" blocks one night starting today). */
export const BLOCK_LABELS = { checkIn: "First blocked night", checkOut: "Available again on" } as const;

/** True when the date is before today. Past dates are allowed for staff; the picker only adds a note. */
export function isPastDate(date: string, today: string): boolean {
  return date < today && parseDateOnly(date) !== null;
}

/** Shown under the field when the stay starts before today. */
export function pastDateNote(checkIn: string, today: string): string | null {
  return checkIn && isPastDate(checkIn, today) ? "Past date: this is for entering a stay that already started." : null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * A date typed into the picker: "2026-12-01", "1 Dec", "1 Dec 2026", "1/12/2026" or "1-12-2026" (day first).
 * A missing year means the year of `today`. Returns an ISO date or null when it isn't a real date.
 */
export function parseTypedDate(text: string, today: string): string | null {
  const value = text.trim().toLowerCase().replace(/\s+/g, " ");
  if (!value) return null;
  const year = Number(today.slice(0, 4));
  const build = (y: number, m: number, d: number) => {
    const date = new Date(Date.UTC(y, m - 1, d));
    return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? iso(date) : null;
  };
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  if (m) return build(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value);
  if (m) return build(+m[3], +m[2], +m[1]);
  m = /^(\d{1,2}) ?([a-z]{3,9}),? ?(\d{4})?$/.exec(value);
  if (m) {
    const month = MONTHS.indexOf(m[2].slice(0, 3)) + 1;
    return month ? build(m[3] ? +m[3] : year, month, +m[1]) : null;
  }
  return null;
}

/** "1 Dec → 3 Dec · 2 nights" for the field; years appear only when the stay crosses a year. */
export function rangeLabel(checkIn: string, checkOut: string): string | null {
  const a = parseDateOnly(checkIn);
  const b = parseDateOnly(checkOut);
  if (!a) return null;
  const fmt = (d: Date, withYear: boolean) => `${d.getUTCDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()]}${withYear ? ` ${d.getUTCFullYear()}` : ""}`;
  if (!b) return `${fmt(a, true)} → Check-out`;
  const withYear = a.getUTCFullYear() !== b.getUTCFullYear();
  const n = nightsBetween(a, b);
  return `${fmt(a, withYear)} → ${fmt(b, withYear)} · ${n} night${n === 1 ? "" : "s"}`;
}
