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
OUT = ROOT / 'ssm-written-data.js'
YEAR, SHORT = 2026, 'ssm'
SUBJECTS = ['선박관계법규', '해사안전관리론', '해사안전경영론', '선박자원관리론', '산업안전관리']


def page_range(text):
    nums = [int(x) for x in re.findall(r'\d+', text)]
    return (min(nums), max(nums)) if nums else (0, 10 ** 6)


def load():
    chapters, problems = [], []
    for path in sorted(SRC.glob('*.json')):
        data = json.loads(path.read_text(encoding='utf-8'))
        where = path.name
        for key in ('n', 'subject', 'label', 'title', 'pages', 'summary', 'questions'):
            if key not in data:
                problems.append(f'{where}: {key} 없음')
        if data.get('subject') not in SUBJECTS:
            problems.append(f'{where}: 과목 이름 {data.get("subject")!r}')
        lo, hi = page_range(str(data.get('pages', '')))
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


def build(chapters):
    index, past, explain = [], {}, {}
    for c in chapters:
        n, subject = c['n'], c['subject']
        index.append({k: c[k] for k in ('n', 'subject', 'label', 'title', 'pages', 'summary')})
        questions = []
        for number, q in enumerate(c['questions'], 1):
            choices, answer = balanced(c, number, q)
            questions.append({'번호': number, '문제': q['q'], '선택지': choices, '회차': n,
                              '과목번호': SUBJECTS.index(subject) + 1, '과목': subject, '정답': answer})
            body = html.escape(q['e']).replace('\n', '<br>')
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
            'window.MD_PAST=window.MD_PAST||{};\n'
            f'Object.assign(window.MD_PAST,{dump(past)});\n'
            'window.MD_EXPLAIN=window.MD_EXPLAIN||{};\n'
            f'Object.assign(window.MD_EXPLAIN,{dump(explain)});\n')


def main():
    chapters, problems = load()
    if problems:
        print('\n'.join(problems))
        sys.exit(1)
    text = build(chapters)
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
    print(f'ssm written: {len(chapters)} chapters, {total} questions, answer spread {spread}')


if __name__ == '__main__':
    main()
