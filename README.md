# Rupee-Voice

**A Hindi/English voice-first money coach for everyday spending.**

Rupee-Voice helps users record expenses and payments by voice or text, understand monthly spending, set budgets, spot repeated small purchases, and receive timely bill reminders.

[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)](docker-compose.yml)
[![Expo](https://img.shields.io/badge/Expo-React_Native-4630EB?logo=expo&logoColor=white)](mobile/)
[![Node.js](https://img.shields.io/badge/Node.js-Express-339933?logo=nodedotjs&logoColor=white)](server/)
[![Tests](https://img.shields.io/badge/Tests-49_passing-success)](#verification)

## Highlights

- Voice and text expense entry with Hindi, Hinglish, and English parsing
- Expense history by day, week, and month
- Monthly and category budgets with spending alerts
- Category charts and repeated-small-spend detection
- Payment reminders three days before, one day before, and on the due date
- Hindi/English interface and spoken coaching responses
- CSV export and on-device storage with AsyncStorage
- Optional Sarvam transcription, Gemini coaching, MongoDB, and Expo push notifications

## Screenshots

> Replace these placeholder images with screenshots saved in `docs/screenshots/`.

| Dashboard | Expenses | Payments |
|---|---|---|
| ![Dashboard placeholder](https://placehold.co/360x720/f5f7f4/277451?text=Dashboard) | ![Expenses placeholder](https://placehold.co/360x720/f5f7f4/277451?text=Expenses) | ![Payments placeholder](https://placehold.co/360x720/f5f7f4/277451?text=Payments) |

| Budget Insights | AI Coach | Hindi Voice |
|---|---|---|
| ![Budget placeholder](https://placehold.co/360x720/f5f7f4/277451?text=Budget+Insights) | ![Coach placeholder](https://placehold.co/360x720/f5f7f4/277451?text=AI+Coach) | ![Hindi placeholder](https://placehold.co/360x720/f5f7f4/277451?text=Hindi+Voice) |

## Demo Video

**YouTube:** [Add the Rupee-Voice demo video](https://www.youtube.com/)

<!-- Replace the YouTube link above with the public demo URL. -->
<!-- Optional YouTube thumbnail/embed:
[![Rupee-Voice Demo](https://img.youtube.com/vi/YOUTUBE_VIDEO_ID/maxresdefault.jpg)](https://www.youtube.com/watch?v=YOUTUBE_VIDEO_ID)
-->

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

## Quick Start with Docker

Docker Desktop, Docker Engine, or another Docker installation with Compose is required.

```powershell
# Run from the project root
docker compose up --build
```

Open:

- **Web app:** <http://localhost:8081>
- **API health:** <http://localhost:3001/api/health>

A `.env` file is **not required**. The app starts and shows the main screen immediately. Optional Sarvam, Gemini, MongoDB, and remote-push features show configuration messages until their credentials or services are added.

Stop and remove the containers:

```powershell
docker compose down
```

## Run Locally without Docker

### Requirements

- Node.js 20 or newer
- npm
- Expo Go, an emulator, or a development build

```powershell
npm install
npm --prefix mobile install
npm run dev
```

This starts the Express API on port `3001` and the Expo development server. Android emulators use `10.0.2.2` to reach the local API; iOS simulators generally use `127.0.0.1`.

For a physical phone, copy [mobile/.env.example](mobile/.env.example) to `mobile/.env` and set `EXPO_PUBLIC_API_URL` to the computer's LAN address:

```env
EXPO_PUBLIC_API_URL=http://192.168.1.20:3001
```

Keep local development on your private network. Use HTTPS and stricter transport settings before publishing.

## Environment Variables

Optional server values are documented in [.env.example](.env.example). Provider keys are not needed to start the app or use local expense tracking.

| Variable | Purpose | Required |
|---|---|---|
| `PORT` | Express API port | No; defaults to `3001` |
| `API_HOST` | API listen address | No; defaults to `0.0.0.0` |
| `SARVAM_API_KEY` | Hindi/English voice transcription | Only for transcription |
| `GEMINI_API_KEY` | AI Coach responses | Only for AI coaching |
| `GEMINI_MODEL` | Gemini model name | No |
| `MONGODB_URI` | Remote push and reminder storage | Only for MongoDB/reminders |
| `PUSH_SCHEDULER_SECRET` | Scheduler request authorization | Only for scheduled remote push |
| `EXPO_PUBLIC_API_URL` | Mobile app API address | Required for a physical phone or remote API |
| `EXPO_PUBLIC_EAS_PROJECT_ID` | Expo project integration | Only for remote push builds |

Never put secret keys in `mobile/.env`, source files, screenshots, or the demo video.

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

## Main Features

### Expense Tracking

- Enter expenses in Hindi or English
- Review parsed entries before saving
- Edit or delete saved expenses
- View expenses by day, month, or custom range
- Export expenses and payments as CSV

### Budgets and Insights

- Set a monthly spending budget
- Set category-specific budgets
- View category breakdowns and recent daily spending
- Identify repeated small purchases
- Ask conversational questions about current-month spending

### Payments and Reminders

- Create one-time or recurring payments
- Schedule local notifications at 9 AM
- Receive reminders three days before, one day before, and on the due date
- Optionally synchronize remote devices and dispatch push notifications

### Voice and AI

- Record up to 30 seconds of audio
- Send transcription requests through the Express API
- Use Gemini for concise, context-limited coaching
- Read answers aloud in Hindi or English

## Project Structure

```text
Rupee-Voice/
├── mobile/                 # Expo React Native application
│   ├── App.js              # Main application and navigation
│   └── src/                # Parsers, dashboard logic, API helpers, tests
├── server/                 # Express API
│   ├── index.js            # Routes and API startup
│   ├── models.js           # MongoDB models
│   └── *.test.js           # Server unit and integration tests
├── docker-compose.yml      # One-command web and API setup
├── Dockerfile              # Shared Node container image
├── .env.example            # Optional server environment template
└── README.md
```

## Verification

Run the complete test suite:

```powershell
npm test
```

The project currently passes **49 tests**.

Build the Android bundle:

```powershell
npm run build:mobile
```

Build an iOS JavaScript bundle:

```powershell
npm --prefix mobile run export:ios
```

## Troubleshooting

### Docker is missing from a PowerShell session

Refresh Docker's install directories in `PATH`:

```powershell
$env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
docker --version
docker compose version
```

### A port is already in use

```powershell
docker compose down
docker compose up --build
```

### The API says a database or provider key is not configured

This is expected with no optional secrets or database connection. The expense tracker and web interface remain available.

## Privacy

- Expenses and budgets are stored locally on the device
- Provider API keys stay on the Express server
- Remote push data uses device identifiers and a private scheduler secret
- Production deployments should use HTTPS and appropriate storage/privacy policies
