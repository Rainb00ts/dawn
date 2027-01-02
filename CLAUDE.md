# DAWN

A calendar app, live at https://rainb00ts.github.io/dawn/. GitHub Pages publishes the `main` branch of this public repo, so anything merged into `main` goes live. Accounts and syncing use the Firebase project `dawn-bfa3d` (free plan). Other apps share the `rainb00ts.github.io` address, so never clear storage or caches that are not DAWN's, and keep paths relative. Plain HTML, CSS and JavaScript: no build step and no packages. It also has to work when `index.html` is opened straight from a folder (`file://`), so scripts are classic scripts, not modules.

## Files
- `index.html`: the page, icons and windows
- `styles.css`: colors for each theme are at the top
- `app.js`: every page (Dashboard, Calendar, Projects, Habits, Finance) and how data is saved
- `cloud.js`: the only file that talks to Firebase (accounts and storage)
- `account.js`: the account window, and merging changes between devices
- `sw.js`: opens the app offline. Add any new file to `FILES` here.
- `DAWN-Setup.exe`: the Windows app's setup file, downloaded from Settings. The app is a window onto the live address, so it only needs rebuilding when the window itself changes. Its source is on the owner's computer, in `Documents\Claude\Dawn-windows`. Never rename or delete it.
- `firestore.rules`: each account can only open its own calendar. Never loosen this.

## Rules for changes
- The app's name is always spelled DAWN, in capitals. Web addresses and the names inside the code stay lowercase.
- Data is saved in `localStorage` under `calendar-app.v1`, and synced when signed in. Never rename or drop saved fields. A new top-level field has to be added to `fit()` and to the empty calendar at the end of `load()`.
- Money is whole cents, times are minutes after midnight, dates are `YYYY-MM-DD`. An event past midnight belongs to the day it starts, with an `end` above 1440.
- Check both a computer size and a phone size (about 390 px wide), and check that nothing scrolls sideways.
- Times are shown as AM/PM. Weeks in Finance run Monday to Sunday. The calendar starts in 2026.
- The sun in the logo stays yellow and the two lines stay blue in every theme.
- Never put personal data, passwords or private keys in these files. The Firebase values in `cloud.js` are meant to be public.

## Talking with the owner
- Use plain, friendly language, not technical terms. They call the cards "widgets".
- Never just list options. Always recommend one and say why.
- End every answer with a "What's Next" section that lists the exact next step.
