"""v5.74: 3급 핵심 정리 — '꼭 외울 것'/'한 번 읽어 둘 것', 형광펜, 용어 풀이(정리·문제·해설)."""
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
try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=os.environ.get('MD_BROWSER_EXECUTABLE') or None,
                                     args=['--no-sandbox', '--disable-dev-shm-usage'])
        page = browser.new_page(viewport={'width': 390, 'height': 844})
        page.route('**/*', lambda route: route.continue_() if route.request.url.startswith(origin) else route.abort())
        page.on('pageerror', lambda e: report['page_errors'].append(str(e)))
        page.goto(origin, wait_until='load')
        page.get_by_role('button', name='동의합니다', exact=True).click()
        page.wait_for_function("typeof mdSsmHome==='function'")
        page.evaluate("mdSsmHome()")
        page.wait_for_function("!!document.body.innerText.match(/장별 학습/)")
        assert page.evaluate("MD_SSM.chapters.every(c=>Array.isArray(c.core)&&c.core.length>=3&&!c.summary)")
        report['cases'].append('every chapter has 3+ must-know points and no old flat summary')
        page.evaluate("mdSsmShowSummary(1)")
        page.wait_for_function("!!document.body.innerText.match(/꼭 외울 것/)")
        text = page.locator('#app').inner_text()
        assert '한 번 읽어 둘 것' in text and '이 장 개념 학습' in text, text[:300]
        assert page.locator('#app .ssm-num').count() == page.evaluate("MD_SSM.chapters[0].core.length")
        assert page.locator('#app .ssm-hl').count() >= 3
        report['cases'].append('summary splits must-know (numbered) and read-once points, numbers highlighted')
        names = page.evaluate("[...app.querySelectorAll('.mdw')].map(s=>s.dataset.mdt)")
        assert len(names) == len(set(names)) and '관리청' in names, names
        page.evaluate("MDEnglishWordPopup.show(app.querySelector('.mdw[data-mdt=\"관리청\"]'))")
        pop = page.locator('#mdw-pop').inner_text()
        assert '관리청' in pop and '무역항' in pop, pop
        page.evaluate("MDEnglishWordPopup.hide()")
        report['cases'].append('each term is marked once per summary and its popup shows the meaning')
        # A Latin term never matches inside a longer word (STC in STCW).
        page.evaluate("mdSsmShowSummary(11)")
        page.wait_for_function("!!document.body.innerText.match(/STCW/)")
        assert page.locator('#app .mdw[data-mdt="STC"]').count() == 0
        report['cases'].append('STC is not marked inside STCW')
        # Questions and explanations use the same glossary.
        page.evaluate("mdSsmShowSummary(1)")
        page.evaluate("mdSsmStartChapter(1,'study')")
        page.wait_for_function("currentMode==='past'&&pastQueue.length>0&&pastQueue[0]._short==='ssm'")
        assert page.locator('#app .mdw').count() >= 1
        report['cases'].append('question text marks glossary terms')
        page.locator(f'[onclick="choosePastAnswer({page.evaluate("pastQueue[0][\'정답\']")})"]').click()
        page.wait_for_function("!!document.body.innerText.match(/교재 \\d+쪽/)")
        has = page.evaluate("[...app.querySelectorAll('.mdw')].some(s=>!!MDEnglishWordPopup.termLookup(null,s.dataset.mdt))")
        assert has
        report['cases'].append('explanation terms resolve through the 3급 glossary')
        page.screenshot(path=str(OUT / 'ssm-summary-v574.png'), full_page=True)
        # v5.75: 선택과목 — 기본 항해, 산업안전관리는 접고 모의시험에서 빠지며 항해는 3급 항해사 기출로.
        # v5.78: 모의시험·장 목록은 첫 화면 메뉴 아래 화면으로.
        page.evaluate("currentMode='past-menu'; mdSsmMock()")
        page.wait_for_function("document.querySelectorAll('.past-allyears-subj-check').length>0")
        checks = page.evaluate("[...document.querySelectorAll('.past-allyears-subj-check')].map(c=>c.value)")
        assert '산업안전관리' not in checks and len(checks) == 4, checks
        page.evaluate("mdSsmChapters()")
        page.wait_for_function("!!document.querySelector('.ssm-ch')")
        assert page.locator('.ssm-tab', has_text='산업안전').count() == 0 and page.locator('.ssm-tab').count() == 4
        report['cases'].append('elective 항해 (default): mock covers the 4 common subjects, 산업안전관리 folded away')
        page.evaluate("mdSsmMenu()")
        page.get_by_role('button', name="항해 문제만 풀기").click()
        page.wait_for_function("pastSubjectId==='navi3'&&document.querySelectorAll('.past-allyears-subj-check').length>0")
        picked = page.evaluate("[...document.querySelectorAll('.past-allyears-subj-check')].filter(c=>c.checked).map(c=>c.value)")
        assert picked == ['항해'], picked
        report['cases'].append("the 항해 button opens 3급 항해사 past exams with only 항해 checked")
        page.evaluate("mdSsmHome()")
        page.wait_for_function("!!document.body.innerText.match(/선택과목/)")
        page.evaluate("mdSsmSetElective('산업안전관리')")
        page.evaluate("mdSsmMock()")
        page.wait_for_function("document.querySelectorAll('.past-allyears-subj-check').length>0")
        checks = page.evaluate("[...document.querySelectorAll('.past-allyears-subj-check')].map(c=>c.value)")
        page.evaluate("mdSsmChapters()")
        page.wait_for_function("!!document.querySelector('.ssm-ch')")
        assert '산업안전관리' in checks and page.locator('.ssm-tab', has_text='산업안전').count() == 1, checks
        page.evaluate("mdSsmSetElective('항해')")
        report['cases'].append('choosing 산업안전관리 brings it back into the mock and chapter list')
        assert not report['page_errors'], report['page_errors']
        browser.close()
    report['status'] = 'PASS'
except Exception as error:
    report['status'] = 'FAIL'
    report['error'] = repr(error)
    raise
finally:
    (OUT / 'browser-ssm-summary-v574.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(report, ensure_ascii=False, indent=2))
    server.shutdown()

# v5.76: 개념 학습 checks run in the same CI job (no workflow change).
import runpy as _runpy
_runpy.run_path(str(Path(__file__).with_name("browser_ssm_concept_v576.py")), run_name="__main__")
