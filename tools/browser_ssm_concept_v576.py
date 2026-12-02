"""v5.76~5.78: 3급 개념 학습 — 읽기 → 확인 문제 → 조금 뒤 떠올리기, 복습 변형 물음, 긍정 판정, 고정 화면 틀, 키보드."""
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
SESSION = "(()=>{const S=__mdSsmConcept.session();if(!S)return null;const s=S.steps[S.idx];return {type:s.type,mode:s.mode||s.kind||'',idx:S.idx,answered:!!S.answers[S.idx]}})()"
FRAME = "(()=>{const c=document.querySelector('.ssm-close').getBoundingClientRect(),b=document.querySelector('.ssm-bar-in').getBoundingClientRect();return [c.left,c.top,b.left,b.top,b.width].map(Math.round)})()"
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
        page.wait_for_function("!!document.querySelector('.ssm-today')")
        today = page.evaluate("__mdSsmConcept.today()")
        # v5.81: 3급 기록은 md_로 시작하는 이름이라 Drive 동기화·백업에 들어가고, 옛 이름 기록은 옮겨 합친다.
        page.evaluate(f"""(()=>{{localStorage.setItem('md-ssm-cards-v576',JSON.stringify({{'1:core:0':{{box:1,due:{today},seen:3,last:{today - 1}}},'1:core:1':{{box:0,due:{today + 1},seen:1,last:{today}}}}}));
          localStorage.setItem('md_ssm_cards_v1',JSON.stringify({{'1:core:1':{{box:1,due:{today + 3},seen:2,last:{today}}}}}));localStorage.setItem('md-ssm-elective-v575','항해')}})()""")
        page.reload()
        page.wait_for_function("typeof mdSsmHome==='function'&&!!window.__mdSsmConcept")
        moved = page.evaluate("[JSON.parse(localStorage.getItem('md_ssm_cards_v1')),localStorage.getItem('md-ssm-cards-v576'),localStorage.getItem('md_ssm_elective_v1'),isManagedStorageKey(__mdSsmConcept.KEY),isManagedStorageKey(__mdSsmWritten.ELECTIVE_KEY),isManagedStorageKey(__mdSsmConcept.SESSION_KEY)]")
        assert moved[0]['1:core:0']['seen'] == 3 and moved[0]['1:core:1']['seen'] == 2 and moved[1] is None and moved[2] == '항해', moved
        assert moved[3] and moved[4] and not moved[5], moved
        page.evaluate("localStorage.removeItem(__mdSsmConcept.KEY)")
        page.evaluate("mdSsmHome()")
        page.wait_for_function("!!document.querySelector('.ssm-today')")
        report['cases'].append('3급 records use md_ names so Drive sync and backups include them; old-name records are moved and merged')
        linked = page.evaluate("MD_SSM.chapters.reduce((s,c)=>s+[...c.core,...c.more].reduce((t,i)=>t+i.q.length,0)+c.rest.length,0)")
        total = page.evaluate("Object.keys(MD_PAST).filter(k=>k.includes('-ssm-')).reduce((s,k)=>s+MD_PAST[k].questions.length,0)")
        assert linked == total, (linked, total)
        report['cases'].append('every question belongs to exactly one card or to its chapter end')
        # Negative questions carry a positive judging question, so no double negation is shown.
        judge = page.evaluate("""(()=>{const qs=Object.keys(MD_PAST).filter(k=>k.includes('-ssm-')).flatMap(k=>MD_PAST[k].questions);
          const neg=/(옳지\\s*않|아닌 것|틀린 것|거리가 먼|해당하지 않|맞지 않|적절하지 않|포함되지 않|부적절한 것)/;
          const withJ=qs.filter(q=>q['판정']);
          return {n:withJ.length,allNeg:withJ.every(q=>neg.test(q['문제'])&&!neg.test(q['판정'])&&/\\?$/.test(q['판정'])),
            missing:qs.filter(q=>neg.test(q['문제'])&&!q['판정']).length,
            spec:withJ.every(q=>{const s=__mdSsmConcept.judgeSpec(q);return s&&s.neg&&s.prompt===q['판정']})}})()""")
        assert judge['n'] >= 100 and judge['allNeg'] and judge['missing'] == 0 and judge['spec'], judge
        report['cases'].append(f"{judge['n']} negative questions are judged with a positive question (answer = the single X)")
        hide = page.evaluate("""(()=>{const qs=Object.keys(MD_PAST).filter(k=>k.includes('-ssm-')).flatMap(k=>MD_PAST[k].questions);
          const time=qs.find(q=>/몇 시간 이내/.test(q['문제']));
          return {time:__mdSsmConcept.hideable(time),neg:qs.filter(q=>q['판정']).some(__mdSsmConcept.hideable),
            stmt:qs.filter(q=>/옳은 것은/.test(q['문제'])).some(__mdSsmConcept.hideable),count:qs.filter(__mdSsmConcept.hideable).length,total:qs.length}})()""")
        assert hide['time'] and not hide['neg'] and not hide['stmt'] and 0 < hide['count'] < hide['total'] / 2, hide
        report['cases'].append(f"choices are hidden only for short-answer questions ({hide['count']} of {hide['total']})")
        # Home: today's plan with minutes and counts; menu holds chapters, mock and the elective.
        home = page.locator('.ssm-today').inner_text()
        assert '오늘 할 것' in home and '분' in home and '새 카드' in home and '항해' in home, home
        assert page.locator('#app .ssm-row', has_text='장별 학습 · 핵심 정리').count() == 1
        assert page.locator('#app .ssm-row', has_text='모의시험').count() == 1
        page.locator('.ssm-seg', has_text='짧게').click()
        assert page.evaluate("localStorage.getItem(__mdSsmConcept.PLAN_KEY)") == 'short'
        assert page.evaluate("__mdSsmConcept.todayPlan(false).cards") == 4
        page.locator('.ssm-seg', has_text='보통').click()
        report['cases'].append('home shows today (about N minutes · review · new cards · 항해) with a short/normal/long switch')
        # Chapter 1: make the negative question the unseen one in the first chunk so the check question is fixed.
        neg_num = page.evaluate("""(()=>{const c=MD_SSM.chapters[0],k=Object.keys(MD_PAST).find(k=>k.endsWith('-ssm-1'));
          const nums=[...c.core[0].q,...c.core[1].q];const neg=nums.find(n=>MD_PAST[k].questions.find(q=>q['번호']===n)['판정']);
          const m={};nums.filter(n=>n!==neg).forEach(n=>m['qs:1:'+n]=__mdSsmConcept.today());localStorage.setItem(__mdSsmConcept.KEY,JSON.stringify(m));return neg})()""")
        assert neg_num
        page.evaluate("mdSsmChapters()")
        page.wait_for_function("!!document.querySelector('.ssm-ch')")
        # v5.79: 장 목록은 과목 탭 하나씩, 장은 한 줄(진행 막대·정리 아이콘), 맨 위 '이어서 학습'.
        assert page.locator('.ssm-tab').count() == 4 and page.locator('.ssm-tab.on', has_text='법규').count() == 1
        assert page.locator('.ssm-ch').count() == page.evaluate("MD_SSM.chapters.filter(c=>c.subject==='선박관계법규').length")
        assert page.locator('.ssm-next', has_text='이어서 학습').count() == 1
        page.locator('.ssm-tab', has_text='안전경영').click()
        assert page.locator('.ssm-ch').count() == page.evaluate("MD_SSM.chapters.filter(c=>c.subject==='해사안전경영론').length")
        page.locator('.ssm-chs').nth(2).click()
        page.wait_for_function("!!document.body.innerText.match(/꼭 외울 것/)")
        page.locator('#app .text-nav').click()
        page.wait_for_function("!!document.querySelector('.ssm-ch.hl')")
        third = page.evaluate("MD_SSM.chapters.filter(c=>c.subject==='해사안전경영론')[2].n")
        assert page.evaluate("document.querySelector('.ssm-ch.hl').dataset.ch") == str(third)
        assert page.locator('.ssm-tab.on', has_text='안전경영').count() == 1
        report['cases'].append('the chapter list shows one subject tab at a time, and the summary returns to the same tab and chapter')
        page.locator('.ssm-tab', has_text='법규').click()
        page.locator('.ssm-chr', has_text='선박의 입항 및 출항').first.click()
        page.wait_for_function("!!document.querySelector('.ssm-top')")
        steps = page.evaluate("__mdSsmConcept.session().steps.map(s=>s.type)")
        reads = [i for i, t in enumerate(steps) if t == 'read']
        recalls = [i for i, t in enumerate(steps) if t == 'recall']
        assert reads and recalls and max(reads) < min(recalls) and len(reads) == len(recalls), steps
        gaps = ''.join('r' if t == 'read' else 'q' if t == 'q' else '' for t in steps)
        assert 'rrrr' not in gaps and gaps.count('q') >= len(reads) // 3, gaps
        report['cases'].append('a new chapter reads cards with a check question every 2~3 cards, and recalls them all afterwards')
        assert page.evaluate("getComputedStyle(document.getElementById('md-app-toolbar')).display") == 'none'
        frame = page.evaluate(FRAME)
        assert page.locator('#app .ssm-blank').count() == 0 and '새 카드' in page.locator('#app').inner_text()
        page.keyboard.press('Space')
        assert page.evaluate(SESSION)['idx'] == 1
        page.locator('.ssm-bar button', has_text='다음').click()
        st = page.evaluate(SESSION)
        assert st['type'] == 'q' and st['mode'] == 'check', st
        text = page.locator('#app').inner_text()
        prompt = page.evaluate(f"MD_PAST[Object.keys(MD_PAST).find(k=>k.endsWith('-ssm-1'))].questions.find(q=>q['번호']==={neg_num})['판정']")
        assert page.locator('#app .ssm-judge').count() == 4 and prompt in text and '아닌 것은' not in text, text[:400]
        assert page.locator('.ssm-bar button[disabled]').count() == 1
        # Judge with the keyboard: O/X fill the rows in order, every row wrong.
        answer = page.evaluate(f"MD_PAST[Object.keys(MD_PAST).find(k=>k.endsWith('-ssm-1'))].questions.find(q=>q['번호']==={neg_num})['정답']")
        order = page.evaluate("(()=>{const S=__mdSsmConcept.session();return S.steps[S.idx].order})()")
        for i in order:
            page.keyboard.press('KeyX' if i != answer else 'KeyO')  # truth is O for the three non-answers
        page.keyboard.press('Enter')
        text = page.locator('#app').inner_text()
        assert page.locator('#app .ssm-judge.no').count() == 4 and '오답 노트' in text and '원래 문제' in text and '아닌 것은' in text, text[-400:]
        assert page.evaluate("Object.keys(loadPastWrongs()).some(k=>k.includes('|ssm|1|'))")
        report['cases'].append('the check question judges each choice O/X against the positive question; the original wording shows only after judging')
        assert page.evaluate(FRAME) == frame
        page.keyboard.press('Space')
        # Walk to the recall steps; the frame (close button, bottom bar) never moves.
        for _ in range(60):
            st = page.evaluate(SESSION)
            assert page.evaluate(FRAME) == frame
            if st['type'] == 'recall':
                break
            if st['type'] == 'read' or st['answered']:
                page.keyboard.press('Space')
            elif page.locator('#app .ssm-judge').count():
                page.keyboard.press('KeyO'); page.keyboard.press('KeyO'); page.keyboard.press('KeyO'); page.keyboard.press('KeyO'); page.keyboard.press('Enter')
            elif page.locator('#app .ssm-cover').count():
                page.keyboard.press('Space')
            else:
                page.keyboard.press('Digit1')
        assert st['type'] == 'recall' and st['mode'] == 'new', st
        report['cases'].append('the close button and the bottom button stay in the same place on every step')
        assert page.locator('#app .ssm-blank').count() >= 1 and page.locator('.ssm-bar button', has_text='떠올림').count() == 0
        page.locator('#app .ssm-blank').first.click()
        page.keyboard.press('Space')
        assert page.locator('#app .ssm-blank').count() == 0 and page.locator('.ssm-bar button', has_text='떠올림').count() == 1
        page.keyboard.press('KeyX')   # 헷갈림 → due tomorrow
        page.locator('#app .ssm-blank').first.wait_for()
        page.keyboard.press('Space'); page.keyboard.press('KeyO')
        report['cases'].append('recall shows blanks first, then 헷갈림/떠올림 (X/O keys)')
        stop = page.evaluate("__mdSsmConcept.session().idx")
        page.locator('.ssm-close').click()
        # v5.79: 장 목록에서 들어간 장 학습은 닫으면 장 목록의 그 장 자리로 돌아온다.
        page.wait_for_function("document.querySelector('.ssm-ch.hl')?.dataset.ch==='1'")
        assert page.evaluate("getComputedStyle(document.getElementById('md-app-toolbar')).display") != 'none'
        report['cases'].append('closing a chapter started from the list returns to that chapter in the list')
        page.evaluate("mdSsmMenu()")
        page.wait_for_function("!!document.querySelector('.ssm-today')")
        cards = page.evaluate("JSON.parse(localStorage.getItem(__mdSsmConcept.KEY)||'{}')")
        assert cards['1:core:0']['due'] == today + 1 and cards['1:core:0']['box'] == 0 and cards['1:core:0']['first'] == today, cards
        assert cards['1:core:1']['due'] == today + 1, cards
        assert cards['1:core:0']['miss'] == 1, cards
        report['cases'].append('closing keeps recalled cards; a shaky card or a missed check question brings the card back tomorrow')
        # v5.81: 닫아도 하던 자리가 저장되어(새로 고침해도) '이어서 하기'로 같은 단계부터.
        home = page.locator('.ssm-today').inner_text()
        assert '하던 학습이 있습니다' in home and '이어서 하기' in home, home
        assert '배운 카드 2' in home.replace('\n', ' '), home
        page.reload()
        page.wait_for_function("typeof mdSsmHome==='function'&&!!window.__mdSsmConcept")
        page.evaluate("mdSsmHome()")
        page.wait_for_function("!!document.querySelector('.ssm-today')")
        page.get_by_role('button', name='이어서 하기', exact=True).click()
        page.wait_for_function("!!document.querySelector('.ssm-top')")
        assert page.evaluate("__mdSsmConcept.session().idx") == stop and page.evaluate("__mdSsmConcept.session().steps[__mdSsmConcept.session().idx].type") == 'recall'
        page.locator('.ssm-close').click()
        page.wait_for_function("!!document.querySelector('.ssm-ch')")
        assert page.locator('.ssm-next', has_text='하던 학습 이어서 하기').count() == 1
        report['cases'].append('a closed session is saved at its step and resumes there, even after reloading the app')
        page.evaluate("localStorage.removeItem(__mdSsmConcept.SESSION_KEY);mdSsmMenu()")
        page.wait_for_function("!!document.querySelector('.ssm-today')")
        # Review day: recall first, the changed question about the same card comes a batch later.
        page.evaluate("""(()=>{const C=__mdSsmConcept,t=C.today(),m={};MD_SSM.chapters.slice(0,4).forEach(c=>[...c.core.map((x,i)=>['core',i]),...c.more.map((x,i)=>['more',i])].forEach(([p,i])=>m[`${c.n}:${p}:${i}`]={box:0,due:t,seen:1,last:t-1,first:t-1}));localStorage.setItem(C.KEY,JSON.stringify(m));mdSsmMenu()})()""")
        plan = page.evaluate("(()=>{const T=__mdSsmConcept.todayPlan(false);return {review:T.review,facts:T.facts.map(f=>`${f.n}:${f.part}:${f.i}`),reviews:T.reviews.map(r=>`${r.n}:${r.part}:${r.i}`),navNew:T.navNew}})()")
        assert plan['review'] == 16 and not set(plan['facts']) & set(plan['reviews']), plan
        assert f"복습 {plan['review'] + len(plan['facts'])}" in page.locator('.ssm-today').inner_text().replace('\n', ' ')
        page.locator('.ssm-start').click()
        page.wait_for_function("!!document.querySelector('.ssm-top')", timeout=60000)
        seq = page.evaluate("__mdSsmConcept.session().steps.map(s=>({t:s.type,m:s.mode||s.kind||'',k:s.ref?`${s.ref.n}:${s.ref.part}:${s.ref.i}`:'',nav:s.type==='nav'?(s.q['과목']+'|'+s.q._short):''}))")
        first_recall = {}
        ok_gap = True
        for i, s in enumerate(seq):
            if s['t'] == 'recall' and s['m'] == 'review':
                first_recall[s['k']] = i
            elif s['m'] == 'review' or s['t'] == 'ox':
                ok_gap = ok_gap and s['k'] in first_recall and i - first_recall[s['k']] >= 4
        assert ok_gap and seq[0]['t'] == 'recall', seq[:12]
        assert any(s['t'] == 'ox' for s in seq) and any(s['t'] == 'num' for s in seq)
        report['cases'].append('reviews recall the card first and ask the number-swapped O·X (or an unseen question) at least a batch later')
        # v5.80: 숫자 문제에도 해설 — 이 카드의 기준(교재 쪽), 다른 보기 숫자가 실제로 나오는 곳.
        page.evaluate("(()=>{const S=__mdSsmConcept.session();S.idx=S.steps.findIndex(s=>s.type==='num');mdSsmConceptOpen();mdSsmConceptAnswer((S.steps[S.idx].answer+1)%4)})()")
        why = page.locator('.ssm-why').inner_text()
        assert '이 카드의 기준' in why and '다른 보기의 숫자가 나오는 곳' in why and page.locator('.ssm-why-list li').count() == 3, why
        page.evaluate("(()=>{const S=__mdSsmConcept.session();S.idx=S.steps.findIndex(s=>s.type==='ox'&&!s.truth);S.open=false;mdSsmConceptOx(true)})()")
        why = page.locator('.ssm-why').inner_text()
        assert '이 카드의 기준' in why and '문장에 들어간 숫자' in why and '→' in page.locator('.ssm-fb .hd').inner_text(), why
        report['cases'].append('number questions explain the card rule (with page) and where each wrong number really comes from')
        navs = [s for s in seq if s['t'] == 'nav']
        assert len(navs) == plan['navNew'] == 5 and all(n['nav'].startswith('항해|navi3') for n in navs), navs
        report['cases'].append('with 항해 as the elective, the day\'s new 3급 항해사 항해 questions join the same session')
        page.screenshot(path=str(OUT / 'ssm-concept-v578.png'), full_page=True)
        # Distractors for confusable numbers share the unit and differ in value.
        alts = page.evaluate("(()=>{const c=MD_SSM.chapters.find(c=>c.facts.length);const f={...c.facts[0],n:c.n};return {f,alts:__mdSsmConcept.altNums(f,3)}})()")
        assert len(alts['alts']) == 3 and alts['f']['num'] not in alts['alts'], alts
        report['cases'].append('confusable-number choices use three other values of the same unit')
        page.evaluate("mdSsmConceptQuit()")
        page.evaluate("localStorage.removeItem(__mdSsmConcept.KEY);mdSsmConceptChapter(1)")
        page.wait_for_function("!!document.querySelector('.ssm-top')")
        page.evaluate("(()=>{const S=__mdSsmConcept.session();S.idx=S.steps.findIndex(s=>s.type==='recall'&&s.ref.part==='core'&&s.ref.i===0);mdSsmConceptReveal('*');mdSsmConceptGrade(true)})()")
        page.evaluate("mdSsmConceptQuit()")
        cards = page.evaluate("JSON.parse(localStorage.getItem(__mdSsmConcept.KEY)||'{}')")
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

# v5.82: 3급 모의시험 checks run in the same CI job (no workflow change).
import runpy as _runpy
_runpy.run_path(str(Path(__file__).with_name("browser_ssm_mock_v582.py")), run_name="__main__")
