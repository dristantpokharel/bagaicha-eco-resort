"use client";

import { useCallback, useId, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { PopoverSheet, triggerClasses, useIsWide } from "@/components/booking/popover-sheet";
import { pastDateNote, rangeLabel } from "@/lib/booking/date-presets";
import type { DatePanelProps } from "./date-range-panel";

// The calendar is only fetched when someone opens the field.
const Panel = dynamic<DatePanelProps>(() => import("./date-range-panel"), {
  ssr: false,
  loading: () => <p className="p-4 text-sm text-ink-muted">Loading calendar…</p>,
});

type Common = {
  /** Today in the resort (ISO date). */
  today: string;
  label?: string;
  startLabel?: string;
  endLabel?: string;
  /** Hidden input names. A locked end is not submitted. Omit for a field that is not part of a form. */
  names?: { checkIn: string; checkOut: string };
  /** The check-in can't change (guests are in). */
  lockStart?: boolean;
  /** The check-out can't change. */
  lockEnd?: boolean;
  /** Quick choices (Tonight, 2 nights, 3 nights, This weekend). Default on. */
  presets?: boolean;
  /** Always open as a full-width sheet (inside a dialog, where an anchored popover would be clipped). */
  sheet?: boolean;
  error?: string;
  hint?: string;
};
type Props = Common & ({ value: { checkIn: string; checkOut: string }; onChange: (checkIn: string, checkOut: string) => void; defaultValue?: never } | { defaultValue?: { checkIn?: string; checkOut?: string }; value?: never; onChange?: (checkIn: string, checkOut: string) => void });

/**
 * One "1 Dec → 3 Dec · 2 nights" field for the admin booking forms: a popover calendar on desktop, a full-width
 * sheet on phones. Works controlled (`value` + `onChange`) or in a plain form (`defaultValue` + `names`).
 * Past dates are allowed (a note appears); the server validates the stay.
 */
export function AdminDateRange(props: Props) {
  const { today, label = "Check-in → Check-out", startLabel = "Check-in", endLabel = "Check-out", names, lockStart = false, lockEnd = false, presets = true, sheet = false, error, hint } = props;
  const [inner, setInner] = useState({ checkIn: props.defaultValue?.checkIn ?? "", checkOut: props.defaultValue?.checkOut ?? "" });
  const current = props.value ?? inner;
  const set = (checkIn: string, checkOut: string) => {
    if (!props.value) setInner({ checkIn, checkOut });
    props.onChange?.(checkIn, checkOut);
  };

  const [open, setOpen] = useState(false);
  const isWide = useIsWide();
  const wide = isWide && !sheet;
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const id = useId();
  const triggerId = `${id}-trigger`;
  const dialogId = `${id}-dialog`;

  const close = useCallback((returnFocus = true) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  const text = rangeLabel(current.checkIn, current.checkOut);
  const note = pastDateNote(current.checkIn, today);
  const describedBy = [error ? `${id}-error` : null, note ? `${id}-note` : null, hint ? `${id}-hint` : null].filter(Boolean).join(" ") || undefined;

  return (
    <div ref={rootRef} className="relative">
      <label id={`${id}-label`} htmlFor={triggerId} className="mb-1.5 block text-sm font-medium text-charcoal">
        {label}
      </label>
      {names && !lockStart && <input type="hidden" name={names.checkIn} value={current.checkIn} />}
      {names && !lockEnd && <input type="hidden" name={names.checkOut} value={current.checkOut} />}
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? dialogId : undefined}
        aria-describedby={describedBy}
        onClick={() => setOpen((o) => !o)}
        className={triggerClasses(Boolean(error))}
      >
        <span className={text ? "" : "text-charcoal-light"}>{text ?? "Select the dates"}</span>
        <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5 shrink-0 text-forest" fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="3" y="4.5" width="14" height="12.5" rx="1" />
          <path d="M3 8.5h14M7 2.5v4M13 2.5v4" />
        </svg>
      </button>
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-charcoal-light">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-xs text-error">
          {error}
        </p>
      )}
      {note && (
        <p id={`${id}-note`} className="mt-1 text-xs text-ink-muted" role="status">
          {note}
        </p>
      )}

      <PopoverSheet
        open={open}
        wide={wide}
        onClose={close}
        rootRef={rootRef}
        id={dialogId}
        labelledBy={`${id}-label`}
        title="Select the dates"
        desktopClassName="left-0 w-max max-w-[calc(100vw-2rem)]"
        dismissOnBackdrop={false}
      >
        <Panel
          today={today}
          checkIn={current.checkIn}
          checkOut={current.checkOut}
          onChange={set}
          wide={wide}
          lockStart={lockStart}
          lockEnd={lockEnd}
          startLabel={startLabel}
          endLabel={endLabel}
          presets={presets}
          onDone={() => close()}
        />
      </PopoverSheet>
    </div>
  );
}
