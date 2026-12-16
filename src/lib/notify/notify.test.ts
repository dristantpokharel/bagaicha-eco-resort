import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseDateOnly } from "@/lib/booking/dates";
import { can } from "@/lib/auth/permissions";

type Row = Record<string, unknown>;
const state = vi.hoisted(() => ({
  reservation: null as Row | null,
  enquiry: null as Row | null,
  logs: [] as Row[],
  queries: 0,
}));

vi.mock("@/lib/db", () => {
  const db = {
    reservation: { findUnique: async () => (state.queries++, state.reservation) },
    enquiry: { findUnique: async () => (state.queries++, state.enquiry) },
    activityLog: { create: async ({ data }: { data: Row }) => void state.logs.push(data) },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(db),
  };
  return { db };
});

import { formatEnquiryAlert, formatReservationAlert, firstName } from "./format";
import { notifyTelegram, sendTestMessage } from "./notify";
import { safeDescription, sendTelegram } from "./telegram";

const TOKEN = "123456789:AAFakeTokenForTestsOnly_abcdefghijklmnop";
const sent: { url: string; body: { chat_id: string; text: string } }[] = [];

function mockFetch(...responses: (Response | Error)[]) {
  const queue = [...responses];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: { body: string }) => {
      sent.push({ url, body: JSON.parse(init.body) });
      const next = queue.shift() ?? new Response("{}", { status: 200 });
      if (next instanceof Error) throw next;
      return next;
    }),
  );
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

const reservation = (over: Row = {}): Row => ({
  reference: "BG-2026-000123",
  guestName: "Sita Kumari Rai",
  guestEmail: "sita-secret@example.com",
  guestPhone: "+9779800099999",
  guestCountry: "Narnia",
  specialRequests: "ALLERGY-CANARY",
  internalNotes: "NOTES-CANARY",
  checkIn: parseDateOnly("2027-01-03"),
  checkOut: parseDateOnly("2027-01-05"),
  bookings: [
    { status: "PENDING", totalPriceNpr: 9000 },
    { status: "PENDING", totalPriceNpr: 15000 },
  ],
  ...over,
});

beforeEach(() => {
  sent.length = 0;
  state.reservation = reservation();
  state.enquiry = { name: "Hari Thapa", type: "EVENT", email: "hari@example.com", phone: "9800", message: "MESSAGE-CANARY" };
  state.logs = [];
  state.queries = 0;
  vi.stubEnv("TELEGRAM_BOT_TOKEN", TOKEN);
  vi.stubEnv("TELEGRAM_CHAT_ID", "-1001");
  vi.stubEnv("SITE_ENV", "");
  vi.stubEnv("EMAIL_DEV_TO", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("formatting", () => {
  const data = { reference: "BG-2026-000123", guestName: "Sita Kumari Rai", checkIn: parseDateOnly("2027-01-03")!, checkOut: parseDateOnly("2027-01-05")!, rooms: 2, totalPriceNpr: 24000, url: "https://x.test/admin/bookings/r1" };

  it("shows event, reference, first name, dates, rooms, total and the admin link", () => {
    expect(formatReservationAlert("request", data)).toBe("New booking request BG-2026-000123\nSita · 3 Jan → 5 Jan · 2 nights · 2 rooms · NPR 24,000\nhttps://x.test/admin/bookings/r1");
    expect(formatReservationAlert("cancellation", { ...data, rooms: 1 })).toContain("Booking cancelled BG-2026-000123");
    expect(formatReservationAlert("cancellation", { ...data, rooms: 1 })).toContain("1 room ·");
  });

  it("formats an enquiry with its type and first name only", () => {
    expect(formatEnquiryAlert({ guestName: "Hari Thapa", typeLabel: "Event", url: "https://x.test/admin/enquiries" })).toBe("New enquiry (Event)\nFrom Hari\nhttps://x.test/admin/enquiries");
  });

  it("takes one short line as the first name", () => {
    expect(firstName("  Sita\nRai ")).toBe("Sita");
    expect(firstName("")).toBe("Guest");
    expect(firstName("A".repeat(80))).toHaveLength(30);
  });
});

describe("no sensitive data", () => {
  it("never puts a phone, email, country, request, note or token in a message", async () => {
    mockFetch();
    await notifyTelegram("request", "r1");
    await notifyTelegram("enquiry", "e1");
    expect(sent).toHaveLength(2);
    for (const { body } of sent) {
      for (const secret of ["sita-secret", "hari@example", "9779800099999", "9800", "Narnia", "ALLERGY-CANARY", "NOTES-CANARY", "MESSAGE-CANARY", "Kumari", "Thapa", TOKEN]) {
        expect(body.text).not.toContain(secret);
      }
    }
  });

  it("uses the bot token only in the request URL", async () => {
    mockFetch();
    await notifyTelegram("request", "r1");
    expect(sent[0].url).toBe(`https://api.telegram.org/bot${TOKEN}/sendMessage`);
    expect(sent[0].body.chat_id).toBe("-1001");
  });
});

describe("missing configuration", () => {
  it.each(["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"])("skips silently without %s: no query, no request, no log", async (name) => {
    vi.stubEnv(name, "");
    mockFetch();
    await expect(notifyTelegram("request", "r1")).resolves.toBe("skipped");
    expect(fetch).not.toHaveBeenCalled();
    expect(state.queries).toBe(0);
    expect(state.logs).toHaveLength(0);
  });

  it("the test button reports not set up (null) rather than failing", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "");
    mockFetch();
    await expect(sendTestMessage()).resolves.toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("staging and dev", () => {
  it("adds [TEST] when SITE_ENV is set", async () => {
    vi.stubEnv("SITE_ENV", "staging");
    mockFetch();
    await notifyTelegram("request", "r1");
    expect(sent[0].body.text.startsWith("[TEST] New booking request")).toBe(true);
  });

  it("adds [TEST] when EMAIL_DEV_TO is set", async () => {
    vi.stubEnv("EMAIL_DEV_TO", "dev@example.test");
    mockFetch();
    await sendTelegram("hello");
    expect(sent[0].body.text).toBe("[TEST] hello");
  });

  it("adds nothing in production", async () => {
    mockFetch();
    await sendTelegram("hello");
    expect(sent[0].body.text).toBe("hello");
  });
});

describe("failure isolation", () => {
  it("a network error never throws, is logged without the token, and is retried once", async () => {
    mockFetch(new Error(`boom ${TOKEN}`), new Error(`boom ${TOKEN}`));
    await expect(notifyTelegram("request", "r1")).resolves.toBe("failed");
    expect(sent).toHaveLength(2);
    expect(state.logs).toHaveLength(1);
    expect(state.logs[0]).toMatchObject({ action: "telegram.failed", entityType: "Reservation", entityId: "r1" });
    expect(JSON.stringify(state.logs)).not.toContain(TOKEN);
    expect(JSON.stringify(state.logs)).not.toContain("boom");
  });

  it("a 500 is retried once and succeeds on the second try", async () => {
    mockFetch(json(500, {}), json(200, { ok: true }));
    await expect(notifyTelegram("enquiry", "e1")).resolves.toBe("sent");
    expect(sent).toHaveLength(2);
    expect(state.logs).toHaveLength(0);
  });

  it("a 400 (wrong chat id) is not retried and is logged with Telegram's text", async () => {
    mockFetch(json(400, { ok: false, description: "Bad Request: chat not found" }));
    await expect(notifyTelegram("request", "r1")).resolves.toBe("failed");
    expect(sent).toHaveLength(1);
    expect(state.logs[0].details).toMatchObject({ event: "request", reason: "rejected", status: 400, description: "Bad Request: chat not found" });
  });

  it("a database error while building the message does not throw", async () => {
    state.reservation = null;
    mockFetch();
    await expect(notifyTelegram("request", "gone")).resolves.toBe("skipped");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("redacts the token from any text Telegram returns", () => {
    expect(safeDescription(`bad ${TOKEN} here`, TOKEN)).toBe("bad [token] here");
    expect(safeDescription("x 987654321:ZZZZZZZZZZZZZZZZZZZZZZZZ y", undefined)).toBe("x [token] y");
  });
});

describe("when each alert applies", () => {
  it("a cancellation is sent only once every room is cancelled", async () => {
    mockFetch();
    state.reservation = reservation({ bookings: [{ status: "CANCELLED", totalPriceNpr: 9000 }, { status: "CONFIRMED", totalPriceNpr: 15000 }] });
    await expect(notifyTelegram("cancellation", "r1")).resolves.toBe("skipped");
    state.reservation = reservation({ bookings: [{ status: "CANCELLED", totalPriceNpr: 9000 }, { status: "CANCELLED", totalPriceNpr: 15000 }] });
    await expect(notifyTelegram("cancellation", "r1")).resolves.toBe("sent");
    expect(sent).toHaveLength(1);
    expect(sent[0].body.text).toContain("Booking cancelled");
    expect(sent[0].body.text).toContain("NPR 24,000");
  });
});

describe("the test button", () => {
  it("returns success, and Telegram's error text on failure", async () => {
    mockFetch(json(200, {}));
    await expect(sendTestMessage()).resolves.toEqual({ ok: true });
    mockFetch(json(401, { description: "Unauthorized" }));
    await expect(sendTestMessage()).resolves.toMatchObject({ ok: false, status: 401, description: "Unauthorized" });
  });
});

describe("permissions", () => {
  it("the alerts page and test button are for Admin and Superuser only", () => {
    expect(can("SUPERUSER", "alerts.manage")).toBe(true);
    expect(can("ADMIN", "alerts.manage")).toBe(true);
    expect(can("STAFF", "alerts.manage")).toBe(false);
  });
});
