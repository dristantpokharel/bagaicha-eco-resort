import { db } from "@/lib/db";
import { can } from "@/lib/auth";
import type { Role } from "@/generated/prisma/enums";
import { ID_PHOTO_NOTE, ID_TYPE_OPTIONS, MAIN_GUEST_FIELDS } from "@/config/guest-register";
import { decodeIdNumber } from "@/lib/register/id-storage";
import { maskIdNumber } from "@/lib/register/mask";
import { fieldText } from "@/lib/register/report";
import { RegisterLauncher } from "@/components/register/register-launcher";
import { RevealId } from "@/components/register/reveal-id";
import type { RegisterInitial } from "@/components/register/register-form";

const typeLabel = (value: string | null) => ID_TYPE_OPTIONS.find((o) => o.value === value)?.label ?? value ?? "";

/**
 * The guest register entry on a booking: masked ID numbers (Reveal for Admin and above), the other details, and the
 * form to complete or edit it. Details are read here only; nothing is copied into logs, search or emails.
 */
export async function RegisterPanel({
  reservationId,
  guestName,
  rooms,
  role,
}: {
  reservationId: string;
  guestName: string;
  rooms: { bookingId: string; label: string }[];
  role: Role;
}) {
  const entry = await db.guestRegistration.findUnique({
    where: { reservationId },
    include: { extras: { orderBy: { createdAt: "asc" } } },
  });
  const canReveal = can(role, "guestRegister.reveal");
  const canSkip = can(role, "guestRegister.skip");
  const roomLabel = (bookingId: string) => rooms.find((r) => r.bookingId === bookingId)?.label ?? "";

  const initial: RegisterInitial | undefined =
    entry && entry.status === "COMPLETED"
      ? {
          hasIdNumber: Boolean(entry.idNumber),
          values: { nationality: entry.nationality ?? "", idType: entry.idType ?? "", ...Object.fromEntries(Object.entries((entry.details ?? {}) as Record<string, string>)) },
          extras: entry.extras.map((e) => ({ id: e.id, bookingId: e.bookingId, name: e.name, nationality: e.nationality ?? "", idType: e.idType ?? "", hasIdNumber: Boolean(e.idNumber) })),
        }
      : undefined;

  return (
    <section className="rounded-lg border border-forest/10 bg-white p-5" aria-labelledby="register-heading">
      <h2 id="register-heading" className="mb-3 font-display text-lg text-forest">
        Guest register
      </h2>

      {!entry && <p className="mb-3 text-sm text-charcoal">Not completed yet. It is needed before the guests can be checked in.</p>}
      {entry?.status === "SKIPPED" && (
        <p className="mb-3 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-charcoal">
          Skipped at check-in. Reason: {entry.skipReason}. You can still complete it.
        </p>
      )}

      {entry?.status === "COMPLETED" && (
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          {MAIN_GUEST_FIELDS.filter((f) => f.name !== "idNumber" && !(f.foreignOnly && !(entry.details as Record<string, string>)[f.name])).map((f) => (
            <div key={f.name} className={f.kind === "textarea" ? "sm:col-span-2" : undefined}>
              <dt className="text-xs text-charcoal-light">{f.label}</dt>
              <dd>{fieldText({ nationality: entry.nationality, idType: entry.idType, details: (entry.details ?? {}) as Record<string, string> }, f.name) || "—"}</dd>
            </div>
          ))}
          <div>
            <dt className="text-xs text-charcoal-light">ID number</dt>
            <dd>
              {entry.idNumber ? <RevealId kind="main" id={entry.id} masked={maskIdNumber(decodeIdNumber(entry.idNumber))} canReveal={canReveal} /> : "—"}
            </dd>
          </div>
        </dl>
      )}

      {entry && entry.extras.length > 0 && (
        <div className="mt-4 border-t border-forest/10 pt-3">
          <h3 className="mb-2 text-sm font-medium text-charcoal">Other guests</h3>
          <ul className="space-y-2 text-sm">
            {entry.extras.map((e) => (
              <li key={e.id}>
                <span className="font-medium">{e.name}</span>
                <span className="text-charcoal-light"> · {roomLabel(e.bookingId)}</span>
                {(e.nationality || e.idType) && <span className="text-charcoal-light"> · {[e.nationality, typeLabel(e.idType)].filter(Boolean).join(", ")}</span>}
                {e.idNumber && (
                  <>
                    {" · "}
                    <RevealId kind="extra" id={e.id} masked={maskIdNumber(decodeIdNumber(e.idNumber))} canReveal={canReveal} />
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-start gap-3">
        <RegisterLauncher
          reservationId={reservationId}
          guestName={guestName}
          rooms={rooms}
          initial={initial}
          canSkip={canSkip}
          label={entry?.status === "COMPLETED" ? "Edit register" : "Complete register"}
          variant={entry?.status === "COMPLETED" ? "secondary" : "primary"}
        />
      </div>
      <p className="mt-3 text-xs text-charcoal-light">{ID_PHOTO_NOTE}</p>
    </section>
  );
}
