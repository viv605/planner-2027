# 2027 planner

A planner app for 2027 that works in a browser on your computer and installs on an iPhone like a normal app. Everything syncs between devices through your own free Firebase account.

**What's in it:**
- **Today:** timeline with a "now / next" card, focus timer, habits, due soon
- **Week:** timetable you can drag blocks around on, top 3, week review
- **Month:** calendar plus a monthly habit grid
- **Year:** heatmap of the whole year, 3 big goals
- **To do:** homework and to-dos with due dates, plus countdowns
- **Timetable:** repeating classes, Week A/B, holidays
- **Topics:** rate what you're learning in each subject, and shaky topics come back sooner
- **Recap:** a summary of each week and month, opened from the Week and Month pages
- **Covers:** gingham, polka dots, stripes, spots, icy blue, grape jelly

It's plain HTML, CSS and JavaScript with no build step. GitHub Pages hosts it for free.

## Setup

**This copy is already set up.** It's connected to the Firebase project `planner-2027-fkwgn`:
- Email/password sign-in is on
- The Firestore database is in the `nam5` (US) region
- The rules from `firestore.rules` are live

To change the rules or sign-in settings later, edit `firestore.rules` or `firebase.json` and run:
```
firebase deploy --only firestore:rules,auth --project planner-2027-fkwgn
```
The "Continue with Google" button is hidden. To use it:
1. Turn on Google in Firebase → Authentication → Sign-in method.
2. Add `viv605.github.io` under Authentication → Settings → Authorized domains.
3. Remove `hidden` from `<div id="agoogle">` in `index.html`.

The steps below are for setting up a fresh copy.

### 1. Firebase (about 5 minutes, free)
1. Go to <https://console.firebase.google.com>, then **Create a project**. Name it something like `planner-2027`. You can turn Google Analytics off.
2. On the project home page, click the **Web** button (`</>`) to add a web app. Name it `planner`. Skip Firebase Hosting.
3. Firebase shows a `firebaseConfig = { ... }` block. Copy those values into [`js/firebase-config.js`](js/firebase-config.js).
4. Left menu: **Build → Authentication → Get started**.
   - Turn on **Email/Password**.
   - Optional: turn on **Google** too, for one-click sign-in on a computer.
5. Still in Authentication, open **Settings → Authorized domains → Add domain**. Add `YOUR-GITHUB-NAME.github.io`.
6. Left menu: **Build → Firestore Database → Create database**.
   - Pick a location near you, e.g. `australia-southeast1` (Sydney).
   - Start in **production mode**.
7. In Firestore, open the **Rules** tab. Replace everything with the contents of [`firestore.rules`](firestore.rules), then click **Publish**. This makes sure only you can read and write your planner.

The values in `firebase-config.js` are meant to be public. Your data is protected by the rules from step 7.

### 2. GitHub Pages
1. Push this folder to a GitHub repository.
2. In the repository, open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, with branch `main` and folder `/ (root)`.
4. After a minute the app is live at `https://YOUR-GITHUB-NAME.github.io/REPO-NAME/`.

### 3. Install it on your iPhone
1. Open the app's address in **Safari**. It has to be Safari.
2. Tap the **Share** button, then **Add to Home Screen**, then **Add**.
3. Open it from the home screen and sign in. It now runs full-screen with its own icon and works offline.

On your computer, just bookmark the address and sign in with the same account.

## Reminders
Tap **Reminders** at the bottom of the app on each device you want notifications on. On iPhone this only works in the app added to your home screen.

How it works:
- The app saves the next week of reminders to `users/{uid}/push/schedule`, and each device's push address to `users/{uid}/push/subs`.
- [`.github/workflows/reminders.yml`](.github/workflows/reminders.yml) runs [`scripts/send-reminders.mjs`](scripts/send-reminders.mjs) every 5 minutes. It sends whatever is due as a Web Push notification.
- The workflow signs in to Google Cloud without a stored key, using Workload Identity Federation:
  - service account `reminder-sender@planner-2027-fkwgn.iam.gserviceaccount.com`
  - role: `roles/datastore.user`
  - only this repo can use it, through pool `github` and provider `planner-2027`
- The Web Push keys are stored in the repo:
  - public key: variable `VAPID_PUBLIC_KEY`, also copied into `js/push-config.js`
  - private key: secret `VAPID_PRIVATE_KEY`
- GitHub can start scheduled jobs a few minutes late, so reminders aren't always on the exact minute.
- Actions logs are public for a public repo, so the sender only logs counts.

## Planner inbox sheet
Claude can add, change and remove planner entries without signing in, through a private Google Sheet in your Drive called **2027 planner inbox (for Claude)**. The planner itself works exactly as before.

How it works:
- Every 5 minutes, after the reminders, [`scripts/sheet-sync.mjs`](scripts/sheet-sync.mjs) reads the sheet with the same keyless sign-in as the reminders and updates your planner in Firestore.
- **Entries** tab: one row per entry Claude manages. Change a row to change the entry; delete the row to remove it. Columns: `id`, `type` (`plan`, `repeat`, `todo` or `countdown`), `date` (like `2027-01-05`), `start` (like `18:30`), `minutes`, `title`, `subject` (a class name from your timetable), `repeat` (`daily`, `weekdays`, `weekly`, `fortnightly` or `monthly`; weekly can list days, like `weekly mon wed`), `until`, and `status`, which the sync fills in.
- **Remove** tab: removes an entry you added in the app. Copy its `id` and `title` from the Planner tab. It's only removed if the title still matches.
- **Planner** tab: a read-only copy of your planner (from a week ago on), so Claude can see what's already there. It's rewritten whenever the planner changes.
- Ticks and to-do steps you add in the app stay when Claude changes an entry. If a row has a mistake, the entry stays as it was and the status says what's wrong.
- Reminders for new entries start once you next open the planner, because the app works out the reminder times.
- The sheet stays private: only you and the service account can open it. Actions logs show only counts.

Setup (once):
1. Turn on the **Google Sheets API** for the `planner-2027-fkwgn` project: Google Cloud console → APIs & Services → Library → search "Google Sheets API" → **Enable**.
2. Share the sheet with `reminder-sender@planner-2027-fkwgn.iam.gserviceaccount.com` as an **Editor**, with "Notify people" unticked.

The sheet's id is in `sheet-sync.mjs`. To use another sheet, set a repository variable `PLANNER_SHEET_ID` and pass it to the step in `reminders.yml`. The logic is tested with `node --test scripts/sheet-lib.test.mjs`.

## How saving works
- Every change is kept on the device first, then sent. If there's no signal, or the app is closed too quickly, it's sent the next time the app is open and online.
- Saves are merged with what's already on the server ([`js/merge.js`](js/merge.js)), so two devices can't overwrite each other. If both change the same detail, the one that saves last wins. A delete never beats an edit.
- Firebase's library can lose its connection without noticing, so the app opens a fresh one when you come back to it, and every couple of minutes while it's on screen.
- The planner can't be edited until it has loaded once, so a blank planner is never saved over the real one.
- Daily backups: Settings → Your data → Restore a backup.

Tests, no install needed: `node --test scripts/merge.test.mjs scripts/sheet-lib.test.mjs`

## Moving data from the Claude version
1. In the Claude planner, tap **Copy my data** at the bottom of the page.
2. In this app, tap **Import data** at the bottom, paste, and tap **Import**.

## Run it locally
```
python -m http.server 8127
```
Then open <http://localhost:8127>. Until `firebase-config.js` is filled in, the app saves to the browser only.

## Files
| File | What it does |
|---|---|
| `index.html` | Page layout, sign-in screen, iPhone home-screen tags |
| `css/app.css` | All styles, including the covers and the iPhone tab bar |
| `js/app.js` | The planner itself |
| `js/store.js` | Firebase sign-in and sync |
| `js/merge.js` | Joins up changes made on two devices |
| `js/firebase-config.js` | Your Firebase project's settings |
| `sw.js` | Offline support |
| `manifest.webmanifest`, `icons/` | App name and icons for the home screen |
| `firestore.rules` | Database security rules to paste into Firebase |
| `scripts/sheet-sync.mjs`, `scripts/sheet-lib.mjs` | Planner inbox sheet sync |
