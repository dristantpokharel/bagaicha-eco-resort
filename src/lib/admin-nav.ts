import { can, type Permission } from "@/lib/auth/permissions";
import type { Role } from "@/generated/prisma/enums";

export type AdminSection = {
  href: string;
  label: string;
  /** Required to see the nav item and open the page. Omitted = any signed-in user. */
  permission?: Permission;
  /** Build phase that delivers the page (docs/spec.md §4). */
  phase?: number;
};

/** Admin sections. Pages read their permission from here too. */
export const ADMIN_SECTIONS = {
  dashboard: { href: "/admin", label: "Today" },
  bookings: { href: "/admin/bookings", label: "Bookings", permission: "bookings.manage" },
  invoices: { href: "/admin/invoices", label: "Invoices", permission: "invoices.view" },
  calendar: { href: "/admin/bookings/calendar", label: "Calendar", permission: "bookings.manage" },
  guests: { href: "/admin/guests", label: "Guests", permission: "bookings.manage" },
  enquiries: { href: "/admin/enquiries", label: "Enquiries", permission: "enquiries.manage" },
  housekeeping: { href: "/admin/housekeeping", label: "Housekeeping", permission: "housekeeping.work" },
  rooms: { href: "/admin/rooms", label: "Rooms", permission: "rooms.manage", phase: 2 },
  inventory: { href: "/admin/inventory", label: "Inventory", permission: "inventory.recordMovements" },
  content: { href: "/admin/content", label: "Content", permission: "content.manage", phase: 5 },
  media: { href: "/admin/media", label: "Media", permission: "media.manage", phase: 2 },
  users: { href: "/admin/users", label: "Users", permission: "users.manage" },
  alerts: { href: "/admin/alerts", label: "Alerts", permission: "alerts.manage" },
  activityLog: { href: "/admin/activity", label: "Activity log", permission: "activityLog.view" },
  profile: { href: "/admin/profile", label: "Your profile" },
} as const satisfies Record<string, AdminSection>;

export type AdminSectionKey = keyof typeof ADMIN_SECTIONS;

/** Navigation groups, in order. */
export const NAV_GROUPS: readonly { label: string; keys: readonly AdminSectionKey[] }[] = [
  { label: "Front desk", keys: ["dashboard", "bookings", "calendar", "invoices", "housekeeping", "guests", "enquiries"] },
  { label: "Property", keys: ["rooms", "inventory"] },
  { label: "Website", keys: ["content", "media"] },
  { label: "Settings", keys: ["users", "alerts", "activityLog", "profile"] },
];

/** The phone tab bar; everything else sits behind "More". */
export const TAB_KEYS: readonly AdminSectionKey[] = ["dashboard", "bookings", "calendar", "inventory"];

/** Each group's accent (a token in globals.css) and the dot shape that marks it, so color is never the only cue. */
export type GroupAccent = "front" | "property" | "website" | "settings";
export type DotShape = "circle" | "square" | "diamond" | "triangle";

export const GROUP_ACCENTS: Record<string, { accent: GroupAccent; dot: DotShape }> = {
  "Front desk": { accent: "front", dot: "circle" },
  Property: { accent: "property", dot: "square" },
  Website: { accent: "website", dot: "diamond" },
  Settings: { accent: "settings", dot: "triangle" },
};

/** The accent of the group a section belongs to. */
export function accentOf(key: AdminSectionKey): { accent: GroupAccent; dot: DotShape } {
  const group = NAV_GROUPS.find((g) => g.keys.includes(key));
  return GROUP_ACCENTS[group?.label ?? "Front desk"];
}

export type NavItem = { key: AdminSectionKey; href: string; label: string };
export type NavGroup = { label: string; accent: GroupAccent; dot: DotShape; items: NavItem[] };

const allowed = (role: Role, section: AdminSection) => !section.permission || can(role, section.permission);

/** Groups with only the items this role can open; groups left empty are dropped. */
export function visibleNavGroups(role: Role): NavGroup[] {
  return NAV_GROUPS.map((group) => ({
    label: group.label,
    ...GROUP_ACCENTS[group.label],
    items: group.keys
      .filter((key) => allowed(role, ADMIN_SECTIONS[key]))
      .map((key) => ({ key, href: ADMIN_SECTIONS[key].href, label: ADMIN_SECTIONS[key].label })),
  })).filter((group) => group.items.length > 0);
}

/** The tab bar items this role can open, and the remaining items (by group) for the More sheet. */
export function phoneNav(role: Role): { tabs: NavItem[]; more: NavGroup[] } {
  const groups = visibleNavGroups(role);
  const items = groups.flatMap((g) => g.items);
  const tabs = TAB_KEYS.flatMap((key) => items.filter((item) => item.key === key));
  const inTabs = new Set(tabs.map((t) => t.key));
  const more = groups
    .map((g) => ({ ...g, items: g.items.filter((item) => !inTabs.has(item.key)) }))
    .filter((g) => g.items.length > 0);
  return { tabs, more };
}

/**
 * The nav item for the current page: the longest href that is the path or a parent of it, so
 * /admin/bookings/calendar highlights Calendar, not Bookings, and /admin only matches itself.
 */
export function activeHref(pathname: string, hrefs: readonly string[]): string | null {
  let best: string | null = null;
  for (const href of hrefs) {
    const match = href === "/admin" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
    if (match && (!best || href.length > best.length)) best = href;
  }
  return best;
}
