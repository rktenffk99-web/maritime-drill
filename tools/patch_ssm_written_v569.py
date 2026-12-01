"""v5.69: load the 선박안전관리사 3급 written module after the exam start guard."""
from pathlib import Path
import re

p = Path('index.html')
text = p.read_text(encoding='utf-8')
if re.search(r'<script src="ssm-written\.js[^"]*"></script>', text):
    print('ssm written script already loaded')
else:
    m = re.search(r'<script src="exam-start-guard\.js[^"]*"></script>', text)
    if not m:
        raise SystemExit('exam-start-guard.js anchor not found')
    text = text[:m.end()] + '\n<script src="ssm-written.js"></script>' + text[m.end():]
    p.write_text(text, encoding='utf-8')
    print('loaded ssm-written.js')
