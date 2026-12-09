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
- Tap-to-start daily check-in with spoken prompts, typed answers, and local expense/bill confirmation
- CSV export and on-device storage with AsyncStorage
- Optional Sarvam transcription, Gemini coaching, MongoDB, and Expo push notifications

## Screenshots

> Replace these placeholder images with screenshots saved in `docs/screenshots/`.

| Dashboard | Expenses | Payments |
|---|---|---|
| ![Dashboard screen](./screenshots/dashboard.jpeg) | ![Expenses screen](./screenshots/expenses.jpeg) | ![Payments screen](./screenshots/payments.jpeg) |

| Budget Insights | AI Coach | Hindi Voice |
|---|---|---|
| ![Budget screen](./screenshots/bill1.jpeg) | ![AI Coach screen](./screenshots/coach.jpeg) | ![Hindi screen](./screenshots/dashhin.jpeg) |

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

- **Web app:** <http://localhost:3000>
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
- Start a daily Rupee Voice check-in with a tap; prompts use device text-to-speech and answers are stored locally
- Confirm parsed expenses and dated bill reminders before saving them
- The check-in works without provider keys; it does not listen for a wake phrase or run while the app is closed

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
