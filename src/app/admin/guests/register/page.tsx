import Link from "next/link";
import { db } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth";
import { logActivity } from "@/lib/activity-log";
import { todayInResort } from "@/lib/dates";
import { formatStayDate, parseDateOnly, toDateOnlyString } from "@/lib/booking/dates";
import { ID_PHOTO_NOTE } from "@/config/guest-register";
import { PageHeader } from "@/components/admin/page-header";
import { Button } from "@/components/ui/button";
import { FormMessage, Input, Label } from "@/components/ui/form";
import { PrintButton } from "@/components/register/print-button";
import { RetentionCard } from "@/components/register/retention-card";
import { parseReportRange, REPORT_HEADER, reportCells } from "@/lib/register/report";
import { countPurgeable, loadReportRows, purgeCutoff } from "@/lib/register/service";

export const metadata = { title: "Guest register" };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function GuestRegisterPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requirePagePermission("guestRegister.report");
  const sp = await searchParams;
  const today = toDateOnlyString(todayInResort());
  const monthStart = `${today.slice(0, 8)}01`;
  const parsed = parseReportRange(first(sp.from), first(sp.to), { from: monthStart, to: today });
  const full = first(sp.full) === "1";

  const settings = await db.registerSettings.findUnique({ where: { id: 1 } });
  const months = settings?.retentionMonths ?? null;
  const cutoffDate = months ? purgeCutoff(todayInResort(), months) : null;
  const counts = cutoffDate ? await countPurgeable(db, cutoffDate) : null;

  let rows: Awaited<ReturnType<typeof loadReportRows>> = [];
  if (parsed.ok) {
    rows = await loadReportRows(db, parsed.range.fromDate, parsed.range.toDate);
    // Showing full ID numbers is logged: who, the range and how many entries. Never the numbers.
    if (full) {
      await db.$transaction((tx) =>
        logActivity(tx, { userId: viewer.id, action: "register.viewedFull", entityType: "GuestRegistration", details: { from: parsed.range.from, to: parsed.range.to, entries: rows.length } }),
      );
    }
  }
  const range = parsed.ok ? parsed.range : null;

  return (
    <>
      <p className="mb-2 text-sm print:hidden">
        <Link href="/admin/guests" className="text-forest underline underline-offset-4">
          ← Guests
        </Link>
      </p>
      <PageHeader title="Guest register" description="Check-in register entries by arrival date. Admin and Superuser only." actions={range && rows.length > 0 ? <PrintButton /> : undefined} />

      <form method="get" className="mb-4 flex flex-wrap items-end gap-3 print:hidden">
        <div>
          <Label htmlFor="reg-from">From (arrival)</Label>
          <Input id="reg-from" type="date" name="from" defaultValue={range?.from ?? monthStart} className="min-h-11" />
        </div>
        <div>
          <Label htmlFor="reg-to">To</Label>
          <Input id="reg-to" type="date" name="to" defaultValue={range?.to ?? today} className="min-h-11" />
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm text-charcoal">
          <input type="checkbox" name="full" value="1" defaultChecked={full} className="size-5 accent-forest" />
          Include full ID numbers
        </label>
        <Button type="submit" className="min-h-11">
          Show
        </Button>
      </form>

      {!parsed.ok && <FormMessage type="error">{parsed.error}</FormMessage>}

      {full && (
        <div className="mb-4 border-l-4 border-warning bg-warning/10 p-3 text-sm text-charcoal print:border print:bg-transparent" role="note">
          <strong>Full ID numbers are shown.</strong> This is personal data. Keep the printout private and shred it when it is no longer needed. Showing this page is recorded.
        </div>
      )}

      {range && (
        <section aria-labelledby="register-table-heading" className="register-print">
          <h2 id="register-table-heading" className="mb-1 font-display text-lg text-forest">
            Guest register: arrivals {formatStayDate(parseDateOnly(range.from)!)} to {formatStayDate(parseDateOnly(range.to)!)}
          </h2>
          <p className="mb-3 text-sm text-charcoal-light">
            {rows.length} {rows.length === 1 ? "entry" : "entries"}. {full ? "Full ID numbers." : "ID numbers are masked."} {ID_PHOTO_NOTE}
          </p>
          {rows.length === 0 ? (
            <p className="text-sm text-charcoal-light">No register entries for arrivals in this range.</p>
          ) : (
            <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full border-collapse text-left text-xs print:text-[8pt]">
                <thead>
                  <tr className="border-b border-forest/30 bg-cream/70">
                    {REPORT_HEADER.map((h) => (
                      <th key={h} scope="col" className="px-2 py-1.5 font-semibold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.flatMap((row) => reportCells(row, full).map((cells, i) => (
                    <tr key={`${row.reference}-${i}`} className="border-b border-forest/10 align-top [break-inside:avoid]">
                      {cells.map((cell, c) => (
                        <td key={c} className={`px-2 py-1.5 ${i > 0 ? "text-charcoal-light" : ""}`}>
                          {cell}
                        </td>
                      ))}
                    </tr>
                  )))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {range && (
        <section aria-labelledby="export-heading" className="mt-8 rounded-lg border border-forest/10 bg-white p-5 print:hidden">
          <h2 id="export-heading" className="mb-1 font-display text-lg text-forest">
            Download CSV
          </h2>
          <div className="mb-3 border-l-4 border-warning bg-warning/10 p-3 text-sm text-charcoal" role="note">
            <strong>This file holds personal data.</strong> Store it securely, do not email or share it, and delete it when you no longer need it. Each download is recorded.
          </div>
          <form method="get" action="/admin/guests/register/export" className="space-y-3">
            <input type="hidden" name="from" value={range.from} />
            <input type="hidden" name="to" value={range.to} />
            <label className="flex min-h-11 items-center gap-2 text-sm text-charcoal">
              <input type="checkbox" name="full" value="1" className="size-5 accent-forest" />
              Include full ID numbers (otherwise masked)
            </label>
            <label className="flex items-start gap-2 text-sm text-charcoal">
              <input type="checkbox" name="confirm" value="1" required className="mt-0.5 size-5 accent-forest" />
              <span>I understand this file contains personal data. (Needed for full ID numbers.)</span>
            </label>
            <Button type="submit" variant="secondary" className="min-h-11">
              Download CSV
            </Button>
          </form>
        </section>
      )}

      <RetentionCard months={months} cutoff={cutoffDate ? toDateOnlyString(cutoffDate) : null} counts={counts} />
    </>
  );
}
