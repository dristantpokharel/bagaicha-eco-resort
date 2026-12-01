"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { ActionMessage } from "@/components/ui/action-message";
import { Field, Textarea } from "@/components/ui/form";
import { AdminDateRange } from "@/components/admin/date-range";
import type { ActionResult } from "@/lib/actions";
import { updateReservation } from "../actions";

export type ReservationEditValues = {
  reservationId: string;
  checkIn: string;
  checkOut: string;
  specialRequests: string;
  internalNotes: string;
};

/** Dates move for every open room together. Which dates can change depends on the rooms' states; the server enforces the same. */
export function ReservationEditForm({ values, flags, today }: { values: ReservationEditValues; flags: { checkIn: boolean; checkOut: boolean }; today: string }) {
  const [result, action, pending] = useActionState<ActionResult | null, FormData>(updateReservation, null);
  const errors = result && !result.ok ? result.fieldErrors : undefined;

  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="reservationId" value={values.reservationId} />
      <ActionMessage result={result} />

      {(flags.checkIn || flags.checkOut) && (
        <AdminDateRange
          today={today}
          names={{ checkIn: "checkIn", checkOut: "checkOut" }}
          defaultValue={{ checkIn: values.checkIn, checkOut: values.checkOut }}
          lockStart={!flags.checkIn}
          lockEnd={!flags.checkOut}
          error={errors?.checkIn ?? errors?.checkOut}
          hint={!flags.checkIn ? "The guests are in, so only the check-out can change. Moves every open room." : "Moves every open room."}
        />
      )}

      <Field id="edit-requests" label="Guest's special requests" error={errors?.specialRequests}>
        <Textarea id="edit-requests" name="specialRequests" rows={3} maxLength={1000} defaultValue={values.specialRequests} />
      </Field>
      <Field id="edit-notes" label="Internal notes" error={errors?.internalNotes} hint="Only staff see these.">
        <Textarea id="edit-notes" name="internalNotes" rows={3} maxLength={2000} defaultValue={values.internalNotes} />
      </Field>

      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save changes"}
      </Button>
    </form>
  );
}
