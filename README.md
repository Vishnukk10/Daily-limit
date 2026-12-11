<div align="center">

<img src="icons/icon-192.png" width="96" alt="Daily Limit logo">

# Daily Limit

**Know what you can spend today.**

Enter your money for the month. Daily Limit splits it into a limit for each day and re-plans when you overspend.

### [Open the app](https://YOUR-USERNAME.github.io/daily-limit/)

![Version](https://img.shields.io/badge/version-3.2.0-2fd0a8)
![PWA](https://img.shields.io/badge/PWA-installable-d3ad55)
![Dependencies](https://img.shields.io/badge/runtime%20dependencies-0-blue)
![Data](https://img.shields.io/badge/data-stays%20on%20your%20phone-lightgrey)

</div>

<table>
<tr>
<td align="center"><img src="docs/home.png" width="200" alt="Home screen"><br><sub>Today</sub></td>
<td align="center"><img src="docs/insights.png" width="200" alt="Insights screen"><br><sub>Insights</sub></td>
<td align="center"><img src="docs/cards.png" width="200" alt="Cards screen"><br><sub>Cards</sub></td>
<td align="center"><img src="docs/can-i-buy.png" width="200" alt="Can I buy screen"><br><sub>Can I buy?</sub></td>
</tr>
</table>

<p align="center"><sub>Screenshots use made-up data.</sub></p>

## Why

Monthly pocket money tends to disappear before the month does. A monthly budget says how much you had. This app answers the question you actually ask: **how much can I spend today?**

## Features

| | |
|---|---|
| **Daily limit** | Money minus bills, split across the days |
| **Auto re-planning** | Unspent money is saved; overspending is covered logically |
| **Can I buy?** | See what a purchase would change before you make it |
| **Insights** | Spending pace, forecast, calendar heatmap, categories, weekday averages |
| **Friends** | Track money lent and borrowed, send a WhatsApp reminder |
| **Savings goal** | Watch progress towards something you want |
| **Your data** | No account or server. Backup, restore and CSV export |
| **Works offline** | Installs on Android and iPhone from the browser |

## Install

| Android (Chrome) | iPhone (Safari) |
|---|---|
| Open the app link | Open the app link |
| Menu **⋮** → **Add to Home screen** | **Share** → **Add to Home Screen** |

Add it first, then set up your money from the home screen icon.

## How the money moves

```mermaid
flowchart TD
    A[Monthly money minus bills] --> B[Split into daily limits]
    B --> C{Spent more than today's limit?}
    C -- No --> D[Unspent goes to savings at day end]
    C -- Yes --> E[Take from savings first]
    E --> F{Still short?}
    F -- Yes --> G[Remaining days share the cost equally]
    G --> H{Nothing left this month?}
    H -- Yes --> I[Next month repays it]
```

A day with no entries counts as nothing spent. Savings carry over to the next month. Money lent to friends is tracked separately and does not change the limit.

## Under the hood

Plain HTML, CSS and JavaScript modules. No framework and no build step for the hosted app.

- **Money logic is pure** (`js/engine.js`), separate from the screens, and works in whole paise to avoid rounding errors
- **Forecast** is simple statistics (average daily spend, with a rough range from its spread), not a trained model
- **Offline** support through a service worker
- **Tests:** unit tests for the money logic and statistics, plus browser tests with Playwright

```
js/engine.js     money rules
js/insights.js   statistics
js/backup.js     merge and CSV
js/app.js        screens
styles.css       design
sw.js            offline support
tests/           unit and browser tests
```

## Run it locally

```bash
python3 -m http.server 8000      # then open http://localhost:8000
npm test                         # unit tests
python3 tests/e2e.py             # browser tests (needs Playwright for Python)
python3 build-single.py          # rebuild the single-file DailyLimit.html
```

## Privacy

Your entries are saved only in your browser on your device. Clearing site data or removing the app can erase them, so **save a backup** from Settings now and then.

## Developer

**Vishnu K K** · BTech Computer Science (Data Science)

Built with help from AI (Claude).
