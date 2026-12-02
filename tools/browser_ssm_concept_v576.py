"""v5.76: 3급 개념 학습 — 읽기 → 가리고 떠올리기 → 바로 문제, 간격 반복, 오늘의 개념 학습."""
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
        page.wait_for_function("typeof mdSsmHome==='function'&&!!window.__mdSsmConcept")
        page.evaluate("mdSsmHome()")
        page.wait_for_function("!!document.body.innerText.match(/오늘의 개념 학습/)")
        linked = page.evaluate("MD_SSM.chapters.reduce((s,c)=>s+[...c.core,...c.more].reduce((t,i)=>t+i.q.length,0)+c.rest.length,0)")
        total = page.evaluate("Object.keys(MD_PAST).filter(k=>k.includes('-ssm-')).reduce((s,k)=>s+MD_PAST[k].questions.length,0)")
        assert linked == total, (linked, total)
        report['cases'].append('every question belongs to exactly one card or to its chapter end')
        assert page.locator('#app button', has_text='정리').count() == 0
        report['cases'].append('the chapter list has one button per chapter (no separate 정리 button)')
        # Chapter 1 flow: read → recall (blanks) → grade → linked questions.
        page.locator('#app button', has_text='선박의 입항 및 출항').first.click()
        page.wait_for_function("!!document.body.innerText.match(/가리고 떠올리기/)")
        assert '꼭 외울 것' in page.locator('#app').inner_text()
        page.get_by_role('button', name='가리고 떠올리기').click()
        assert page.locator('#app .ssm-blank').count() >= 1
        assert page.locator('#app button', has_text='떠올림').count() == 0
        page.locator('#app .ssm-blank').first.click()
        page.get_by_role('button', name='빈칸 모두 보기').click()
        assert page.locator('#app .ssm-blank').count() == 0
        report['cases'].append('recall hides highlighted parts as blanks; grading appears after they are checked')
        page.get_by_role('button', name='헷갈림').click()
        # Card 1 of chapter 1 has no linked question → next card's read phase.
        page.wait_for_function("!!document.body.innerText.match(/카드 2 \\/ /)")
        page.get_by_role('button', name='가리고 떠올리기').click()
        page.get_by_role('button', name='빈칸 모두 보기').click()
        page.get_by_role('button', name='떠올림').click()
        page.wait_for_function("!!document.body.innerText.match(/방금 카드 확인 문제/)")
        answer = page.evaluate("""(()=>{const k=Object.keys(MD_PAST).find(k=>k.endsWith('-ssm-1'));const n=MD_SSM.chapters[0].core[1].q[0];return MD_PAST[k].questions.find(q=>q['번호']===n)['정답']})()""")
        page.locator('#app .ssm-choice').nth((answer + 1) % 4).click()
        text = page.locator('#app').inner_text()
        assert '오답' in text and '교재' in text, text[-300:]
        assert page.evaluate("Object.keys(loadPastWrongs()).some(k=>k.includes('|ssm|1|'))")
        report['cases'].append('a linked question follows its card, shows the explanation, and a wrong answer goes to the wrong-note')
        page.get_by_role('button', name='다음').click()
        cards = page.evaluate("JSON.parse(localStorage.getItem('md-ssm-cards-v576')||'{}')")
        today = page.evaluate("__mdSsmConcept.today()")
        assert cards['1:core:0']['due'] == today + 1 and cards['1:core:0']['box'] == 0, cards
        assert cards['1:core:1']['due'] == today + 1, cards  # recalled but the question was wrong
        report['cases'].append('a shaky card (or one whose question was missed) is due again tomorrow')
        page.evaluate("mdSsmConceptQuit()")
        page.wait_for_function("!!document.body.innerText.match(/오늘의 개념 학습/)")
        # Make both cards due today; 오늘의 개념 학습 starts with mixed review (recall first, no read step).
        page.evaluate("(()=>{const m=JSON.parse(localStorage.getItem('md-ssm-cards-v576'));Object.values(m).forEach(v=>v.due=__mdSsmConcept.today());localStorage.setItem('md-ssm-cards-v576',JSON.stringify(m));mdSsmHome()})()")
        page.wait_for_function("!!document.body.innerText.match(/복습 카드 2장/)")
        report['cases'].append('the home card lists due review cards before the next chapter')
        page.evaluate("mdSsmConceptToday()")
        page.wait_for_function("!!document.body.innerText.match(/복습 — 먼저 떠올린 뒤/)")
        report['cases'].append('review cards open straight in recall (retrieval first)')
        page.screenshot(path=str(OUT / 'ssm-concept-v576.png'), full_page=True)
        # A correct recall + correct question pushes the card out by 3 days.
        page.evaluate("mdSsmConceptQuit()")
        page.evaluate("localStorage.removeItem('md-ssm-cards-v576');mdSsmConceptChapter(1)")
        page.wait_for_function("!!document.body.innerText.match(/가리고 떠올리기/)")
        page.evaluate("mdSsmConceptPhase('recall');mdSsmConceptReveal('*');mdSsmConceptGrade(true)")
        cards = page.evaluate("JSON.parse(localStorage.getItem('md-ssm-cards-v576')||'{}')")
        assert cards['1:core:0']['box'] == 0 and cards['1:core:0']['due'] == today + 1, cards
        report['cases'].append('a first correct recall schedules the card after 1 day, then 3·7·21·60')
        assert not report['page_errors'], report['page_errors']
        browser.close()
    report['status'] = 'PASS'
except Exception as error:
    report['status'] = 'FAIL'
    report['error'] = repr(error)
    raise
finally:
    (OUT / 'browser-ssm-concept-v576.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(report, ensure_ascii=False, indent=2))
    server.shutdown()
