import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { accentOf, activeHref, GROUP_ACCENTS, NAV_GROUPS, phoneNav, visibleNavGroups } from "./admin-nav";

const labels = (role: Parameters<typeof visibleNavGroups>[0]) => visibleNavGroups(role).flatMap((g) => g.items.map((i) => i.label));

describe("visibleNavGroups", () => {
  it("shows a superuser everything, in group order", () => {
    expect(visibleNavGroups("SUPERUSER").map((g) => g.label)).toEqual(["Front desk", "Property", "Website", "Settings"]);
    expect(labels("SUPERUSER")).toEqual([
      "Today", "Bookings", "Calendar", "Invoices", "Housekeeping", "Guests", "Enquiries", "Rooms", "Inventory", "Content", "Media", "Users", "Alerts", "Activity log", "Your profile",
    ]);
  });

  it("hides what an admin can't open (no Users)", () => {
    expect(labels("ADMIN")).not.toContain("Users");
    expect(labels("ADMIN")).toContain("Activity log");
  });

  it("gives staff front desk, inventory and their profile only; drops empty groups", () => {
    expect(labels("STAFF")).toEqual(["Today", "Bookings", "Calendar", "Invoices", "Housekeeping", "Guests", "Enquiries", "Inventory", "Your profile"]);
    expect(visibleNavGroups("STAFF").map((g) => g.label)).toEqual(["Front desk", "Property", "Settings"]);
  });
});

describe("phoneNav", () => {
  it("puts four tabs in the bar and the rest in More, grouped, with no repeats", () => {
    const { tabs, more } = phoneNav("ADMIN");
    expect(tabs.map((t) => t.label)).toEqual(["Today", "Bookings", "Calendar", "Inventory"]);
    const moreLabels = more.flatMap((g) => g.items.map((i) => i.label));
    expect(moreLabels).toEqual(["Invoices", "Housekeeping", "Guests", "Enquiries", "Rooms", "Content", "Media", "Alerts", "Activity log", "Your profile"]);
  });

  it("keeps the profile reachable for staff", () => {
    expect(phoneNav("STAFF").more.flatMap((g) => g.items.map((i) => i.label))).toEqual(["Invoices", "Housekeeping", "Guests", "Enquiries", "Your profile"]);
  });
});

describe("activeHref", () => {
  const hrefs = ["/admin", "/admin/bookings", "/admin/bookings/calendar", "/admin/inventory"];
  it("matches /admin only exactly", () => {
    expect(activeHref("/admin", hrefs)).toBe("/admin");
    expect(activeHref("/admin/guests", hrefs)).toBeNull();
  });
  it("prefers the most specific item", () => {
    expect(activeHref("/admin/bookings/calendar", hrefs)).toBe("/admin/bookings/calendar");
    expect(activeHref("/admin/bookings/abc123", hrefs)).toBe("/admin/bookings");
    expect(activeHref("/admin/inventory/record", hrefs)).toBe("/admin/inventory");
  });
  it("doesn't match on a shared prefix", () => {
    expect(activeHref("/admin/bookingsx", hrefs)).toBeNull();
  });
});

describe("group accents", () => {
  it("gives each group its own accent and its own dot shape", () => {
    expect(new Set(Object.values(GROUP_ACCENTS).map((g) => g.accent)).size).toBe(NAV_GROUPS.length);
    expect(new Set(Object.values(GROUP_ACCENTS).map((g) => g.dot)).size).toBe(NAV_GROUPS.length);
    for (const g of NAV_GROUPS) expect(GROUP_ACCENTS[g.label]).toBeDefined();
  });

  it("carries the accent on every visible group, and on the groups left in the phone More list", () => {
    for (const g of visibleNavGroups("ADMIN")) expect(g.accent).toBe(GROUP_ACCENTS[g.label].accent);
    for (const g of phoneNav("ADMIN").more) expect(g.dot).toBe(GROUP_ACCENTS[g.label].dot);
    expect(accentOf("content").accent).toBe("website");
    expect(accentOf("dashboard").accent).toBe("front");
  });
});

/** WCAG 2.x contrast of the accent tokens, read from globals.css (the single place they are defined). */
describe("accent token contrast", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  const token = (name: string): string => {
    const m = new RegExp(`--color-${name}:\\s*([^;]+);`).exec(css);
    if (!m) throw new Error(`missing token ${name}`);
    const v = m[1].trim();
    const ref = /^var\(--color-([\w-]+)\)$/.exec(v);
    return ref ? token(ref[1]) : v;
  };
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const lum = (hex: string) => {
    const [r, g, b] = rgb(hex).map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  const tint = (hex: string, p: number) => "#" + rgb(hex).map((c) => Math.round(c * p + 255 * (1 - p)).toString(16).padStart(2, "0")).join("");

  it.each(["nav-front", "nav-property", "nav-website", "nav-settings"])("%s meets AA (4.5:1) on white and on its own tint", (name) => {
    const color = token(name);
    expect(ratio(color, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(ratio(color, tint(color, 0.12))).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps amber and red out of the navigation accents", () => {
    for (const name of ["nav-front", "nav-property", "nav-website", "nav-settings"]) {
      expect([token("warning"), token("error")]).not.toContain(token(name));
    }
  });
});
