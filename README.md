# Done by Darcee

Mobile-first studio app for scheduling, checkout, expenses, and P&L. Darcee books every appointment. Clients do not self-book.

Square Appointments stays the client texting route, because clients already have Square's number saved. Twilio is an optional backup and is off by default. Google Calendar stays the studio calendar on a dedicated **Done by Darcee** calendar.

## Run locally

```bash
npm install
env -u DATABASE_URL npm run dev
```

Open http://localhost:3000. Until Google OAuth is configured, use **Enter demo studio**. Sample clients, appointments, and books load automatically.

Square and Twilio stay in dry-run until their secrets are set. A booking still saves in the app. The booking screen shows **not in Square — no texts**.

## Sign-in

Everything is locked behind sign-in.

When `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set, only Google accounts on the allowlist can enter. The allowlist is `ALLOWED_EMAILS` (comma-separated) plus any extra emails saved in Settings.

Until Google is configured, the published app offers labeled demo access so the sample studio can be tried. Turn that off by adding the Google secrets, and do not import real client data until the allowlist is in place.

## Secrets

| Name | Purpose |
| --- | --- |
| `GOOGLE_CLIENT_ID` | Google OAuth client |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client |
| `GOOGLE_REDIRECT_URI` | Exact Google redirect, `https://coltoncreech.github.io/dbd-auth/google/callback/`. The published app uses this when the secret is unset. |
| `ALLOWED_EMAILS` | Darcee and Colton Google addresses |
| `SQUARE_APPLICATION_ID` | Square application ID |
| `SQUARE_APPLICATION_SECRET` | Square application secret |
| `SQUARE_ENVIRONMENT` | `production` or `sandbox` |
| `SQUARE_REDIRECT_URI` | Optional exact callback. Defaults to `https://done-by-darcee.apps.grok.bot/api/square/callback` |
| `TWILIO_ACCOUNT_SID` | Optional Twilio backup |
| `TWILIO_AUTH_TOKEN` | Optional Twilio backup |
| `TWILIO_FROM_NUMBER` | Optional Twilio backup, E.164 |
| `TWILIO_WEBHOOK_URL` | Optional. Twilio inbound replies need the app to be public. |

Enter these values in Grok Build under Apps → App Secrets, then add each secret to the Done by Darcee app. The app also polls Square and Google Calendar on its own, so an external cron is not required.

Paste Square credentials into the published app's secrets, not into the Square Developer Console beyond copying them. After the secrets are saved, open **Settings** and tap **Connect Square**.

If Square secrets are missing, Square runs in dry-run mode. Bookings stay in the app and Calendar, and Square does not text.

If Twilio backup is off, the app does not send Twilio texts. Leave it off while the app is private: Twilio reply texts cannot reach a private app. If Twilio secrets are missing while the backup is on, backup texts are logged and not sent.

If Google Calendar is not connected, appointments stay in the app and Calendar sync is labeled dry-run.

## Square developer application

Darcee creates this with her own Square login. Use the Production credentials for the live studio.

1. Open [https://developer.squareup.com](https://developer.squareup.com) and sign in with the Square account that owns Done by Darcee Appointments.
2. Open the Developer Console and create an application. Name it something like `Done by Darcee`.
3. Open that application. At the top of the page, switch to **Production**.
4. In the left pane, open **OAuth**.
5. Under Redirect URL, choose Update and enter exactly:
   `https://done-by-darcee.apps.grok.bot/api/square/callback`
   Square requires HTTPS. Choose Confirm.
6. Copy the **Application ID**.
7. Next to **Application Secret**, choose Show and copy the secret.
8. Paste those two values into the app secrets as `SQUARE_APPLICATION_ID` and `SQUARE_APPLICATION_SECRET`. Set `SQUARE_ENVIRONMENT` to `production`.
9. In the app, open Settings and tap **Connect Square**. Sign in to the same Square account and allow the requested permissions.

The app asks for:

- `APPOINTMENTS_READ`
- `APPOINTMENTS_WRITE`
- `APPOINTMENTS_ALL_READ`
- `APPOINTMENTS_BUSINESS_SETTINGS_READ`
- `CUSTOMERS_READ`
- `CUSTOMERS_WRITE`
- `ITEMS_READ`
- `MERCHANT_PROFILE_READ`

It does not ask for `APPOINTMENTS_ALL_WRITE`. On the free Appointments plan, that permission makes Square treat booking writes as seller-level, and CreateBooking returns a subscription 403. Buyer-level writes are what the free plan allows.

Settings shows `BusinessBookingProfile.support_seller_level_writes`. On the free plan this is expected to be false. Buyer-level booking still works when it is false.

After connecting, import Square services if needed and map any app service whose name does not already match a Square service. Then use **Import Square bookings** to bring in future appointments and history, including bookings made directly in Square.

## Square booking rules

- A booking, reschedule, or cancel in the app creates, updates, or cancels the matching Square booking.
- The client is matched to a Square customer by phone, and created in Square if missing.
- The service must be mapped to a Square catalog service variation.
- The Square booking id is stored on the appointment.
- Buyer-level bookings must fit Square's bookable availability and cannot overlap.
- The free plan lets the app change only bookings the app created. Bookings made in Square can be imported and shown, and the app will say so if a later change cannot be written back to Square.
- If Square rejects the time, the booking screen says so, for example **Square says that time isn't available**. The appointment can still be saved in the app and Calendar, with a **not in Square — no texts** warning.
- Square sends the client confirmation, change, cancellation, and reminder texts for bookings that landed in Square.

## Imports

Use **More → Import CSVs**.

1. **Square customer directory** — Square customer export. Duplicates merge by phone.
2. **Square service library** — optional. Matches on service name.
3. **Square appointment history** — visits only, no money. This does not double-count the old sheet.
4. **Old sheet** — yearly income/expense rows. Combined file: `kind,description,amount,date` where kind is `income` or `expense`. Separate files can use `description,amount,date`. Descriptions like `Jenna venmo` set the payment method and match a client when that first name is unique.

Sample files are in `samples/`.

Square bookings can also be imported live from Settings after Square is connected.

## Calendar

- On the first Google connect, the app creates a separate secondary calendar named **Done by Darcee** if this app has not already created one. Settings can switch among calendars this app created.
- That calendar is rose-colored and can be turned on or off in Google Calendar. Personal events stay on the other calendars.
- Studio writes use `https://www.googleapis.com/auth/calendar.app.created`. The app reads and writes appointment events only on the stored studio calendar ID.
- To show life events while booking, also add these read-only scopes in Google Auth Platform → Data Access:
  - `https://www.googleapis.com/auth/calendar.calendarlist.readonly` — list the calendars on the account
  - `https://www.googleapis.com/auth/calendar.events.readonly` — read event titles and times
- Sign-in also asks for `openid`, `email`, and `profile`.
- Settings lists the other calendars. The primary calendar is selected by default. Titles show by default, or Settings can show only Busy.
- Personal events appear as gray blocks on Today, Week, Book, and Reschedule. A time that overlaps one shows a warning, and the appointment can still be saved.
- The app never writes to a personal calendar.
- If Google was connected before these read scopes were added, the app asks to allow personal calendars again. The earlier studio permission stays in place.
- App bookings, reschedules, and cancels push to the studio calendar when Google is connected.
- The app polls the studio calendar and the chosen personal calendars when the studio opens, on pull-to-refresh, and on a timer while the app is running. Personal events are cached for the visible range. Calendar moves and deletes sync back. Events created on the studio calendar appear as unlinked until a client is attached.
- Unlinked events are never texted.

## Google Calendar setup

Use Darcee’s Google account.

Google Cloud does not accept `done-by-darcee.apps.grok.bot` as a redirect URI or consent-screen home page. The public pages live on GitHub Pages, and that callback forwards the Google response to the private app.

1. Open Google Cloud Console and create a project.
2. Turn on the Google Calendar API.
3. Configure Google Auth Platform. Leave the app in Testing and add Darcee and Colton as test users.
4. Under Branding, set the home page to `https://coltoncreech.github.io/dbd-auth/` and the privacy policy to `https://coltoncreech.github.io/dbd-auth/privacy.html`.
5. Add the authorized domain `coltoncreech.github.io`.
6. Under Data Access, add these scopes:
   - `https://www.googleapis.com/auth/calendar.app.created`
   - `https://www.googleapis.com/auth/calendar.calendarlist.readonly`
   - `https://www.googleapis.com/auth/calendar.events.readonly`
7. Create a Web application OAuth client with redirect URI `https://coltoncreech.github.io/dbd-auth/google/callback/`.
8. Save the client ID and secret in App Secrets, along with `ALLOWED_EMAILS` and `GOOGLE_REDIRECT_URI` set to that same redirect URI.
9. In the app, connect Google Calendar. If it was connected earlier, tap Allow personal calendars and approve the new read access.

The GitHub Pages callback holds no client secret. It only forwards the query string to the private app, which checks state and PKCE before exchanging the code.

## Books

Checkout records price, discount, tip, payment method, split payments, credit, $0 trade visits, and cancel/no-show fees. Gift cards and prepayments add client credit. P&L shows tips separately and inside revenue. Tithing is 10% of net, informational, and not deducted. Owner draws and bank transfers are listed separately.
