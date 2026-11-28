"""Word-spacing fixes inside explanation bundles (v5.60). Safe to rerun.

Checked against every space restored in the questions (v5.57): only particle or
verb-ending joins are errors (compound terms such as 정적복원력 stay joined).
"""
import base64, gzip, re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INDEX = ROOT / 'index.html'
FIXES = [
    # 해상교통안전법: "서로 시계 안에 있는 때"
    ('서로시계 안', '서로 시계 안'),
]
BUNDLE_RE = re.compile(r'(<script type="application/gzip" id="md-bundle-past-explain-\d+_js">)(.*?)(</script>)', re.S)
count = 0


def repl(m):
    global count
    text = gzip.decompress(base64.b64decode(m.group(2).strip())).decode('utf-8')
    new = text
    for old, fixed in FIXES:
        count += new.count(old)
        new = new.replace(old, fixed)
    if new == text:
        return m.group(0)
    return m.group(1) + base64.b64encode(gzip.compress(new.encode('utf-8'), mtime=0)).decode('ascii') + m.group(3)


source = INDEX.read_text(encoding='utf-8-sig')
INDEX.write_text(BUNDLE_RE.sub(repl, source), encoding='utf-8')
print(f'explanation spacing v560: {count} replaced')
