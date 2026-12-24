# ShopTrack

> **Speak, and your khata is written** — a mobile-first, offline-ready PWA digital ledger for small shop owners in India.

## What's Included

- **Mobile-first PWA** that installs on Android (`manifest.webmanifest`, `sw.js`, icons).
- **White ruled notebook design** with a red margin line, large round **Speak** button, large touch buttons, and Anek fonts (`Anek Latin`, `Anek Telugu`, `Anek Devanagari`).
- **IndexedDB storage** (`ShopTrackDB`) with `customers` and `entries` object stores — persists across restarts, no login, **no sample data**.
- **Works fully offline** for typing, calculations, customers, entries, editing, deleting, backup/restore, and PDF download (jsPDF is bundled locally in `public/vendor/jspdf.umd.min.js`).
- **Sarvam AI Speech-to-Text backend** (`server.js`) using the current `saaras:v4` model for Telugu (`te-IN`), Hindi (`hi-IN`), and English (`en-IN`), with short 15-second max recording cap, 2 MB upload limit, per-minute rate limit, and daily request cap to protect your credits.
- **Voice safety**: Every voice transcript opens the editable Check form (Type, Name, Amount, Date). Nothing is ever saved without your confirmation.
- **Multilingual parsing**: Understands English, Telugu, and Hindi number words (e.g., `five hundred`, `ఐదు వందలు`, `రెండు వందల యాభై`, `पांच सौ`, `दो हज़ार पांच सौ`, `डेढ़ सौ`), plus Telugu/Devanagari digits.
- **Customers & Reminders**: Add and edit customer name & phone, see balance (credit minus payments), and send WhatsApp/SMS reminders.
- **Reports & PDF Export**: Daily, Weekly (last 7 days), and Monthly totals (profit, credit given, payments received, total owed), with normal browser PDF download rendering Telugu, Hindi, and `₹` cleanly.
- **Backup & Restore**: Download a `.json` backup and restore it anytime with confirmation.

---

## Quick Setup & Run

### 1. Install dependencies
```bash
npm install
```

### 2. Paste your Sarvam AI API key
Open the `.env` file in the project root (`ShopTrack/.env`) and paste your key right after `SARVAM_API_KEY=`:

```env
SARVAM_API_KEY=your_sarvam_api_key_here
```

- Get a key from [https://dashboard.sarvam.ai](https://dashboard.sarvam.ai).
- `.env` is listed in `.gitignore`, so your key is **never** committed to Git and **never** sent to the browser.
- If you don't have a key yet, the app still runs and every typing/ledger feature works normally.

### 3. Start the server
```bash
npm start
```
Open `http://localhost:3000` in your browser.

---

## Installing on Android

1. Run ShopTrack on HTTPS (required by Android Chrome for PWA install and microphone access on non-localhost URLs), or access via `localhost` using port forwarding.
2. Open the site in Chrome on Android.
3. Tap the **Install app** button (or Chrome menu **⋮ → Install app / Add to Home screen**).

---

## Environment Variables (`.env`)

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `SARVAM_API_KEY` | *(empty)* | Your Sarvam AI subscription key |
| `PORT` | `3000` | Server port |
| `SARVAM_MODEL` | `saaras:v4` | Sarvam STT model |
| `RATE_LIMIT_PER_MINUTE` | `12` | Max voice requests per IP per minute |
| `RATE_LIMIT_PER_DAY` | `150` | Max total voice requests per day |
| `MAX_AUDIO_BYTES` | `2097152` | Max audio upload size (2 MB) |

---

## Run Automated Tests

```bash
npm test
```

Runs parser tests (English, Telugu, Hindi number words & digits) and backend API tests (missing key, `saaras:v4` forwarding, `keyterms`, size/type limits, `402` out-of-credits, `429` rate limits, and daily cap).

---

## Regenerate PWA Icons

```bash
npm run icons
```
