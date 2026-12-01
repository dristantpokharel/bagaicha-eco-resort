"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { ActionMessage } from "@/components/ui/action-message";
import { Field, Input } from "@/components/ui/form";
import type { ActionResult } from "@/lib/actions";
import { purgeRegisterAction, saveRetentionAction } from "@/app/admin/guests/register/actions";

/** Retention period and the manual purge. Nothing is removed unless an Admin confirms a purge. */
export function RetentionCard({ months, cutoff, counts }: { months: number | null; cutoff: string | null; counts: { registrations: number; extraGuests: number } | null }) {
  const [saved, saveAction, saving] = useActionState<ActionResult | null, FormData>(saveRetentionAction, null);
  const [purged, purgeAction, purging] = useActionState<ActionResult | null, FormData>(purgeRegisterAction, null);
  const err = (r: ActionResult | null, name: string) => (r && !r.ok ? r.fieldErrors?.[name] : undefined);

  return (
    <section aria-labelledby="retention-heading" className="mt-8 rounded-lg border border-forest/10 bg-white p-5 print:hidden">
      <h2 id="retention-heading" className="mb-1 font-display text-lg text-forest">
        Retention
      </h2>
      <p className="mb-4 text-sm text-charcoal-light">
        How long register entries are kept after a stay ends. Left blank, entries are kept until you purge them by hand. Check the local rules before you set it.
      </p>
      <form action={saveAction} className="flex flex-wrap items-end gap-3" noValidate>
        <div className="w-48">
          <Field id="retention-months" label="Keep for (months)" error={err(saved, "retentionMonths")}>
            <Input id="retention-months" name="retentionMonths" inputMode="numeric" defaultValue={months ?? ""} placeholder="Not set" className="min-h-11" />
          </Field>
        </div>
        <Button type="submit" disabled={saving} className="min-h-11">
          {saving ? "Saving…" : "Save"}
        </Button>
      </form>
      <div className="mt-2">
        <ActionMessage result={saved} />
      </div>

      <div className="mt-6 border-t border-forest/10 pt-4">
        <h3 className="text-sm font-medium text-charcoal">Purge</h3>
        {months && cutoff && counts ? (
          <form action={purgeAction} className="mt-2 space-y-3" noValidate>
            <p className="text-sm text-charcoal">
              Stays that ended before <strong>{cutoff}</strong> ({months} months ago): <strong>{counts.registrations}</strong> register {counts.registrations === 1 ? "entry" : "entries"} and{" "}
              <strong>{counts.extraGuests}</strong> extra {counts.extraGuests === 1 ? "guest" : "guests"} would be deleted. This cannot be undone.
            </p>
            <label className="flex items-start gap-2 text-sm text-charcoal">
              <input type="checkbox" name="confirm" className="mt-0.5 size-5 accent-forest" />
              <span>I understand these entries will be permanently deleted.</span>
            </label>
            {err(purged, "confirm") && <p className="text-xs text-error">{err(purged, "confirm")}</p>}
            <Button type="submit" variant="danger" disabled={purging || counts.registrations === 0} className="min-h-11">
              {purging ? "Purging…" : "Purge now"}
            </Button>
            <ActionMessage result={purged} />
          </form>
        ) : (
          <p className="mt-2 text-sm text-charcoal-light">Set a retention period above to see what a purge would remove.</p>
        )}
      </div>
    </section>
  );
}
