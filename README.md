# Wage Book

A small app for one owner to track construction workers, sites, attendance, wages and advances. No login, no server, nothing to install.

## Open it

- **On a PC:** double-click `index.html`.
- **On a phone:** the files need to be on a web address first (any static hosting, such as GitHub Pages). Open the address, then choose **Add to Home Screen**. After that it also works without internet.

Always use the same browser on the same device. Records are saved there and are not shared with other devices.

## Backups

Records exist only in that browser. Clearing browser data or losing the device loses them.

- **Settings → Back up now** saves one file. Do this weekly and keep the file somewhere else. The Today screen gives a reminder after 7 days.
- **Settings → Restore a backup** loads that file, also on a new device. It replaces what is there.
- On an iPhone, add the app to the Home Screen before entering records. Safari can delete data from sites not opened for 7 days, and the Home Screen app keeps its own separate records.

## Daily use

1. **Attendance:** tap *Mark all present*, then change anyone who was absent, worked different hours or was at another site.
2. **Give advance** when a worker takes money early.
3. **Pay wages** at month end. Choose the date wages are paid up to. The app shows what is due and suggests how much advance to deduct.
4. **Reports** shows the month for every worker and site, and can be printed or opened in Excel.

## How wages are worked out

- **Hourly pay:** hours × rate.
- **Daily pay:** the full rate for a normal day, and a share of it for a shorter day.
- **Overtime:** hours past the normal day (8) are paid at 1.5 times. Change both in Settings. Set overtime to 1 for flat pay.
- **Rate changes** start from the date you choose, so earlier wages stay the same.
- **Balance** = earned − advances − wages paid. Minus means the worker owes you.
- **Outstanding advances** = advances given − advances deducted when paying wages.

Fridays, holidays, leave and end-of-service pay are not calculated automatically.

## For developers

Plain HTML, CSS and JavaScript with no build step.

| File | What it does |
| --- | --- |
| `logic.js` | All calculations, and a description of the saved data |
| `app.js` | Screens, forms, saving, backup |
| `sw.js` | Lets the app open without internet |
| `tests/index.html` | Open in a browser to run the calculation tests |

If you add a file the app needs, add it to the list in `sw.js` as well.
