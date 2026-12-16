import { requirePagePermission } from "@/lib/auth";
import { ADMIN_SECTIONS } from "@/lib/admin-nav";
import { PageHeader } from "@/components/admin/page-header";
import { isTestEnvironment, telegramConfigured } from "@/lib/notify/telegram";
import { TestButton } from "./test-button";

export const metadata = { title: "Alerts" };

export default async function AlertsPage() {
  await requirePagePermission(ADMIN_SECTIONS.alerts.permission);
  const configured = telegramConfigured();
  const test = isTestEnvironment();
  return (
    <>
      <PageHeader title="Alerts" description="Telegram messages for new booking requests, new enquiries and cancelled reservations." />
      <section aria-labelledby="telegram-heading" className="max-w-2xl rounded-lg border border-forest/10 bg-white p-6">
        <h2 id="telegram-heading" className="mb-2 font-display text-lg text-forest">
          Telegram
        </h2>
        <p className="mb-1 text-sm text-charcoal">
          Status: <strong>{configured ? "set up" : "not set up"}</strong>
        </p>
        <p className="mb-4 text-sm text-charcoal-light">
          {configured
            ? "Alerts are sent when something happens. A message that can't be delivered is recorded in the activity log and never affects the booking or its email."
            : "Alerts are skipped until TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are set in this site's environment."}
        </p>
        {test && <p className="mb-4 text-sm text-charcoal-light">This is a test site: messages start with [TEST].</p>}
        <TestButton configured={configured} />
      </section>
    </>
  );
}
