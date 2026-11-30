"""Rebuild procedures/index.html from the source documents in one step.

Usage (from webapp/):  python scripts/procedures/build_all.py [SOURCES_DIR]

SOURCES_DIR defaults to ../sources/procedures (next to webapp/, outside the public repo) and must contain:
  catalog/<equivalence catalogue>.xlsx      newest .xlsx is used
  department/<department procedures>.docx  newest .docx is used
  moh/<Ministry of Health procedure PDFs>   file names listed in moh_map.json
Intermediate files (procs.json, moh.json, page.html) go to a temporary folder.
"""
import subprocess, sys, tempfile
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
HERE = Path(__file__).resolve().parent
WEBAPP = HERE.parents[1]
src = Path(sys.argv[1]) if len(sys.argv) > 1 else WEBAPP.parent / "sources" / "procedures"


def newest(folder, pattern):
    files = sorted((src / folder).glob(pattern), key=lambda p: p.stat().st_mtime)
    if not files:
        sys.exit(f"No {pattern} in {src / folder}")
    return files[-1]


def run(*args):
    print("->", args[0].name, *(Path(a).name for a in args[1:]), flush=True)
    subprocess.run([sys.executable, *map(str, args)], check=True)


xlsx, docx = newest("catalog", "*.xlsx"), newest("department", "*.docx")
with tempfile.TemporaryDirectory() as tmp:
    tmp = Path(tmp)
    run(HERE / "docx2procs.py", docx, tmp / "procs.json")
    run(HERE / "moh2procs.py", HERE / "moh_map.json", src / "moh", tmp / "moh.json")
    run(HERE / "build.py", xlsx, HERE / "template.html", tmp / "page.html", tmp / "procs.json", tmp / "moh.json")
    run(HERE / "make_index.py", tmp / "page.html", WEBAPP / "procedures" / "index.html")
