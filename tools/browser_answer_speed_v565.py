"""v5.65: picking an answer must not decode every Drive field clock or re-check the whole paper.

Counts work instead of timing it (CI machines vary): during an answer click in a
mock exam, with Drive sync turned on, the full sync state is never decoded and the
source papers are not looked up again once the queue was checked.
"""
from datetime import date, timedelta
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
import json, os, threading
from playwright.sync_api import sync_playwright
from browser_navigation_helpers import wait_plan
ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'browser-test-results'; OUT.mkdir(exist_ok=True)


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


server = ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=str(ROOT)))
threading.Thread(target=server.serve_forever, daemon=True).start()
origin = f'http://127.0.0.1:{server.server_port}/'
report = {'cases': [], 'page_errors': []}
COUNT = """() => {
  window.__count = {full: 0, paper: 0};
  const full = window.driveSyncLoadState, paper = window.getPastExam;
  window.driveSyncLoadState = function () { window.__count.full++; return full.apply(this, arguments); };
  window.getPastExam = function () { window.__count.paper++; return paper.apply(this, arguments); };
}"""
try:
    with TemporaryDirectory(prefix='md-v565-') as profile, sync_playwright() as pw:
        ctx = pw.chromium.launch_persistent_context(profile, headless=True, executable_path=os.environ.get('MD_BROWSER_EXECUTABLE') or None,
                                                    viewport={'width': 390, 'height': 844}, args=['--no-sandbox', '--disable-dev-shm-usage'])
        ctx.route('**/*', lambda route: route.continue_() if route.request.url.startswith(origin) else route.abort())
        page = ctx.pages[0]; page.set_default_timeout(60000)
        page.on('pageerror', lambda e: report['page_errors'].append(str(e)))
        page.goto(origin, wait_until='load')
        page.get_by_role('button', name='동의합니다', exact=True).click()
        page.evaluate("renderNavigatorPassPlan('navi2')"); wait_plan(page, configure=True)
        page.locator('#pp-enable-navi2').check(); page.locator('#pp-enable-navi3').uncheck()
        page.locator('#pp-date-navi2').fill((date.today() + timedelta(days=30)).isoformat())
        for field in page.locator('input[data-pp-subject="navi2"]').all():
            field.check()
        page.locator('[onclick="saveNavigatorPassPlanSettings()"]').click(); wait_plan(page, tab='mock')
        # Drive sync on (no token: nothing is uploaded), like a connected learner.
        page.evaluate("() => {const s=driveSyncLoadState();s.enabled=true;driveSyncSaveState(s)}")
        page.evaluate('startNavigatorUnifiedMock("navi2")')
        page.wait_for_function("currentMode==='past'&&pastQueue.length===125")
        page.evaluate(COUNT)
        # The first answer after the counters were installed may re-check the queue once.
        page.locator('[onclick="choosePastAnswer(0)"]').click()
        page.locator('[onclick="pastNext()"]').click()
        page.evaluate('() => {window.__count.full=0;window.__count.paper=0}')
        for i in range(5):
            page.locator(f'[onclick="choosePastAnswer({i % 4})"]').click()
            page.locator('[onclick="pastNext()"]').click()
        count = page.evaluate('window.__count')
        report['counts'] = count
        assert count['full'] == 0, count
        report['cases'].append('answers with Drive sync on never decode every field clock (status uses the header)')
        assert count['paper'] == 0, count
        report['cases'].append('answers do not re-check the whole paper against its source again')
        saved = page.evaluate("getPastProgress(pastProgressId).state.answers.filter(a=>a!==null).length")
        assert saved == 6, saved
        report['cases'].append('every answer is still saved')
        label = page.locator('#md-sync-summary-label').inner_text()
        assert label.startswith('Drive · '), label
        report['cases'].append('the top status still shows the Drive state')
        assert not report['page_errors'], report['page_errors']
    report['status'] = 'PASS'
except Exception as error:
    report['status'] = 'FAIL'; report['error'] = str(error); raise
finally:
    (OUT / 'browser-answer-speed-v565.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(report, ensure_ascii=False, indent=2))
    server.shutdown()
