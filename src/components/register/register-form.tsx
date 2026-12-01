"use client";

import { useId, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { EXTRA_GUEST_FIELDS, ID_PHOTO_NOTE, MAIN_GUEST_FIELDS, MAX_EXTRA_GUESTS_PER_ROOM, type RegisterField } from "@/config/guest-register";
import { isForeign } from "@/lib/register/schema";
import { saveRegistrationAction, skipRegistrationAction } from "@/app/admin/guests/register/actions";

export type RegisterRoom = { bookingId: string; label: string };

/** What the form shows for an entry that already exists. The ID number is never sent here: blank keeps the saved one. */
export type RegisterInitial = {
  values: Record<string, string>;
  hasIdNumber: boolean;
  extras: { id: string; bookingId: string; name: string; nationality: string; idType: string; hasIdNumber: boolean }[];
};

type ExtraRow = { key: string; id?: string; bookingId: string; name: string; nationality: string; idType: string; idNumber: string; hasIdNumber: boolean };

const control = "min-h-11";

function Control({ field, id, defaultValue, invalid, placeholder, onChange }: { field: RegisterField; id: string; defaultValue?: string; invalid: boolean; placeholder?: string; onChange?: (value: string) => void }) {
  const common = { id, name: field.name, defaultValue, "aria-invalid": invalid || undefined, "aria-describedby": invalid ? `${id}-error` : undefined, required: false };
  if (field.kind === "select") {
    return (
      <Select {...common} className={control}>
        <option value="">Choose…</option>
        {field.options?.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
    );
  }
  if (field.kind === "textarea") return <Textarea {...common} rows={2} maxLength={field.max} className="min-h-20" />;
  if (field.kind === "date") return <Input {...common} type="date" className={control} />;
  return (
    <Input
      {...common}
      type="text"
      autoComplete="off"
      maxLength={field.max}
      placeholder={placeholder ?? field.placeholder}
      className={control}
      onChange={onChange ? (e) => onChange(e.target.value) : undefined}
    />
  );
}

/**
 * The guest register form, built from the field list in src/config/guest-register.ts. Used at check-in (Today screen)
 * and on the booking page. `onSaved` runs after a successful save (e.g. to go on and check the guests in).
 * An Admin can skip the register with a reason instead (`canSkip`); Staff never see that option.
 */
export function RegisterForm({
  reservationId,
  guestName,
  rooms,
  initial,
  canSkip,
  submitLabel,
  onSaved,
  onCancel,
}: {
  reservationId: string;
  guestName: string;
  rooms: RegisterRoom[];
  initial?: RegisterInitial;
  canSkip: boolean;
  submitLabel: string;
  onSaved: (message: string) => void | Promise<void>;
  onCancel?: () => void;
}) {
  const uid = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [nationality, setNationality] = useState(initial?.values.nationality ?? "");
  const [extras, setExtras] = useState<ExtraRow[]>(() =>
    (initial?.extras ?? []).map((e, i) => ({ key: `e${i}`, id: e.id, bookingId: e.bookingId, name: e.name, nationality: e.nationality, idType: e.idType, idNumber: "", hasIdNumber: e.hasIdNumber })),
  );
  const [counter, setCounter] = useState(extras.length);
  const [skipping, setSkipping] = useState(false);
  const foreign = isForeign(nationality);
  const fid = (name: string) => `${uid}-${name}`;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const form = formRef.current;
    if (!form) return;
    const data = new FormData(form);
    data.set("reservationId", reservationId);
    data.set("extras", JSON.stringify(extras.map((row) => ({ id: row.id, bookingId: row.bookingId, name: row.name, nationality: row.nationality, idType: row.idType, idNumber: row.idNumber }))));
    start(async () => {
      setError(null);
      setErrors({});
      const result = await saveRegistrationAction(null, data);
      if (!result.ok) {
        setError(result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }
      await onSaved(result.message);
    });
  };

  const skip = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    data.set("reservationId", reservationId);
    start(async () => {
      setError(null);
      setErrors({});
      const result = await skipRegistrationAction(null, data);
      if (!result.ok) {
        setError(result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }
      await onSaved(result.message);
    });
  };

  const addExtra = (bookingId: string) => {
    setExtras((rows) => [...rows, { key: `e${counter}`, bookingId, name: "", nationality: "", idType: "", idNumber: "", hasIdNumber: false }]);
    setCounter((n) => n + 1);
  };
  const patchExtra = (key: string, patch: Partial<ExtraRow>) => setExtras((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const extraError = (index: number, name: string) => errors[`extras.${index}.${name}`] ?? (name === "" ? errors[`extras.${index}`] : undefined);

  return (
    <div className="space-y-4">
      <form ref={formRef} onSubmit={submit} className="space-y-4" noValidate>
        <p className="text-sm text-charcoal">
          Main guest: <strong>{guestName}</strong>
        </p>
        {error && !skipping && <FormMessage type="error">{error}</FormMessage>}

        <div className="grid gap-4 sm:grid-cols-2">
          {MAIN_GUEST_FIELDS.filter((f) => !f.foreignOnly || foreign).map((field) => {
            const id = fid(field.name);
            const wide = field.kind === "textarea";
            const keepNote = field.sensitive && initial?.hasIdNumber;
            return (
              <div key={field.name} className={wide ? "sm:col-span-2" : ""}>
                <Field id={id} label={field.label} error={errors[field.name]} hint={keepNote ? "An ID number is saved. Leave blank to keep it, or type a new one." : field.hint}>
                  <Control
                    field={field}
                    id={id}
                    defaultValue={field.sensitive ? "" : (initial?.values[field.name] ?? "")}
                    invalid={Boolean(errors[field.name])}
                    placeholder={keepNote ? "•••• saved" : undefined}
                    onChange={field.name === "nationality" ? setNationality : undefined}
                  />
                </Field>
              </div>
            );
          })}
        </div>
        {foreign && <p className="text-xs text-charcoal-light">Visa details are needed for foreign nationals.</p>}

        <div className="space-y-3 border-t border-forest/10 pt-3">
          <h3 className="text-sm font-medium text-charcoal">Other guests (optional)</h3>
          {rooms.map((room) => {
            const mine = extras.map((row, index) => ({ row, index })).filter(({ row }) => row.bookingId === room.bookingId);
            return (
              <details key={room.bookingId} className="rounded-md border border-forest/15" open={mine.length > 0}>
                <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm text-charcoal">
                  {room.label}
                  <span className="ml-2 text-xs text-charcoal-light">{mine.length === 0 ? "no other guests" : `${mine.length} other ${mine.length === 1 ? "guest" : "guests"}`}</span>
                </summary>
                <div className="space-y-3 border-t border-forest/10 p-3">
                  {mine.map(({ row, index }) => (
                    <div key={row.key} className="space-y-2 rounded-md bg-cream/60 p-3">
                      <div className="grid gap-3 sm:grid-cols-2">
                        {EXTRA_GUEST_FIELDS.map((f) => {
                          const id = `${fid(row.key)}-${f.name}`;
                          const value = f.name === "name" ? row.name : f.name === "nationality" ? row.nationality : f.name === "idType" ? row.idType : row.idNumber;
                          const set = (v: string) => patchExtra(row.key, { [f.name]: v } as Partial<ExtraRow>);
                          return (
                            <Field key={f.name} id={id} label={f.label} error={extraError(index, f.name)} hint={f.sensitive && row.hasIdNumber ? "Saved. Leave blank to keep." : undefined}>
                              {f.kind === "select" ? (
                                <Select id={id} value={value} onChange={(e) => set(e.target.value)} className={control}>
                                  <option value="">Choose…</option>
                                  {f.options?.map((o) => (
                                    <option key={o.value} value={o.value}>
                                      {o.label}
                                    </option>
                                  ))}
                                </Select>
                              ) : (
                                <Input id={id} value={value} maxLength={f.max} autoComplete="off" onChange={(e) => set(e.target.value)} className={control} />
                              )}
                            </Field>
                          );
                        })}
                      </div>
                      {extraError(index, "") && <p className="text-xs text-error">{extraError(index, "")}</p>}
                      <Button type="button" variant="secondary" className="min-h-11" onClick={() => setExtras((rows) => rows.filter((r) => r.key !== row.key))}>
                        Remove {row.name || "this guest"}
                      </Button>
                    </div>
                  ))}
                  {mine.length < MAX_EXTRA_GUESTS_PER_ROOM && (
                    <Button type="button" variant="secondary" className="min-h-11" onClick={() => addExtra(room.bookingId)}>
                      Add a guest to this room
                    </Button>
                  )}
                </div>
              </details>
            );
          })}
        </div>

        <p className="text-xs text-charcoal-light">{ID_PHOTO_NOTE}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending} className="min-h-11 px-5">
            {pending && !skipping ? "Saving…" : submitLabel}
          </Button>
          {onCancel && (
            <Button type="button" variant="secondary" onClick={onCancel} className="min-h-11 px-5">
              Cancel
            </Button>
          )}
        </div>
      </form>

      {canSkip && !initial && (
        <div className="border-t border-forest/10 pt-3">
          {!skipping ? (
            <Button type="button" variant="ghost" className="min-h-11" onClick={() => setSkipping(true)}>
              Skip the register (Admin)
            </Button>
          ) : (
            <form onSubmit={skip} className="space-y-2 rounded-md border border-warning/40 bg-warning/10 p-3" noValidate>
              <p className="text-sm text-charcoal">For an emergency check-in. The reason is recorded, and the register can still be completed later.</p>
              {error && <FormMessage type="error">{error}</FormMessage>}
              <Field id={fid("reason")} label="Reason for skipping" error={errors.reason}>
                <Input id={fid("reason")} name="reason" maxLength={300} autoComplete="off" className={control} />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={pending} className="min-h-11 px-5">
                  {pending ? "Saving…" : "Skip and continue"}
                </Button>
                <Button type="button" variant="secondary" className="min-h-11 px-5" onClick={() => setSkipping(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
