"use server";

import { requirePermission } from "@/lib/auth";
import { runAction, type ActionResult } from "@/lib/actions";
import { hitRateLimit } from "@/lib/rate-limit";
import { sendTestMessage } from "@/lib/notify/notify";

/** Admin and Superuser: sends one test message and reports Telegram's answer (success or its error text). */
export async function sendTestMessageAction(): Promise<ActionResult> {
  return runAction(async () => {
    const actor = await requirePermission("alerts.manage");
    const limit = await hitRateLimit("notifyTest", actor.id);
    if (!limit.allowed) return { ok: false, error: "Too many test messages. Please wait a few minutes." };
    const result = await sendTestMessage();
    if (!result) return { ok: false, error: "Telegram is not set up: TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID must both be set on this site." };
    if (result.ok) return { ok: true, message: "Test message sent. Check the Telegram chat." };
    const detail = result.description ?? (result.reason === "unreachable" ? "Telegram could not be reached (timed out or no connection)." : "No details were given.");
    return { ok: false, error: `Telegram refused the message${result.status ? ` (HTTP ${result.status})` : ""}: ${detail}` };
  });
}
