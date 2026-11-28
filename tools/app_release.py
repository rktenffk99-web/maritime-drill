"""The released app version: the newest "(vX.YY" in README.md's section headings.

Every release adds a README section, so APP_VERSION, the page title and the
?v= cache key of every script follow the real release automatically (v5.60).
"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def app_release() -> str:
    text = (ROOT / 'README.md').read_text(encoding='utf-8')
    versions = re.findall(r'^##[^\n]*\(v(\d+)\.(\d+)', text, re.M)
    if not versions:
        raise RuntimeError('README.md has no versioned section')
    major, minor = max((int(a), int(b)) for a, b in versions)
    return f'{major}.{minor:02d}'


if __name__ == '__main__':
    print(app_release())
