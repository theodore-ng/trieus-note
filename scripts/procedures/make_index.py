"""Wrap the built page as Trieu's Note procedures/index.html (shared favicon, browser bar colour).
The ?v= version is taken from style.css in the root index.html of Trieu's Note."""
import hashlib, re, sys
from pathlib import Path
src, out = sys.argv[1], sys.argv[2]
root = Path(__file__).resolve().parents[2]  # webapp/
v = re.search(r'style\.css\?v=([\w.-]+)', (root / 'index.html').read_text(encoding='utf-8')).group(1)
body = open(src, encoding='utf-8').read().replace('__V__', v)  # logo.svg?v=__V__ trong template
# data files from build.py (next to the page) → <name>.<content hash>.json beside index.html; old copies removed
dest = Path(out).parent
for name in ('data', 'docs'):
    raw = (Path(src).parent / f'{name}.json').read_bytes()
    fn = f'{name}.{hashlib.sha256(raw).hexdigest()[:10]}.json'
    for old in dest.glob(f'{name}.*.json'):
        if old.name != fn: old.unlink()
    (dest / fn).write_bytes(raw)
    body = body.replace(f'__{name.upper()}_URL__', fn)
    print('->', fn, round(len(raw) / 1e6, 2), 'MB')
head = f'''<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#f2ede2">
<meta name="color-scheme" content="light">
<link rel="icon" href="../logo.svg?v={v}" type="image/svg+xml">
<link rel="icon" href="../favicon-32.png?v={v}" type="image/png" sizes="32x32">
<link rel="apple-touch-icon" href="../apple-touch-icon.png?v={v}">
<style>:root{{padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}}body{{margin:0}}img{{max-width:100%}}[hidden]{{display:none!important}}</style>
'''
# move the page's <title>/<meta>/<link>/<style> into <head>, the rest into <body>
i = body.index('<header>')
open(out, 'w', encoding='utf-8').write(head + body[:i] + '</head>\n<body>\n' + body[i:] + '\n</body>\n</html>\n')
print('->', out, 'v' + v)
