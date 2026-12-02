"""v5.69: build ssm-written-data.js from data/ssm-written/*.json.

Each JSON file is one textbook chapter: newly written questions, a short summary
and textbook page references. No textbook text is copied into the app.
"""
from pathlib import Path
import html
import json
import re
import sys

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'data' / 'ssm-written'
GLOSSARY = ROOT / 'data' / 'ssm-glossary.json'
OUT = ROOT / 'ssm-written-data.js'
YEAR, SHORT = 2026, 'ssm'
SUBJECTS = ['선박관계법규', '해사안전관리론', '해사안전경영론', '선박자원관리론', '산업안전관리']
# v5.78: '아닌/옳지 않은 것' 문제는 개념 학습에서 보기마다 O/X로 판정한다. 부정이 겹치지 않도록
# 문제마다 긍정 판정 질문(j, '~에 해당하는가?')을 함께 쓴다. 답이 아닌 세 보기가 O, 답이 X.
NEG_RE = re.compile(r'(옳지\s*않|아닌 것|틀린 것|거리가 먼|해당하지 않|맞지 않|적절하지 않|포함되지 않|부적절한 것)')


def page_range(text):
    nums = [int(x) for x in re.findall(r'\d+', text)]
    return (min(nums), max(nums)) if nums else (0, 10 ** 6)


def load():
    chapters, problems = [], []
    for path in sorted(SRC.glob('*.json')):
        data = json.loads(path.read_text(encoding='utf-8'))
        where = path.name
        for key in ('n', 'subject', 'label', 'title', 'pages', 'questions'):
            if key not in data:
                problems.append(f'{where}: {key} 없음')
        if 'core' not in data and 'summary' not in data:
            problems.append(f'{where}: core(꼭 외울 것) 없음')
        lo, hi = page_range(str(data.get('pages', '')))
        problems += check_points(data, where, lo, hi)
        if data.get('subject') not in SUBJECTS:
            problems.append(f'{where}: 과목 이름 {data.get("subject")!r}')
        seen = set()
        for i, q in enumerate(data.get('questions', []), 1):
            tag = f'{where} Q{i}'
            choices = q.get('c') or []
            if len(choices) != 4 or any(not str(c).strip() for c in choices):
                problems.append(f'{tag}: 보기는 4개여야 합니다')
            if len({str(c).strip() for c in choices}) != len(choices):
                problems.append(f'{tag}: 같은 보기가 있습니다')
            if q.get('a') not in (0, 1, 2, 3):
                problems.append(f'{tag}: 정답 번호 {q.get("a")!r}')
            if not str(q.get('q', '')).strip() or not str(q.get('e', '')).strip():
                problems.append(f'{tag}: 문제나 해설이 비어 있습니다')
            page = q.get('page')
            if not isinstance(page, int) or not (lo <= page <= hi):
                problems.append(f'{tag}: 쪽수 {page!r}가 장 범위 {data.get("pages")} 밖입니다')
            judge = q.get('j')
            if NEG_RE.search(str(q.get('q', ''))):
                if not isinstance(judge, str) or not judge.strip().endswith('?') or len(judge) > 60:
                    problems.append(f'{tag}: 부정형 문제에는 60자 이하의 긍정 판정 질문(j, ?로 끝남)이 필요합니다')
                elif NEG_RE.search(judge):
                    problems.append(f'{tag}: 판정 질문(j)은 긍정형이어야 합니다')
            elif judge is not None:
                problems.append(f'{tag}: 부정형이 아닌 문제에 판정 질문(j)이 있습니다')
            norm = re.sub(r'\s+', '', str(q.get('q', '')))
            if norm in seen:
                problems.append(f'{tag}: 같은 장 안에 같은 문제가 있습니다')
            seen.add(norm)
        chapters.append(data)
    numbers = [c.get('n') for c in chapters]
    if len(set(numbers)) != len(numbers):
        problems.append('장 번호(n)가 겹칩니다')
    chapters.sort(key=lambda c: c['n'])
    return chapters, problems


def check_points(data, where, lo, hi):
    """v5.74: 핵심 정리는 '꼭 외울 것'(core)과 '한 번 읽어 둘 것'(more)으로 나누고, 한 줄은 짧게."""
    problems = []
    if 'core' not in data:
        return problems
    if not 3 <= len(data['core']) <= 6:
        problems.append(f'{where}: 꼭 외울 것은 3~6개여야 합니다({len(data["core"])}개)')
    for part in ('core', 'more'):
        for i, item in enumerate(data.get(part, []), 1):
            tag = f'{where} {part}{i}'
            if not str(item.get('h', '')).strip():
                problems.append(f'{tag}: 제목이 비어 있습니다')
            lines = item.get('t') or []
            if not 1 <= len(lines) <= 4:
                problems.append(f'{tag}: 줄은 1~4개여야 합니다')
            for line in lines:
                plain = str(line).replace('**', '')
                if len(plain) > 60:
                    problems.append(f'{tag}: 한 줄이 너무 깁니다({len(plain)}자): {plain}')
                if str(line).count('**') % 2:
                    problems.append(f'{tag}: 강조 표시(**)가 짝이 맞지 않습니다')
            page = item.get('p')
            if page is not None and (not isinstance(page, int) or not (lo <= page <= hi)):
                problems.append(f'{tag}: 쪽수 {page!r}가 장 범위 밖입니다')
    return problems


def load_glossary(chapters):
    """Terms shown on tap/hover. Each term must appear somewhere in the 3급 text."""
    if not GLOSSARY.exists():
        return [], []
    terms = json.loads(GLOSSARY.read_text(encoding='utf-8'))
    corpus = json.dumps(chapters, ensure_ascii=False)
    problems = []
    for name, meaning in terms.items():
        if len(name) < 2 or not str(meaning).strip():
            problems.append(f'용어 풀이: {name!r} 비었거나 너무 짧습니다')
        if len(str(meaning)) > 90:
            problems.append(f'용어 풀이: {name} 풀이가 너무 깁니다({len(meaning)}자)')
        if name not in corpus:
            problems.append(f'용어 풀이: {name}은(는) 3급 정리·문제 어디에도 없습니다')
    return sorted(terms.items()), problems


def mark_terms(text, terms):
    """Wrap the first occurrence of each glossary term in an explanation (already HTML-escaped)."""
    if not terms:
        return text
    pattern = re.compile('|'.join(re.escape(html.escape(n)) for n, _ in sorted(terms, key=lambda t: -len(t[0]))))
    seen = set()

    def wrap(m):
        word, text, start, end = m.group(0), m.string, m.start(), m.end()
        glued = (word[0].isascii() and word[0].isalpha() and start and text[start - 1].isascii() and text[start - 1].isalpha()) or \
                (word[-1].isascii() and word[-1].isalpha() and end < len(text) and text[end].isascii() and text[end].isalpha())
        if glued or word in seen:
            return word
        seen.add(word)
        return f'<span class="mdw" data-mdt="{word}">{word}</span>'
    return pattern.sub(wrap, text)



# v5.76: 개념 학습 — 각 문제를 가장 관련 있는 핵심 항목(core/more)에 연결한다.
# 단어(조사 떼고)와 숫자가 겹치는 정도 + 쪽수 가까움으로 점수를 매기고, 점수가 낮으면 장 끝(rest)으로.
SUF=('으로서','에서는','으로는','에서','으로','에게','까지','부터','보다','이며','하고','에는','하는','되는','하여','이다','이고','은','는','이','가','을','를','에','의','와','과','로','도','만','한','된')
STOP=set('경우 다음 것은 옳은 아닌 무엇 해당 기준 관한 설명 이상 이하 미만 초과 교재 내용 선박 사항 정한 하여야 한다 있다 없는 있는 위한 대한 따른 등을 하는 모든 그리고'.split())
def toks(text):
    text=text.replace('**','')
    out=set()
    for n in re.findall(r'\d[\d,]*(?:\.\d+)?',text): out.add('#'+n.replace(',',''))
    for w in re.findall(r'[가-힣A-Za-z]{2,}',text):
        for s in SUF:
            if w.endswith(s) and len(w)-len(s)>=2: w=w[:-len(s)];break
        if w not in STOP and len(w)>=2: out.add(w)
    return out
def score(qt,it,ht):
    s=0
    for t in qt&it:
        if t.startswith('#'): s+= 3 if (len(t)>2 or '.' in t) else 1
        else: s+= 2 if t in ht else 1
    return s
def link_questions(d):
    items=[('core',i,x) for i,x in enumerate(d['core'])]+[('more',i,x) for i,x in enumerate(d.get('more',[]))]
    itoks=[toks(x['h']+' '+' '.join(x['t'])) for _,_,x in items]
    htoks=[toks(x['h']) for _,_,x in items]
    res={(p,i):[] for p,i,_ in items}; rest=[]
    for num,q in enumerate(d['questions'],1):
        qt=toks(q['q']+' '+q['c'][q['a']]+' '+q['e'])
        best=None;bs=0
        for k,(p,i,x) in enumerate(items):
            s=score(qt,itoks[k],htoks[k])
            if x.get('p') is not None:
                dist=abs(q['page']-x['p'])
                s+= 2 if dist<=1 else (1 if dist<=4 else 0)
            if s>bs: bs=s;best=(p,i)
        if best and bs>=4: res[best].append(num)
        else: rest.append(num)
    return res,rest



# v5.77: 숫자 사실 — 형광펜 하나에 숫자+단위가 하나만 있는 것. 복습 때 숫자를 바꾼 O·X와
# 여러 장의 같은 단위 숫자끼리 고르는 '헷갈리는 숫자' 문제를 앱에서 만든다(연도는 따로 묶음).
NUM=r'\d[\d,]*(?:\.\d+)?'
UNITS=['m/s','개월','시간','해리','노트','kW','kL','ppm','dB','bar','MHz','kHz','Hz','cm','mm','km','㎡','℃','%','억원','만원','원','톤','명','인','일','년','분','초','회','세','배','척','대','개','장','m','V','kg','파운드','L']
UNIT_RE=re.compile('('+NUM+r')\s*('+'|'.join(map(re.escape,UNITS))+')')
def facts_of(d):
    out=[]
    for part in ('core','more'):
        for i,item in enumerate(d.get(part,[])):
            for k,line in enumerate(item['t']):
                segs=line.split('**')
                for j in range(1,len(segs),2):
                    seg=segs[j]
                    if len(re.findall(NUM,seg))!=1: continue
                    m=UNIT_RE.search(seg)
                    if not m: continue
                    num,unit=m.group(1),m.group(2)
                    if unit=='년' and float(num.replace(',',''))>=1800: unit='연도'
                    out.append({'part':part,'i':i,'k':k,'j':j,'ans':seg,'num':num,'unit':unit})
    return out


def numeric_ordered(choices):
    """Choices like '3일 이내, 7일 이내, …' keep their natural ascending order."""
    nums, shapes = [], set()
    for c in choices:
        m = re.search(r'\d[\d,]*(?:\.\d+)?', str(c))
        if not m:
            return False
        nums.append(float(m.group().replace(',', '')))
        shapes.add(re.sub(r'\d[\d,]*(?:\.\d+)?', '#', str(c)))
    # Only a list that differs by its numbers alone ("3일 이내", "7일 이내", …) is kept in order.
    return len(shapes) == 1 and nums == sorted(nums)


def balanced(c, number, q):
    """Spread answer positions: rotate non-numeric choices so the answer lands on a varying slot."""
    choices, answer = list(q['c']), q['a']
    if numeric_ordered(choices):
        return choices, answer
    target = (c['n'] * 3 + number) % 4
    shift = (target - answer) % 4
    rotated = choices[-shift:] + choices[:-shift] if shift else choices
    return rotated, target


def build(chapters, terms=()):
    index, past, explain = [], {}, {}
    for c in chapters:
        n, subject = c['n'], c['subject']
        entry = {k: c[k] for k in ('n', 'subject', 'label', 'title', 'pages', 'summary') if k in c}
        if 'core' in c:
            links, rest = link_questions(c)
            for part in ('core', 'more'):
                entry[part] = [dict(item, q=links[(part, i)]) for i, item in enumerate(c.get(part, []))]
            entry['rest'] = rest
            entry['facts'] = facts_of(c)
        index.append(entry)
        questions = []
        for number, q in enumerate(c['questions'], 1):
            choices, answer = balanced(c, number, q)
            questions.append({'번호': number, '문제': q['q'], '선택지': choices, '회차': n,
                              '과목번호': SUBJECTS.index(subject) + 1, '과목': subject, '정답': answer,
                              **({'판정': q['j']} if q.get('j') else {})})
            body = mark_terms(html.escape(q['e']).replace('\n', '<br>'), terms)
            ref = f'교재 {q["page"]}쪽 · {html.escape(c["label"])} {html.escape(c["title"])}'
            explain[f'{YEAR}|{SHORT}|{n}|{subject}|{number}'] = {
                'html': f'{body}<br><span style="color:#64748B;font-size:12px">{ref}</span>', 'loading': False}
        past[f'{YEAR}-{SHORT}-{n}'] = {
            'meta': {'id': f'{YEAR}-{SHORT}-{n}', 'year': YEAR, 'gradeId': SHORT, 'gradeShort': SHORT,
                     'gradeLabel': '선박안전관리사 3급', 'session': n, 'source': '교재 기반 새 문제',
                     'total': len(questions), 'chapter': f'{c["label"]} {c["title"]}'},
            'questions': questions}
    dump = lambda value: json.dumps(value, ensure_ascii=False, separators=(',', ':'))
    return ('// ssm-written-data.js — tools/build_ssm_written.py가 data/ssm-written/*.json에서 만듭니다. 직접 고치지 마세요.\n'
            '// 선박안전관리사 3급 필기: 교재 내용을 바탕으로 새로 쓴 문제·해설·장별 핵심 정리(교재 원문 없음).\n'
            f'window.MD_SSM={{chapters:{dump(index)}}};\n'
            f'window.MDSsmGlossary={{terms:{dump([list(t) for t in terms])}}};\n'
            'window.MD_PAST=window.MD_PAST||{};\n'
            f'Object.assign(window.MD_PAST,{dump(past)});\n'
            'window.MD_EXPLAIN=window.MD_EXPLAIN||{};\n'
            f'Object.assign(window.MD_EXPLAIN,{dump(explain)});\n')


def main():
    chapters, problems = load()
    terms, glossary_problems = load_glossary(chapters)
    problems += glossary_problems
    if problems:
        print('\n'.join(problems))
        sys.exit(1)
    text = build(chapters, terms)
    if '--check' in sys.argv:
        current = OUT.read_text(encoding='utf-8') if OUT.exists() else ''
        if current != text:
            print('ssm-written-data.js가 최신이 아닙니다: python3 tools/build_ssm_written.py')
            sys.exit(1)
    else:
        OUT.write_text(text, encoding='utf-8')
    total = sum(len(c['questions']) for c in chapters)
    answers = [balanced(c, i, q)[1] for c in chapters for i, q in enumerate(c['questions'], 1)]
    spread = {i: answers.count(i) for i in range(4)}
    pending = sum('core' not in c for c in chapters)
    print(f'ssm written: {len(chapters)} chapters, {total} questions, answer spread {spread}, '
          f'{len(terms)} terms, {pending} chapters still in the old summary format')


if __name__ == '__main__':
    main()
