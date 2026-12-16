/**
 * Telegram Bot API sendMessage. The token appears only in the request URL: it is never logged, stored or returned.
 * Never throws.
 */
const TIMEOUT_MS = 5_000;
export const RETRY_DELAY_MS = 300;
const MAX_RETRY_AFTER_MS = 2_000;

export const TEST_PREFIX = "[TEST] ";

export type TelegramResult =
  | { ok: true }
  | { ok: false; reason: "rejected" | "unreachable"; status?: number; /** Telegram's own error text, e.g. "chat not found". */ description?: string };

/** Both variables must be set; otherwise alerts are skipped silently. */
export function telegramConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim() && process.env.TELEGRAM_CHAT_ID?.trim());
}

/** Staging and dev: SITE_ENV or EMAIL_DEV_TO is set. Read on every call. */
export function isTestEnvironment(): boolean {
  return Boolean(process.env.SITE_ENV?.trim()) || Boolean(process.env.EMAIL_DEV_TO?.trim());
}

/** Text safe to show or log: single line, capped, and with the bot token removed in case it was echoed. */
export function safeDescription(text: unknown, token: string | undefined): string | undefined {
  if (typeof text !== "string") return undefined;
  let clean = text;
  if (token) clean = clean.split(token).join("[token]");
  clean = clean.replace(/\d{6,}:[A-Za-z0-9_-]{20,}/g, "[token]").replace(/\s+/g, " ").trim().slice(0, 200);
  return clean || undefined;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Attempt = { result: TelegramResult; retryable: boolean; retryAfterMs?: number };

async function attempt(token: string, chatId: string, text: string): Promise<Attempt> {
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) return { result: { ok: true }, retryable: false };
    const body = (await response.json().catch(() => null)) as { description?: unknown; parameters?: { retry_after?: unknown } } | null;
    const seconds = body?.parameters?.retry_after;
    return {
      result: { ok: false, reason: "rejected", status: response.status, description: safeDescription(body?.description, token) },
      retryable: response.status === 429 || response.status >= 500,
      retryAfterMs: response.status === 429 && typeof seconds === "number" && Number.isFinite(seconds) ? seconds * 1000 : undefined,
    };
  } catch {
    return { result: { ok: false, reason: "unreachable" }, retryable: true };
  }
}

/**
 * Sends one plain-text message, with [TEST] in front on staging and dev. A network error, a 5xx or a 429 gets
 * one retry; anything else (a wrong chat id, a bad token) fails at once. Returns null when not configured.
 */
export async function sendTelegram(text: string): Promise<TelegramResult | null> {
  if (!telegramConfigured()) return null;
  const token = process.env.TELEGRAM_BOT_TOKEN!.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID!.trim();
  const message = isTestEnvironment() ? `${TEST_PREFIX}${text}` : text;

  const first = await attempt(token, chatId, message);
  if (first.result.ok || !first.retryable) return first.result;
  if (first.retryAfterMs !== undefined && first.retryAfterMs > MAX_RETRY_AFTER_MS) return first.result;
  await sleep(first.retryAfterMs ?? RETRY_DELAY_MS);
  return (await attempt(token, chatId, message)).result;
}
