import {
  Activity, Bell, Boxes, BrushCleaning, CalendarCheck, CalendarDays, ClipboardList, FileImage, Hotel, MessageSquare,
  PanelsTopLeft, ReceiptText, UserCircle, Users, UsersRound, type LucideIcon,
} from "lucide-react";
import type { AdminSectionKey, DotShape, GroupAccent } from "@/lib/admin-nav";

/**
 * Per-group look for the admin navigation. Every class is written out in full so Tailwind finds it; the
 * colors are the `nav-*` tokens in globals.css. Text labels always stay: the accent is an addition, and the
 * dot shape and the active item's bold weight and left border carry the meaning without color.
 */
export const ACCENT_CLASSES: Record<GroupAccent, { text: string; dot: string; tint: string; border: string; bar: string }> = {
  front: { text: "text-nav-front", dot: "bg-nav-front", tint: "bg-nav-front/10", border: "border-nav-front", bar: "bg-nav-front" },
  property: { text: "text-nav-property", dot: "bg-nav-property", tint: "bg-nav-property/12", border: "border-nav-property", bar: "bg-nav-property" },
  website: { text: "text-nav-website", dot: "bg-nav-website", tint: "bg-nav-website/10", border: "border-nav-website", bar: "bg-nav-website" },
  settings: { text: "text-nav-settings", dot: "bg-nav-settings", tint: "bg-nav-settings/10", border: "border-nav-settings", bar: "bg-nav-settings" },
};

const SHAPE: Record<DotShape, { className: string; style?: React.CSSProperties }> = {
  circle: { className: "rounded-full" },
  square: { className: "rounded-[2px]" },
  diamond: { className: "rotate-45 rounded-[1px] scale-90" },
  triangle: { className: "", style: { clipPath: "polygon(50% 0, 100% 100%, 0 100%)" } },
};

/** A small group marker. Decorative: the group's name is always written next to it. */
export function GroupDot({ accent, shape }: { accent: GroupAccent; shape: DotShape }) {
  const s = SHAPE[shape];
  return <span aria-hidden="true" className={`inline-block size-2.5 shrink-0 ${ACCENT_CLASSES[accent].dot} ${s.className}`} style={s.style} />;
}

export const NAV_ICONS: Record<AdminSectionKey, LucideIcon> = {
  dashboard: CalendarCheck,
  bookings: ClipboardList,
  invoices: ReceiptText,
  calendar: CalendarDays,
  guests: Users,
  enquiries: MessageSquare,
  housekeeping: BrushCleaning,
  rooms: Hotel,
  inventory: Boxes,
  content: PanelsTopLeft,
  media: FileImage,
  users: UsersRound,
  alerts: Bell,
  activityLog: Activity,
  profile: UserCircle,
};
