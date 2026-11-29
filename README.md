# Rupee-voice — React Native Money Coach

Rupee-voice contains the Expo React Native application in `mobile/` and its
Express API in `server/`. The mobile app stores expenses, payments and budgets
on-device with AsyncStorage. Sarvam handles Hindi/English voice transcription
and Gemini powers the AI Coach; provider credentials stay on the API server.

## Run the Expo app

1. Install Node.js 20 or newer, then install both sets of dependencies:

   ```powershell
   npm install
   npm --prefix mobile install
   ```

2. Create the backend environment file:

   ```powershell
   Copy-Item .env.example .env
   ```

   Add `SARVAM_API_KEY` and `GEMINI_API_KEY` to `.env`. Never put provider keys
   in the mobile app or commit `.env`. `GEMINI_MODEL` defaults to
   `gemini-3.5-flash-lite`; Gemini responses are brief and capped at 120 output
   tokens. Provider quotas and free-tier terms can change. MongoDB routes are
   optional and require `MONGODB_URI`; remote push reminders also require it.

3. Start the API and Expo together:

   ```powershell
   npm run dev
   ```

   This starts the Express API on port 3001 and Expo. Follow the Expo terminal
   instructions to open the app in Expo Go or a development build. Android
   emulators use `10.0.2.2` to reach the computer's API; iOS simulators use
   `127.0.0.1`.

4. To use a physical phone, connect it and the computer to the same Wi-Fi.
   Copy `mobile/.env.example` to `mobile/.env` and set
   `EXPO_PUBLIC_API_URL` to the computer's LAN address, for example
   `http://192.168.1.20:3001`. Keep this address local to your network. Local
   HTTP is enabled for development; use HTTPS and tighten cleartext transport
   settings before publishing a production build.

The API listens on `0.0.0.0` by default so a phone can reach it over the LAN.
Set `API_HOST=127.0.0.1` in the root `.env` if you only need simulator/local
access. Do not expose the development server to public networks.

## Run with Docker Compose

With Docker Desktop (or Docker Engine with Compose) installed, start the web app
and API without creating a `.env` file or configuring provider keys:

```powershell
docker compose up --build
```

Open [http://localhost:8081](http://localhost:8081) for the Expo web app. The API
is available at `http://localhost:3001`; AI coaching, transcription, database,
and remote reminder features report configuration messages until their
respective credentials or services are provided.

## Deploy the API to Render

The root [render.yaml](./render.yaml) defines a Node web service that runs
`npm run server` and checks `/api/health`. To deploy it:

1. Push the project, including `render.yaml` and `package-lock.json`, to a
   GitHub repository connected to your Render account. Do not commit `.env`.
2. In Render, create a **Blueprint** from that repository and apply the
   `voice-money-coach-api` service.
3. Enter `SARVAM_API_KEY`, `GEMINI_API_KEY`, `MONGODB_URI`, and
   `PUSH_SCHEDULER_SECRET` in Render's secret prompts. MongoDB stores registered
   push devices and up to 100 saved payments per device. The mobile app still
   stores its complete expense history locally.
4. After the service is live, test `https://<your-service>.onrender.com/api/health`.
   Set `EXPO_PUBLIC_API_URL` in `mobile/.env` to
   `https://<your-service>.onrender.com`, then restart Expo and rebuild the
   mobile app for production.

### Schedule remote push reminders

The Render Blueprint intentionally uses only its existing web service; it does
not create a paid Render Cron service. Configure an external scheduler such as
[cron-job.org](https://cron-job.org/) to call the API:

1. Generate a 64-character hexadecimal secret locally:

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

   Set this value as `PUSH_SCHEDULER_SECRET` in Render and keep it private.
2. In cron-job.org, create an enabled HTTP job with method `POST`, URL
   `https://<your-service>.onrender.com/api/push/dispatch`, and an interval of
   every five minutes. Add this request header:
   `Authorization: Bearer <the same secret>`. Do not put the secret in the URL.
3. Keep `MONGODB_URI` configured on the API. Without it, push registrations and
   scheduled dispatch return an error.

The endpoint checks each device's own time zone and sends at 9:00 AM local time
(the external scheduler checks every five minutes; dispatch tolerates startup
and scheduler delays of up to 15 minutes). It sends reminders three days before,
one day before, and on the due date, plus month-end check-ins. Successful sends
are deduplicated; invalid Expo tokens are disabled. cron-job.org supports
custom request headers and frequent schedules; see its
[job documentation](https://docs.cron-job.org/creating-cron-jobs.html).

### Build for remote notifications

Remote push does not work in Expo Go. From the `mobile` folder:

1. Sign in to Expo and run `npx eas-cli@latest init`; this adds the EAS project
   ID used by the app.
2. Configure Android FCM credentials (and APNs credentials for iOS) for the
   Expo project, then build and install a development client:

   ```powershell
   npx eas-cli@latest build --profile development --platform android
   ```

3. Open that installed build, allow notifications, then add or edit a payment.
   The Payments page shows whether remote reminders synchronized. Local
   notifications remain the fallback if remote push is not configured.

You may set `EXPO_ACCESS_TOKEN` privately on Render if Expo Push security is
enabled for the project. Never put it in `mobile/.env`, source control, or chat.
Push payloads include the payment name, amount, and due date and are sent through
MongoDB and Expo; review their data policies before using real financial data.

The external scheduler is free, but free services are best-effort: cron-job.org
or Render can be delayed, and Render's free web service can take about a minute
to wake after inactivity. The five-minute scheduler calls normally keep it
active, but this is not a guaranteed-time alarm service. The API's existing
expense and AI endpoints are still demo-only and do not have user accounts.

## App features

- Bottom navigation for Dashboard, Expenses, Payments and AI Coach.
- Voice or text expense/payment entry, review before saving, and edit drafts.
- Expense history by day, week or month; monthly/category budgets; category
  breakdown, recent daily chart and repeated-small-spend finder.
- Recurring payment reminders scheduled locally or remotely for 9 AM in the
  phone's time zone, three days before, one day before, and on the due date. OS
  notifications can appear while the app is closed; speech playback is
  available while the app is open.
- Hindi/English UI and spoken answers, and CSV sharing.

The app records up to 30 seconds of audio and sends it through the Express API
to Sarvam Saaras v4. The AI Coach sends the user's question and a compact
spending summary through the API to Gemini. Review provider terms and data
policies before sending personal financial information.

## Checks and exports

```powershell
npm test
npm run build:mobile
```

For an iOS JavaScript bundle, run `npm --prefix mobile run export:ios`.
