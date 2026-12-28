"use strict";
/* OR Schedule → iPhone Calendar, in the browser (port of the separate Python repo operation-schedule).
   Gmail ("lịch mổ" email with an .xlsx, not yet labelled schedule-processed, within the last N days) → read the Excel in memory
   → keep rows whose KHOA contains "Pt tim" → ONE all-day event per operating day (no patient names) → label the email.
   3.28.0: events go into an .ics file the user opens on the iPhone ("Add All"), no longer into Google Calendar (user, 28/12/2026).
   The spreadsheet is never stored; the event title + description (case count, OR, order, English procedure name) stay in the .ics. */
const ORS = (() => {
  const DEPARTMENT = "pt tim";
  // 3.14.3: .xls too (SheetJS reads both). 3.22.2: or the file name "CHƯƠNG TRÌNH …" — the OR sometimes sends with an empty
  // subject, and a hand-forwarded copy is then just "Fwd:"; the date comes from the file name or the sheet's title rows
  const EMAIL_QUERY = 'has:attachment (filename:xlsx OR filename:xls) {subject:(lịch mổ) filename:"chương trình"}';
  const LABEL = "schedule-processed";
  const PREFIX = "OR Schedule";
  const COLS = { order: "STT", room: "PMO", dept: "KHOA", diagnosis: "CHẨN ĐOÁN", procedure: "PP PHẨU THUẬT" };
  // Patient name / age columns (header wording varies). They are shown in the OR tab on this device only:
  // never sent to the AI and never written to the calendar file (eventText does not use them).
  // headers are matched loosely: "HỌ VÀ TÊN", "Họ tên BN", "TÊN BỆNH NHÂN", "HỌ & TÊN", titles split over two lines…
  const NOT_NAME = /thuật|bác sĩ|(^|\s)bs(\s|$)|ptv|gây mê|(^|\s)mê(\s|$)|khoa|phòng|dụng cụ|điều dưỡng/;
  const isNameHead = h => !NOT_NAME.test(h) && (/họ\s*(và|&|\/)?\s*tên/.test(h) || /^tên(\s|$)/.test(h) || /^(bệnh nhân|người bệnh|bn)$/.test(h) || /tên\s*(bn|bệnh nhân|người bệnh)/.test(h));
  const AGE_HEAD = /^(tuổi|năm sinh|ns|ngày sinh|ngày tháng năm sinh)$|^tuổi(\s|$)|năm\s*sinh|^nam\s*\/?\s*nữ.*tuổi/;
  // operating date in the subject: "NGÀY 18.05.2026" (original format); since 3.14.3 also "Ngày 3/12/2026", "NGAY 03-12-26",
  // spaces around the separators, or (fallback) the first d/m/y date anywhere in the subject
  const TIME_HEAD = /^(giờ|thời gian|tg)(\s|$)|giờ\s*(mổ|vào|bắt đầu|dự kiến)|thời gian\s*(mổ|dự kiến|bắt đầu)/;
  const DATE_RE =/ng[aàáạảã]y\s*:?\s*(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{4}|\d{2})(?!\d)/i;
  const ANY_DATE_RE = /(?<!\d)(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{4}|\d{2})(?!\d)/;

  // ---- grouping + translation (same as subspecialty.py) ----
  const ORDER = ["Coronary", "Valve", "Cardiac Tumor", "Carotid/Cerebrovascular", "Aorta", "Peripheral Arterial", "Venous", "Vascular Access"];
  const LABELS = { Coronary: "Coronary Artery Disease", Valve: "Valve Disease", "Cardiac Tumor": "Cardiac Tumor", "Carotid/Cerebrovascular": "Carotid Disease",
    Aorta: "Aortic Aneurysm", "Peripheral Arterial": "Peripheral Artery Disease", Venous: "Venous Insufficiency", "Vascular Access": "Renal Disease", Other: "Other" };
  const KEYWORDS = [
    ["Coronary", ["động mạch vành", "mạch vành"]],
    ["Valve", ["van hai lá", "van ba lá", "van động mạch chủ", "van tim", "thay van", "sửa van"]],
    ["Cardiac Tumor", ["u nhày", "u nhầy", "khối u tim", "bướu tim", "u tim"]],
    ["Carotid/Cerebrovascular", ["động mạch cảnh", "vùng cổ - nền cổ", "vùng cổ"]],
    ["Aorta", ["động mạch chủ", "quai động mạch chủ"]],
    ["Peripheral Arterial", ["động mạch chi", "động mạch đùi", "động mạch khoeo", "động mạch chậu"]],
    ["Venous", ["tĩnh mạch"]],
    ["Vascular Access", ["fav", "chạy thận", "cầu nối chạy thận", "catheter"]],
  ];
  const KNOWN = {
    "điều trị suy tĩnh mạch bằng laser nội mạch": "Endovenous laser ablation for venous insufficiency",
    "phẫu thuật tạo fav": "Arteriovenous fistula (AVF) creation",
    "phẫu thuật thay đoạn động mạch chủ lên. phẫu thuật bắc cầu động mạch chủ với các động mạch xuất phát từ quai động mạch chủ":
      "Ascending aortic segment replacement with bypass grafting of aortic arch branch vessels",
    "phẫu thuật bắc cầu các động mạch vùng cổ - nền cổ": "Cervico-cranial base arterial bypass",
    "phẫu thuật bắc cầu động mạch chủ - động mạch vành": "Aorto-coronary artery bypass grafting (CABG)",
    "phẫu thuật nội soi thay van hai lá": "Minimally invasive (endoscopic) mitral valve replacement",
    "phẫu thuật bắc cầu động mạch cảnh chung trái - động mạch cảnh trong trái": "Left common-to-internal carotid artery bypass",
    "phẫu thuật thay van động mạch chủ và động mạch chủ lên": "Aortic valve replacement with ascending aorta replacement",
    "phẫu thuật cắt u nhày nhĩ trái": "Resection of left atrial myxoma",
  };
  const FRAGMENTS = [
    ["bắc cầu động mạch chủ - động mạch vành", "aorto-coronary bypass"], ["bắc cầu động mạch vành", "coronary artery bypass"],
    ["động mạch vành", "coronary artery"], ["quai động mạch chủ", "aortic arch"], ["đoạn động mạch chủ lên", "ascending aortic segment"],
    ["động mạch chủ", "aorta"], ["động mạch cảnh", "carotid artery"], ["tĩnh mạch chi dưới", "lower-limb vein"],
    ["suy tĩnh mạch", "venous insufficiency"], ["tĩnh mạch", "vein"], ["van hai lá", "mitral valve"], ["van ba lá", "tricuspid valve"],
    ["van động mạch chủ", "aortic valve"], ["thay van", "valve replacement"], ["sửa van", "valve repair"], ["bắc cầu", "bypass"],
    ["nội soi", "minimally invasive"], ["tạo fav", "AV fistula creation"], ["bóc nội mạc", "endarterectomy"], ["đặt stent", "stent placement"],
    ["cắt", "resection"], ["nối", "anastomosis"], ["ghép", "graft"], ["vá", "patch repair"],
  ];
  const VI_RE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
  const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const nfc = s => String(s ?? "").normalize("NFC");

  function classify(diagnosis, procedure) {
    const t = nfc(`${diagnosis} ${procedure}`).toLowerCase();
    for (const [name, kws] of KEYWORDS) if (kws.some(k => t.includes(k))) return name;
    return "Other";
  }
  // ---- OR tab categories (vascular, by condition; listed from most to least complex). "cardiac" is not counted as vascular. ----
  const CATS = [
    ["aorta_open", "Aortic – open", "Major"], ["aorta_endo", "Aortic – EVAR / TEVAR", "Major"], ["carotid", "Carotid & supra-aortic", "Major"],
    ["pad_open", "PAD – open bypass / TEA", "Major"], ["acute", "Acute ischemia & trauma", "Major"], ["tumor", "Vascular tumor & malformation", "Major"],
    ["pad_endo", "PAD – endovascular", "Intermediate"], ["deep_vein", "Deep vein & DVT", "Intermediate"], ["amputation", "Amputation & debridement", "Intermediate"],
    ["other", "Other vascular", "Intermediate"], ["access", "Dialysis access", "Minor"], ["varicose", "Varicose veins", "Minor"], ["cardiac", "Cardiac surgery", ""],
  ];
  const CAT_IDS = CATS.map(c => c[0]);
  const has = (t, ws) => ws.some(w => t.includes(w));
  const ENDO = ["stent", "nong", "bóng", "can thiệp nội mạch", "nội mạch", "evar", "tevar", "endo"];
  // ascending aorta / arch / root surgery counts as cardiac (user, 03/12/2026); also overrides an older AI result
  const ASC_ARCH = ["động mạch chủ lên", "quai động mạch chủ", "đmc lên", "quai đmc", "gốc động mạch chủ", "gốc đmc", "bentall", "frozen elephant", "vòi voi"];
  const ascArch = (diagnosis, procedure) => has(nfc(`${diagnosis} ${procedure}`).toLowerCase(), ASC_ARCH);
  function category(diagnosis, procedure) {
    const t = nfc(`${diagnosis} ${procedure}`).toLowerCase();
    if (has(t, ASC_ARCH)) return "cardiac";
    if (has(t, ["động mạch vành", "mạch vành", "van hai lá", "van ba lá", "van động mạch chủ", "van tim", "thay van", "sửa van", "u nhày", "u nhầy", "u tim", "bướu tim",
      "thông liên nhĩ", "thông liên thất", "tim bẩm sinh", "động mạch chủ lên", "quai động mạch chủ"])) return "cardiac";
    if (has(t, ["u cuộn cảnh", "dị dạng mạch", "dị dạng động tĩnh mạch", "u máu", "u mạch"])) return "tumor";
    if (has(t, ["fav", "avf", "chạy thận", "thận nhân tạo", "lọc máu", "thông động tĩnh mạch", "cầu nối động tĩnh mạch", "catheter"])) return "access";
    if (has(t, ["cắt cụt", "tháo khớp", "cắt lọc", "hoại tử"])) return "amputation";
    if (has(t, ["chấn thương", "vết thương", "tắc mạch cấp", "thiếu máu chi cấp", "fogarty", "lấy huyết khối động mạch"])) return "acute";
    if (t.includes("động mạch chủ")) return has(t, ENDO) ? "aorta_endo" : "aorta_open";
    if (has(t, ["động mạch cảnh", "đốt sống", "dưới đòn", "vùng cổ"])) return "carotid";
    if (has(t, ["giãn tĩnh mạch", "dãn tĩnh mạch", "suy tĩnh mạch", "tĩnh mạch hiển", "laser nội mạch", "sóng cao tần", "rfa", "evla"])) return "varicose";
    if (has(t, ["huyết khối tĩnh mạch", "tĩnh mạch sâu", "lọc tĩnh mạch", "tĩnh mạch chậu", "tĩnh mạch chủ"])) return "deep_vein";
    if (has(t, ["động mạch chi", "động mạch đùi", "động mạch khoeo", "động mạch chậu", "động mạch chày", "thiếu máu chi", "xơ vữa"])) return has(t, ENDO) ? "pad_endo" : "pad_open";
    return "other";
  }
  function translate(procedure) {
    if (!procedure) return "";
    const key = nfc(procedure).trim().toLowerCase();
    if (KNOWN[key]) return KNOWN[key];
    let out = nfc(procedure);
    for (const [vi, en] of FRAGMENTS) out = out.replace(new RegExp(escRe(vi), "gi"), en);
    return VI_RE.test(out) ? `${procedure} [translation unverified — needs manual review]` : out;
  }

  // ---- sheet parsing (array of rows, each an array of cell strings) — same logic as schedule_parser.py ----
  // "72" → "72"; a birth year or date (1954, 12/03/1954) → age this year
  const ageOf = v => { const y = /(19|20)\d{2}/.exec(v || "")?.[0]; return y ? String(new Date().getFullYear() - +y) : /^\d{1,3}$/.test(v || "") ? v : ""; };
  function parseRows(rows) {
    const norm = v => (v == null ? "" : String(v).trim());
    // header row: the first row containing both KHOA and STT (row 5 in the sample file)
    const hi = rows.findIndex(r => r && r.some(c => norm(c).toLowerCase() === "khoa") && r.some(c => norm(c).toLowerCase() === "stt"));
    if (hi < 0) throw new Error("Header row (STT / KHOA) not found in the spreadsheet");
    const head = rows[hi].map(c => norm(c).normalize("NFC").toLowerCase().replace(/\s+/g, " "));
    const col = Object.fromEntries(Object.entries(COLS).map(([k, n]) => [k, head.indexOf(n.toLowerCase())]));
    if (col.dept < 0) throw new Error("KHOA column not found");
    col.name = head.findIndex(isNameHead); col.age = head.findIndex(h => AGE_HEAD.test(h));
    col.time = head.findIndex(h => TIME_HEAD.test(h)); // optional: start time / duration column, if the sheet has one
    const data = rows.slice(hi + 1).map((r, i) => ({ i, get: k => (col[k] >= 0 ? norm((r || [])[col[k]]) : "") }));
    // order within an OR is computed over the WHOLE sheet (departments share ORs), before filtering by department
    const pos = new Map(), byRoom = new Map();
    for (const d of data) { const room = d.get("room"); if (room) (byRoom.get(room) || byRoom.set(room, []).get(room)).push(d); }
    const sortKey = d => { const n = /^-?\d+$/.test(d.get("order")) ? parseInt(d.get("order"), 10) : null; return n == null ? [1, d.i] : [0, n]; };
    for (const list of byRoom.values()) {
      list.sort((a, b) => { const x = sortKey(a), y = sortKey(b); return x[0] - y[0] || x[1] - y[1]; });
      list.forEach((d, j) => pos.set(d.i, [j + 1, list.length]));
    }
    // the cases before this one in the same OR (any department): department, operation, time — never the patient's name
    const hideName = (t, n) => (n && t.includes(n) ? t.split(n).join("[ẩn]") : t);
    const priorOf = d => (byRoom.get(d.get("room")) || []).slice(0, Math.max(0, (pos.get(d.i)?.[0] ?? 1) - 1)).map(p => ({
      dept: p.get("dept"), procedure: hideName(p.get("procedure") || p.get("diagnosis"), p.get("name")), time: p.get("time"),
    }));
    const out = data.filter(d => d.get("dept").toLowerCase().includes(DEPARTMENT)).map(d => ({
      order: d.get("order"), room: d.get("room"), diagnosis: d.get("diagnosis"), procedure: d.get("procedure"),
      name: d.get("name"), age: ageOf(d.get("age")), time: d.get("time"),
      position: pos.get(d.i)?.[0] ?? null, count: pos.get(d.i)?.[1] ?? null, prior: priorOf(d),
    }));
    if (col.name < 0) out.headers = head.filter(Boolean); // column titles only, shown so the user can report the right one
    out.sheetDate = opDate(rows.slice(0, hi).flat().map(norm).filter(Boolean).join(" ")); // 3.20.0: title rows, e.g. "LỊCH MỔ NGÀY 03/12/2026"
    return out;
  }

  // ---- events (same as calendar_updater.py) ----
  const plural = n => (n === 1 ? "1 case" : `${n} cases`);
  function groups(ops) {
    const g = new Map();
    for (const op of ops) { const s = op.group || classify(op.diagnosis, op.procedure); (g.get(s) || g.set(s, []).get(s)).push(op); }
    const key = s => { const o = g.get(s).map(x => parseInt(x.order, 10)).filter(Number.isFinite); return [o.length ? Math.min(...o) : Infinity, ORDER.includes(s) ? ORDER.indexOf(s) : ORDER.length]; };
    const order = [...g.keys()].sort((a, b) => { const x = key(a), y = key(b); return (x[0] - y[0]) || (x[1] - y[1]); });
    return order.map(s => [s, g.get(s)]);
  }
  function eventText(ops) {
    const gs = groups(ops), total = ops.length;
    const title = `${PREFIX} · ${plural(total)} (${gs.map(([s, l]) => `${l.length} ${LABELS[s] || s}`).join(" · ")})`;
    const lines = [];
    for (const [s, l] of gs) {
      lines.push(`${(LABELS[s] || s).toUpperCase()} — ${plural(l.length)}`);
      for (const op of l) lines.push(`  • ${op.room ? "OR " + op.room : "OR n/a"} — ${op.position ? `Case ${op.position} of ${op.count}` : "Case"} — ${op.en || translate(op.procedure) || "(procedure not specified)"}`);
      lines.push("");
    }
    lines.push(`Total: ${plural(total)}`);
    return { title, description: lines.join("\n").trim() };
  }
  function opDate(subject) {
    const t = nfc(subject), m = DATE_RE.exec(t) || ANY_DATE_RE.exec(t);
    if (!m) return null;
    const [d, mo] = [+m[1], +m[2]], y = m[3].length === 2 ? 2000 + +m[3] : +m[3], dt = new Date(Date.UTC(y, mo - 1, d));
    return dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}` : null;
  }

  // ---- Google APIs (fetch + Google Identity Services token) ----
  async function api(token, url, opt = {}) {
    const r = await fetch(url, { ...opt, headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", ...(opt.headers || {}) } });
    if (!r.ok) { let m = r.status + ""; try { m = (await r.json()).error?.message || m; } catch {} throw Object.assign(new Error(m), { status: r.status }); }
    return r.status === 204 ? null : r.json();
  }
  const GM = "https://gmail.googleapis.com/gmail/v1/users/me";
  const b64 = s => { const b = atob(s.replace(/-/g, "+").replace(/_/g, "/")); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
  const nextDay = d => { const t = new Date(d + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); };

  /** Full run. opts: {token, days, dryRun, readXlsx(bytes) → rows}. Returns one result per email; status "ready" = event for the .ics. */
  /** Optional AI step: enrich(ops) → [{group, en}] per op (group ∈ ORDER or "Other", en = English procedure name).
      Any failure falls back to the keyword rules, so the run never breaks because of the AI. */
  async function enrichSafe(ops, enrich) {
    if (!enrich || !ops.length) return ops;
    try {
      const r = await enrich(ops);
      ops.forEach((op, i) => {
        const x = r?.[i];
        if (x && (ORDER.includes(x.group) || x.group === "Other")) op.group = x.group;
        if (x?.en && x.en.trim()) op.en = x.en.trim();
        if (x?.dx_en && x.dx_en.trim()) op.dx_en = x.dx_en.trim();
        if (CAT_IDS.includes(x?.cat)) op.cat = x.cat;
      });
      ops.ai = true;
    } catch (e) { ops.aiError = e.message || String(e); }
    return ops;
  }
  async function run({ token, days = 2, dryRun = false, readXlsx, enrich }) {
    const labels = (await api(token, `${GM}/labels`)).labels || [];
    let labelId = labels.find(l => l.name === LABEL)?.id;
    if (!labelId && !dryRun) labelId = (await api(token, `${GM}/labels`, { method: "POST", body: JSON.stringify({ name: LABEL, labelListVisibility: "labelHide" }) })).id;
    const after = Math.floor((Date.now() - days * 864e5) / 1000);
    const q = `${EMAIL_QUERY} after:${after} -label:${LABEL}`;
    const msgs = (await api(token, `${GM}/messages?q=${encodeURIComponent(q)}`)).messages || [];
    const out = [];
    for (const { id } of msgs) {
      const res = { id };
      try {
        const msg = await api(token, `${GM}/messages/${id}?format=full`);
        const subject = (msg.payload?.headers || []).find(h => h.name.toLowerCase() === "subject")?.value || "";
        const flat = [], stack = [...(msg.payload?.parts || [])];
        while (stack.length) { const p = stack.pop(); if (p.parts?.length) stack.push(...p.parts); else flat.push(p); }
        const part = flat.find(isSheet);
        let raw = null;
        if (part?.body?.attachmentId) {
          const att = await api(token, `${GM}/messages/${id}/attachments/${part.body.attachmentId}`);
          raw = parseRows(readXlsx(b64(att.data)));
        }
        // date: subject → attachment file name → sheet title rows (3.22.2: empty / "Fwd:" subjects)
        res.date = opDate(subject) || opDate(part?.filename || "") || raw?.sheetDate || null;
        if (!res.date) { res.status = "nodate"; out.push(res); continue; }
        const ops = raw && await enrichSafe(raw, enrich);
        if (ops && ops.length) {
          const { title, description } = eventText(ops);
          res.title = title; res.description = description; res.cases = ops.length; res.ops = ops; res.ai = !!ops.ai; res.aiError = ops.aiError;
          res.status = dryRun ? "preview" : "ready"; // the Gmail label (below) is what stops a day being offered twice
        } else res.status = part ? "nocases" : "noxlsx";
        if (!dryRun && labelId) await api(token, `${GM}/messages/${id}/modify`, { method: "POST", body: JSON.stringify({ addLabelIds: [labelId] }) });
      } catch (e) { res.status = "error"; res.error = e.message; } // not labelled → retried next time
      out.push(res);
    }
    return out;
  }

  const isSheet = p => /\.xlsx?$/i.test(p.filename || "") || /spreadsheet|excel/i.test(p.mimeType || "");
  /** The Pt tim rows of one email's .xlsx (null when the email has no spreadsheet). */
  async function readOps(token, id, readXlsx) {
    const msg = await api(token, `${GM}/messages/${id}?format=full`);
    const flat = [], stack = [...(msg.payload?.parts || [])];
    while (stack.length) { const p = stack.pop(); if (p.parts?.length) stack.push(...p.parts); else flat.push(p); }
    const part = flat.find(isSheet);
    if (!part?.body?.attachmentId) return null;
    const att = await api(token, `${GM}/messages/${id}/attachments/${part.body.attachmentId}`);
    return parseRows(readXlsx(b64(att.data)));
  }
  const subjectOf = m => (m.payload?.headers || []).find(h => h.name.toLowerCase() === "subject")?.value || "";

  /** The OR list for ONE day (date = "YYYY-MM-DD") for the OR tab: the newest email within `days` days with that date in its subject,
      labelled or not. Read-only: no label, no Calendar write. Returns {date, ops}, or null if there is no email yet. */
  async function fetchDay({ token, date, readXlsx, days = 7, enrich }) {
    const after = Math.floor((Date.now() - days * 864e5) / 1000);
    const msgs = (await api(token, `${GM}/messages?q=${encodeURIComponent(`${EMAIL_QUERY} after:${after}`)}`)).messages || []; // newest first
    const seen = []; // when nothing matches: the subjects found and the date read from each, shown so the user can see why
    for (const { id } of msgs) {
      const meta = await api(token, `${GM}/messages/${id}?format=metadata&metadataHeaders=Subject`);
      const subject = subjectOf(meta), d = opDate(subject);
      seen.push({ subject, date: d, id });
      if (d !== date) continue;
      const raw = await readOps(token, id, readXlsx);
      if (!raw) { seen.at(-1).noSheet = true; continue; }
      const ops = await enrichSafe(raw, enrich);
      return { date, ops, ai: !!ops.ai, aiError: ops.aiError, headers: ops.headers };
    }
    for (const x of seen.filter(x => !x.date).slice(0, 3)) {
      const raw = await readOps(token, x.id, readXlsx).catch(() => null);
      if (!raw) { x.noSheet = true; continue; }
      x.date = raw.sheetDate; x.fromSheet = true;
      if (raw.sheetDate !== date) continue;
      const ops = await enrichSafe(raw, enrich);
      return { date, ops, ai: !!ops.ai, aiError: ops.aiError, headers: ops.headers };
    }
    seen.forEach(x => delete x.id);
    return { date, ops: null, seen };
  }

  // run f over items, n at a time
  async function pool(items, n, f) { let k = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (k < items.length) await f(items[k++]); })); }
  /** History for the Statistics view: every operating date in [from, to] ("YYYY-MM-DD") whose schedule email is in Gmail,
      except dates skip(date) says are known. The newest email per date wins. Read-only. Returns [{date, ops}] (ops = [] when the
      sheet has no Pt tim case) — the caller keeps only counts. progress(stage, done, total). */
  async function fetchRange({ token, from, to, readXlsx, skip = () => false, progress = () => {} }) {
    const shift = (s, k) => { const t = new Date(s + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + k); return t.toISOString().slice(0, 10).replace(/-/g, "/"); };
    const q = `${EMAIL_QUERY} after:${shift(from, -7)} before:${shift(to, 2)}`; // the email comes a day or more before the operating day
    const ids = []; let page = "";
    do {
      const r = await api(token, `${GM}/messages?maxResults=500&q=${encodeURIComponent(q)}${page ? "&pageToken=" + page : ""}`);
      ids.push(...(r.messages || []).map(m => m.id)); page = r.nextPageToken || "";
    } while (page);
    const pick = new Map(), nodate = []; let done = 0;
    await pool(ids, 6, async id => {
      const meta = await api(token, `${GM}/messages/${id}?format=metadata&metadataHeaders=Subject`);
      const date = opDate(subjectOf(meta)), t = +meta.internalDate || 0;
      if (!date) nodate.push({ id, t });
      else if (date >= from && date <= to && !skip(date) && !(pick.get(date)?.t >= t)) pick.set(date, { id, t });
      progress("emails", ++done, ids.length);
    });
    // 3.20.0: no date in the subject → the date in the sheet's title rows (an email dated in its subject wins for the same day)
    const fromSheet = new Map();
    nodate.sort((a, b) => b.t - a.t);
    await pool(nodate, 3, async ({ id }) => {
      const ops = await readOps(token, id, readXlsx).catch(() => null);
      const d = ops?.sheetDate;
      if (d && d >= from && d <= to && !skip(d) && !pick.has(d) && !fromSheet.has(d)) fromSheet.set(d, ops);
    });
    const out = [], list = [...pick]; done = 0;
    await pool(list, 4, async ([date, { id }]) => {
      const ops = await readOps(token, id, readXlsx);
      if (ops) out.push({ date, ops });
      progress("sheets", ++done, list.length);
    });
    for (const [date, ops] of fromSheet) out.push({ date, ops });
    return out.sort((a, b) => (a.date < b.date ? -1 : 1));
  }

  /** iCalendar text for [{date, title, description}]: all-day events. UID per day, so re-adding the same day updates it
      where the calendar honours UIDs (iOS may still add a copy). Lines folded at 75 octets (RFC 5545). */
  function ics(events, stamp = new Date()) {
    const esc = t => String(t).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
    const fold = line => {
      const enc = new TextEncoder(), out = [];
      let cur = "", n = 0, lim = 75;
      for (const ch of line) {
        const b = enc.encode(ch).length;
        if (n + b > lim) { out.push(cur); cur = " "; n = 1; lim = 75; }
        cur += ch; n += b;
      }
      out.push(cur);
      return out.join("\r\n");
    };
    const dt = stamp.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Trieu's Note//Rounds OR schedule//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
    for (const e of events) {
      lines.push("BEGIN:VEVENT", `UID:or-${e.date}@trieus-note`, `DTSTAMP:${dt}`,
        `DTSTART;VALUE=DATE:${e.date.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${nextDay(e.date).replace(/-/g, "")}`,
        `SUMMARY:${esc(e.title)}`, `DESCRIPTION:${esc(e.description || "")}`, "TRANSP:TRANSPARENT", "END:VEVENT");
    }
    lines.push("END:VCALENDAR");
    return lines.map(fold).join("\r\n") + "\r\n";
  }

  return { classify, category, ascArch, CATS, translate, parseRows, eventText, opDate, run, fetchDay, fetchRange, enrichSafe, ics, LABELS, ORDER, PREFIX };
})();
