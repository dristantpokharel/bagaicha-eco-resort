"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { ActionMessage } from "@/components/ui/action-message";
import { Field, Input, Select } from "@/components/ui/form";
import { AdminDateRange } from "@/components/admin/date-range";
import type { ActionResult } from "@/lib/actions";
import { createRoomBlock, removeRoomBlock } from "./actions";

export function CreateBlockForm({ rooms, today }: { rooms: { id: string; label: string }[]; today: string }) {
  const [result, action, pending] = useActionState<ActionResult | null, FormData>(createRoomBlock, null);
  const errors = result && !result.ok ? result.fieldErrors : undefined;
  const a11y = (name: string) => ({
    "aria-invalid": errors?.[name] ? true : undefined,
    "aria-describedby": errors?.[name] ? `block-${name}-error` : undefined,
  });

  return (
    <form action={action} className="space-y-4" noValidate>
      <ActionMessage result={result} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field id="block-roomId" label="Room" error={errors?.roomId}>
          <Select id="block-roomId" name="roomId" required {...a11y("roomId")}>
            {rooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.label}
              </option>
            ))}
          </Select>
        </Field>
        <div className="sm:col-span-2">
          <AdminDateRange
            today={today}
            label="Blocked nights"
            startLabel="First blocked night"
            endLabel="Available again on"
            names={{ checkIn: "startDate", checkOut: "endDate" }}
            error={errors?.startDate ?? errors?.endDate}
            hint="Like check-out: the “available again” day is free."
          />
        </div>
        <Field id="block-reason" label="Reason" error={errors?.reason}>
          <Input id="block-reason" name="reason" required maxLength={200} placeholder="Maintenance, owner use…" {...a11y("reason")} />
        </Field>
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "Blocking…" : "Block room"}
      </Button>
    </form>
  );
}

export function RemoveBlockButton({ blockId, label }: { blockId: string; label: string }) {
  const [result, action, pending] = useActionState<ActionResult | null, FormData>(removeRoomBlock, null);
  return (
    <form action={action}>
      <input type="hidden" name="blockId" value={blockId} />
      <Button type="submit" variant="danger" size="sm" disabled={pending} aria-label={`Remove block: ${label}`}>
        {pending ? "Removing…" : "Remove"}
      </Button>
      {result && !result.ok && <p className="mt-1 text-xs text-error">{result.error}</p>}
    </form>
  );
}
