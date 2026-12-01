"use client";

import { useState } from "react";
import { DayPicker, type DateRange } from "react-day-picker";
import "react-day-picker/style.css";
import { Button } from "@/components/ui/button";
import { addDays, formatCompactDate, parseDateOnly, toDateOnlyString } from "@/lib/booking/dates";
import { datePresets, pastDateNote, parseTypedDate, rangeLabel } from "@/lib/booking/date-presets";

/**
 * The calendar part of the admin date-range picker. Loaded only when the field is first opened (see
 * date-range.tsx). Same tokens and start/end shapes as the public /book calendar (`.dp` in globals.css), but with
 * no availability, no sold-out shading and no limit on past dates: the server still validates the stay.
 */
export type DatePanelProps = {
  today: string;
  checkIn: string;
  checkOut: string;
  onChange: (checkIn: string, checkOut: string) => void;
  wide: boolean;
  /** The check-in can't change (guests are in): only the check-out moves. */
  lockStart: boolean;
  /** The check-out can't change: only the check-in moves. */
  lockEnd: boolean;
  startLabel: string;
  endLabel: string;
  presets: boolean;
  onDone: () => void;
};

const inputClasses =
  "min-h-11 w-full border border-ink/45 bg-white px-3 text-sm text-charcoal focus-visible:border-forest disabled:cursor-not-allowed disabled:bg-cream-dark/60 disabled:text-ink-muted";

function TypedDate({ id, label, value, disabled, today, onCommit }: { id: string; label: string; value: string; disabled: boolean; today: string; onCommit: (iso: string) => void }) {
  const parsed = parseDateOnly(value);
  const [text, setText] = useState(parsed ? formatCompactDate(parsed) : "");
  const [shownFor, setShownFor] = useState(value);
  const [problem, setProblem] = useState(false);
  // Follow the calendar when the date changes there.
  if (shownFor !== value) {
    setShownFor(value);
    setText(parsed ? formatCompactDate(parsed) : "");
    setProblem(false);
  }
  const commit = () => {
    if (!text.trim()) return;
    const iso = parseTypedDate(text, today);
    if (!iso) return setProblem(true);
    setProblem(false);
    if (iso !== value) onCommit(iso);
  };
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-charcoal">
        {label}
      </label>
      <input
        id={id}
        type="text"
        inputMode="text"
        autoComplete="off"
        value={text}
        disabled={disabled}
        placeholder="e.g. 1 Dec 2026"
        aria-invalid={problem || undefined}
        aria-describedby={problem ? `${id}-problem` : undefined}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          }
        }}
        className={inputClasses}
      />
      {problem && (
        <p id={`${id}-problem`} className="mt-1 text-xs text-error">
          Type a date like 1 Dec 2026 or 2026-12-01.
        </p>
      )}
    </div>
  );
}

export default function DateRangePanel({ today, checkIn, checkOut, onChange, wide, lockStart, lockEnd, startLabel, endLabel, presets, onDone }: DatePanelProps) {
  const todayDate = parseDateOnly(today) as Date;
  const inDate = parseDateOnly(checkIn);
  const outDate = parseDateOnly(checkOut);
  const [anchor, setAnchor] = useState<Date | null>(inDate && !outDate && !lockStart ? inDate : null);
  const [hover, setHover] = useState<Date | null>(null);

  /** Days that cannot be picked: only around a locked end. Past days are always allowed. */
  const isDisabled = (d: Date) => (lockStart && inDate ? d <= inDate : lockEnd && outDate ? d >= outDate : false);

  function pick(d: Date) {
    if (isDisabled(d)) return;
    setHover(null);
    if (lockStart && inDate) return onChange(checkIn, toDateOnlyString(d));
    if (lockEnd && outDate) return onChange(toDateOnlyString(d), checkOut);
    if (anchor && d > anchor) {
      onChange(toDateOnlyString(anchor), toDateOnlyString(d));
      setAnchor(null);
    } else if (anchor && d.getTime() === anchor.getTime()) {
      setAnchor(null);
      onChange("", "");
    } else {
      setAnchor(d);
      onChange(toDateOnlyString(d), "");
    }
  }

  const preview = anchor && hover && hover > anchor ? { from: anchor, to: hover } : null;
  const shown: DateRange | undefined = preview ?? (inDate ? { from: inDate, to: outDate ?? undefined } : undefined);
  const prompt =
    inDate && outDate ? (rangeLabel(checkIn, checkOut) ?? "") : lockStart ? "Choose the new check-out date" : inDate ? `Now choose the ${endLabel.toLowerCase()} date` : `Choose the ${startLabel.toLowerCase()} date`;
  const note = pastDateNote(checkIn, today);
  const startMonth = new Date(Date.UTC(todayDate.getUTCFullYear() - 2, todayDate.getUTCMonth(), 1));
  const endMonth = new Date(Date.UTC(todayDate.getUTCFullYear() + 3, todayDate.getUTCMonth(), 1));

  return (
    <div>
      {presets && !lockStart && !lockEnd && (
        <div role="group" aria-label="Quick choices" className="mb-3 flex flex-wrap gap-2">
          {datePresets(today, checkIn).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setAnchor(null);
                onChange(p.checkIn, p.checkOut);
              }}
              className="min-h-11 border border-forest/30 bg-white px-3 text-sm text-forest hover:bg-sage focus-visible:outline-2 focus-visible:outline-forest"
            >
              {p.label}
            </button>
          ))}
        </div>
      )}
      <div className="mb-3 grid grid-cols-2 gap-3">
        <TypedDate id="adr-in" label={startLabel} value={checkIn} disabled={lockStart} today={today} onCommit={(iso) => onChange(iso, checkOut && checkOut > iso ? checkOut : "")} />
        <TypedDate id="adr-out" label={endLabel} value={checkOut} disabled={lockEnd} today={today} onCommit={(iso) => onChange(checkIn, iso)} />
      </div>
      <DayPicker
        className="dp"
        mode="range"
        timeZone="UTC"
        weekStartsOn={0}
        numberOfMonths={wide ? 2 : 1}
        startMonth={startMonth}
        endMonth={endMonth}
        defaultMonth={inDate ?? todayDate}
        today={todayDate}
        selected={shown}
        onSelect={() => undefined}
        onDayClick={pick}
        onDayMouseEnter={(d) => setHover(d)}
        onDayMouseLeave={() => setHover(null)}
        onDayFocus={(d) => setHover(d)}
        onDayBlur={() => setHover(null)}
        disabled={isDisabled}
        autoFocus
        labels={{
          labelDayButton: (date, modifiers) => {
            const text = formatCompactDate(date);
            if (modifiers.today) return `${text}, today`;
            return date < addDays(todayDate, 0) ? `${text}, past date` : text;
          },
        }}
      />
      {note && (
        <p className="mt-2 text-xs text-ink-muted" role="status">
          {note}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-forest/15 pt-3">
        <p className="text-sm text-ink" aria-live="polite">
          {prompt}
        </p>
        <div className="flex items-center gap-2">
          {!lockStart && !lockEnd && (
            <Button
              type="button"
              variant="secondary"
              size="md"
              disabled={!inDate}
              onClick={() => {
                setAnchor(null);
                onChange("", "");
              }}
            >
              Clear
            </Button>
          )}
          <Button type="button" variant="brand" size="md" onClick={onDone}>
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}
