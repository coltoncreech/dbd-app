# Done by Darcee

Mobile-first studio app for scheduling, client texts, checkout, expenses, and P&L. It replaces Square Appointments (scheduling + texts) and the income/expense Google Sheet.

There is no client self-booking. Darcee books every appointment.

## Run locally

```bash
npm install
env -u DATABASE_URL npm run dev
```

Open http://localhost:3000. Until Google OAuth is configured, use **Enter demo studio**. Sample clients, appointments, and books load automatically.

## Sign-in

Everything is locked behind sign-in.

When `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set, only Google accounts on the allowlist can enter. The allowlist is `ALLOWED_EMAILS` (comma-separated) plus any extra emails saved in Settings.

Darcee and Colton’s addresses can be added later.

Until Google is configured, the published app offers labeled demo access so the sample studio can be tried. Turn that off by adding the Google secrets, and do not import real client data until the allowlist is in place.

## Secrets

| Name | Purpose |
| --- | --- |
| `GOOGLE_CLIENT_ID` | Google OAuth client |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client |
| `GOOGLE_REDIRECT_URI` | Exact callback, `https://<app-host>/api/auth/callback` |
| `ALLOWED_EMAILS` | Darcee and Colton Google addresses |
| `TWILIO_ACCOUNT_SID` | Twilio account |
| `TWILIO_AUTH_TOKEN` | Twilio auth token |
| `TWILIO_FROM_NUMBER` | Twilio sending number, E.164 |
| `TWILIO_WEBHOOK_URL` | Public inbound URL, `https://<app-host>/api/twilio/inbound` |
| `CRON_SECRET` | Optional bearer token for `/api/cron/reminders` |

Google Calendar uses a dedicated **Done by Darcee** calendar on the signed-in Google account. The OAuth consent screen needs the Calendar scope.

If Twilio secrets are missing, SMS runs in dry-run mode and logs messages instead of sending. US 10DLC registration is separate.

If Google Calendar is not connected, appointments stay in the app and Calendar sync is labeled dry-run.

## Imports

Use **More → Import CSVs**.

1. **Square customer directory** — Square customer export. Duplicates merge by phone.
2. **Square service library** — optional. Matches on service name.
3. **Square appointment history** — visits only, no money. This does not double-count the old sheet.
4. **Old sheet** — yearly income/expense rows. Combined file: `kind,description,amount,date` where kind is `income` or `expense`. Separate files can use `description,amount,date`. Descriptions like `Jenna venmo` set the payment method and match a client when that first name is unique.

Sample files are in `samples/`.

## Calendar and texts

- App bookings, reschedules, and cancels push to the Done by Darcee calendar when Google is connected.
- Calendar moves and deletes sync back. Events created in Calendar appear as unlinked until a client is attached.
- Unlinked events are never texted.
- Clients are never texted without SMS consent, and STOP is respected.
- Confirmation, reschedule, cancel, and ~24h reminders are idempotent. Reminder timing is in Settings.
- Clients can reply C or YES to confirm.

## Books

Checkout records price, discount, tip, payment method, split payments, credit, $0 trade visits, and cancel/no-show fees. Gift cards and prepayments add client credit. P&amp;L shows tips separately and inside revenue. Tithing is 10% of net, informational, and not deducted. Owner draws and bank transfers are listed separately.
