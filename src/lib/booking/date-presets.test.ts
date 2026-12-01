import { describe, expect, it } from "vitest";
import { BLOCK_LABELS, datePresets, isPastDate, parseTypedDate, pastDateNote, rangeLabel, weekendRange } from "./date-presets";
import { validateStay } from "./rules";
import { parseDateOnly } from "./dates";

// 2026-12-01 is a Tuesday.
describe("datePresets", () => {
  const byId = (today: string, checkIn?: string) => Object.fromEntries(datePresets(today, checkIn).map((p) => [p.id, p]));

  it("tonight is today to tomorrow, one night", () => {
    expect(byId("2026-12-01").tonight).toMatchObject({ checkIn: "2026-12-01", checkOut: "2026-12-02" });
  });

  it("2 and 3 nights start today, or at the check-in already chosen", () => {
    expect(byId("2026-12-01")["nights-2"]).toMatchObject({ checkIn: "2026-12-01", checkOut: "2026-12-03" });
    expect(byId("2026-12-01")["nights-3"]).toMatchObject({ checkIn: "2026-12-01", checkOut: "2026-12-04" });
    expect(byId("2026-12-01", "2026-12-10")["nights-3"]).toMatchObject({ checkIn: "2026-12-10", checkOut: "2026-12-13" });
    expect(byId("2026-12-01", "not a date")["nights-2"].checkIn).toBe("2026-12-01");
  });

  it("roll over month and year ends", () => {
    expect(byId("2026-12-31")["nights-2"].checkOut).toBe("2027-01-02");
    expect(byId("2026-12-31").tonight.checkOut).toBe("2027-01-01");
  });

  it("is empty for a bad date", () => expect(datePresets("nope")).toEqual([]));

  it("has the four presets in order", () => {
    expect(datePresets("2026-12-01").map((p) => p.id)).toEqual(["tonight", "nights-2", "nights-3", "weekend"]);
  });
});

describe("weekendRange", () => {
  it("is Friday to Sunday on a weekday", () => {
    expect(weekendRange("2026-12-01")).toEqual({ checkIn: "2026-12-04", checkOut: "2026-12-06" }); // Tue
    expect(weekendRange("2026-12-04")).toEqual({ checkIn: "2026-12-04", checkOut: "2026-12-06" }); // Fri
  });
  it("is the rest of the weekend on Saturday and Sunday", () => {
    expect(weekendRange("2026-12-05")).toEqual({ checkIn: "2026-12-05", checkOut: "2026-12-06" }); // Sat
    expect(weekendRange("2026-12-06")).toEqual({ checkIn: "2026-12-06", checkOut: "2026-12-07" }); // Sun
  });
});

describe("past dates", () => {
  it("are noted, not blocked", () => {
    expect(isPastDate("2026-11-30", "2026-12-01")).toBe(true);
    expect(isPastDate("2026-12-01", "2026-12-01")).toBe(false);
    expect(pastDateNote("2026-11-20", "2026-12-01")).toMatch(/Past date/);
    expect(pastDateNote("2026-12-02", "2026-12-01")).toBeNull();
    expect(pastDateNote("", "2026-12-01")).toBeNull();
  });

  it("staff may enter a stay that started in the past; guests may not (the server rule the picker relies on)", () => {
    const today = parseDateOnly("2026-12-01")!;
    const stay = { checkIn: "2026-11-28", checkOut: "2026-11-30", adults: 1, children: 0 };
    expect(validateStay(stay, { today, publicRequest: false }).ok).toBe(true);
    expect(validateStay(stay, { today, publicRequest: true }).ok).toBe(false);
  });
});

describe("parseTypedDate", () => {
  it("reads the common formats", () => {
    expect(parseTypedDate("2026-12-01", "2026-12-01")).toBe("2026-12-01");
    expect(parseTypedDate("1 Dec", "2026-12-01")).toBe("2026-12-01");
    expect(parseTypedDate("3 december 2027", "2026-12-01")).toBe("2027-12-03");
    expect(parseTypedDate("1/12/2026", "2026-12-01")).toBe("2026-12-01");
    expect(parseTypedDate("  05-01-2027 ", "2026-12-01")).toBe("2027-01-05");
  });
  it("rejects what is not a real date", () => {
    for (const bad of ["", "31 Feb", "32/1/2026", "hello", "1 Foo", "2026-13-01"]) expect(parseTypedDate(bad, "2026-12-01")).toBeNull();
  });
});

describe("rangeLabel", () => {
  it("shows dates and nights", () => {
    expect(rangeLabel("2026-12-01", "2026-12-03")).toBe("1 Dec → 3 Dec · 2 nights");
    expect(rangeLabel("2026-12-01", "2026-12-02")).toBe("1 Dec → 2 Dec · 1 night");
    expect(rangeLabel("2026-12-30", "2027-01-02")).toBe("30 Dec 2026 → 2 Jan 2027 · 3 nights");
    expect(rangeLabel("2026-12-01", "")).toBe("1 Dec 2026 → Check-out");
    expect(rangeLabel("", "")).toBeNull();
  });
  it("block dates keep their own wording", () => expect(BLOCK_LABELS.checkOut).toBe("Available again on"));
});
