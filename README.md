# FitMamacita — starter app

A free, local-first Progressive Web App (PWA) starter for Android and desktop.

## What this first version does
- Logs meals with date, exact eating time, meal category, calories, protein and an estimate flag.
- Includes an offline ingredient estimator for a limited list of common foods (German and English names); estimates must be reviewed.
- Calculates Monday–Sunday calorie and protein totals.
- Shows daily totals for the selected week.
- Logs weight and workouts.
- Saves records in IndexedDB in the current browser.
- Exports and imports a JSON backup.
- Includes a basic service worker for offline app-shell caching.

## Important privacy and storage notes
- Meal, weight and workout records are stored in IndexedDB on the device/browser where you use the app.
- GitHub Pages hosts the app files; it does not receive your diary records through this app.
- Local records do not automatically sync between your Android phone and computer.
- Export backups regularly. Browser storage can be cleared, and local data is not a substitute for a backup.
- OneDrive sync is **not implemented yet**. It will require Microsoft sign-in and Graph API permissions. We should add it as a separate, optional step after testing the local app.
- AI photo recognition, voice transcription and cloud AI parsing are **not implemented**. The ingredient estimator is a small offline lookup, not AI. Avoid entering data into external AI services unless you choose to do so.

## Run locally
Because service workers require HTTPS or localhost, use a local development server rather than opening `index.html` directly. For example, with Python installed:
```bash
python -m http.server 8000
```
Then open `http://localhost:8000`.

## Publish with GitHub Pages
1. Create a GitHub account if you don't already have one.
2. Create a new repository named `fitmamacita`.
3. Upload the contents of this folder to the repository root (not the parent folder).
4. In the repository, open **Settings → Pages**.
5. Under **Build and deployment**, choose **Deploy from a branch**.
6. Select branch `main` and folder `/ (root)`, then Save.
7. Wait for GitHub Pages to publish the site. The address will look like `https://YOUR-USERNAME.github.io/fitmamacita/`.

## Install on Android
1. Open the published HTTPS address in Chrome on Android.
2. Open Chrome's three-dot menu.
3. Choose **Install app** or **Add to Home screen**.
4. Confirm. FitMamacita will appear on your home screen.

## Suggested next steps
1. Test adding meals and confirm weekly totals.
2. Add editing of existing entries and a more complete history view.
3. Add optional encrypted OneDrive backup/sync using Microsoft Graph and the app-folder permission.
4. Add optional AI food estimation only after choosing a privacy-conscious workflow.


## AI meal estimation (Groq)
This version sends only the meal description typed into the AI box to the FitMamacita Cloudflare Worker. The worker calls Groq; the diary remains stored locally in IndexedDB. AI results are estimates and must be reviewed before saving. The app falls back to the small offline food list if the AI service is unavailable.

Worker endpoint configured in app.js: https://fitmamacita-ai.isabellaegli.workers.dev
