"""v5.69: 선박안전관리사 3급 필기 in real Chromium — menu, chapter study, labels, explanation, mock."""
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
        # The group lists 3급 next to the interview subjects.
        page.evaluate("selectGroup('선박안전관리사')")
        card = page.get_by_role('button', name='선박안전관리사 3급 선택')
        card.wait_for()
        report['cases'].append('선박안전관리사 group lists 3급')
        card.click()
        page.wait_for_function("!!document.body.innerText.match(/장별 학습/)")
        text = page.locator('#app').inner_text()
        # v5.78: 첫 화면은 '오늘 할 것' + 메뉴(장별 학습 · 모의시험 · 선택과목)
        assert '오늘 할 것' in text and '장별 학습 · 핵심 정리' in text and '모의시험' in text, text[:400]
        assert page.evaluate("Object.keys(MD_PAST).filter(k=>k.includes('-ssm-')).length") >= 1
        page.screenshot(path=str(OUT / 'ssm-written-home.png'), full_page=True)
        report['cases'].append('3급 opens straight to its written home (no interview step) with today, chapters and the mock')
        # Chapter summary.
        page.evaluate("mdSsmShowSummary(MD_SSM.chapters[0].n)")  # v5.76: 장 목록은 개념 학습 버튼 하나
        page.wait_for_function("!!document.body.innerText.match(/핵심 정리/)")
        assert '이 장 개념 학습' in page.locator('#app').inner_text()
        report['cases'].append('chapter summary opens and links to the chapter questions')
        page.evaluate("mdSsmStartChapter(MD_SSM.chapters[0].n,'study')")
        page.wait_for_function("currentMode==='past'&&pastQueue.length>0&&pastQueue[0]._short==='ssm'")
        tags = page.evaluate("[...app.querySelectorAll('.tag')].map(t=>t.textContent.trim())")
        assert '교재' in tags and '1편 1장' in tags and not any(t.endswith('회') for t in tags), tags
        report['cases'].append('question tags read 교재 · 1편 1장 instead of a year and exam round')
        wrong = page.evaluate("(pastQueue[0]['정답']+1)%4")
        page.locator(f'[onclick="choosePastAnswer({wrong})"]').click()
        page.wait_for_function("!!document.body.innerText.match(/교재 \\d+쪽/)")
        report['cases'].append('the explanation shows the textbook page reference')
        # Wrong answers are collected when a session ends; record one directly.
        page.evaluate(f"addPastWrong(pastQueue[0],{wrong});renderPastWrongsList()")
        listing = page.locator('#app').inner_text()
        assert '교재 1편 1장 · 선박관계법규' in listing and '2026년 1회' not in listing, listing[:500]
        report['cases'].append('the wrong-answer list labels the question by textbook chapter')
        # Mock exam: random questions from the chosen subjects.
        page.evaluate("mdSsmHome()")
        page.wait_for_function("!!document.body.innerText.match(/장별 학습/)")
        page.get_by_role('button', name='모의시험').click()
        page.get_by_role('button', name='모의시험 시작 (과목당 25문)').click()
        page.wait_for_function("currentMode==='past'&&pastMode==='mock'&&pastQueue.every(q=>q._short==='ssm')")
        report['cases'].append('the mock exam draws from the selected 3급 subjects')
        # v5.79: 저장된 시험(이어 풀기) 카드는 맨 첫 화면에서만 — 다른 과목 화면 위에 끼어들지 않는다.
        page.get_by_role('button', name='저장하고 나가기', exact=True).click()
        page.wait_for_function("!!document.querySelector('.ssm-today')")
        assert page.locator('[data-past-resume]').count() == 0
        page.evaluate("pickPrepType('safety2')")
        page.wait_for_function("currentMode==='prep'")
        page.wait_for_timeout(200)
        assert page.locator('[data-past-resume]').count() == 0
        page.evaluate("selectGroup('선박안전관리사')")
        page.wait_for_timeout(200)
        assert page.locator('[data-past-resume]').count() == 0
        page.evaluate("selectGroup(null)")
        page.wait_for_function("document.querySelectorAll('[data-past-resume]').length===2")  # 장 문제 풀이 + 모의시험
        report['cases'].append('saved-exam cards appear only on the main screen, not on subject or 3급 screens')
        assert not report['page_errors'], report['page_errors']
    report['status'] = 'PASS'
except Exception as error:
    report['status'] = 'FAIL'
    report['error'] = str(error)
    raise
finally:
    (OUT / 'browser-ssm-written-v569.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(report, ensure_ascii=False, indent=2))
    server.shutdown()

# v5.74: 핵심 정리 개편 checks run in the same CI job (no workflow change).
import runpy as _runpy
_runpy.run_path(str(Path(__file__).with_name("browser_ssm_summary_v574.py")), run_name="__main__")
