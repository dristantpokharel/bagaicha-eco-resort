"use client";

import { useEffect, useState, useTransition } from "react";
import { revealIdNumberAction } from "@/app/admin/guests/register/actions";

const SHOW_MS = 30_000;

/** The masked ID number (from the server) with a Reveal button for Admin and above. It hides again after 30 seconds. */
export function RevealId({ kind, id, masked, canReveal }: { kind: "main" | "extra"; id: string; masked: string; canReveal: boolean }) {
  const [value, setValue] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (value === null) return;
    const timer = setTimeout(() => setValue(null), SHOW_MS);
    return () => clearTimeout(timer);
  }, [value]);

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="font-mono text-sm" aria-live="polite">
        {value ?? masked}
      </span>
      {canReveal &&
        (value === null ? (
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                setError(null);
                const result = await revealIdNumberAction(kind, id);
                if (result.ok) setValue(result.value);
                else setError(result.error);
              })
            }
            className="min-h-11 rounded-md px-2 text-sm text-forest underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-forest"
          >
            {pending ? "Revealing…" : "Reveal"}
          </button>
        ) : (
          <button type="button" onClick={() => setValue(null)} className="min-h-11 rounded-md px-2 text-sm text-forest underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-forest">
            Hide
          </button>
        ))}
      {error && <span className="text-xs text-error">{error}</span>}
    </span>
  );
}
