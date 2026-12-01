import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { AuthorizationError } from "@/lib/auth/session";
import { logActivity } from "@/lib/activity-log";
import { todayInResort } from "@/lib/dates";
import { toDateOnlyString } from "@/lib/booking/dates";
import { parseReportRange, registerCsv } from "@/lib/register/report";
import { loadReportRows } from "@/lib/register/service";

/**
 * Admin and Superuser only. `?from=&to=` (arrival dates) downloads the register as CSV. ID numbers are masked unless
 * `full=1`, which also needs `confirm=1` (the warning box on the report page). The log records the range and counts, never values.
 */
export async function GET(request: Request) {
  let actor;
  try {
    actor = await requirePermission("guestRegister.report");
  } catch (error) {
    if (error instanceof AuthorizationError) return new NextResponse("Not allowed.", { status: error.reason === "unauthenticated" ? 401 : 403 });
    throw error;
  }
  const params = new URL(request.url).searchParams;
  const today = toDateOnlyString(todayInResort());
  const parsed = parseReportRange(params.get("from") ?? undefined, params.get("to") ?? undefined, { from: today, to: today });
  if (!parsed.ok) return new NextResponse(parsed.error, { status: 400 });
  const full = params.get("full") === "1";
  if (full && params.get("confirm") !== "1") return new NextResponse("Confirm that you understand before exporting full ID numbers.", { status: 400 });

  const rows = await loadReportRows(db, parsed.range.fromDate, parsed.range.toDate);
  await db.$transaction((tx) =>
    logActivity(tx, {
      userId: actor.id,
      action: "register.exported",
      entityType: "GuestRegistration",
      details: { from: parsed.range.from, to: parsed.range.to, entries: rows.length, fullIdNumbers: full },
    }),
  );
  return new NextResponse(registerCsv(rows, full), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="guest-register-${parsed.range.from}-to-${parsed.range.to}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
