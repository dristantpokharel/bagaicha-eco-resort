# Guest register, admin date picker and nav colors: walkthrough

Branch `admin-frontdesk-ux`. Nothing is applied to any database: the migration is hand-written and additive.

## Apply the migration (you run these)
```
npm run db:dryrun-migration -- prisma/migrations/20261201000000_guest_register/migration.sql
npx prisma migrate deploy        # only when you are happy with the dry run (Netlify does this on deploy)
```
New tables: `guest_registrations`, `register_extra_guests`, `register_settings` (plus the `RegistrationStatus` enum). No existing table is changed.

## Launch tasks
- [ ] **Encrypt ID numbers at rest (needs a new secret in Netlify).** ID numbers are stored as plain text and masked on screen. All reads and writes go through `src/lib/register/id-storage.ts` (`encodeIdNumber` / `decodeIdNumber`). To encrypt, change those two functions (for example AES-256-GCM with a key from a new environment variable) and migrate existing rows once. No screen, action or report needs to change.
- [ ] **Set the retention period** at Admin → Guests → Guest register → Retention, after checking the local rules. It starts unset: nothing is removed unless an Admin purges by hand.
- [ ] **Check the form fields** against what the local authorities require. They are all in `src/config/guest-register.ts` (ID types, purposes of visit, which fields are required, which nationalities count as "not foreign").
- [ ] **ID photos are not stored.** Doing so safely needs private, signed storage (not the public Cloudinary library). The form says so.

## What it does
- **Check-in rule.** A room can't be checked in until the stay has a register entry (completed, or skipped by an Admin with a reason). The rule runs inside the check-in transaction.
- **Staff on a phone.** On the Today screen, "Check in" for an unregistered arrival opens the register form (full screen on phones). Saving it checks the guests in. If a room-status warning applies, saving the register leaves the final Check in tap to you so the warning is seen.
- **Emergency.** Admin and Superuser see "Skip the register (Admin)" in the same form. A reason is required and is logged. The register can still be completed later.
- **Booking page.** A "Guest register" card shows the entry (ID numbers masked; Admin and above can Reveal for 30 seconds, which is logged without the value), with Complete/Edit. A blank ID number on edit keeps the saved one.
- **Extra guests.** Optional, per room, in the same form.
- **Register report and CSV.** Admin → Guests → Guest register (Admin and Superuser only): arrivals by date range, printable on A4, ID numbers masked unless "Include full ID numbers" is ticked. The CSV sits behind a warning box; full ID numbers also need an "I understand" tick. Viewing full numbers, exporting and purging are logged with counts only.
- **Retention and purge.** Admin and Superuser. The purge shows what it would delete and needs a confirm tick.
- **Kept out of** the activity log (ids and counts only; the log page also hides register keys), search, emails and every other export.

## Permissions
| | Superuser | Admin | Staff |
|---|---|---|---|
| Complete / edit the register | yes | yes | yes (they can check guests in) |
| Skip with a reason | yes | yes | no |
| Reveal an ID number | yes | yes | no |
| Report, CSV, retention, purge | yes | yes | no |

## Other changes in this branch
- **Nav colors.** Each admin group has an accent token (`--color-nav-*` in `globals.css`), a dot shape, and tinted icons; the active item has a tint, a left border and bold text. Text labels stay. Website (earth) and Settings (slate teal) are two new tokens; Front desk and Property reuse forest and olive. Contrast is checked in `src/lib/admin-nav.test.ts`.
- **Date picker.** New booking, edit booking, block dates and the calendar's move/change dates use one lazy-loaded range calendar (`src/components/admin/date-range*.tsx`). Presets: Tonight (today → tomorrow, 1 night), 2 nights, 3 nights, This weekend. "Today → tomorrow" and "Tonight" were the same thing, so they are one button.

## To test
1. Apply the migration. Open an arrival on Today as Staff, tap Check in, fill the register on a phone-width window, save: the guests are checked in.
2. As Staff there is no skip option. As Admin, skip with a reason and check in.
3. On the booking page, Reveal an ID number as Admin; confirm the Activity log shows "Id revealed" with no number.
4. Guests → Guest register: print, download the CSV, try the purge preview.
5. New booking: open the dates, use a preset, type a date, pick a past date and see the note.

## Not done
- Screenshots at 1280 and 390px: this environment has no browser or admin login. Please check the sidebar, tab bar, More sheet, date picker and register form at both widths.
- Returning guests are not pre-filled from an earlier stay (to keep ID data out of forms).
