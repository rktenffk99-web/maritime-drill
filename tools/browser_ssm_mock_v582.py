"""v5.82: 3급 모의시험 — 약한 장 섞기·지난 맞힌 문제 덜 내기, 채점 때 모의 기록과 카드 복습 반영, 결과 분석."""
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
        page.wait_for_function("typeof mdSsmHome==='function'&&!!window.__mdSsmMock")
        page.evaluate("mdSsmHome()")
        page.wait_for_function("!!document.querySelector('.ssm-today')")
        # 1~3장 카드는 배운 상태(다음 복습은 일주일 뒤).
        page.evaluate("""(()=>{const C=__mdSsmConcept,t=C.today(),m={};MD_SSM.chapters.slice(0,3).forEach(c=>[...c.core.map((x,i)=>['core',i]),...c.more.map((x,i)=>['more',i])].forEach(([p,i])=>m[`${c.n}:${p}:${i}`]={box:2,due:t+7,seen:3,last:t-1,first:t-9}));localStorage.setItem(C.KEY,JSON.stringify(m))})()""")
        today = page.evaluate("__mdSsmConcept.today()")
        page.evaluate("mdSsmMock()")
        page.wait_for_function("document.querySelectorAll('.past-allyears-subj-check').length===4")
        page.get_by_role('button', name='모의시험 시작 (과목당 25문)').click()
        page.wait_for_function("currentMode==='past'&&pastMode==='mock'", timeout=60000)
        info = page.evaluate("({n:pastQueue.length,order:pastQueue.map(q=>q['과목']),ssm:pastQueue.every(q=>q._short==='ssm')})")
        names = ['선박관계법규', '해사안전관리론', '해사안전경영론', '선박자원관리론']
        assert info['n'] == 100 and info['ssm'] and info['order'] == [n for n in names for _ in range(25)], info['n']
        report['cases'].append('the 3급 mock gives 25 questions per subject in exam subject order')
        # 1/3을 틀리고 채점.
        page.evaluate("pastAnswers=pastQueue.map((q,i)=>i%3===0?(q['정답']+1)%4:q['정답']);pastIdx=pastQueue.length-1;renderPastResult()")
        page.wait_for_function("currentMode==='past-result'&&!!document.getElementById('md-ssm-mock-analysis')")
        text = page.locator('#md-ssm-mock-analysis').inner_text()
        assert '합격선' in text and '과목별 점수' in text and '장별 정답률' in text and '지난 모의와 비교' in text, text[:300]
        hist = page.evaluate("__mdSsmMock.loadHistory()")
        assert len(hist) == 1 and hist[0]['total'] == 100 and hist[0]['correct'] == 66 and len(hist[0]['wrong']) == 34, hist[0]['score']
        assert set(hist[0]['subjects']) == set(names) and sum(v[1] for v in hist[0]['ch'].values()) == 100
        assert page.evaluate("isManagedStorageKey(__mdSsmMock.HISTORY_KEY)")
        report['cases'].append('submitting saves the mock record (subjects, chapters, right/wrong) under a synced name and shows pass judgement, subject scores, chapter accuracy and trend')
        cards = page.evaluate("JSON.parse(localStorage.getItem(__mdSsmConcept.KEY))")
        pulled = [k for k, v in cards.items() if isinstance(v, dict) and v.get('miss')]
        assert pulled and hist[0]['review'] == len(pulled) and all(cards[k]['due'] == today + 1 and cards[k]['box'] == 0 for k in pulled), pulled
        seen = page.evaluate("Object.keys(JSON.parse(localStorage.getItem(__mdSsmConcept.KEY))).filter(k=>k.startsWith('qs:')).length")
        assert seen >= 90, seen
        report['cases'].append('cards of wrong mock questions come back in tomorrow\'s review, and mock questions count as seen for check questions')
        # Grading is part of the submission transaction: a failed record write keeps the paper.
        page.evaluate("mdSsmMock()")
        page.wait_for_function("document.querySelectorAll('.past-allyears-subj-check').length===4")
        assert '최근 모의' in page.locator('#app').inner_text()
        page.get_by_role('button', name='모의시험 시작 (과목당 25문)').click()
        page.wait_for_function("currentMode==='past'&&pastMode==='mock'", timeout=60000)
        ids = page.evaluate("pastQueue.map(q=>`${Number(q['회차'])}:${Number(q['번호'])}`)")
        right = set(hist[0]['right'])
        eligible = page.evaluate("Object.keys(MD_PAST).filter(k=>k.includes('-ssm-')).reduce((s,k)=>s+MD_PAST[k].questions.filter(q=>q['과목']!=='산업안전관리').length,0)")
        expected_uniform = len(right) * 100 / eligible
        overlap = len([i for i in ids if i in right])
        # 한 번 뽑기는 우연이 크니, 실제 고르기 함수로 200번 뽑아 평균을 본다(무게 0.35 → 우연의 절반 아래).
        mean = page.evaluate("""(()=>{const M=__mdSsmMock,weak=M.chapterWeakness(),last=M.lastResults(),by=new Map();
          getPastExamsByBase('ssm','all').forEach(p=>p.questions.forEach(q=>{if(q['과목']==='산업안전관리')return;const x={...q,'회차':p.meta.session};if(!by.has(q['과목']))by.set(q['과목'],[]);by.get(q['과목']).push(x)}));
          let total=0;for(let t=0;t<200;t++)by.forEach(list=>M.weightedPick(list,25,q=>M.weightOf(q,weak,last)).forEach(q=>{if(last.get(`${Number(q['회차'])}:${Number(q['번호'])}`)==='ok')total++}));
          return total/200})()""")
        assert mean < expected_uniform * 0.6 and overlap < expected_uniform * 2, (mean, overlap, expected_uniform)
        report['cases'].append(f'the next mock repeats fewer questions answered right last time (about {mean:.1f} vs {expected_uniform:.1f} by chance)')
        page.evaluate("const _set=safeStorageSet;window.__restoreSet=()=>{safeStorageSet=_set};safeStorageSet=function(k,v,l){if(k===__mdSsmMock.HISTORY_KEY)return false;return _set(k,v,l)};pastAnswers=pastQueue.map(q=>q['정답']);renderPastResult()")
        assert page.evaluate("currentMode") == 'past' and len(page.evaluate("__mdSsmMock.loadHistory()")) == 1
        assert page.evaluate("JSON.parse(localStorage.getItem(__mdSsmConcept.KEY))[%r]['due']" % pulled[0]) == today + 1
        page.evaluate("__restoreSet();renderPastResult()")
        page.wait_for_function("currentMode==='past-result'&&!!document.getElementById('md-ssm-mock-analysis')")
        assert len(page.evaluate("__mdSsmMock.loadHistory()")) == 2
        report['cases'].append('mock records are written inside the submission transaction (a failed write keeps the paper and rolls back)')
        page.evaluate("mdSsmHome()")
        page.wait_for_function("!!document.querySelector('.ssm-today')")
        assert '지난 모의 100점' in page.locator('.ssm-row', has_text='모의시험').inner_text()
        report['cases'].append('the 3급 home menu shows the last mock score and pass line')
        # 결과에서 틀린 카드 바로 복습.
        page.evaluate("pastResultId=__mdSsmMock.loadHistory()[1].id;mdSsmMockReviewCards()")
        page.wait_for_function("!!document.querySelector('.ssm-top')", timeout=60000)
        st = page.evaluate("(()=>{const S=__mdSsmConcept.session();return {n:S.steps.length,title:S.after.title,recall:S.steps.filter(s=>s.type==='recall').length}})()")
        assert st['title'] == '모의에서 틀린 카드' and 0 < st['recall'] <= 16, st
        report['cases'].append('the result offers an immediate review of the wrong questions\' cards (up to 16)')
        page.screenshot(path=str(OUT / 'ssm-mock-v582.png'), full_page=True)
        assert not report['page_errors'], report['page_errors']
        browser.close()
    report['status'] = 'PASS'
except Exception as error:
    report['status'] = 'FAIL'
    report['error'] = repr(error)
    raise
finally:
    (OUT / 'browser-ssm-mock-v582.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(report, ensure_ascii=False, indent=2))
    server.shutdown()

import runpy as _runpy
_runpy.run_path(str(Path(__file__).with_name("browser_solve_home_v583.py")), run_name="__main__")
