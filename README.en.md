<img src="assets/icon.svg" width="72" height="72" alt="">

# Our Nest (آشیونه ما)

**English** · [فارسی](README.md)

A private app for a couple. It has a shared shopping list, shared to-dos, a fix-it list, savings goals, love notes, a heart button, special dates, a daily mood and photo memories.

The app's interface is entirely in Persian: right-to-left, the Shamsi calendar, Persian digits and Toman. It is one installable web app (PWA) that works on both iPhone and Android and opens without internet. It runs on a small server you host yourself, and every font and asset is served from that server.

<p>
<img src="docs/screenshots/04-home.png" width="200" alt="Home">
<img src="docs/screenshots/10-shopping.png" width="200" alt="Shopping list">
<img src="docs/screenshots/12-todos.png" width="200" alt="Shared to-dos">
<img src="docs/screenshots/30-notes.png" width="200" alt="Notes, dark mode">
</p>

## Features

| Section | What it does |
|---|---|
| Home | Greeting, "days together" counter, the big heart button, today's mood, pinned notes, today's tasks, and a summary of everything else |
| Hearts | One tap sends a heart. The partner gets a notification, and an animation when the app is open. Per-person daily counter, streak, two-week chart |
| Shopping | Lists by category (groceries, home, big purchases, …, or custom), quantity and price. Every category, the defaults included, can be renamed, given a new emoji, or deleted and restored. Ticking an item off shows on the other phone straight away, and any item can become a savings goal |
| To-dos | One shared list. Each task is for me, my partner or both, and has a due date (today, tomorrow, end of week, end of month, any date, or none). Tasks can repeat daily, weekly or monthly and send a reminder. Every task shows who created it and when, and who completed it |
| Fix-it | What's broken, where, how urgent, and who fixes it (or a repair person's name and phone). Also a photo, estimated and real cost, and status. A needed part goes to the shopping list in one tap |
| Goals | Savings toward big purchases in Toman. Each person adds deposits and withdrawals, and the app shows progress and how much to save per month to hit the target date. It celebrates when you reach the goal |
| Notes | Coloured notes to each other, with pinning to the home screen and a "new" badge |
| Special dates | Birthdays and anniversaries on the Shamsi calendar, with countdowns and notifications a week before, the day before and on the day. Every hundredth day together is celebrated |
| Mood | Pick a mood each day for your partner to see, with 30 days of history |
| Memories | Photos and captions, grouped by month |
| Calendar | A Shamsi month view showing, for each day, the to-dos due, special dates, memories, both moods and the hearts sent |
| Monthly recap | A summary of each Shamsi month: hearts, tasks done, money saved, notes, repairs, memories, important moments and each person's most common mood. Both get a notification on the first of the month |
| Search | One search box across everything. It ignores the usual Persian typing differences (Arabic ي/ك, half-spaces, digits), and tapping a result opens that exact item |

The home screen shows a photo of the two of you with the days together on it; set it, and a profile photo for each of you, in Settings (without a photo, your emoji is shown). Wherever you pick an emoji (your avatar, categories, goals, special dates), the ➕ button accepts any emoji from the phone's keyboard, including skin tones, flags and families.

Changes appear on the other phone instantly. Anything added while offline is sent when the connection returns.

## Installing on the phones

1. One partner opens the app's address, chooses «ساختن آشیونه» (create the nest) and gets an invite code.
2. The other chooses «پیوستن با کد» (join with code) and enters it, or opens the invite link shared from the app. Once two people have joined, the nest is closed and nobody else can sign up.
3. **iPhone:** open the address in **Safari**, tap Share → **Add to Home Screen**, and from then on always open the app from that icon. iOS only allows notifications for apps added this way, on iOS 16.4 or newer.
4. **Android:** open it in Chrome and accept the install prompt, or choose ⋮ → **Install app**.
5. In the app, turn notifications on. Settings has a test notification and a switch for each kind of notification.

## Android and iPhone apps

Besides the web app, there are native Android and iPhone apps built with Capacitor. Pushing a version tag (`v1.2.0`) builds both and publishes them on the [Releases](https://github.com/MrMohebi/our-nest/releases) page:

- **Android:** a signed `.apk` to install directly, and an `.aab` for Google Play.
- **iPhone:** an unsigned `.ipa` to install with Sideloadly or AltStore. It gets notifications only once it is signed with an Apple Developer account.

The first launch asks for the server address. Installing, notifications (Firebase and APNs) and publishing to the stores are covered in [docs/mobile.md](docs/mobile.md).

## Forgotten passwords

Your partner vouches for you:

1. The partner who is still signed in opens Settings and taps «ساختن کد بازیابی» (make a recovery code) to get a 6-digit code.
2. On the sign-in screen you tap «رمزم یادم رفته» (I forgot my password) and enter your username, the code and a new password.

A code works once, for 15 minutes, and is cancelled after 5 wrong tries. Only a hash of it is stored. After the reset, you are signed out on every other device, and your partner gets a notification.

If both of you forget, whoever runs the server can reset a password (it prints a random one when none is given):

```sh
docker compose exec nest npm run reset-password -- sara [new-password]
```

## Running the server

You need:

- Docker.
- A domain or subdomain pointing at the server.
- **HTTPS.** Service workers, installing and notifications all require it.

Any reverse proxy works (Traefik/Dokploy, Caddy, nginx). The app listens on port 8080 and uses a WebSocket at `/api/ws`.

GitHub Actions publishes the image to `ghcr.io/mrmohebi/our-nest` on every push to `main`, for linux/amd64 and linux/arm64. The repository is private, so the image is private too. Log in once on the server with a GitHub token that has the `read:packages` scope:

```sh
echo <token> | docker login ghcr.io -u <github-user> --password-stdin
# set PUBLIC_URL in docker-compose.yml, e.g. https://nest.example.com
docker compose up -d
```

Configuration:

| Variable | Default | Meaning |
|---|---|---|
| `PUBLIC_URL` | (none) | The https address. Used as the push (VAPID) contact, and it turns on secure cookies. Set it before installing on phones. |
| `PORT` | `8080` | HTTP port |
| `DATA_DIR` | `/data` | Database, photos, push keys and backups. Keep this volume. |
| `ALLOW_NEW_NESTS` | `false` | Allow creating more nests after the first one |

**Keep the address fixed.** Changing it later means reinstalling the app on both phones and turning notifications on again.

**Backups:** the server writes a copy of the database to `DATA_DIR/backups/` every day and keeps the last 14. Photos are stored in `DATA_DIR/uploads/`. Back up the whole volume. Each person can also download all of the couple's data as JSON from Settings.

**Notifications:** Apple's and Google's push servers deliver web push to the phones. Your server sends to them, so it must be able to reach `web.push.apple.com` and `fcm.googleapis.com`. Whenever the app is open, everything also syncs live over its own connection.

## Development

Requires Node 24 or newer. The server runs TypeScript directly and uses the built-in `node:sqlite`.

```sh
npm install
npm run dev          # API on :8787 and Vite on :5173; open http://localhost:5173
npm run typecheck
npm test             # server API, pairing, privacy, sync, hearts, reminders, Shamsi calendar
npm run build && npm run test:e2e   # two real browsers, one per partner, at phone size
BROWSER=webkit npm run test:e2e     # the same in Safari's engine
npm run icons        # re-render the icons from assets/icon.svg
```

The e2e test uses Playwright's Chromium, and falls back to `/usr/bin/google-chrome` (or `CHROME_PATH`) when it isn't installed. It saves screenshots to `docs/screenshots/`. CI runs the type-check, the unit tests, the build and the e2e test before publishing the image.

### Layout

```
shared/   data schemas (zod), Shamsi calendar, Tehran-time helpers; used by both sides
server/   Express + node:sqlite + ws + web-push; reminders and backups in scheduler.ts
web/src/  React app; lib/store.ts is the offline-first store (local cache, outbox, live sync)
tests/    unit and server tests (node:test) and the two-browser e2e test (Playwright)
```

Everything the couple shares (a shopping item, a to-do, a note, …) is one validated "item" scoped to their nest. Each change applies on the phone first and waits in an outbox while offline. Every change carries a sequence number, so a phone that reconnects fetches only what it missed. All dates are Tehran calendar days, and weeks start on Saturday.

Font: [Vazirmatn](https://github.com/rastikerdar/vazirmatn), under the SIL Open Font License (see `web/src/assets/fonts/OFL.txt`). 3D icons: [Fluent Emoji](https://github.com/microsoft/fluentui-emoji) by Microsoft, under the MIT License (see `web/public/3d/LICENSE.txt`).
