"""v5.60: the shown version and every script cache key follow the README release."""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from app_release import app_release  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
release = app_release()
html = (ROOT / 'index.html').read_text(encoding='utf-8')
assert f"const APP_VERSION = '{release}';" in html, 'APP_VERSION does not match README release ' + release
assert f'<title>Maritime Drill v{release} · Android</title>' in html
local = re.findall(r'<script[^>]+src="(?!https?:|//)([^"]+\.js)\?([^"]*)"', html)
assert len(local) >= 10, local
stale = [(src, query) for src, query in local if f'v={release}' not in query.split('&')]
assert not stale, f'scripts not stamped with v={release}: {stale}'
print(f'app version v{release}: APP_VERSION, title and {len(local)} script cache keys')
