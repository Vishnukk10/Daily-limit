# Daily Limit

Splits your monthly money into a limit for each day. Installs on Android and iPhone, works offline, keeps data only on your phone.

## Open on a computer
Unzip first, then double-click `DailyLimit.html`.
It keeps its own data, separate from the online version. After editing code, run `python3 build-single.py` to rebuild it.

## What's inside
- Home: today's money, "Can I buy?", add money, one-tap repeat, transactions
- Insights: pace and forecast, calendar, categories, weekdays, plain findings, savings goal
- Cards: today, savings, month (tap to flip)
- Friends: lent and borrowed, WhatsApp reminder (separate from the daily limit)

## Backup and restore
Settings > Save a backup makes a .json file. Restore shows what is inside, then merges or replaces. Either can be undone.
CSV exports are for analysis only.

## Money rules
1. Monthly money minus bills is split equally over the days.
2. Unspent money becomes savings when the day ends. Savings carry to the next month.
3. Overspending takes from savings first.
4. If savings run out, all remaining days of the month share the cost equally.
5. If there is nothing left at all, next month repays the difference.

A day with no entries counts as nothing spent.

## Put it online (free, GitHub Pages)
1. Create a new public repository, for example `daily-limit`.
2. "Add file" > "Upload files": drag in everything inside this folder (not the folder itself). Commit.
3. Settings > Pages > Source: "Deploy from a branch" > `main`, `/ (root)` > Save.
4. After a minute or two, open the link GitHub shows.

## Install on your phone
- Android (Chrome): menu > "Add to Home screen" or "Install app".
- iPhone (Safari): Share > "Add to Home Screen".

Install first, then set up from the home screen icon. On iPhone the installed app and Safari keep separate data.

## Tests
- Money logic: `npm test`
- Browser: `python3 tests/e2e.py` (needs Playwright for Python)

## Files
`js/engine.js` money logic · `js/calc.js` keypad maths · `js/store.js` saving · `js/app.js` screens · `styles.css` design · `sw.js` offline

---
Developer: Vishnu K K · Version 3.2.0
