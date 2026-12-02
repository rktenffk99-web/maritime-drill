"""v5.83: 문제 풀이 아래 고정 버튼·첫 화면 '오늘 할 것'·해설 순서(용어 정리는 맨 뒤에 접기)."""
from datetime import date, timedelta
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import os
import threading
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'browser-test-results'
OUT.mkdir(exist_ok=True)


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


server = ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=str(ROOT)))
threading.Thread(target=server.serve_forever, daemon=True).start()
origin = f'http://127.0.0.1:{server.server_port}/'
report = {'cases': [], 'page_errors': []}

NAV_BOX = """(()=>{const n=document.querySelector('.md-solve-nav');if(!n)return null;const r=n.getBoundingClientRect();
return {top:Math.round(r.top),bottom:Math.round(r.bottom),vh:window.innerHeight,pos:getComputedStyle(n).position}})()"""
SETTINGS = """(()=>{const b=document.getElementById('md-settings-button').getBoundingClientRect();
const hb=[...document.querySelectorAll('#app>div:first-child button')].map(x=>x.getBoundingClientRect());
return {w:b.width,top:b.top,overlap:hb.some(r=>r.right>b.left&&r.left<b.right&&r.bottom>b.top&&r.top<b.bottom)}})()"""
POS = "(document.getElementById('app').innerText.match(/문제\\s*(\\d+)\\s*\\//)||[])[1]"

try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=os.environ.get('MD_BROWSER_EXECUTABLE') or None,
                                     args=['--no-sandbox', '--disable-dev-shm-usage'])
        page = browser.new_page(viewport={'width': 390, 'height': 844})
        page.route('**/*', lambda route: route.continue_() if route.request.url.startswith(origin) else route.abort())
        page.on('pageerror', lambda e: report['page_errors'].append(str(e)))
        page.goto(origin)
        page.get_by_role('button', name='동의합니다', exact=True).click()
        page.wait_for_function("typeof currentMode!=='undefined'&&currentMode==='select'")

        # 1) 해설 순서: 정답 해설이 먼저, 용어 정리는 맨 뒤에 접힘.
        out = page.evaluate("""renderExplainMarkdown('━━ 용어 정리 ━━\\n선회권: 배가 도는 범위\\n━━ 정답 해설 ━━\\n이유는 이것이다.')""")
        assert out.index('정답 해설') < out.index('용어 정리'), out
        assert '<details' in out and '<summary' in out and '이유는 이것이다' in out and '배가 도는 범위' in out, out
        plain = page.evaluate("renderExplainMarkdown('━━ 정답 해설 ━━\\n이유만 있다.')")
        assert '<details' not in plain and '이유만 있다' in plain, plain
        report['cases'].append('explanations show the reason first and fold 용어 정리 at the end')

        # 2) 첫 화면: 기록이 없으면 '오늘 할 것'이 없고, 계획·3급 기록이 있으면 두 줄이 뜬다.
        assert page.locator('[data-home-today]').count() == 0
        page.evaluate("renderNavigatorPassPlan('navi3')")
        page.wait_for_function("currentMode==='pass-plan'")
        target = (date.today() + timedelta(days=60)).isoformat()
        for grade in ('navi2', 'navi3'):
            page.locator(f'#pp-enable-{grade}').check()
            page.locator(f'#pp-date-{grade}').fill(target)
        page.locator('[onclick="saveNavigatorPassPlanSettings()"]').click()
        page.wait_for_timeout(800)
        page.evaluate("localStorage.setItem('md_ssm_cards_v1',JSON.stringify({'1:core:0':{box:0,due:1,seen:1,last:1}}));selectGroup(null)")
        page.wait_for_selector('[data-home-today]')
        text = page.locator('[data-home-today]').inner_text()
        assert '합격 플랜' in text and 'D-' in text and '3급 필기' in text and '복습 카드' in text, text
        assert page.evaluate("document.body.classList.contains('md-home-compact')")
        report['cases'].append('main shows a today card with the pass plan (D-day) and 3급 review rows only when there is data')

        # 3) 숙제 풀이: 이전·다음 줄이 아래 고정, 진행 막대, 설정 아이콘은 남고 겹치지 않음.
        page.locator('[data-today="pass-plan"]').click()
        page.wait_for_function("currentMode==='pass-plan'")
        page.locator('#app button', has_text='오늘 숙제 시작').first.click()
        page.wait_for_function("currentMode==='pass-plan-session'", timeout=60000)
        page.wait_for_selector('.md-solve-nav')
        nav = page.evaluate(NAV_BOX)
        assert nav['pos'] == 'fixed' and abs(nav['bottom'] - nav['vh']) <= 1, nav
        assert page.locator('.md-solve-prog').count() == 1
        settings = page.evaluate(SETTINGS)
        assert settings['w'] > 0 and settings['top'] < 60 and not settings['overlap'], settings
        page.locator('[onclick^="chooseNavigatorPassPlanAnswer("]').first.click()
        page.wait_for_timeout(300)
        nav = page.evaluate(NAV_BOX)
        assert nav['pos'] == 'fixed' and abs(nav['bottom'] - nav['vh']) <= 1, nav
        page.locator('.md-solve-nav button', has_text='다음').click()
        page.wait_for_function(f"{POS}==='2'")
        page.keyboard.press('Digit1')
        page.wait_for_timeout(200)
        page.keyboard.press('Enter')
        page.wait_for_function(f"{POS}==='3'")
        page.locator('#md-settings-button').click()
        page.wait_for_selector('#md-modal-wrap', state='visible')
        page.evaluate('closeModal()')
        page.wait_for_selector('#md-modal-wrap', state='hidden')
        report['cases'].append('homework keeps 이전/다음 pinned at the bottom before and after answering, with a progress bar and a reachable settings icon')

        # 4) 그만 → 첫 화면에서 이어서, 위쪽 줄 복구.
        page.locator('#app button', has_text='그만').click()
        page.wait_for_timeout(300)
        if page.locator('#_confirmDialog button', has_text='확인').count():
            page.locator('#_confirmDialog button', has_text='확인').click()
        page.wait_for_timeout(500)
        page.evaluate("selectGroup(null)")
        page.wait_for_selector('[data-home-today]')
        assert '하던 숙제' in page.locator('[data-home-today]').inner_text()
        assert not page.evaluate("document.body.classList.contains('md-solving')")
        assert page.evaluate("getComputedStyle(document.getElementById('md-sync-summary')).display") != 'none'
        assert page.locator('.md-solve-nav').count() == 0
        report['cases'].append('leaving homework restores the toolbar, and the main card offers to resume it')
        assert not report['page_errors'], report['page_errors']
        browser.close()
    report['status'] = 'PASS'
except Exception as e:
    report['status'] = 'FAIL'
    report['error'] = str(e)
    raise
finally:
    (OUT / 'browser-solve-home-v583.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(report, ensure_ascii=False, indent=2))
    server.shutdown()
