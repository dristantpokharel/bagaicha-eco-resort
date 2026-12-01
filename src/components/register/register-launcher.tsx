"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { RegisterForm, type RegisterInitial, type RegisterRoom } from "./register-form";

/**
 * A button that opens the guest register in a sheet (a full-screen panel on phones). `afterSave` can carry on with
 * check-in once the register is saved. The page refreshes itself afterwards.
 */
export function RegisterLauncher({
  reservationId,
  guestName,
  rooms,
  initial,
  canSkip,
  label,
  title = "Guest register",
  submitLabel = "Save register",
  variant = "primary",
  ariaLabel,
  afterSave,
  children,
}: {
  reservationId: string;
  guestName: string;
  rooms: RegisterRoom[];
  initial?: RegisterInitial;
  canSkip: boolean;
  label: string;
  title?: string;
  submitLabel?: string;
  variant?: "primary" | "secondary";
  ariaLabel?: string;
  /** Runs after the register is saved; may return a message to show. */
  afterSave?: () => Promise<string | void>;
  children?: ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  return (
    <div className="min-w-0">
      <Button type="button" variant={variant} onClick={() => setOpen(true)} aria-label={ariaLabel} className="min-h-11 px-4">
        {label}
      </Button>
      {note && (
        <p role="status" className="mt-1 text-sm text-success">
          {note}
        </p>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} label={title} placement="palette">
        <div className="flex items-center justify-between gap-3 border-b border-forest/10 px-4 py-3">
          <h2 className="font-display text-lg text-forest">{title}</h2>
          <button type="button" onClick={() => setOpen(false)} className="min-h-11 rounded-md px-3 text-sm text-forest hover:bg-forest/5">
            Close
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {children}
          <RegisterForm
            reservationId={reservationId}
            guestName={guestName}
            rooms={rooms}
            initial={initial}
            canSkip={canSkip}
            submitLabel={submitLabel}
            onCancel={() => setOpen(false)}
            onSaved={async (message) => {
              const more = await afterSave?.();
              setNote(more || message);
              setOpen(false);
              router.refresh();
            }}
          />
        </div>
      </Sheet>
    </div>
  );
}
