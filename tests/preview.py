"""Runs DailyLimit.html inside locked-down preview frames, like a chat or email preview."""
import pathlib, sys
from playwright.sync_api import sync_playwright, expect

html = (pathlib.Path(__file__).resolve().parent.parent / 'DailyLimit.html').read_text(encoding='utf-8')
failed = False
with sync_playwright() as p:
    browser = p.chromium.launch()
    for sandbox in ('allow-scripts allow-same-origin', 'allow-scripts'):
        page = browser.new_page(viewport={'width': 420, 'height': 800})
        page.route('http://preview.test/', lambda r: r.fulfill(content_type='text/html', body='<body style="margin:0"></body>'))
        page.clock.set_fixed_time('2026-12-10T12:00:00Z')
        page.goto('http://preview.test/')
        page.evaluate('''([html, sandbox]) => { const f = document.createElement('iframe');
            f.sandbox = sandbox; f.style = 'width:420px;height:800px;border:0'; f.srcdoc = html; document.body.append(f); }''', [html, sandbox])
        app = page.frame_locator('iframe')
        try:
            app.locator('#amount').fill('3000', timeout=4000)
            app.locator('text=Start tracking').click()
            expect(app.get_by_test_id('left')).to_be_visible(timeout=3000)
            app.locator('#pane-home [data-action=add]').click()
            app.locator('#sheet [data-key="5"]').click()
            app.locator('#knob').press('Enter')
            expect(app.locator('#sheet.done')).to_be_visible(timeout=3000)
            page.wait_for_timeout(500); app.locator('.done-body').click()
            expect(app.locator('#transactions button.row')).to_have_count(1, timeout=3000)
            app.locator('[aria-label=Settings]').first.click()
            app.locator('#amount').fill('4000'); app.locator('#amount').press('Enter')
            expect(app.locator('#sheet')).not_to_be_visible(timeout=3000)
            expect(app.get_by_test_id('left')).to_have_text('₹177', timeout=3000)  # count-up ends exactly
            app.locator('[data-tab="2"]').click(); page.wait_for_timeout(1300)
            app.locator('.card.gold').hover(); app.locator('.card.gold .face-front').click()
            expect(app.locator('.card.gold')).to_have_class('card gold flipped')
            app.locator('.card.gold [data-action=add]').click(); app.locator('#sheet [data-action=close]').click()
            app.locator('[data-tab="3"]').click(); page.wait_for_timeout(900)
            app.locator('[data-action=iou]').click(); app.locator('#iou-person').fill('Anu'); app.locator('#iou-amount').fill('50')
            app.locator('#save-iou').click(); expect(app.locator('.iou')).to_have_count(1)
            print('ok -', sandbox)
        except Exception as e:
            failed = True
            print('FAIL -', sandbox, '|', str(e).splitlines()[0], '| screen says:', app.locator('body').inner_text()[:120].replace('\n', ' '))
        page.close()
    browser.close()
sys.exit(failed)
