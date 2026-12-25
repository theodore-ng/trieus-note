r"""Test build of the Trieu's Note web app for checking with Edge headless (does not touch the repo, no real data).

Usage (Git Bash, from the Trieu's Note project root, the folder holding .venv):
  .venv/Scripts/python webapp/scripts/dev/harness.py <target dir> ['<JS expression to read>']
  (cd <target dir> && python -m http.server 8768 &)
  EDGE="/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
  timeout 60 "$EDGE" --headless=new --disable-gpu --virtual-time-budget=12000 \
    --dump-dom "http://localhost:8768/finance/index.html?lotdate=2020-01-15#portfolio" | grep -o 'data-err="[^"]*"\|data-probe="[^"]*"'
  timeout 60 "$EDGE" --headless=new --disable-gpu --virtual-time-budget=12000 --window-size=1100,760 \
    --screenshot=shot.png "http://localhost:8768/finance/index.html#portfolio"

- Always wrap Edge in `timeout`. Edge headless does not render narrower than ~495px: for the phone layout use --window-size=520,… (or a 375px iframe)
- Pages: index.html (home), notes/index.html (Notes: n1 has Markdown/checklist/table + tags, n2–n3 plain,
  n4 archived, n5 in the trash, n6 in the trash for over 30 days and must be auto-deleted; n7-n9 archived PACS notes: n7 must be auto-deleted, n8 has 25 days left, n9 still waits and stays; open a note with #n1),
  finance/index.html (Finance). Rounds (rounds/) runs in local mode with empty storage; tests inject data themselves.
- Finance URL parameters: lotdate=YYYY-MM-DD (purchase date of the sample gold lot), prof=balanced|aggressive, dep=1 (adds a 100M deposit),
  subs={"tab":"sub-section"} (URL-encoded) to open a given sub-section.
- data-err = JS errors; data-probe = result of the JS expression passed in (read after 5 s), on all 3 pages.
- Sample finance data: 10 lượng SJC at a cost of 66M, 200M cash, 2 lượng sold on 2026-11-10.
  Reads the local data/, never calls Supabase (empty config.js = local mode).
"""
import os, re, shutil, sys

W = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # root of the webapp/ repo (this file is in scripts/dev/)
U = os.path.abspath(sys.argv[1])
probe = sys.argv[2] if len(sys.argv) > 2 else "''"

shutil.copytree(W, U, dirs_exist_ok=True, ignore=shutil.ignore_patterns(".git", "__pycache__"))
open(os.path.join(U, "config.js"), "w", encoding="utf-8").write("window.QV_CONFIG = {};\n")  # local mode
for f, pat, rep in (("finance/app.js", r"^const PRICE_URLS = .*$", 'const PRICE_URLS = ["../data/prices.json"];'),
                    ("finance/macro.js", r"^const RAW = .*$", 'const RAW = "../data/";')):
    p = os.path.join(U, f)
    t = re.sub(pat, rep, open(p, encoding="utf-8").read(), flags=re.M)
    open(p, "w", encoding="utf-8").write(t)

ERR = '<script>window.__err=[];addEventListener("error",e=>__err.push(e.message+" @"+e.filename+":"+e.lineno));</script>\n'
END = ('<script>setTimeout(()=>{document.body.setAttribute("data-err",JSON.stringify(__err));'
       'document.body.setAttribute("data-probe",' + probe + ')},5000)</script></body>')

FINANCE = '''<script>
const q=new URLSearchParams(location.search);
localStorage.setItem("quyvang_sub", q.get("subs")||"{}");
localStorage.removeItem("quyvang_open");
localStorage.setItem("quyvang_v1", JSON.stringify({v:1,created:"2026-01-01",cash0:200,
  lots:[{id:"a1",date:q.get("lotdate")||null,luong:10,cost:66,kind:"sjc",note:"SJC"}],
  tx:[{id:"t1",seq:1,type:"sell",date:"2026-11-10",luong:2,price:138.2}].concat(q.get("dep")?[{id:"t2",seq:2,type:"cash",date:"2024-06-01",amount:100}]:[]),
  sec:[],settings:{plan:{v:2,profile:q.get("prof")||"balanced",risk:"balanced"}}}));
</script>
'''
NOTES = '''<script>const ago=(d)=>new Date(Date.now()-d*864e5).toISOString();
localStorage.removeItem("trieusnote_ui");
localStorage.setItem("trieusnote_notes_v1", JSON.stringify([
  {id:"n1",title:"Việc tuần này",body:"## Việc cần làm\\n- [ ] Rà soát danh mục\\n- [x] Đọc báo cáo **vĩ mô**\\n\\n| Mã | Giá |\\n|---|---|\\n| FUEVFVND | 30 |\\n\\n[CafeF](https://cafef.vn)",pinned:true,tags:["việc","tài chính"],created_at:"2026-11-01T02:00:00Z",updated_at:"2026-11-18T02:00:00Z"},
  {id:"n2",title:"Ý tưởng",body:"Thêm app theo dõi sức khỏe",pinned:false,tags:["ý tưởng"],created_at:"2026-11-02T02:00:00Z",updated_at:"2026-11-19T02:00:00Z"},
  {id:"n3",title:"",body:"Ghi chú không tiêu đề",pinned:false,created_at:"2026-11-03T02:00:00Z",updated_at:"2026-11-10T02:00:00Z"},
  {id:"n4",title:"Ghi chú cũ đã lưu trữ",body:"Nội dung lưu trữ",archived:true,tags:["việc"],created_at:"2026-10-01T02:00:00Z",updated_at:"2026-10-02T02:00:00Z"},
  {id:"n5",title:"Trong thùng rác",body:"Xóa 5 ngày trước",deleted_at:ago(5),created_at:"2026-10-01T02:00:00Z",updated_at:"2026-10-02T02:00:00Z"},
  {id:"n6",title:"Quá hạn thùng rác",body:"Xóa 31 ngày trước, phải tự xóa hẳn",deleted_at:ago(31),created_at:"2026-09-01T02:00:00Z",updated_at:"2026-09-02T02:00:00Z"},
  {id:"n7",title:"PACS cũ",body:"Lưu trữ 31 ngày, phải tự xóa hẳn",archived:true,tags:["pacs"],created_at:ago(40),updated_at:ago(31)},
  {id:"n8",title:"PACS mới",body:"Lưu trữ 5 ngày",archived:true,tags:["pacs"],created_at:ago(40),updated_at:ago(5)},
  {id:"n9",title:"PACS còn chờ",body:"Chưa lấy link, không được xóa",archived:true,tags:["pacs","pacs-queued"],created_at:ago(40),updated_at:ago(31)}]));</script>
'''

# (page, sample data injected before the app's first script)
for rel, seed, before in (("index.html", "", '<script src="core.js'),
                          ("notes/index.html", NOTES, '<script src="../core.js'),
                          ("finance/index.html", FINANCE, '<script src="plan.js')):
    t = open(os.path.join(W, rel), encoding="utf-8").read()
    i = t.index(before)
    t = t[:i] + ERR + seed + t[i:]
    open(os.path.join(U, rel), "w", encoding="utf-8").write(t.replace("</body>", END, 1))
print("harness ready:", U)
