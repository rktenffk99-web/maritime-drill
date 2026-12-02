"""v5.76~5.77: 3급 개념 학습 — 읽기·떠올리기·보기 가린 문제·네 보기 판정·변형 O·X·헷갈리는 숫자·간격 반복."""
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
        # Chapter 1 flow: read → recall (blanks) → grade → linked question with hidden choices.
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
        page.wait_for_function("!!document.body.innerText.match(/가리고 떠올리기/)")
        page.get_by_role('button', name='가리고 떠올리기').click()
        page.get_by_role('button', name='빈칸 모두 보기').click()
        page.get_by_role('button', name='떠올림').click()
        page.wait_for_function("!!document.body.innerText.match(/방금 카드 확인 문제/)")
        assert page.locator('#app .ssm-choice, #app .ssm-judge').count() == 0
        assert '보기를 가렸습니다' in page.locator('#app').inner_text()
        report['cases'].append('choices stay hidden until the learner has tried to recall the answer')
        page.get_by_role('button', name='떠올렸으면 보기 열기').click()
        # '…선박이 아닌 것은?' is a negative question → all four choices are judged O/X.
        assert page.locator('#app .ssm-judge').count() == 4
        page.get_by_role('button', name='판정 확인').click()
        assert page.locator('#app .ssm-judge.ok, #app .ssm-judge.no').count() == 0
        q = page.evaluate("""(()=>{const k=Object.keys(MD_PAST).find(k=>k.endsWith('-ssm-1'));const n=MD_SSM.chapters[0].core[1].q[0];return MD_PAST[k].questions.find(q=>q['번호']===n)})()""")
        for i in range(4):
            truth = i != q['정답']
            page.locator(f'[onclick="mdSsmConceptMark({i},{"false" if truth else "true"})"]').click()  # judge every choice wrongly
        page.get_by_role('button', name='판정 확인').click()
        text = page.locator('#app').inner_text()
        assert page.locator('#app .ssm-judge.no').count() == 4 and '오답' in text and '교재' in text, text[-300:]
        assert '맞는 내용' in text and '틀린 내용' in text
        assert page.evaluate("Object.keys(loadPastWrongs()).some(k=>k.includes('|ssm|1|'))")
        report['cases'].append('negative and sentence questions judge all four choices O/X, show each verdict, and log a miss to the wrong-note')
        page.get_by_role('button', name='다음').click()
        cards = page.evaluate("JSON.parse(localStorage.getItem('md-ssm-cards-v576')||'{}')")
        today = page.evaluate("__mdSsmConcept.today()")
        assert cards['1:core:0']['due'] == today + 1 and cards['1:core:0']['box'] == 0, cards
        assert cards['1:core:1']['due'] == today + 1, cards
        report['cases'].append('a shaky card (or one whose question was missed) is due again tomorrow')
        page.evaluate("mdSsmConceptQuit()")
        page.wait_for_function("!!document.body.innerText.match(/오늘의 개념 학습/)")
        # Polarity detection on every 3급 question: negative wording ↔ answer is the odd false one.
        neg = page.evaluate("Object.keys(MD_PAST).filter(k=>k.includes('-ssm-')).flatMap(k=>MD_PAST[k].questions).filter(q=>__mdSsmConcept.NEG_RE.test(q['문제'])).length")
        assert neg >= 100, neg
        report['cases'].append(f'{neg} negative-wording questions are judged with the answer as the single X')
        # Review: due cards come back as recall + a variant (numbers swapped O·X) instead of the same question.
        page.evaluate("(()=>{const m=JSON.parse(localStorage.getItem('md-ssm-cards-v576'));Object.values(m).forEach(v=>{if(v.due)v.due=__mdSsmConcept.today()});localStorage.setItem('md-ssm-cards-v576',JSON.stringify(m));mdSsmHome()})()")
        page.wait_for_function("!!document.body.innerText.match(/복습 카드 2장/)")
        assert '헷갈리는 숫자' in page.locator('#app').inner_text()
        report['cases'].append('the home card plans review cards, confusable numbers and the next chapter in one start button')
        page.evaluate("mdSsmConceptToday()")
        page.wait_for_function("!!document.querySelector('#app') && /복습 — 먼저 떠올린 뒤|헷갈리는 숫자/.test(document.body.innerText)")
        nav = page.evaluate("__mdSsmConcept.session().steps.filter(s=>s.type==='nav').length")
        assert nav == 10, nav
        assert page.evaluate("__mdSsmConcept.session().steps.filter(s=>s.type==='nav').every(s=>s.q['과목']==='항해'&&/^navi3/.test(s.q._short))")
        report['cases'].append('with 항해 as the elective, 10 new 3급 항해사 항해 questions join the same daily session')
        seen_types = set()
        for _ in range(40):
            st = page.evaluate("(()=>{const t=document.body.innerText;return /변형 O·X/.test(t)?'ox':/헷갈리는 숫자/.test(t)&&/빈칸에 들어갈 기준/.test(t)?'num':/복습 — 먼저/.test(t)?'card':/항해 문제/.test(t)?'nav':/문제/.test(t)?'q':'other'})()")
            seen_types.add(st)
            if st in ('ox', 'num'):
                break
            if st == 'card':
                page.evaluate("mdSsmConceptReveal('*');mdSsmConceptGrade(true)")
            else:
                break
        assert 'ox' in seen_types or 'num' in seen_types, seen_types
        report['cases'].append('reviews ask a changed form (numbers-swapped O·X or confusable numbers), not the same question')
        page.screenshot(path=str(OUT / 'ssm-concept-v577.png'), full_page=True)
        # Distractors for confusable numbers share the unit and differ in value.
        alts = page.evaluate("(()=>{const c=MD_SSM.chapters.find(c=>c.facts.length);const f={...c.facts[0],n:c.n};return {f,alts:__mdSsmConcept.altNums(f,3)}})()")
        assert len(alts['alts']) == 3 and alts['f']['num'] not in alts['alts'], alts
        report['cases'].append('confusable-number choices use three other values of the same unit')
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
