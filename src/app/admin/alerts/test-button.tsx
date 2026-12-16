"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { ActionMessage } from "@/components/ui/action-message";
import type { ActionResult } from "@/lib/actions";
import { sendTestMessageAction } from "./actions";

export function TestButton({ configured }: { configured: boolean }) {
  const [result, action, pending] = useActionState<ActionResult | null, FormData>(() => sendTestMessageAction(), null);
  return (
    <form action={action} className="space-y-3">
      <Button type="submit" disabled={pending || !configured} className="min-h-11">
        {pending ? "Sending…" : "Send test message"}
      </Button>
      <ActionMessage result={result} />
    </form>
  );
}
