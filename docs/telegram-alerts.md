# Telegram alerts

A short Telegram message goes to one chat when:

- a new booking request is submitted (public form or entered by staff),
- a new enquiry arrives,
- a reservation is fully cancelled (every room cancelled; cancelling one room of several does not send one).

## Message

Event type, reference, guest first name, dates, number of rooms, total, and a link to the reservation in the admin (enquiries link to the enquiries list and have no reference, dates or total). There is no field for a phone, email, ID, address, special request or note, so none can appear.

## Environment variables

Set these in Netlify (Site configuration → Environment variables) and in your own `.env.local`. Names only here; never commit values.

```
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
```

**To add to `.env.example`** (it could not be edited in the session that built this): append the two names above, with a comment such as `# Telegram alerts. Skipped silently when either is empty.`

If either is missing, alerts are skipped silently: no request is made and nothing is logged.

## Behaviour

- Sent after the database transaction commits, alongside the email alert. A Telegram failure never changes the booking, the guest email or the resort email.
- 5 second timeout and one retry (network error, 5xx, or a 429 asking for a short wait). A rejected message (wrong chat id, bad token) is not retried.
- Failures are written to the activity log as `telegram.failed` with the event, a reason, the HTTP status and Telegram's short error text. The token and the message text are never logged.
- On staging and dev (`SITE_ENV` or `EMAIL_DEV_TO` set) every message starts with `[TEST]`. Note this only marks messages: with the same `TELEGRAM_CHAT_ID` as production, a staging site still posts into that chat. Give staging its own chat id in Netlify.

## Admin

**Settings → Alerts** (Admin and Superuser): shows whether Telegram is set up and has a **Send test message** button that shows success or Telegram's error text (for example "chat not found"). Limited to 3 per 10 minutes.

## Setup

1. In Telegram, message @BotFather, send `/newbot`, and keep the token it gives you.
2. Add the bot to the group or chat that should receive alerts, and send a message there.
3. Find the chat id (a group id is negative) and set `TELEGRAM_CHAT_ID`.
4. Press **Send test message** in the admin.

## Not done

- No on/off switches per alert type and no reminder for requests nobody has opened.
- No de-duplication or rate limit on alerts themselves (the website's booking and enquiry forms are already rate-limited).
- No other channels (ntfy, WhatsApp). `src/lib/notify/telegram.ts` is the only place that talks to Telegram.
