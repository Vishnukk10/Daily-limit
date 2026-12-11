"""Browser test. Run: python3 tests/e2e.py  (needs Playwright)."""
import datetime as dt, functools, http.server, json, pathlib, sys, threading
from playwright.sync_api import sync_playwright, expect

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT)))
threading.Thread(target=server.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{server.server_port}/'
passed = []

def ok(name): passed.append(name); print('ok -', name)

def at(day, hour=10): return dt.datetime(2026, 11, day, hour, 0)

with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2 if SHOTS else 1,
                              is_mobile=True, has_touch=True, reduced_motion='reduce', timezone_id='Asia/Kolkata', accept_downloads=True)
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: m.type == 'error' and errors.append(m.text))
    page.clock.install(time=dt.datetime.fromisoformat('2026-11-11T10:00:00+05:30'))

    def go(day):
        page.clock.set_system_time(dt.datetime.fromisoformat(f'2026-11-{day:02d}T10:00:00+05:30'))
        page.reload()

    def shot(name):
        if SHOTS:
            page.wait_for_timeout(50); page.clock.run_for(3000)
            page.screenshot(path=str(SHOTS / f'{name}.png'), animations='disabled')

    def keys(text):
        for ch in str(text): page.click(f'#sheet [data-key="{ch}"]')

    def swipe(fraction=1.0):
        page.wait_for_timeout(600)  # let the sheet and knob finish moving
        knob, track = page.locator('#knob').bounding_box(), page.locator('#slider').bounding_box()
        x, y = knob['x'] + knob['width'] / 2, knob['y'] + knob['height'] / 2
        page.mouse.move(x, y); page.mouse.down()
        page.mouse.move(x + (track['width'] - knob['width']) * fraction, y, steps=8); page.mouse.up()

    def close_success():
        expect(page.locator('#sheet.done')).to_be_visible()
        page.clock.run_for(600)
        page.click('.done-body')
        expect(page.locator('#sheet')).not_to_be_visible()

    def add(amount, note=''):
        page.click('#pane-home [data-action=add]')
        keys(amount)
        if note: page.fill('#note', note)
        swipe(); close_success()

    def home(): page.click('[data-tab="0"]')

    left, savings, tomorrow = (page.get_by_test_id(x) for x in ('left', 'savings', 'tomorrow'))
    page.goto(URL)

    expect(page.locator('#intro')).to_be_hidden()  # reduced motion skips the intro
    moving = browser.new_page(viewport={'width': 390, 'height': 844})
    moving.goto(URL); expect(moving.locator('#intro')).to_contain_text('Daily Limit')
    moving.wait_for_timeout(1300)
    if SHOTS: moving.screenshot(path=str(SHOTS / '0-intro.png'))
    expect(moving.locator('#intro')).to_have_count(0, timeout=3000)
    moving.reload(); moving.locator('#intro').click(); expect(moving.locator('#intro')).to_have_count(0); moving.close()
    ok('intro plays, clears itself and can be tapped away')
    shot('0-setup')
    page.click('text=Start tracking')
    expect(page.locator('#error')).to_contain_text('Enter your monthly money')
    page.fill('#amount', '2500'); page.click('text=+ Add a bill')
    page.fill('.bill-name', 'Bus pass'); page.fill('.bill-amount', '3000'); page.click('text=Start tracking')
    expect(page.locator('#error')).to_contain_text('bills use up all')
    page.fill('.bill-amount', '500')
    expect(page.locator('#preview')).to_contain_text('₹100 a day for 20 days')
    ok('setup validation and preview')
    page.click('text=Start tracking')
    expect(left).to_have_text('₹100'); ok('daily limit after bills')

    page.click('#pane-home [data-action=add]'); keys(40); page.fill('#note', 'Chai and snack')
    swipe(0.4)
    expect(page.locator('#sheet.entry')).to_be_visible()
    assert page.evaluate("JSON.parse(localStorage['daily-limit:v1']).entries.length") == 0
    ok('half swipe does not save')
    swipe(); expect(page.locator('#sheet.done')).to_contain_text('₹60 left today')
    page.clock.run_for(600); expect(page.locator('#sheet.done')).to_be_visible(); close_success()
    expect(left).to_have_text('₹60'); expect(savings).to_have_text('₹0'); ok('full swipe saves once and shows success')

    go(12)
    expect(savings).to_have_text('₹60'); expect(left).to_have_text('₹100')
    expect(page.locator('#transactions')).to_contain_text('+₹60'); expect(page.locator('.day-head').first).to_contain_text('Yesterday'); ok('midnight moves unspent to savings')

    add(130, 'Lunch')
    expect(left).to_have_text('₹30'); expect(savings).to_have_text('₹30'); expect(tomorrow).to_have_text('₹100')
    expect(page.locator('.warn')).to_contain_text('₹30 taken from your savings'); ok('overspend uses savings first')

    page.click('#pane-home [data-action=add]'); keys('105×2')
    expect(page.locator('#equals')).to_have_text('= ₹210'); ok('calculator keypad')
    page.fill('#note', 'Movie ticket'); page.focus('#knob'); page.keyboard.press('Enter')
    expect(page.locator('#sheet.done.bad')).to_contain_text('₹180 taken from the next 18 days')
    page.clock.run_for(600); expect(page.locator('#sheet.done')).to_be_visible(); shot('6-over-done'); close_success()
    expect(savings).to_have_text('₹0'); expect(tomorrow).to_have_text('₹90'); ok('keyboard confirm, then coming days share the rest')
    shot('2-home-over')

    page.click('text=Movie ticket')
    for _ in range(3): page.click('#sheet [data-key="⌫"]')
    keys(50); swipe(); close_success()
    expect(tomorrow).to_have_text('₹99'); expect(left).to_have_text('₹80'); ok('editing recalculates')

    page.click('text=Movie ticket'); page.click('#delete')
    expect(savings).to_have_text('₹30'); ok('deleting recalculates')

    go(13); add(35, 'Auto'); expect(left).to_have_text('₹65'); shot('1-home')

    page.click('#pane-home [data-action=add]')
    expect(page.locator('#knob')).to_be_hidden()
    page.keyboard.type('5/0'); expect(page.locator('#equals')).to_have_text('Not a valid amount')
    expect(page.locator('#knob')).to_be_hidden()
    page.click('#sheet [data-action=close]'); expect(left).to_have_text('₹65'); ok('empty and invalid amounts cannot be saved')

    page.click('[data-tab="1"]')
    page.click('#calendar [data-date="2026-11-11"]')
    page.click('text=Add a spend for this day')
    expect(page.locator('#date')).to_have_value('2026-11-11')
    keys(143); page.click('#sheet [data-key="×"]'); keys(2); page.click('#equals'); expect(page.locator('#display')).to_have_text('₹286')
    for _ in range(3): page.click('#sheet [data-key="⌫"]')
    keys(9); swipe(); close_success()
    home(); expect(savings).to_have_text('₹21'); ok('backdated spend from the calendar')

    page.click('[aria-label=Search]'); page.fill('#search', 'lunch')
    expect(page.locator('#transactions button.row')).to_have_count(1)
    page.fill('#search', 'zzz'); expect(page.locator('#transactions')).to_contain_text('Nothing matches')
    page.click('[aria-label="Filter by category"]'); page.click('[data-action=filter][data-cat=Travel]')
    expect(page.locator('#transactions')).to_contain_text('Nothing matches')
    page.click('[aria-label="Filter by category"]'); ok('search and filter')

    page.click('#pane-home [data-action=add]'); keys(5)
    page.fill('#note', '<img src=x onerror=alert(1)>'); swipe(); close_success()
    expect(page.locator('#transactions img')).to_have_count(0); ok('notes are shown as text, not HTML')

    page.click('.edge'); expect(page.locator('.card')).to_have_count(3); page.clock.run_for(1500)
    expect(page.locator('.card.gold .face-front')).to_contain_text('₹60'); shot('4-cards'); home(); ok('cards screen')

    page.click('[data-tab="2"]')
    page.click('#pane-cards .card.emerald .face-front'); page.click('#pane-cards .card.emerald [data-action=goal]')
    page.click('#save-goal'); expect(page.locator('#sheet-error')).to_contain_text('name and an amount')
    page.fill('#goal-name', 'Headphones'); page.fill('#goal-target', '2000'); page.click('#save-goal')
    page.click('[data-tab="1"]'); expect(page.locator('.goal')).to_contain_text('Headphones')
    expect(page.locator('.tiles').first.locator('.tile')).to_have_count(4); expect(page.locator('.shares li').first).to_contain_text('Food')
    expect(page.locator('#pane-insights')).to_contain_text('Needs 7 finished days')
    expect(page.locator('#pane-insights')).to_contain_text('A forecast appears after 5 finished days')
    ok('card flips; savings goal and early-month insights'); page.click('[data-tab="3"]')

    page.click('[data-action=iou]'); page.fill('#iou-person', 'Arjun'); page.fill('#iou-amount', '200'); page.click('#save-iou')
    expect(page.locator('.iou')).to_contain_text('You lent')
    link = page.get_attribute('.iou a', 'href'); assert link.startswith('https://wa.me/?text=Hi%20Arjun'), link
    home(); expect(left).to_have_text('₹60')
    page.click('[data-tab="3"]'); page.click('[data-action=iou-settle]'); expect(page.locator('.iou')).to_contain_text('Settled')
    page.click('[data-action=iou-delete]'); expect(page.locator('.iou')).to_have_count(0)
    home(); ok('lent money: add, remind, settle, delete, limit unchanged')

    add(1, 'Chai'); add(1, 'Chai')
    page.click('.repeat button'); expect(page.locator('#note')).to_have_value('Chai'); expect(page.locator('#display')).to_have_text('₹1')
    swipe(); close_success(); expect(left).to_have_text('₹57'); ok('one-tap repeat spend')

    assert not page.evaluate(r'/\p{Extended_Pictographic}/u.test(document.body.innerText.replace(/⌫/g, ""))'); ok('no emojis on screen')

    page.click('[aria-label=Settings] >> visible=true'); page.fill('#amount', '3300'); page.click('text=Save changes')
    expect(left).to_have_text('₹97'); ok('changing monthly money recalculates')

    page.click('[aria-label=Settings] >> visible=true')
    with page.expect_download() as d: page.click('[data-action=export]')
    backup = pathlib.Path(d.value.path()).read_text()
    count = len(json.loads(backup)['entries'])
    page.click('text=Erase everything'); page.click('#yes')
    expect(page.locator('text=Set up your month')).to_be_visible()
    page.set_input_files('#import', files=[{'name': 'bad.json', 'mimeType': 'application/json', 'buffer': b'{"version":9}'}])
    expect(page.locator('#toast')).to_contain_text('not a valid backup')
    page.set_input_files('#import', files=[{'name': 'b.json', 'mimeType': 'application/json', 'buffer': backup.encode()}])
    expect(left).to_have_text('₹97')
    assert len(page.evaluate("JSON.parse(localStorage['daily-limit:v1']).entries")) == count
    ok('backup, erase, reject bad file, restore')

    page.evaluate("navigator.serviceWorker.ready"); page.reload()
    ctx.set_offline(True); page.reload(); expect(left).to_have_text('₹97'); ctx.set_offline(False); ok('works offline')

    page.clock.set_system_time(dt.datetime.fromisoformat('2026-11-13T23:59:50+05:30')); page.reload()
    before = savings.inner_text(); page.clock.run_for(61000)
    expect(savings).not_to_have_text(before); ok('rolls over while app is open')

    page.clock.set_system_time(dt.datetime.fromisoformat('2026-12-02T09:00:00+05:30')); page.reload()
    expect(page.locator('.check')).to_be_visible(); page.click('[data-action=keep-plan]')
    expect(page.locator('.check')).to_have_count(0); ok('new month asks once about the money')
    page.click('[data-tab="1"]'); expect(page.locator('#month-name')).to_have_text('December 2026')
    page.click('[aria-label="Previous month"]'); expect(page.locator('#month-name')).to_have_text('November 2026'); ok('new month and history')

    for w, h in ((320, 568), (390, 844), (430, 932)):
        page.set_viewport_size({'width': w, 'height': h})
        for t in ('0', '1', '2', '3'):
            page.click(f'[data-tab="{t}"]')
            page.wait_for_timeout(1200)  # cards are still flying in before this
            assert page.evaluate('[...document.querySelectorAll(".pane")].every(p => p.scrollWidth <= p.clientWidth + 1)'), (w, t)
        home()
        assert page.evaluate('''[...document.querySelectorAll("#pane-home .actions button")].every(b => { const r = b.getBoundingClientRect();
            return [r.left + 4, r.right - 4].every(x => b.contains(document.elementFromPoint(x, r.top + r.height / 2))) })'''), ('covered', w)
        page.click('#pane-home [data-action=add]'); keys(5)
        page.locator('#sheet [data-key="0"]').scroll_into_view_if_needed(); swipe(); close_success()
    ok('usable on small and large phones')

    # A month and a half of seeded history for the richer screens.
    seed = {'version': 1, 'plans': {'2026-10': {'amount': 600000, 'bills': [{'name': 'Bus pass', 'amount': 60000}], 'startDay': 1}},
            'entries': [], 'incomes': [], 'ious': [{'id': 'f1', 'person': 'Arjun', 'amount': 20000, 'kind': 'lent', 'date': '2026-11-10', 'settled': None}], 'goal': {'name': 'Headphones', 'target': 200000}}
    cats = [('Food', 'Lunch'), ('Travel', 'Bus'), ('Study', 'Notes'), ('Fun', 'Movie'), ('Shopping', 'Shirt')]
    for i in range(50):
        d = dt.date(2026, 10, 1) + dt.timedelta(days=i)
        if i % 9 == 4: continue
        weekend = d.weekday() >= 5
        c, n = cats[i % 5]
        seed['entries'].append({'id': f'a{i}', 'date': d.isoformat(), 'amount': (260 if weekend else 90 + i % 4 * 20) * 100, 'category': c, 'note': n})
        seed['entries'].append({'id': f'b{i}', 'date': d.isoformat(), 'amount': 3000, 'category': 'Food', 'note': 'Chai'})
    page.clock.set_system_time(dt.datetime.fromisoformat('2026-11-19T10:00:00+05:30'))
    page.set_viewport_size({'width': 390, 'height': 844})
    page.evaluate("d => { localStorage.clear(); localStorage['daily-limit:v1'] = JSON.stringify(d) }", seed); page.reload()
    expect(left).to_be_visible(); page.click('[data-action=keep-plan]'); shot('1-home')

    page.click('[data-tab="1"]'); pane = page.locator('#pane-insights')
    expect(pane.locator('.week > div')).to_have_count(7)
    expect(pane).to_contain_text('At this rate you finish near')
    expect(pane.locator('.findings')).to_contain_text('Weekend days cost')
    expect(pane.locator('.findings')).to_contain_text('than the month before')
    shot('2-insights')
    chart = pane.locator('.pace'); box = chart.bounding_box()
    chart.click(position={'x': 2, 'y': box['height'] / 2}); expect(pane.locator('.readout')).to_contain_text('1 Nov')
    chart.press('ArrowRight'); expect(pane.locator('.readout')).to_contain_text('2 Nov')
    chart.click(position={'x': box['width'] - 2, 'y': box['height'] / 2}); expect(pane.locator('.readout')).to_contain_text('30 Nov · even pace')
    ok('forecast, weekdays, findings and chart reading')
    for name, sel in (('3-calendar', '#calendar'), ('4-weekdays', '.week')):
        pane.locator(sel).evaluate("e => e.scrollIntoView({block: 'start'})"); shot(name)
    pane.locator('[data-action=planned]').first.click(); expect(page.locator('#toast')).to_contain_text('planned limit')
    home()

    page.click('[data-tab="3"]'); shot('7-friends'); page.click('[data-tab="2"]'); page.clock.run_for(1500); shot('8-cards'); home()
    assert 'Vishnu' not in page.locator('#app').inner_text(); ok('developer name appears only in settings')
    stored = lambda: page.evaluate("JSON.parse(localStorage['daily-limit:v1'])")
    n = len(stored()['entries'])
    page.click('[data-action=afford]')
    page.fill('#price', '1'); expect(page.locator('.verdict.good')).to_contain_text('fits')
    page.fill('#price', '999999'); expect(page.locator('.verdict.bad')).to_contain_text('do not have')
    page.fill('#price', '2000'); expect(page.locator('.verdict')).to_be_visible(); shot('5-afford')
    page.click('#sheet [data-action=close]'); assert len(stored()['entries']) == n; ok('can I buy: answers without saving')

    money = lambda t: float(t.replace('₹', '').replace(',', ''))
    before = money(savings.inner_text())
    page.click('[data-action=income]'); page.click('#save-income'); expect(page.locator('#sheet-error')).to_contain_text('above zero')
    page.fill('#income-amount', '500'); page.fill('#income-note', 'Gift'); page.click('#save-income')
    assert abs(money(savings.inner_text()) - before - 500) < .001
    page.click('text=Gift'); page.click('#yes'); assert abs(money(savings.inner_text()) - before) < .001
    ok('added money goes to savings and can be removed')

    page.click('[aria-label=Settings] >> visible=true'); shot('6-settings')
    expect(page.locator('#sheet .about')).to_contain_text('Version 3.2.0'); expect(page.locator('#sheet .about')).to_contain_text('Developer: Vishnu K K')
    page.locator('#sheet .about').scroll_into_view_if_needed(); shot('9-about')
    ok('settings shows version and developer name')
    for action, head in (('csv-spends', 'date,weekday,type,category,note,amount_inr'), ('csv-days', 'date,weekday,limit_inr,spent_inr,saved_inr,over_inr')):
        with page.expect_download() as d: page.click(f'[data-action={action}]')
        assert pathlib.Path(d.value.path()).read_text().startswith(head)
    ok('CSV exports')
    page.click('#sheet [data-action=close]')

    other = json.loads(json.dumps(stored()))
    other['entries'] = [{'id': 'z1', 'date': '2026-11-18', 'amount': 7700, 'category': 'Fun', 'note': 'From file'}]
    file = {'name': 'o.json', 'mimeType': 'application/json', 'buffer': json.dumps(other).encode()}
    def restore(button):
        page.click('[aria-label=Settings] >> visible=true'); page.set_input_files('#import', files=[file])
        expect(page.locator('.compare')).to_contain_text('1 spends'); page.click(button)
        expect(page.locator('#sheet')).not_to_be_visible()
    def undo():
        page.click('[aria-label=Settings] >> visible=true'); page.click('[data-action=undo]')
        expect(page.locator('#sheet')).not_to_be_visible()
    restore('#merge'); assert len(stored()['entries']) == n + 1; undo(); assert len(stored()['entries']) == n
    restore('#replace'); assert len(stored()['entries']) == 1; undo(); assert len(stored()['entries']) == n
    ok('merge, replace and undo a restore')

    page.click('[data-tab="2"]'); page.click('#pane-cards .card.sapphire .face-front'); page.click('#pane-cards [data-action=history]')
    expect(page.locator('[data-tab="1"]')).to_have_attribute('aria-current', 'page'); ok('month card opens the calendar')

    page.evaluate("localStorage['daily-limit:v1']='{broken'"); page.reload()
    expect(page.locator('text=could not be read')).to_be_visible()
    assert page.evaluate("localStorage['daily-limit:v1']") == '{broken'; ok('corrupt data is not overwritten')

    errors = [e for e in errors if 'ERR_INTERNET_DISCONNECTED' not in e]
    assert not errors, errors
    ok('no console errors')
    browser.close()

server.shutdown()
print(f'\n{len(passed)} browser checks passed')
