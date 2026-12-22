# FitMamacita — combined update

A mobile-first, local-first Progressive Web App (PWA) for nutrition and fitness tracking.

## Included in this update
- AI meal estimation through the existing FitMamacita Cloudflare Worker and Groq connection. Only the meal description is sent for estimation; diary entries remain in local browser storage.
- Editable meal details and nutrition estimates before saving.
- Compact meal logger at the top of the dashboard.
- Daily calorie and protein progress rings, plus calories and protein remaining.
- Today's meal timeline grouped into Breakfast, Lunch, Snacks and Dinner, with subtotals.
- Quick-add favourites: save a meal from the diary, add it again later, or scale the portion (for example 0.5 or 1.5).
- Repeat yesterday: copies yesterday's meals to today as new entries. You can remove any copied entries you do not need.
- Small weekly activity summary. Samsung Health connection is not included yet.
- Compact weekly calorie/protein overview and Monday–Sunday daily overview. No weekly consistency score.
- Weight and workout logging, plus JSON backup export/import.

## Important data and update notes
- The app keeps its existing IndexedDB database name (`fitmamacita-db`) and upgrades the schema additively to version 2 by adding a `favorites` store. Existing meals, weights and workouts are retained.
- Do not clear browser data or delete the existing IndexedDB database when updating.
- Export a backup before replacing app files, as a precaution.
- GitHub Pages hosts the app files. Diary records and favourites are stored in the browser on the device where you use the app; there is no automatic sync between devices yet.
- The AI estimate is not a verified nutrition label. Review ingredients, quantities, calories and protein before adding the meal.
- Keep the Groq API key only in the Cloudflare Worker secret. Never put it in this repository.

## Upload to GitHub Pages
1. Download and unzip this update.
2. In the existing `BellaSierra/FitMamacita` repository, upload/replace the files in the repository root.
3. Include the `icons` folder as well as the root files.
4. Commit the changes. GitHub Pages will publish the update.
5. Open the app and refresh it. If the installed app still shows the old version, close it fully and reopen it after a short wait.

Do not delete the repository and do not clear browser storage.
