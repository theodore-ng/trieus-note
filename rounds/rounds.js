/* Rounds — ward rounds on iPhone: patients by room/bed, today's OR list, dictated case summaries.
   - Speech → text: Safari's Web Speech API (vi-VN); otherwise type or use the iOS keyboard mic.
   - Text → form: an LLM on Groq (free tier, OpenAI-compatible API called directly from the browser with a key stored on the device),
     strict JSON-schema output. Patient names are masked on the device before anything is sent (maskNames / unmask).
   - Data: the device's localStorage (working copy, works offline); when signed in to Trieu's Note it syncs to
     the Supabase table ttba_cases (per-user RLS). The API key and settings stay on each device.
   Storage keys, the ttba_cases table and patient field names (c.bn.ten, tuoi…) keep their original names on purpose:
   renaming them would orphan saved data. */
(() => {
'use strict';

const KEY = 'trieusnote_ttba_v1', CFG = 'trieusnote_ttba_cfg';
const GROQ_URL = 'https://api.groq.com/openai/v1';
// Groq models with strict JSON-schema output (structured outputs)
const MODELS = [
  ['openai/gpt-oss-120b', 'GPT-OSS 120B — most accurate (default)'],
  ['openai/gpt-oss-20b', 'GPT-OSS 20B — faster'],
];

// Summary template: [key, Vietnamese title (export), Vietnamese hint, English title (UI), English hint]
const FIELDS = [
  ['nguoi_benh', 'Người bệnh (ẩn danh)', 'Giới, tuổi, khoa/phòng; không ghi họ tên, số hồ sơ', 'Patient (anonymised)', 'Sex, age, ward/room; no name or record number'],
  ['ngay_vao_vien', 'Ngày vào viện', '', 'Admission date', ''],
  ['ly_do', 'Lý do vào viện', '', 'Reason for admission', ''],
  ['benh_su', 'Bệnh sử', 'Quá trình bệnh lý và diễn biến lâm sàng', 'History of present illness', 'Course of illness and clinical progress'],
  ['tien_su', 'Tiền sử', 'Bản thân, gia đình, dị ứng, thuốc đang dùng', 'Past history', 'Personal, family, allergies, current medications'],
  ['kham', 'Khám lâm sàng', 'Những dấu hiệu lâm sàng chính', 'Physical examination', 'Key clinical findings'],
  ['mach_mau', 'Chỉ số mạch máu', 'ABI/TBI, siêu âm Doppler, CEAP; nút Phân độ tính Fontaine / Rutherford / WIfI', 'Vascular indices', 'ABI/TBI, Doppler ultrasound, CEAP; Staging button computes Fontaine / Rutherford / WIfI'],
  ['cls', 'Cận lâm sàng', 'Kết quả xét nghiệm, chẩn đoán hình ảnh có giá trị chẩn đoán', 'Investigations', 'Relevant lab and imaging results'],
  ['cd_vao', 'Chẩn đoán vào viện', 'Kèm mã ICD-10 (gợi ý, cần xác nhận)', 'Admission diagnosis', 'With ICD-10 code (suggested, confirm)'],
  ['cd_hien_tai', 'Chẩn đoán xác định / ra viện', 'Bệnh chính, bệnh kèm, mã ICD-10 (gợi ý, cần xác nhận)', 'Final / discharge diagnosis', 'Main and secondary diagnoses, ICD-10 (suggested, confirm)'],
  ['dieu_tri', 'Phương pháp điều trị', 'Thuốc, phẫu thuật / thủ thuật đã làm', 'Treatment', 'Medications, surgery / procedures performed'],
  ['tinh_trang', 'Tình trạng người bệnh', 'Hiện tại hoặc lúc ra viện', 'Patient status', 'Current or at discharge'],
  ['huong_tiep', 'Hướng điều trị và chế độ tiếp theo', '', 'Plan and follow-up', ''],
];
const FKEYS = FIELDS.map(f => f[0]);
// [key, Vietnamese name (sent to the AI), English label (UI)]
const TOPICS = [['', 'Tự do', 'Free'], ['benh_su', 'Bệnh sử', 'History'], ['tien_su', 'Tiền sử', 'Past hx'], ['kham', 'Khám', 'Exam'], ['mach_mau', 'Mạch máu', 'Vascular'], ['cls', 'CLS', 'Labs/imaging'], ['cd', 'Chẩn đoán', 'Diagnosis'], ['dieu_tri', 'Điều trị', 'Treatment'], ['ra_vien', 'Ra viện', 'Discharge']];
const TOPIC_NAME = Object.fromEntries(TOPICS.map(([k, v]) => [k, v])), TOPIC_EN = Object.fromEntries(TOPICS.map(([k, , e]) => [k, e]));
const DEFAULT_GLOSSARY = `# One per line: as heard (Vietnamese) = standard spelling; lines starting with # are ignored
a bê i = ABI (chỉ số cổ chân - cánh tay)
tê bê i = TBI (chỉ số ngón chân - cánh tay)
đê vê tê = DVT (huyết khối tĩnh mạch sâu)
xê e a pê = CEAP
ru thơ pho = Rutherford`;

const SCHEMA = {
  type: 'object',
  properties: {
    ...Object.fromEntries(FKEYS.map(k => [k, { type: 'string' }])),
    can_kiem_tra: { type: 'array', items: { type: 'object', properties: { muc: { type: 'string', enum: FKEYS }, noi_dung: { type: 'string' }, ly_do: { type: 'string' } }, required: ['muc', 'noi_dung', 'ly_do'], additionalProperties: false } },
    chuan_hoa: { type: 'array', items: { type: 'object', properties: { goc: { type: 'string' }, chuan: { type: 'string' } }, required: ['goc', 'chuan'], additionalProperties: false } },
    benh_nen: { type: 'object', properties: { dai_thao_duong: { type: 'boolean' }, bmv_can_thiep: { type: 'boolean' }, creatinin_umol_l: { type: 'string' } }, required: ['dai_thao_duong', 'bmv_can_thiep', 'creatinin_umol_l'], additionalProperties: false },
  },
  required: [...FKEYS, 'can_kiem_tra', 'chuan_hoa', 'benh_nen'],
  additionalProperties: false,
};

const SYSTEM = `Bạn là trợ lý soạn "Tóm tắt bệnh án" cho bác sĩ phẫu thuật mạch máu tại Việt Nam.
Đầu vào là các đoạn bác sĩ đọc (chữ do nhận dạng giọng nói tiếng Việt tạo ra, có thể nghe sai thuật ngữ, viết tắt, số liệu), không theo thứ tự bệnh án; mỗi đoạn có thể kèm chủ đề bác sĩ đã chọn.
Nhiệm vụ: xếp thông tin vào đúng mục của mẫu, viết lại bằng văn phong bệnh án ngắn gọn, chuẩn thuật ngữ y khoa tiếng Việt.
Quy tắc:
- Chỉ dùng thông tin có trong đoạn đọc và bản hiện tại (nếu có). Không suy đoán, không thêm triệu chứng, kết quả, liều thuốc hay chẩn đoán không được nói tới. Mục không có thông tin để chuỗi rỗng "".
- Chuẩn hóa cách đọc thành cách viết chuẩn (vd "a bê i" → ABI, "huyết khối tĩnh mạch sâu" giữ tiếng Việt, đơn vị: mmHg, mg, mL, g/L, mmol/L…). Dùng từ điển cá nhân của bác sĩ nếu có. Ghi mỗi lần chuẩn hóa vào "chuan_hoa" (goc = cụm từ nghe được, chuan = cách viết).
- Số liệu, liều thuốc, bên phải/trái, ngày tháng: giữ đúng như đọc; chỗ nào nghe có vẻ sai, mâu thuẫn hoặc thiếu đơn vị thì vẫn ghi vào mục nhưng thêm một mục "can_kiem_tra" (muc = khóa của mục, noi_dung = đoạn cần xem, ly_do = vì sao).
- Chẩn đoán: ghi tên bệnh, kèm mã ICD-10 trong ngoặc nếu chắc chắn, dạng "(ICD-10: I70.2 – gợi ý)"; luôn thêm một mục can_kiem_tra nhắc bác sĩ xác nhận mã ICD-10.
- Ẩn danh: không ghi họ tên, số điện thoại, số căn cước, số hồ sơ, địa chỉ chi tiết; nếu đoạn đọc có thì thay bằng [ẩn]. Mục "nguoi_benh" chỉ gồm giới, tuổi, khoa/phòng nếu có (dùng "phòng", không dùng "giường").
- "mach_mau": gom chỉ số ABI/TBI hai bên, kết quả Doppler, phân độ (Rutherford, Fontaine, WIfI, CEAP) nếu được nói tới; không tự phân độ khi bác sĩ không nói.
- Nếu có "bản hiện tại": đó là bản bác sĩ đã duyệt/sửa — giữ nguyên nội dung đó, chỉ bổ sung hoặc sửa theo đoạn đọc mới.
- "benh_nen" (để app gắn thẻ): dai_thao_duong = true nếu có đái tháo đường; bmv_can_thiep = true nếu có bệnh mạch vành mạn đã can thiệp (đặt stent / PCI hoặc mổ bắc cầu CABG); creatinin_umol_l = giá trị creatinin máu gần nhất đổi ra µmol/L, chỉ ghi số (vd "160"), "" nếu không có.
- Viết từng mục thành câu/gạch đầu dòng ngắn, mỗi ý một dòng (dùng "- " đầu dòng khi liệt kê).`;

// ---------- storage ----------
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { toast('Could not save: browser storage is full or blocked'); } Sync.soon(); };
const saveCfg = () => { try { localStorage.setItem(CFG, JSON.stringify(C)); } catch {} };
const S = load(KEY, { cases: [] });
const C = Object.assign({ stt: 'whisper', groqKey: '', model: MODELS[0][0], glossary: DEFAULT_GLOSSARY, keepDays: 30, gClientId: '', gCalendarId: 'primary', orDays: 2 }, load(CFG, {}));
// OAuth Client ID (Web application, origin https://theodore-ng.github.io) — not a secret; used when a device has none set
// 3.6.0: Claude was replaced by Groq — forget the old Claude key and model on this device
if ('key' in C || !MODELS.some(m => m[0] === C.model)) { delete C.key; C.model = MODELS[0][0]; saveCfg(); }
// 3.14.2: the Vascular Flow app (same origin) that shared the Groq key through localStorage 'groq_api_key' was deleted:
// no more sharing, and the old shared copy (possibly a revoked key) is removed from this device
try { localStorage.removeItem('groq_api_key'); } catch {}
const DEFAULT_GCID = '170903685009-9c8ajtomrp6j4ac3tdb4vuc4qe48sfmt.apps.googleusercontent.com';
if (!C.gClientId) C.gClientId = DEFAULT_GCID;
S.gone ||= [];
S.ward ||= { rooms: [], updated: 0 }; // ward rooms: [{id, no, rows, beds}]; S.gone = case ids deleted here but not yet on Supabase (offline)
// auto-delete old cases
const expired = () => {
  if (!(C.keepDays > 0)) return;
  const lim = Date.now() - C.keepDays * 864e5;
  S.cases.filter(c => c.updated < lim && (c.archived || !c.loc)).forEach(c => forget(c.id)); // patients still in a bed are never auto-deleted
};

/* ---------- Supabase sync (table ttba_cases: id, user_id, data jsonb, updated_at) ----------
   One row per case, data = the whole case. The most recently updated copy wins. A case that was synced before (_s)
   but is no longer on Supabase was deleted on another device → delete it here. Sample (demo) cases never sync. */
const WARD_ID = '__ward'; // special ttba_cases row holding the room list
// 3.14.6: special row holding the settings that follow the account (API key, Google IDs…), so every signed-in device gets them.
// Only the owner can read it (RLS). Speech recognition stays per device (iPhone vs computer).
const CFG_ID = '__cfg', CFG_SYNC = ['groqKey', 'model', 'glossary', 'gClientId', 'gCalendarId', 'orDays', 'keepDays'];
const cfgData = () => ({ ...Object.fromEntries(CFG_SYNC.map(k => [k, C[k]])), updated: C.cfgUpdated || 0 });
/** Settings changed by the user on this device: stamp them and send them to the account. */
const touchCfg = () => { C.cfgUpdated = Date.now(); saveCfg(); Sync.soon(); };
if (!C.cfgUpdated && C.groqKey) C.cfgUpdated = 1;
// 3.17.0: special row holding the OR statistics (per day only the number of cases per category — no names, no diagnoses),
// so every device shows the history at once instead of pulling it from Gmail again. Days merge: an AI-grouped day beats a keyword one.
const ORSTATS_ID = '__orstats'; // set before 3.14.6: oldest possible, so a copy already in the account wins
const Sync = {
  sb: typeof TN !== 'undefined' ? TN.sb : null, user: null, state: 'off', err: '', snap: {}, timer: 0, busy: null,
  body: c => { const { _s, ...rest } = c; return JSON.stringify(rest); },
  soon() { if (this.user) { clearTimeout(this.timer); this.timer = setTimeout(() => this.push(), 800); } },
  async init() {
    if (window.__TTBA_SB__) Object.assign(this, window.__TTBA_SB__); // tests only: fake Supabase client + user
    if (!this.sb) return;
    if (!this.user) { try { this.user = await TN.currentUser(); } catch { this.user = null; } }
    if (!this.user) { this.state = 'login'; return; }
    await this.pull();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.pull(true); });
  },
  async pull(rerender) {
    if (!this.user || this.busy) return this.busy;
    this.busy = (async () => {
      try {
        // 1) only ids + timestamps (updated_at is always written = data.updated); 2) full rows only for what changed elsewhere
        const { data: meta, error } = await this.sb.from('ttba_cases').select('id, updated_at');
        if (error) throw error;
        const ts = new Map(meta.map(r => [r.id, Date.parse(String(r.updated_at).replace(/(\.\d{3})\d+/, '$1'))])); // ms precision (older Safari rejects 6 decimals)
        const local = new Map(S.cases.map(c => [c.id, c]));
        const need = meta.map(r => r.id).filter(id => id === WARD_ID ? ts.get(id) > (S.ward.updated || 0)
          : id === CFG_ID ? ts.get(id) > (C.cfgUpdated || 0)
          : id === ORSTATS_ID ? ts.get(id) !== statSynced()
          : local.has(id) ? ts.get(id) > local.get(id).updated : !S.gone.includes(id));
        const full = new Map();
        for (let i = 0; i < need.length; i += 100) {
          const { data, error: e2 } = await this.sb.from('ttba_cases').select('id, data').in('id', need.slice(i, i + 100));
          if (e2) throw e2;
          data.forEach(r => full.set(r.id, r.data));
        }
        const wr = full.get(WARD_ID);
        if (wr && (wr.updated || 0) > (S.ward.updated || 0)) S.ward = wr;
        if (ts.has(WARD_ID) && ts.get(WARD_ID) === (S.ward.updated || 0)) this.snap[WARD_ID] = JSON.stringify(S.ward);
        const cr = full.get(CFG_ID);
        if (cr && (cr.updated || 0) > (C.cfgUpdated || 0)) {
          CFG_SYNC.forEach(k => { if (k in cr) C[k] = cr[k]; });
          C.cfgUpdated = cr.updated; saveCfg(); setTimeout(() => Cred.check(), 0);
        }
        if (ts.has(CFG_ID) && ts.get(CFG_ID) === (C.cfgUpdated || 0)) this.snap[CFG_ID] = JSON.stringify(cfgData());
        const sr = full.get(ORSTATS_ID);
        if (sr) statMerge(sr.days, false);
        if (sr) { statSynced(ts.get(ORSTATS_ID)); this.snap[ORSTATS_ID] = JSON.stringify(sr.days); } // differs from ours → pushed below
        const out = [];
        for (const c of S.cases) {
          const r = full.get(c.id);
          if (c.demo || (!ts.has(c.id) && !c._s)) out.push(c);   // sample case, or new case not pushed yet
          else if (ts.has(c.id)) out.push(r && r.updated > c.updated ? { ...r, _s: 1 } : c);
          // otherwise: synced before but gone from Supabase → deleted on another device
        }
        for (const [id, r] of full) if (id !== WARD_ID && id !== CFG_ID && id !== ORSTATS_ID && !local.has(id)) out.push({ ...r, _s: 1 });
        S.cases = out;
        for (const c of out) if (c._s && ts.get(c.id) === c.updated) this.snap[c.id] = this.body(c);
        this.state = 'on'; this.err = '';
        expired();
        try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {}
        await this.push();
      } catch (e) { this.state = 'err'; this.err = e.message || String(e); }
      this.busy = null;
      if (rerender) quietRoute();
    })();
    return this.busy;
  },
  async push() {
    if (!this.user) return;
    clearTimeout(this.timer);
    try {
      for (const id of [...S.gone]) {
        const { error } = await this.sb.from('ttba_cases').delete().eq('id', id);
        if (error) throw error;
        S.gone = S.gone.filter(x => x !== id);
      }
      const dirty = S.cases.filter(c => !c.demo && this.snap[c.id] !== this.body(c));
      if (dirty.length) {
        const rows = dirty.map(c => { const { _s, ...d } = c; return { id: c.id, user_id: this.user.id, data: d, updated_at: new Date(c.updated).toISOString() }; });
        const { error } = await this.sb.from('ttba_cases').upsert(rows);
        if (error) throw error;
        dirty.forEach(c => { c._s = 1; this.snap[c.id] = this.body(c); });
      }
      if (S.ward.updated && this.snap[WARD_ID] !== JSON.stringify(S.ward)) {
        const { error } = await this.sb.from('ttba_cases').upsert([{ id: WARD_ID, user_id: this.user.id, data: S.ward, updated_at: new Date(S.ward.updated).toISOString() }]);
        if (error) throw error;
        this.snap[WARD_ID] = JSON.stringify(S.ward);
      }
      if (C.cfgUpdated && this.snap[CFG_ID] !== JSON.stringify(cfgData())) {
        const { error } = await this.sb.from('ttba_cases').upsert([{ id: CFG_ID, user_id: this.user.id, data: cfgData(), updated_at: new Date(C.cfgUpdated).toISOString() }]);
        if (error) throw error;
        this.snap[CFG_ID] = JSON.stringify(cfgData());
      }
      if (Object.keys(orStats).length && this.snap[ORSTATS_ID] !== JSON.stringify(orStats)) {
        const now = Date.now();
        const { error } = await this.sb.from('ttba_cases').upsert([{ id: ORSTATS_ID, user_id: this.user.id, data: { days: orStats, updated: now }, updated_at: new Date(now).toISOString() }]);
        if (error) throw error;
        this.snap[ORSTATS_ID] = JSON.stringify(orStats); statSynced(now);
      }
      this.state = 'on'; this.err = '';
    } catch (e) { this.state = 'err'; this.err = e.message || String(e); }
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {}
    const b = document.getElementById('syncst'); if (b) b.outerHTML = syncLine();
  },
};
/** Delete a case on this device, and on Supabase if it was synced (remembered for later when offline). */
function forget(id) {
  const c = caseById(id); if (!c) return;
  S.cases = S.cases.filter(x => x !== c);
  delete Sync.snap[id];
  if (c._s) S.gone.push(id);
  save();
}
function syncLine() {
  const t = { off: 'Cases are stored on this device only', login: 'Cases are stored on this device only — <a href="../">sign in to Trieu&#39;s Note</a> to sync', on: '✓ Synced with Supabase (Trieu&#39;s Note account)', err: ICON.note + ' Sync failed: ' + esc(Sync.err) + ' — still saved on this device, will retry' }[Sync.state];
  return `<span id="syncst">${t}</span>`;
}

// ---------- helpers ----------
const $app = document.getElementById('app');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const fmtTime = t => new Date(t).toLocaleString('en-GB', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
const mmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
let toastT;
function toast(m) { const t = document.getElementById('toast'); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 2600); }
const caseById = id => S.cases.find(c => c.id === id);
const touch = c => { c.updated = Date.now(); save(); };
const STATUS = { draft: 'Recording', review: 'To review', done: 'Exported' };
function autosize(t) { t.style.height = 'auto'; t.style.height = Math.max(t.scrollHeight + 2, 48) + 'px'; }

// ---------- dictation: iPhone speech recognition (Web Speech API, live) or Groq Whisper (record → transcribe) ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const useWhisper = () => C.stt === 'whisper' && !!C.groqKey && !!window.MediaRecorder && !!navigator.mediaDevices?.getUserMedia;
const canDictate = () => useWhisper() || !!SR;
// Whisper is steered by a "previous text" prompt: medical vocabulary + the right-hand side of the personal glossary
const WHISPER_PROMPT = 'Bệnh nhân nam 68 tuổi, đau cách hồi chân phải, ABI 0,6, TBI, siêu âm Doppler, CTA, Rutherford, Fontaine, WIfI, CEAP, đái tháo đường, tăng huyết áp, creatinin, eGFR, heparin, aPTT, stent, PCI, CABG, động mạch đùi nông, động mạch khoeo, bắc cầu, bóc nội mạc, phình động mạch chủ bụng, suy tĩnh mạch, FAV.';
const whisperPrompt = () => (WHISPER_PROMPT + ' ' + glossaryText().split('\n').map(l => l.split('=').slice(1).join('=').trim()).filter(Boolean).join(', ')).slice(0, 900);
async function transcribe(blob) {
  if (window.__TTBA_STT_MOCK__) return window.__TTBA_STT_MOCK__(blob); // tests only
  const ext = /mp4|m4a|aac/.test(blob.type) ? 'm4a' : /ogg/.test(blob.type) ? 'ogg' : 'webm';
  const fd = new FormData();
  fd.append('file', blob, 'speech.' + ext); fd.append('model', 'whisper-large-v3'); fd.append('language', 'vi');
  fd.append('temperature', '0'); fd.append('response_format', 'json'); fd.append('prompt', whisperPrompt());
  const r = await fetch(GROQ_URL + '/audio/transcriptions', { method: 'POST', headers: { Authorization: 'Bearer ' + C.groqKey }, body: fd });
  if (!r.ok) { let m = ''; try { m = (await r.json()).error?.message || ''; } catch {} throw Object.assign(new Error(m || 'HTTP ' + r.status), { status: r.status }); }
  return ((await r.json()).text || '').trim();
}
/* Dict.start(onUpdate) → true if recording started; onUpdate(final, interim, failed).
   Dict.stop() → Promise of the final text (Whisper: after transcription); Dict.stop(true) cancels silently.
   Callers set field = base + final (the text is never appended twice). */
const Dict = {
  rec: null, active: false, pending: false, finalText: '', onUpdate: null, lock: null, started: 0, mr: null, chunks: [], stream: null,
  async start(onUpdate) {
    if (!canDictate()) return false;
    await this.stop(true);
    this.active = true; this.finalText = ''; this.onUpdate = onUpdate; this.started = Date.now();
    // keep the screen on, without waiting: awaiting here can stall and lose the tap needed for the microphone
    try { navigator.wakeLock?.request('screen').then(l => { if (this.active) this.lock = l; else l.release(); }).catch(() => {}); } catch {}
    if (useWhisper()) {
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported?.(t));
        this.mr = new MediaRecorder(this.stream, mime ? { mimeType: mime } : undefined); this.chunks = [];
        this.mr.ondataavailable = e => e.data.size && this.chunks.push(e.data);
        this.mr.start(1000);
        onUpdate?.('', '● recording — tap Stop to transcribe');
      } catch (err) { this.active = false; this._release(); toast('Could not start the microphone: ' + (err.name === 'NotAllowedError' ? 'access not allowed (Settings › Safari › Microphone)' : err.message)); return false; }
      return true;
    }
    this._run();
    return true;
  },
  _run() {
    const r = new SR();
    r.lang = 'vi-VN'; r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
    r.onresult = e => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) this.finalText += (this.finalText && !/\s$/.test(this.finalText) ? ' ' : '') + t.trim();
        else interim += t;
      }
      this.onUpdate?.(this.finalText, interim);
    };
    r.onerror = e => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      this.active = false;
      const msg = { 'not-allowed': 'Microphone / speech recognition not allowed (Settings › Safari › Microphone).', 'service-not-allowed': 'Speech recognition is off on this iPhone (Settings › Siri / Dictation).', network: 'Network lost during speech recognition.', 'language-not-supported': 'This device does not support Vietnamese speech recognition.' }[e.error] || 'Speech recognition error: ' + e.error;
      toast(msg); this.onUpdate?.(this.finalText, '', true);
    };
    // iOS often stops after a silence: restart unless the user pressed stop
    r.onend = () => { if (this.active) { try { r.start(); } catch { this._run(); } } };
    this.rec = r;
    try { r.start(); } catch (err) { this.active = false; toast('Could not start the microphone: ' + err.message); }
  },
  _release() {
    try { this.stream?.getTracks().forEach(t => t.stop()); } catch {}
    this.stream = null;
    try { this.lock?.release(); } catch {}
    this.lock = null;
  },
  async stop(silent) {
    const wasActive = this.active; this.active = false;
    if (this.mr) {
      const mr = this.mr; this.mr = null;
      if (mr.state !== 'inactive') await new Promise(res => { mr.onstop = res; try { mr.stop(); } catch { res(); } });
      this._release();
      if (silent || !wasActive || !this.chunks.length) { this.chunks = []; return ''; }
      const blob = new Blob(this.chunks, { type: mr.mimeType || 'audio/mp4' }); this.chunks = [];
      this.pending = true; this.onUpdate?.('', '… transcribing');
      try { return await transcribe(blob); }
      catch (e) { toast('Transcription failed: ' + apiError(e)); return ''; }
      finally { this.pending = false; }
    }
    try { this.rec?.stop(); } catch {}
    this.rec = null; this._release();
    const t = this.finalText.trim(); this.finalText = '';
    return silent ? '' : t;
  },
};
const joinText = (base, add, sep = ' ') => [String(base || '').trim(), String(add || '').trim()].filter(Boolean).join(sep);

// ---------- AI (Groq) ----------
// Patient names never leave the device: known names and name-like phrases are replaced by placeholders before sending.
const NAME_NOW = '[TÊN]', NAME_NEW = '[TÊN MỚI]';
const SURNAMES = 'Nguyễn|Trần|Lê|Phạm|Hoàng|Huỳnh|Phan|Vũ|Võ|Đặng|Bùi|Đỗ|Hồ|Ngô|Dương|Lý|Đinh|Trương|Lâm|Mai|Đoàn|Cao|Lưu|Tôn|Thái|Tạ|Châu|Trịnh|Hà|Kiều|Quách|Lương|Đào|Tăng|Phùng|Mạc|Thân|Diệp|Hứa|Tô|Vương|Chu|Giang|Lục|Nghiêm|Lại|Kim|Bạch|Thạch|Triệu|Từ|Âu|Văn';
const UW = String.raw`\p{Lu}[\p{Ll}\p{M}]*`;
// "tên Nguyễn Văn A", "bệnh nhân Trần Thị B", "ông Lê Văn C"… (2–5 capitalised words after a cue word)
const NAME_CUE = new RegExp(String.raw`((?<!\p{L})(?:[Hh]ọ và tên|[Hh]ọ tên|[Tt]ên là|[Tt]ên|[Bb]ệnh nhân|BN|[Bb]n|[Ôô]ng|[Bb]à|[Aa]nh|[Cc]hị|[Cc]ô|[Cc]hú|[Bb]ác)\s+)(${UW}(?:\s+${UW}){1,4})`, 'gu');
// any common Vietnamese surname followed by 1–4 capitalised words
const NAME_SUR = new RegExp(String.raw`(?<!\p{L})(?:${SURNAMES})(?:\s+${UW}){1,4}(?!\p{L})`, 'gu');
const escRe = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Mask names in `text`. known = names already on file (→ NAME_NOW); other detected names → NAME_NEW. Returns {text, found[]}. */
function maskNames(text, known = []) {
  let t = String(text || '').normalize('NFC'); const found = [];
  for (const k of known.map(x => (x || '').trim().normalize('NFC')).filter(x => x.length > 2)) t = t.replace(new RegExp(escRe(k), 'giu'), NAME_NOW);
  const tag = name => { let i = found.indexOf(name); if (i < 0) i = found.push(name) - 1; return slot(i); };
  t = t.replace(NAME_CUE, (m, cue, name) => cue + tag(name));
  t = t.replace(NAME_SUR, m => tag(m));
  return { text: t, found };
}
// first new name = [TÊN MỚI], further names = [TÊN 2], [TÊN 3]…
const slot = i => (i ? `[TÊN ${i + 1}]` : NAME_NEW);
/** Put real names back into a string returned by the AI. */
const unmask = (x, now, found) => found.reduce((t, n, i) => t.split(slot(i)).join(n), String(x ?? '').split(NAME_NOW).join(now || ''));
/** Call the Groq model with a strict JSON schema. effort = reasoning effort (low | medium | high). */
async function llmJSON({ system, content, schema, effort = 'medium', max_tokens = 4000, name = 'result' }) {
  if (!C.groqKey) throw Object.assign(new Error('No Groq API key yet. Paste one in Settings.'), { code: 'nokey' });
  const body = {
    model: C.model, temperature: 0.2, max_completion_tokens: max_tokens, reasoning_effort: effort,
    messages: [{ role: 'system', content: system }, { role: 'user', content }],
    response_format: { type: 'json_schema', json_schema: { name, strict: true, schema } },
  };
  let res;
  if (window.__TTBA_MOCK__) res = await window.__TTBA_MOCK__(body); // tests only
  else {
    const r = await fetch(GROQ_URL + '/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + C.groqKey }, body: JSON.stringify(body) });
    if (!r.ok) { let m = ''; try { m = (await r.json()).error?.message || ''; } catch {} throw Object.assign(new Error(m || 'HTTP ' + r.status), { status: r.status }); }
    res = await r.json();
  }
  const ch = res.choices?.[0];
  if (ch?.finish_reason === 'length') throw new Error('The result was too long and got cut off. Organise fewer segments at a time.');
  const txt = ch?.message?.content;
  if (!txt) throw new Error('The AI returned no content. Try again.');
  const u = res.usage || {};
  return { out: JSON.parse(txt), usage: { in: u.prompt_tokens || 0, out: u.completion_tokens || 0, model: res.model || C.model } };
}
function glossaryText() {
  return C.glossary.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#') && l.includes('=')).join('\n');
}
function buildPrompt(c) {
  const known = [patientOf(c).ten], mask = x => maskNames(x, known).text.replace(/\[TÊN(?: MỚI| \d+)?\]/g, '[ẩn]');
  const segs = c.segs.filter(s => s.text.trim()).map((s, i) => `[Đoạn ${i + 1}${s.topic ? ' · chủ đề: ' + TOPIC_NAME[s.topic] : ''}]\n${mask(s.text.trim())}`).join('\n\n');
  const g = glossaryText();
  const cur = c.form ? mask(JSON.stringify(Object.fromEntries(FKEYS.map(k => [k, c.form[k] || ''])), null, 1)) : '';
  const b = patientOf(c), e = egfr(b);
  const info = [b.gioi && (b.gioi === 'nu' ? 'nữ' : 'nam'), b.tuoi && b.tuoi + ' tuổi', b.phong && 'phòng ' + b.phong, b.can_nang && b.can_nang + ' kg',
    b.dtd && 'đái tháo đường', b.bmv && 'bệnh mạch vành mạn đã can thiệp', b.creat && `creatinin ${b.creat} µmol/L`, b.khac?.length && 'bệnh nền khác: ' + b.khac.join(', '), e != null && `eGFR ${Math.round(e)} (${ckdG(e)})`].filter(Boolean).join(', ');
  return (info ? `Thông tin bác sĩ đã nhập (không gồm họ tên): ${info}\n\n` : '') + (g ? `Từ điển cá nhân của bác sĩ (cách đọc = cách viết):\n${g}\n\n` : '')
    + (cur ? `Bản hiện tại (bác sĩ đã duyệt/sửa, giữ nguyên và bổ sung):\n${cur}\n\n` : '')
    + `Các đoạn bác sĩ đọc:\n${segs}`;
}

const organize = c => llmJSON({ system: SYSTEM, content: buildPrompt(c), schema: SCHEMA, effort: 'low', max_tokens: 5000, name: 'case_summary' });
function apiError(e) {
  const st = e?.status;
  if (e?.code === 'nokey') return e.message;
  if (st === 401) return 'Groq API key is wrong or revoked (Settings).';
  if (st === 403) return 'This Groq key cannot use this model.';
  if (st === 404) return 'Model not found — pick another model in Settings.';
  if (st === 413) return 'Too much text for one request on the free tier (8,000 tokens per minute). Organise fewer segments at a time.';
  if (st === 429) return 'Free-tier limit reached (per minute or per day). Wait a minute and try again.';
  if (st === 400 && /json|schema/i.test(e.message)) return 'The AI could not produce a valid result. Try again.';
  if (st >= 500) return 'Groq is having problems. Try again later.';
  if (e instanceof SyntaxError) return 'The result was not in the expected format. Try again.';
  if (!navigator.onLine) return 'No network connection.';
  return e?.message || String(e);
}

// ---------- check for identifying information before sending ----------
function idRisks(c) {
  const txt = c.segs.map(s => s.text).join('\n'), hits = [];
  if (/(họ tên|họ và tên|tên là|tên bệnh nhân|bệnh nhân tên)/i.test(txt)) hits.push('mentions the patient\'s name');
  const ten = patientOf(c).ten.trim().toLowerCase();
  if (ten.length > 3 && txt.toLowerCase().includes(ten)) hits.push('contains the patient\'s full name');
  if (/(?<!\d)(0\d{9}|\d{12})(?!\d)/.test(txt.replace(/[\s.]/g, ''))) hits.push('contains a number that looks like a phone / ID number');
  if (/(số hồ sơ|mã bệnh án|mã y tế|số vào viện|số căn cước|cccd)/i.test(txt)) hits.push('mentions a record / ID number');
  return hits;
}

// ---------- routing ----------
// re-render after a sync, unless recording or typing
function quietRoute() { if (!Dict.active && !Dict.pending && !document.querySelector('#cmdprev .cmdprev') && !document.activeElement?.matches('textarea, input, select') && !document.querySelector('.busy')) route(); }
function route() {
  if (Dict.active) Dict.stop(true);
  document.querySelector('.dock')?.remove();
  const h = location.hash.slice(1);
  if (h === 'settings') return renderSettings();
  if (h === 'records') return renderRecords();
  if (h === 'or') return renderOR();
  if (h === 'tools') return renderTools();
  if (h === 'layout') return renderLayout();
  if (h === 'ward') return renderWard();
  const g = h.match(/^bed\/([^/]+)\/(\d+)$/);
  if (g && roomById(g[1])) return renderBed(g[1], +g[2]);
  const m = h.match(/^case\/([^/]+)(?:\/(record|review|heparin|export))?$/);
  if (m && caseById(m[1])) return renderCase(caseById(m[1]), m[2] || (caseById(m[1]).form ? 'review' : 'record'));
  // 3.22.0: OR is the home tab (Ward / Records are in development); the hash is set so the OR-only checks (location.hash === '#or') hold
  history.replaceState(null, '', '#or');
  renderOR();
}
window.addEventListener('hashchange', route);
const go = h => { if (location.hash === '#' + h) route(); else location.hash = h; };
// main app tabs (top-level pages only; bed / case / layout pages have a back button)
// 3.22.0: OR and Utilities are the tabs in use, so they come first; Ward and Records are dimmed as in development (DEV_TABS),
// a tap only shows a note. Their pages and data are kept (#ward still opens the ward).
const APP_TABS = [['or', 'OR'], ['tools', 'Utilities'], ['ward', 'Ward'], ['records', 'Records'], ['settings', 'Settings']];
const DEV_TABS = new Set(['ward', 'records']);
// simple line icons (24×24, stroke = currentColor)
const TAB_ICON = {
  ward: '<path d="M3 18V8m0 6h18v4M7 11h5a2 2 0 0 1 2 2v1M21 18v-5a2 2 0 0 0-2-2h-3"/><circle cx="6.5" cy="11" r="1.5"/>',
  or: '<path d="M4 20 15 9m-2-2 4-4 4 4-4 4zM4 20h5"/>',
  records: '<path d="M4 6a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M8 13h8"/>',
  tools: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h2m4 0h2M8 16h2m4 0h2"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M4.9 4.9 7 7m10 10 2.1 2.1M2 12h3m14 0h3M4.9 19.1 7 17m10-10 2.1-2.1"/>',
};
const appTabs = cur => `<nav class="apptabs" role="tablist">${APP_TABS.map(([h, l]) => `<button type="button" role="tab" data-h="${h}" aria-selected="${h === cur}"${DEV_TABS.has(h) && h !== cur ? ' aria-disabled="true" class="dev" title="In development"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${TAB_ICON[h]}</svg><span>${l}</span></button>`).join('')}</nav>`;
const wireTabs = () => $app.querySelectorAll('.apptabs [data-h]').forEach(b => (b.onclick = () => (b.classList.contains('dev') ? toast(`${b.textContent.trim()} is in development`) : go(b.dataset.h))));
// 3.15.0: SVG icons instead of emoji (consistent stroke with the bottom tab bar; decorative, the button text / aria-label names it)
const ICON = {
  mic: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"/></svg>',
  note: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>',
  todo: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="m8 12 3 3 5-6"/></svg>',
  cal: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M12 13v5M9.5 15.5h5"/></svg>',
  stop: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor"/></svg>',
};
// shared mic button: tap to speak, tap again to stop; text is appended to $t
function wireMic($mic, $t, off = ICON.mic + ' Speak', on = ICON.stop + ' Stop') {
  if (!$mic) return;
  $mic.onclick = async () => {
    if (Dict.pending) return;
    if (Dict.active) { $mic.classList.remove('on'); $mic.innerHTML = off; await micText($t); $t.dispatchEvent(new Event('input')); return; }
    const base = $t.dataset.base = $t.value.trim();
    const ok = await Dict.start((fin, interim, failed) => { $t.value = joinText(base, joinText(fin, interim)); $t.dispatchEvent(new Event('input')); if (failed) { $mic.classList.remove('on'); $mic.innerHTML = off; } });
    if (ok) { $mic.classList.add('on'); $mic.innerHTML = on; }
  };
}
// stop dictation (if running) and return the field's text; the field becomes base + final transcript
const micText = async $t => {
  if (Dict.active) {
    document.querySelectorAll('.on').forEach(x => { x.classList.remove('on'); if (/Stop/.test(x.textContent)) x.innerHTML = ICON.mic + ' Speak'; });
    const add = await Dict.stop(); $t.value = joinText($t.dataset.base ?? '', add);
  }
  return $t.value.trim();
};
function busyBox(msg) { const b = document.createElement('div'); b.className = 'busy'; b.innerHTML = `<div><div class="spin"></div><p>${msg}</p></div>`; document.body.append(b); return b; }


// ---------- comorbidities in English (tags are English; old Vietnamese values are converted) ----------
const TERMS_EN = [
  [/tăng huyết áp|cao huyết áp|\btha\b/, 'Hypertension'], [/suy tim/, 'Heart failure'], [/rung nhĩ/, 'Atrial fibrillation'],
  [/rối loạn (lipid|mỡ) máu|mỡ máu cao|tăng (cholesterol|lipid)/, 'Dyslipidemia'], [/nhồi máu cơ tim/, 'Prior myocardial infarction'],
  [/bệnh mạch vành|thiếu máu cơ tim|động mạch vành/, 'Coronary artery disease'], [/nhồi máu não|tai biến|đột quỵ/, 'Prior stroke'],
  [/bệnh phổi tắc nghẽn|copd/, 'COPD'], [/(^|\s)hen(\s|$)/, 'Asthma'], [/chạy thận|lọc máu|thận nhân tạo/, 'On hemodialysis'],
  [/suy thận|bệnh thận mạn/, 'Chronic kidney disease'], [/xơ gan/, 'Liver cirrhosis'], [/viêm gan b/, 'Chronic hepatitis B'], [/viêm gan c/, 'Chronic hepatitis C'],
  [/gút|gout/, 'Gout'], [/hút thuốc|thuốc lá/, 'Smoker'], [/béo phì/, 'Obesity'], [/^thiếu máu$|thiếu máu (mạn|thiếu sắt|nhẹ|nặng)/, 'Anemia'],
  [/ung thư|ác tính/, 'Malignancy'], [/suy giáp/, 'Hypothyroidism'], [/cường giáp|basedow/, 'Hyperthyroidism'],
  [/huyết khối tĩnh mạch sâu|\bdvt\b/, 'Deep vein thrombosis'], [/thuyên tắc phổi/, 'Pulmonary embolism'], [/loét dạ dày|loét tá tràng/, 'Peptic ulcer disease'],
  [/parkinson/, "Parkinson's disease"], [/sa sút trí tuệ|alzheimer/, 'Dementia'], [/động kinh/, 'Epilepsy'], [/lao phổi|\blao\b/, 'Tuberculosis'],
  [/bệnh van tim|hở van|hẹp van/, 'Valvular heart disease'], [/phình động mạch chủ/, 'Aortic aneurysm'], [/tiền đái tháo đường/, 'Prediabetes'],
];
const VI_CHARS = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
const TERMS_KEY = 'trieusnote_ttba_terms';
let termCache = {}; try { termCache = JSON.parse(localStorage.getItem(TERMS_KEY)) || {}; } catch {}
/** One comorbidity → English: dictionary first, then terms the AI translated earlier; unknown text is returned as is. */
function enTerm(x) {
  const t = String(x || '').trim(), l = t.normalize('NFC').toLowerCase();
  if (!t) return t;
  for (const [re, en] of TERMS_EN) if (re.test(l)) return en;
  return termCache[l] || t;
}
const enTerms = list => [...new Set((list || []).map(enTerm).filter(Boolean))];
/** Convert stored comorbidities to English; ask the AI once for terms the dictionary does not know. */
async function englishTags() {
  let changed = false;
  for (const c of S.cases) { const k = c.bn?.khac; if (k?.length) { const e = enTerms(k); if (e.join('|') !== k.join('|')) { c.bn.khac = e; changed = true; } } }
  if (changed) save();
  const todo = [...new Set(S.cases.flatMap(c => c.bn?.khac || []).filter(x => VI_CHARS.test(x)))];
  if (!todo.length || !C.groqKey) return changed;
  try {
    const { out } = await llmJSON({ name: 'terms', effort: 'low', max_tokens: 1500,
      system: 'Translate each Vietnamese comorbidity / medical history term into the standard concise English medical term used in a clinical problem list (e.g. "tăng huyết áp" → "Hypertension", "rối loạn lipid máu" → "Dyslipidemia"). Keep abbreviations that are standard in English. Return one item per input, same order.',
      content: JSON.stringify(todo),
      schema: { type: 'object', properties: { items: { type: 'array', items: { type: 'object', properties: { vi: { type: 'string' }, en: { type: 'string' } }, required: ['vi', 'en'], additionalProperties: false } } }, required: ['items'], additionalProperties: false } });
    out.items.forEach((x, i) => { const vi = todo[i]; if (vi && x.en?.trim()) termCache[vi.normalize('NFC').toLowerCase()] = x.en.trim(); });
    try { localStorage.setItem(TERMS_KEY, JSON.stringify(termCache)); } catch {}
    for (const c of S.cases) { const k = c.bn?.khac; if (k?.length) { const e = enTerms(k); if (e.join('|') !== k.join('|')) { c.bn.khac = e; changed = true; } } }
    if (changed) { save(); quietRoute(); }
  } catch {}
  return changed;
}

// ---------- patient details (c.bn) — the name stays on the device / Supabase and is never sent to the AI ----------
const PATIENT_DEF = { ten: '', tuoi: '', gioi: '', phong: '', can_nang: '', dtd: false, bmv: false, creat: '' };
const patientOf = c => Object.assign({}, PATIENT_DEF, c.bn || {});
const numv = x => { const n = parseFloat(String(x ?? '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
/** eGFR by CKD-EPI 2021 (race-free); creatinine in µmol/L. Needs age + sex. */
function egfr(b) {
  const cr = numv(b.creat), age = numv(b.tuoi);
  if (cr == null || cr <= 0 || age == null || !b.gioi) return null;
  const f = b.gioi === 'nu', k = f ? 0.7 : 0.9, a = f ? -0.241 : -0.302, s = cr / 88.4 / k;
  return 142 * Math.min(s, 1) ** a * Math.max(s, 1) ** -1.2 * 0.9938 ** age * (f ? 1.012 : 1);
}
const ckdG = e => (e >= 90 ? 'G1' : e >= 60 ? 'G2' : e >= 45 ? 'G3a' : e >= 30 ? 'G3b' : e >= 15 ? 'G4' : 'G5');
const caseName = c => patientOf(c).ten.trim() || c.label || 'Unnamed case';
function caseSub(c) { const b = patientOf(c); return [b.tuoi && `${b.tuoi} y`, c.loc ? `Room ${roomById(c.loc.room)?.no || b.phong} · Bed ${c.loc.bed}` : b.phong && `Room ${b.phong}`, c.archived && `archived ${dmy(c.archived)}`].filter(Boolean).join(' · '); }
/** Tags shown on cards: PAD stage + comorbidities that affect treatment. */
function caseTags(c) {
  const b = patientOf(c), t = [];
  if (c.discharge) t.push(['dc', 'Discharged ' + dmy(c.discharge.at)]);
  if (c.pad?.sym && typeof PAD !== 'undefined') t.push(['pad', padCalc({ ...PAD_DEF, ...c.pad }).short]);
  if (b.dtd) t.push(['dtd', 'Diabetes']);
  if (b.bmv) t.push(['bmv', 'CAD s/p PCI/CABG']);
  for (const k of b.khac || []) t.push(['oth', k]);
  const e = egfr(b);
  if (e != null && e < 60) t.push(['ckd', `CKD ${ckdG(e)} · eGFR ${Math.round(e)}`]);
  return t;
}
const tagsHtml = c => { const t = caseTags(c); return t.length ? `<span class="tags">${t.map(([k, l]) => `<em class="tag ${k}">${esc(l)}</em>`).join('')}</span>` : ''; };
function patientForm(c) {
  const b = patientOf(c), e = egfr(b);
  const tx = (k, l, ph, type = 'text', extra = '') => `<label class="lbl">${l}<input name="${k}" type="${type}" value="${esc(b[k])}" placeholder="${ph}" ${extra}></label>`;
  return `<details class="pt"${b.ten ? '' : ' open'}>
    <summary><span class="pt-sum"><b>${esc(caseName(c))}</b><small>${esc(caseSub(c)) || 'Tap to enter name, age, room'}</small></span>${tagsHtml(c)}</summary>
    <form class="pt-form" autocomplete="off" onsubmit="return false">
      ${tx('ten', 'Full name', 'Kept on device, never sent to the AI', 'text', 'class="wide-in"')}
      <div class="frow">${tx('tuoi', 'Age', '68', 'number', 'inputmode="numeric" min="0" max="120"')}
        <label class="lbl">Sex<select name="gioi"><option value=""${!b.gioi ? ' selected' : ''}>—</option><option value="nam"${b.gioi === 'nam' ? ' selected' : ''}>Male</option><option value="nu"${b.gioi === 'nu' ? ' selected' : ''}>Female</option></select></label>
        ${tx('phong', 'Room', '12')}${tx('can_nang', 'Weight (kg)', '60', 'number', 'inputmode="decimal" min="0" step="0.1"')}</div>
      <div class="pt-chk"><label><input type="checkbox" name="dtd"${b.dtd ? ' checked' : ''}> Diabetes mellitus</label>
        <label><input type="checkbox" name="bmv"${b.bmv ? ' checked' : ''}> Chronic coronary artery disease, revascularised (PCI / CABG)</label></div>
      <label class="lbl">Other comorbidities<input name="khac" value="${esc((b.khac || []).join(', '))}" placeholder="e.g. Hypertension, Heart failure"></label>
      <div class="frow">${tx('creat', 'Creatinine (µmol/L)', '90', 'number', 'inputmode="decimal" min="0" step="1"')}
        <p class="pt-egfr">${e != null ? `eGFR <b>${Math.round(e)}</b> mL/min/1.73 m² · <b>${ckdG(e)}</b>` : 'eGFR: enter creatinine, age, sex'}</p></div>
      <p class="small muted" style="margin:0">eGFR by CKD-EPI 2021; the "CKD" tag shows when eGFR &lt; 60 (G3a–G5). Comorbidities and creatinine are filled in automatically when the AI organises the case (if dictated); you can edit them.</p>
    </form>
  </details>`;
}
function wirePatientForm(c, root) {
  const fm = root.querySelector('.pt-form');
  const upd = () => {
    const fd = new FormData(fm), b = patientOf(c);
    for (const k of ['ten', 'tuoi', 'gioi', 'phong', 'can_nang', 'creat']) b[k] = String(fd.get(k) ?? '').trim();
    b.dtd = fd.has('dtd'); b.bmv = fd.has('bmv');
    b.khac = enTerms(String(fd.get('khac') || '').split(/[,;]/).map(x => x.trim()).filter(Boolean));
    c.bn = b;
    const e = egfr(b);
    root.querySelector('.pt-egfr').innerHTML = e != null ? `eGFR <b>${Math.round(e)}</b> mL/min/1.73 m² · <b>${ckdG(e)}</b>` : 'eGFR: enter creatinine, age, sex';
    root.querySelector('summary').innerHTML = `<span class="pt-sum"><b>${esc(caseName(c))}</b><small>${esc(caseSub(c)) || 'Tap to enter name, age, room'}</small></span>${tagsHtml(c)}`;
  };
  fm.addEventListener('input', upd);
  fm.addEventListener('change', () => { upd(); touch(c); });
}

// ---------- Heparin (logic in heparin.js, ported from scripts/heparin/*.ts — Dager 2018, ASHP) ----------
const HEP_VI = { vte: 'VTE (huyết khối TM sâu / thuyên tắc phổi)', stemi_rtpa: 'NMCT ST chênh lên + rt-PA liều đầy đủ', stemi_combo_rtpa: 'NMCT ST chênh lên + rt-PA phối hợp', nstemi_ua: 'NMCT không ST chênh lên / đau thắt ngực không ổn định', pci_with_gp: 'PCI có thuốc ức chế GP IIb/IIIa', pci_without_gp: 'PCI không có GP IIb/IIIa' };
const HEP_DEF = { proto: 'vte', iu: '25000', ml: '50', rate: '', aptt: '' };
const vn = (x, d = 1) => Number(x).toLocaleString('vi-VN', { maximumFractionDigits: d }); // lines inserted into the (Vietnamese) summary
const en = (x, d = 1) => Number(x).toLocaleString('en-US', { maximumFractionDigits: d }); // UI
function hepCalc(c) {
  const h = Object.assign({}, HEP_DEF, c.hep || {}), p = HEP.getProtocol(h.proto), w = numv(patientOf(c).can_nang);
  const iu = numv(h.iu), ml = numv(h.ml), conc = iu > 0 && ml > 0 ? iu / ml : null;
  const r = { h, p, w, conc, init: null, adj: null };
  if (!(w > 0) || !p.calculable || !conc) return r;
  r.init = HEP.calcInitialDose(w, p, conc);
  const rate = numv(h.rate) ?? r.init.infusion.mLPerHr, aptt = numv(h.aptt);
  if (aptt > 0 && rate >= 0) { r.rateMl = rate; r.adj = HEP.calcAPTTAdjustment(aptt, w, rate * conc, p.apttBands, conc); }
  return r;
}
function hepLines(r) {
  const { h, p, w, init: d, adj: a } = r, name = HEP_VI[p.id];
  const init = d && `- Heparin không phân đoạn TTM (phác đồ ${name}, ${vn(w)} kg; pha ${vn(numv(h.iu), 0)} UI/${vn(numv(h.ml))} mL): bolus ${vn(d.bolus.iu, 0)} UI (${vn(d.bolus.mL)} mL) TM, truyền ${vn(d.infusion.iuPerHr, 0)} UI/giờ (${vn(d.infusion.mLPerHr)} mL/giờ); aPTT đích ${p.targetAPTT.low}–${p.targetAPTT.high} giây, kiểm tra aPTT sau 6 giờ.`;
  let adj = null;
  if (a) {
    const parts = a.noChange ? [`trong đích, giữ nguyên ${vn(r.rateMl)} mL/giờ`]
      : [a.bolusSurcharge && `bolus thêm ${vn(a.bolusSurcharge.iu, 0)} UI (${vn(a.bolusSurcharge.mL)} mL)`, a.holdOneHour && 'ngưng truyền 1 giờ',
        `${a.newRateIuPerHr > r.rateMl * r.conc ? 'tăng tốc độ lên' : 'giảm tốc độ còn'} ${vn(a.newRateIuPerHr, 0)} UI/giờ (${vn(a.newRateMlPerHr)} mL/giờ)`].filter(Boolean);
    adj = `- Chỉnh heparin theo aPTT ${vn(a.aptt)} giây (đang ${vn(r.rateMl)} mL/giờ): ${parts.join(', ')}; kiểm tra aPTT sau 6 giờ.`;
  }
  return { init, adj };
}
// c = a case, or (Utilities tab) a scratch object saved by keep(); solo = no case, so no Insert/Copy buttons
function paneHeparin(c, $p, keep = touch, solo = false) {
  if (typeof HEP === 'undefined') { $p.innerHTML = '<div class="notice">Could not load the heparin calculator.</div>'; return; }
  const hset = o => { c.hep = { ...Object.assign({}, HEP_DEF, c.hep || {}), ...o }; };
  const band = b => (b.noChange ? 'No change' : [b.bolusPerKg > 0 && `bolus ${b.bolusPerKg} IU/kg${b.bolusMaxIu ? ` (max ${en(b.bolusMaxIu, 0)})` : ''}`, b.holdOneHour && 'hold 1 hr', `${b.ratePerKg > 0 ? 'increase' : 'decrease'} ${Math.abs(b.ratePerKg)} IU/kg/hr`].filter(Boolean).join(', '));
  const ins = k => solo ? ''
    : `<div class="row"><button type="button" class="grow" data-ins="${k}">Insert into Treatment</button><button type="button" class="ghost" data-cp="${k}">Copy</button></div>`;
  let L = {};
  // static part (inputs are kept while typing so the iPhone keyboard stays open)
  const build = () => {
    const r = hepCalc(c), { h, p } = r, adv = h.proto !== 'vte';
    $p.innerHTML = `
      <div class="notice"><b>${esc(p.name)} protocol</b>${p.calculable ? ` — bolus ${p.bolusPerKg} IU/kg${p.bolusMaxIu ? ` (max ${en(p.bolusMaxIu, 0)} IU)` : ''}, infusion ${p.infusionPerKgHr} IU/kg/hr${p.infusionMaxIuPerHr ? ` (max ${en(p.infusionMaxIuPerHr, 0)} IU/hr)` : ''}, target aPTT ${p.targetAPTT.low}–${p.targetAPTT.high} sec` : ' — monitored by ACT, no aPTT adjustment'}. Per Dager 2018 (ASHP). Verify doses before administration; institutional protocol takes precedence.${adv ? ' <button type="button" class="linkbtn" id="tovte">Back to VTE protocol</button>' : ''}</div>
      <form class="card hp hp-in" autocomplete="off" onsubmit="return false">
        <div class="frow">
          <label class="lbl">Weight (kg)<input name="w" type="number" inputmode="decimal" min="0" step="0.1" value="${esc(patientOf(c).can_nang)}" placeholder="60"></label>
          ${p.calculable ? `<label class="lbl">Heparin (IU)<input name="iu" type="number" inputmode="numeric" min="0" value="${esc(h.iu)}"></label>
          <label class="lbl">Diluted in (mL)<input name="ml" type="number" inputmode="decimal" min="0" value="${esc(h.ml)}"></label>` : ''}
        </div>
        <div id="hpconc" class="small muted"></div>
      </form>
      ${!p.calculable ? `<div class="card hp"><h3>Bolus dose</h3><div id="hpact"></div><p class="small">ACT target: ${esc(p.actTargetLabel)}</p><p class="small muted">${esc(p.notes)}</p></div>` : `
      <div class="card hp"><h3>Initial dose</h3><div id="hpinit"></div>${ins('init')}</div>
      <div class="card hp"><h3>aPTT adjustment</h3>
        <form class="frow" autocomplete="off" onsubmit="return false">
          <label class="lbl">Current rate (mL/hr)<input name="rate" type="number" inputmode="decimal" min="0" step="0.1" value="${esc(h.rate)}"></label>
          <label class="lbl">aPTT (sec)<input name="aptt" type="number" inputmode="decimal" min="0" step="1" value="${esc(h.aptt)}" placeholder="75"></label>
        </form>
        <div id="hpadj"></div>${ins('adj')}
        <table class="hp-tab"><tr><th>aPTT (sec)</th><th>Action</th></tr>${p.apttBands.map(b => `<tr class="${b.noChange ? 'ok' : b.holdOneHour || b.from === 0 ? 'hi' : ''}"><td>${HEP.formatBandRange(b)}</td><td>${band(b)}</td></tr>`).join('')}</table>
      </div>`}
      <details class="card hp-adv"${adv ? ' open' : ''}><summary>Advanced: other protocols (cardiac, PCI)</summary>
        <label class="lbl">Protocol<select id="proto">${HEP.PROTOCOLS.map(x => `<option value="${x.id}"${x.id === p.id ? ' selected' : ''}>${esc(x.name)}${x.calculable ? '' : ' · ACT'}</option>`).join('')}</select></label>
        <p class="small muted">${esc(p.notes)} <i>(${esc(p.citation)})</i></p>
        <details><summary class="small">References (${HEP.REFERENCES.length})</summary><ol class="small">${HEP.REFERENCES.map(x => `<li>${esc(x.title)}. <span class="muted">${esc(x.source)}, ${x.year}.</span> <a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">link</a></li>`).join('')}</ol></details>
      </details>`;
    $p.querySelectorAll('input[name]').forEach(el => {
      el.addEventListener('input', () => { if (el.name === 'w') c.bn = { ...patientOf(c), can_nang: el.value.trim() }; else hset({ [el.name]: el.value.trim() }); upd(); });
      el.addEventListener('change', () => keep(c));
    });
    const setProto = id => { hset({ proto: id, rate: '', aptt: '' }); keep(c); build(); };
    $p.querySelector('#proto').onchange = e => setProto(e.target.value);
    $p.querySelector('#tovte')?.addEventListener('click', () => setProto('vte'));
    $p.querySelectorAll('[data-ins]').forEach(b => (b.onclick = () => {
      const line = L[b.dataset.ins]; if (!line) return;
      if (!c.form) c.form = Object.fromEntries(FKEYS.map(k => [k, '']));
      c.form.dieu_tri = (c.form.dieu_tri.trim() ? c.form.dieu_tri.trim() + '\n' : '') + line;
      touch(c); toast('Inserted into Treatment (Review tab)');
    }));
    $p.querySelectorAll('[data-cp]').forEach(b => (b.onclick = async () => {
      const line = L[b.dataset.cp]; if (!line) return;
      try { await navigator.clipboard.writeText(line.replace(/^- /, '')); toast('Copied'); } catch { toast('Could not copy'); }
    }));
    upd();
  };
  // results part (re-rendered on every keystroke)
  const upd = () => {
    const r = hepCalc(c), { p, w } = r, q = s => $p.querySelector(s);
    L = hepLines(r);
    q('#hpconc').innerHTML = (p.calculable ? (r.conc ? `Concentration ${en(r.conc)} IU/mL` : 'Enter heparin amount and diluent volume') : '') + (w > 200 ? '<p class="flag">Weight &gt; 200 kg — please double-check.</p>' : '');
    if (!p.calculable) {
      q('#hpact').innerHTML = `<p class="hp-big">${w > 0 ? (p.id === 'pci_with_gp' ? `${en(50 * w, 0)}–${en(70 * w, 0)} IU` : `${en(70 * w, 0)}–${en(100 * w, 0)} IU`) : esc(p.bolusRangeLabel)}</p>`;
      return;
    }
    q('#hpinit').innerHTML = r.init ? `<div class="hp-res"><div><small>IV bolus</small><b>${en(r.init.bolus.iu, 0)} IU</b><span>${en(r.init.bolus.mL)} mL${r.init.bolusCapped ? ' · capped at max' : ''}</span></div>
      <div><small>Continuous infusion</small><b>${en(r.init.infusion.mLPerHr)} mL/hr</b><span>${en(r.init.infusion.iuPerHr, 0)} IU/hr${r.init.infusionCapped ? ' · capped at max' : ''}</span></div></div>`
      : `<p class="small muted" style="margin:0">Enter the weight${solo ? '' : ' (here or in the patient info)'}.</p>`;
    q('[name="rate"]').placeholder = r.init ? String(r.init.infusion.mLPerHr) : '';
    const a = r.adj;
    q('#hpadj').innerHTML = a ? `${a.holdOneHour ? '<p class="hp-stop">Hold the infusion for 1 hour, then restart at the new rate.</p>' : ''}
      <div class="hp-res">${a.noChange ? `<div class="ok"><small>aPTT in target range</small><b>No change</b><span>${en(r.rateMl)} mL/hr</span></div>` : `
        ${a.bolusSurcharge ? `<div><small>Additional bolus</small><b>${en(a.bolusSurcharge.iu, 0)} IU</b><span>${en(a.bolusSurcharge.mL)} mL</span></div>` : ''}
        <div><small>New rate</small><b>${en(a.newRateMlPerHr)} mL/hr</b><span>${en(a.newRateIuPerHr, 0)} IU/hr${a.newRateIuPerHr === 0 ? ' · minimum 0' : ''}</span></div>`}</div>`
      : '<p class="small muted" style="margin:0">Enter the latest aPTT; if "Current rate" is empty, the initial rate is used.</p>';
    $p.querySelectorAll('[data-ins="init"],[data-cp="init"]').forEach(b => (b.disabled = !L.init));
    $p.querySelectorAll('[data-ins="adj"],[data-cp="adj"]').forEach(b => (b.disabled = !L.adj));
  };
  build();
}

// ---------- OR schedule → iPhone Calendar via an .ics file (logic in orschedule.js; Google Calendar until 3.27.x) ----------
// Google Identity Services must be preloaded so a tap can open the sign-in popup at once (Safari blocks popups opened after an await).
const GIS_URL = 'https://accounts.google.com/gsi/client', XLSX_URL = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
const OR_SCOPE = 'https://www.googleapis.com/auth/gmail.modify'; // 3.28.0: Calendar access no longer needed
const loadScript = src => new Promise((ok, no) => { if (document.querySelector(`script[src="${src}"]`)?.dataset.ok) return ok(); const el = document.createElement('script'); el.src = src; if (/cdnjs\.cloudflare\.com/.test(src)) el.crossOrigin = 'anonymous'; el.onload = () => { el.dataset.ok = 1; ok(); }; el.onerror = () => no(new Error('Could not load ' + src)); document.head.append(el); });
// Google token kept in sessionStorage (expires after 1 hour) so the Google icon stays green on reload
const Gtok = { token: '', exp: 0, client: null, cid: '' };
// 3.16.1: kept in localStorage (not sessionStorage) so reopening the home-screen app or a new version within the hour does not ask again; Google access tokens last 1 hour
try { Object.assign(Gtok, JSON.parse(localStorage.getItem('rounds_gtok') || sessionStorage.getItem('rounds_gtok')) || {}); } catch {}
const gOk = () => !!Gtok.token && Date.now() < Gtok.exp;
function orPreload() { if (C.gClientId && !window.google?.accounts) loadScript(GIS_URL).catch(() => {}); }
/** Open Google sign-in (must be called from a tap). done(err) — err = error string or null. */
function googleSignIn(done) {
  if (!C.gClientId) { toast('Set up Google in Settings first'); return go('settings'); }
  if (!window.google?.accounts?.oauth2) { orPreload(); return done('Loading Google sign-in… tap again in a moment.'); }
  if (gOk()) return done(null);
  if (!Gtok.client || Gtok.cid !== C.gClientId) {
    Gtok.cid = C.gClientId;
    Gtok.client = google.accounts.oauth2.initTokenClient({ client_id: C.gClientId, scope: OR_SCOPE, callback: r => {
      if (r.error) return Gtok.cb(`Google sign-in failed: ${r.error_description || r.error}`);
      if (!google.accounts.oauth2.hasGrantedAllScopes(r, ...OR_SCOPE.split(' '))) return Gtok.cb('Gmail access is needed. Tap again and allow it.');
      Gtok.token = r.access_token; Gtok.exp = Date.now() + (r.expires_in - 60) * 1000;
      try { localStorage.setItem('rounds_gtok', JSON.stringify({ token: Gtok.token, exp: Gtok.exp })); } catch {}
      Cred.paint(); Gtok.cb(null);
    }, error_callback: e => Gtok.cb(`Google sign-in was closed or blocked (${e.type || 'error'}).`) });
  }
  Gtok.cb = done;
  Gtok.client.requestAccessToken({ prompt: '' });
}
const Or = { st: '' }; // '' | run | ok | err
function orButton() {
  if (Or.st === 'run') return;
  googleSignIn(err => (err ? orShow(`<p class="flag">${esc(err)}</p>`) : orRun()));
}
// result shown under the button in the OR tab (kept when the tab re-renders)
function orShow(html) {
  Or.html = html;
  const box = document.getElementById('orres');
  if (box) box.innerHTML = html; else { const t = document.createElement('div'); t.innerHTML = html; toast(t.textContent); }
}
function orBtnState() { const b = document.getElementById('orsync'); if (b) { b.disabled = Or.st === 'run'; b.innerHTML = Or.st === 'run' ? 'Reading Gmail…' : ICON.cal + ' Check new schedule emails'; } }
// 3.28.0 (user, 28/12/2026): events go to the iPhone Calendar through an .ics file. The file of the last run with new days is kept
// (no patient names in it), so it can be added again if the iOS sheet was closed: the Gmail label stops those days coming back.
const OR_ICS_KEY = 'trieusnote_ttba_orics';
function orIcsSaved() { try { return JSON.parse(localStorage.getItem(OR_ICS_KEY)) || null; } catch { return null; } }
function orIcsFile() { const v = orIcsSaved(); return v?.events?.length ? new File([ORS.ics(v.events)], 'or-schedule.ics', { type: 'text/calendar' }) : null; }
// shortcut: opening a blob .ics is not confirmed in the home-screen app on every iOS version; "Share .ics" is the fallback
function orIcsOpen() { const f = orIcsFile(); if (!f) return toast('No schedule to add yet'); location.href = URL.createObjectURL(f); }
async function orIcsShare() {
  const f = orIcsFile(); if (!f) return;
  try { await navigator.share({ files: [f], title: 'OR schedule' }); } catch (e) { if (e.name !== 'AbortError') toast('Sharing is not available: ' + e.message); }
}
function orIcsHtml() {
  const v = orIcsSaved(); if (!v?.events?.length) return '';
  const days = v.events.map(e => e.date.split('-').reverse().slice(0, 2).join('/')).join(', ');
  let share = false; try { share = !!navigator.canShare?.({ files: [new File(['x'], 'x.ics', { type: 'text/calendar' })] }); } catch {}
  return `<p class="small" style="margin:0">For iPhone Calendar: <b>${esc(days)}</b> (${v.events.length === 1 ? '1 day' : v.events.length + ' days'}, prepared ${esc(fmtTime(v.at))})</p>
    <div class="row"><button type="button" id="oricsopen">${ICON.cal} Add to iPhone Calendar</button>${share ? '<button type="button" class="ghost" id="oricsshare">Share .ics</button>' : ''}</div>`;
}
function orIcsPaint() {
  const box = document.getElementById('orics'); if (!box) return;
  box.innerHTML = orIcsHtml();
  document.getElementById('oricsopen')?.addEventListener('click', orIcsOpen);
  document.getElementById('oricsshare')?.addEventListener('click', orIcsShare);
}

/** Check the Groq key by listing models (free, no tokens used); fails with status 404 if the chosen model is gone. */
async function checkGroqKey() {
  if (!C.groqKey) throw Object.assign(new Error('No Groq API key yet. Paste one in Settings.'), { code: 'nokey' });
  const r = await fetch(GROQ_URL + '/models', { headers: { Authorization: 'Bearer ' + C.groqKey } });
  if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
  const ids = ((await r.json()).data || []).map(m => m.id);
  if (!ids.includes(C.model)) throw Object.assign(new Error('Model not found'), { status: 404 });
  return C.model;
}
// ---------- credential status (icons in the header) ----------
const Cred = {
  ai: 'missing', aiMsg: '',
  async check() {
    if (!C.groqKey) { this.ai = 'missing'; return this.paint(); }
    const fp = C.groqKey.slice(-8) + C.groqKey.length + C.model;
    try { if (sessionStorage.getItem('rounds_ck') === fp) { this.ai = 'ok'; return this.paint(); } } catch {}
    this.ai = 'checking'; this.paint();
    try {
      if (!window.__TTBA_MOCK__) await checkGroqKey();
      this.ai = 'ok'; try { sessionStorage.setItem('rounds_ck', fp); } catch {}
    } catch (e) { this.ai = 'bad'; this.aiMsg = apiError(e); }
    this.paint();
  },
  google() { return !C.gClientId ? 'missing' : gOk() ? 'ok' : 'idle'; },
  paint() {
    const el = document.getElementById('creds'); if (!el) return;
    // app-icon style: green border = working, red = not yet (grey dashed = checking)
    const GLYPH = { ai: '<span aria-hidden="true">AI</span>', google: '<span aria-hidden="true">G</span>' };
    const ic = (k, label, st, tip) => `<button type="button" class="appic ${k} ${st === 'ok' ? 'pass' : st === 'checking' ? 'chk' : 'fail'}" data-k="${k}" title="${esc(label + ': ' + tip)}" aria-label="${esc(label + ': ' + tip)}">${GLYPH[k]}</button>`;
    const g = this.google();
    el.innerHTML = ic('ai', 'AI (Groq)', this.ai, { ok: 'API key works', missing: 'No API key', checking: 'Checking key…', bad: this.aiMsg }[this.ai])
      + ic('google', 'Google', g, { ok: 'Signed in', missing: 'Not set up', idle: 'Not signed in — tap to sign in' }[g]);
    el.querySelector('[data-k="ai"]').onclick = () => go('settings');
    el.querySelector('[data-k="google"]').onclick = () => (gOk() ? toast('Google: signed in') : googleSignIn(err => { if (err) toast(err); else { toast('Google: signed in'); this.paint(); } }));
    const b = document.getElementById('credmsg'); if (b) b.outerHTML = this.banner();
  },
  banner() {
    const m = [];
    if (this.ai === 'missing') m.push('<b>AI:</b> add a free Groq API key in <a href="#settings">Settings</a> (step-by-step guide there, about 1 minute) to use voice commands, summaries and the smarter OR list.');
    if (this.ai === 'bad') m.push(`<b>AI:</b> ${esc(this.aiMsg)} (<a href="#settings">Settings</a>)`);
    const g = location.hash === '#or' ? this.google() : 'ok'; // Google is only needed for the OR tab: the red G icon is enough elsewhere
    if (g === 'missing') m.push('<b>Google:</b> set up the Client ID in <a href="#settings">Settings</a> for the OR schedule.');
    if (g === 'idle') m.push('<b>Google:</b> not signed in — tap the <b>G</b> icon next to the app name to read the schedule from Gmail.');
    return `<div id="credmsg">${m.length ? `<div class="notice small">${m.join('<br>')}</div>` : ''}</div>`;
  },
};
async function orRun() {
  Or.st = 'run'; orBtnState();
  orShow('<p class="small muted">Checking Gmail for schedule emails…</p>');
  try {
    await loadScript(XLSX_URL);
    const res = await ORS.run({ token: Gtok.token, days: C.orDays || 2, readXlsx, enrich: orAI() });
    C.orLast = Date.now(); saveCfg();
    const ready = res.filter(r => r.status === 'ready').map(r => ({ date: r.date, title: r.title, description: r.description })).sort((a, b) => (a.date < b.date ? -1 : 1));
    if (ready.length) { try { localStorage.setItem(OR_ICS_KEY, JSON.stringify({ at: Date.now(), events: ready })); } catch {} }
    res.forEach(r => r.date && r.ops && orStore(r.date, r.ops, r.ai, r.aiError, r.ops.headers));
    if (location.hash === '#or') renderOR();
    const d = x => (x ? x.split('-').reverse().join('/') : '—');
    const MSG = { ready: '✓ Ready for iPhone Calendar', nocases: 'No Pt tim cases', noxlsx: 'No .xlsx attachment', nodate: 'No date in the email or sheet', error: '✗ Error (will retry next time)' };
    Or.st = res.some(r => r.status === 'error') ? 'err' : 'ok';
    orShow(res.length ? `<ul class="orlist">${res.map(r => `<li class="${r.status}"><b>${d(r.date)}</b> · ${MSG[r.status] || r.status}${r.title ? `<br><small>${esc(r.title)}</small>` : ''}${r.ai ? ' <em class="tag">AI</em>' : r.aiError ? `<br><small>AI unavailable (${esc(r.aiError)}) — keyword rules used</small>` : ''}${r.error ? `<br><small>${esc(r.error)}</small>` : ''}</li>`).join('')}</ul>`
      : `<p class="small muted">No new schedule emails in the last ${C.orDays || 2} days.</p>`);
    orIcsPaint();
  } catch (e) {
    Or.st = 'err';
    if (e.status === 401) { Gtok.token = ''; try { localStorage.removeItem('rounds_gtok'); sessionStorage.removeItem('rounds_gtok'); } catch {} orShow('<p class="flag">Google sign-in expired. Tap the button again.</p>'); Cred.paint(); }
    else orShow(`<p class="flag">${esc(e.status === 403 ? 'Access denied by Google (check the OAuth setup / test user in Settings).' : e.message)}</p>`);
  } finally { if (Or.st === 'run') Or.st = ''; orBtnState(); }
}

// ---------- OR schedule AI step (Groq): subspecialty group + English procedure name ----------
// Only diagnosis / procedure text is sent (the sheet's name column is never read; names are masked anyway). Results are cached per text.
const OR_AI_KEY = 'trieusnote_ttba_orai';
let orAiCache = {}; try { orAiCache = JSON.parse(localStorage.getItem(OR_AI_KEY)) || {}; } catch {}
// the clinical categories (shared by the day list and the history regrouping); ascending aorta / arch is always cardiac (user, 03/12/2026)
const OR_CAT_TEXT = `- cat: the clinical category for the OR overview, exactly one of
  aorta_open (open abdominal / descending thoracic aortic repair, aorto-iliac / aorto-femoral bypass),
  aorta_endo (EVAR, TEVAR, other aortic stent grafts),
  carotid (carotid endarterectomy / stenting, carotid, vertebral, subclavian or neck / skull-base bypass),
  pad_open (open surgery for limb arterial disease: bypass, endarterectomy, patch angioplasty, hybrid),
  acute (acute limb ischaemia, embolectomy / thrombectomy of arteries, vascular trauma, pseudoaneurysm repair),
  tumor (carotid body tumour, vascular malformation, haemangioma),
  pad_endo (angioplasty / stenting of limb or iliac arteries),
  deep_vein (DVT thrombectomy / thrombolysis, IVC filter, iliac / caval venous stenting),
  amputation (amputation, debridement, wound surgery),
  access (AV fistula or graft for dialysis, revision, dialysis / tunnelled catheter),
  varicose (varicose veins, superficial venous insufficiency: EVLA, RFA, stripping, phlebectomy, sclerotherapy),
  cardiac (heart surgery: CABG, valves, cardiac tumours, congenital; ALWAYS cardiac for any operation on the ascending aorta or aortic arch, e.g. ascending aorta / hemiarch / total arch replacement, Bentall, aortic root, frozen elephant trunk),
  other (any other vascular operation).`;
const OR_AI_SYSTEM = `You read entries from a Vietnamese operating-room list of a cardiovascular and vascular surgery department.
Each item has an index i, the Vietnamese diagnosis "dx" and the planned operation "proc" (either may be empty).
For every item return:
- group: exactly one of
  Coronary (coronary artery disease, CABG),
  Valve (mitral / aortic / tricuspid valve repair or replacement),
  Cardiac Tumor (myxoma and other heart tumours),
  Carotid/Cerebrovascular (carotid or vertebral arteries, neck / skull-base bypass),
  Aorta (aortic aneurysm or dissection, aortic arch, ascending / thoracic / abdominal aorta, EVAR / TEVAR),
  Peripheral Arterial (arteries of the limbs, iliac, femoral, popliteal, tibial: bypass, endarterectomy, angioplasty, stenting, thrombectomy, amputation for ischaemia),
  Venous (varicose veins, chronic venous insufficiency, venous ablation / EVLA, DVT),
  Vascular Access (AV fistula or graft for dialysis, dialysis catheter),
  Other (anything else).
${OR_CAT_TEXT}
- dx_en: the diagnosis as a concise standard English clinical term, as it would appear on a vascular surgery problem list (e.g. "Chronic limb-threatening ischemia, right leg", "Infrarenal abdominal aortic aneurysm (6 cm)"). Keep side, artery / segment, grade or class (Rutherford, Fontaine, CEAP), size and symptoms when stated; use standard abbreviations only where usual. Do not add anything that is not stated. If dx is empty, return "".
- en: the operation as a concise standard English surgical term, as a surgeon would write it on an OR list (e.g. "Right femoral-popliteal bypass with PTFE graft", "Left carotid endarterectomy", "EVAR"). Keep side (left / right), level, approach and graft type when stated. Do not add anything that is not stated. If proc is empty, return "".
Patient names are never included; ignore any placeholder such as [ẩn].
Return exactly one result per input item, with the same i.`;
const OR_AI_SCHEMA = { type: 'object', properties: { items: { type: 'array', items: { type: 'object', properties: {
  i: { type: 'integer' }, group: { type: 'string', enum: [...ORS.ORDER, 'Other'] }, cat: { type: 'string', enum: ORS.CATS.map(c => c[0]) }, dx_en: { type: 'string' }, en: { type: 'string' },
}, required: ['i', 'group', 'cat', 'dx_en', 'en'], additionalProperties: false } } }, required: ['items'], additionalProperties: false };
const orKey = op => `${op.diagnosis || ''}␟${op.procedure || ''}`.normalize('NFC').toLowerCase();
/** enrich() for orschedule.js: one Groq call for the texts not cached yet. Returns [{group, en}] aligned with ops. */
async function orEnrich(ops) {
  const todo = [...new Map(ops.filter(o => orAiCache[orKey(o)]?.cat === undefined || orAiCache[orKey(o)].catOnly).map(o => [orKey(o), o])).values()]; // entries cached before 3.11.0 lack cat (before 3.9.2 also dx_en)
  if (todo.length) {
    const hide = (x, o) => maskNames(x, [o.name]).text.replace(/\[TÊN(?: MỚI| \d+)?\]/g, '[ẩn]'); // names never go to the AI
    const items = todo.map((o, i) => ({ i, dx: hide(o.diagnosis, o), proc: hide(o.procedure, o) }));
    const { out } = await llmJSON({ name: 'or_list', system: OR_AI_SYSTEM, content: JSON.stringify(items), schema: OR_AI_SCHEMA, effort: 'low', max_tokens: 3000 });
    out.items.forEach(x => { const o = todo[x.i]; if (o) orAiCache[orKey(o)] = { group: x.group, cat: x.cat, dx_en: x.dx_en, en: x.en }; });
    const keys = Object.keys(orAiCache); keys.slice(0, Math.max(0, keys.length - 3000)).forEach(k => delete orAiCache[k]);
    try { localStorage.setItem(OR_AI_KEY, JSON.stringify(orAiCache)); } catch {}
  }
  await orPriorEnrich(ops);
  return ops.map(o => orAiCache[orKey(o)] || null);
}
// History (Statistics): category only for each text not cached yet, in batches of 40 (Groq free tier ≈ 8,000 tokens a minute:
// on a rate-limit error wait and retry). Names are masked as in orEnrich. Returns '' or the error that stopped it (what is done stays cached).
const OR_CAT_SCHEMA = { type: 'object', properties: { items: { type: 'array', items: { type: 'object', properties: {
  i: { type: 'integer' }, cat: { type: 'string', enum: ORS.CATS.map(c => c[0]) } }, required: ['i', 'cat'], additionalProperties: false } } }, required: ['items'], additionalProperties: false };
async function orCatBatch(ops, progress = () => {}) {
  const todo = [...new Map(ops.filter(o => !orAiCache[orKey(o)]?.cat).map(o => [orKey(o), o])).values()];
  const hide = (x, o) => maskNames(x, [o.name]).text.replace(/\[TÊN(?: MỚI| \d+)?\]/g, '[ẩn]');
  const save = () => { try { localStorage.setItem(OR_AI_KEY, JSON.stringify(orAiCache)); } catch {} };
  for (let k = 0; k < todo.length; k += 40) {
    const part = todo.slice(k, k + 40);
    progress(k, todo.length);
    for (let tries = 0; ; tries++) {
      try {
        const { out } = await llmJSON({ name: 'or_cat', effort: 'low', max_tokens: 2500, schema: OR_CAT_SCHEMA,
          system: `You read entries from a Vietnamese operating-room list of a cardiovascular and vascular surgery department. Each item has an index i, the Vietnamese diagnosis "dx" and the operation "proc". For every item return:\n${OR_CAT_TEXT}\nPatient names are never included; ignore any placeholder such as [ẩn]. Return exactly one result per input item, with the same i.`,
          content: JSON.stringify(part.map((o, i) => ({ i, dx: hide(o.diagnosis, o), proc: hide(o.procedure, o) }))) });
        out.items.forEach(x => { const o = part[x.i]; if (o && !orAiCache[orKey(o)]?.cat) orAiCache[orKey(o)] = { cat: x.cat, catOnly: 1 }; });
        save(); break;
      } catch (e) {
        if (e.status !== 429 || tries >= 4) { save(); return apiError(e); }
        const wait = Math.min(65, Math.ceil(parseFloat(/try again in ([\d.]+)s/i.exec(e.message)?.[1]) || 20) + 1);
        progress(k, todo.length, wait);
        await new Promise(r => setTimeout(r, wait * 1000 * (window.__TTBA_MOCK__ ? 0.01 : 1)));
      }
    }
  }
  return '';
}
// Earlier cases in the same OR (other departments too): a short English label for each operation, cached like the main list.
// A failure here only leaves the Vietnamese text; it never breaks the main list.
const priorKey = p => 'p␟' + String(p.procedure || '').normalize('NFC').toLowerCase();
const OR_PRIOR_SCHEMA = { type: 'object', properties: { items: { type: 'array', items: { type: 'object', properties: {
  i: { type: 'integer' }, en: { type: 'string' } }, required: ['i', 'en'], additionalProperties: false } } }, required: ['items'], additionalProperties: false };
async function orPriorEnrich(ops) {
  const all = shownPriors(ops);
  const todo = [...new Map(all.filter(p => !orAiCache[priorKey(p)]).map(p => [priorKey(p), p])).values()];
  if (todo.length) try {
    const { out } = await llmJSON({ name: 'or_prior', effort: 'low', max_tokens: 2000, schema: OR_PRIOR_SCHEMA,
      system: 'Each item is an operation from a Vietnamese hospital OR list (any specialty). Return en: a short standard English label of 2–6 words, lower case except abbreviations (e.g. "thyroid tumour RFA", "laparoscopic cholecystectomy", "AV fistula creation"). Do not add anything not stated. Ignore placeholders such as [ẩn]. Return exactly one result per item, with the same i.',
      content: JSON.stringify(todo.map((p, i) => ({ i, proc: p.procedure }))) });
    out.items.forEach(x => { const p = todo[x.i]; if (p && x.en?.trim()) orAiCache[priorKey(p)] = { en: x.en.trim() }; });
    try { localStorage.setItem(OR_AI_KEY, JSON.stringify(orAiCache)); } catch {}
  } catch (e) { console.warn('OR prior labels:', e); }
  all.forEach(p => { const c = orAiCache[priorKey(p)]; if (c?.en) p.en = c.en; });
}
const orAI = () => (C.groqKey ? orEnrich : null);

// ---------- OR tab: today's / tomorrow's list (Pt tim department only, no patient names; cached on the device for 7 days) ----------
const readXlsx = u8 => { const wb = XLSX.read(u8, { type: 'array' }); return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: false, blankrows: true }); };
const OR_KEY = 'trieusnote_ttba_or';
let orCache = {}; try { orCache = JSON.parse(localStorage.getItem(OR_KEY)) || {}; } catch {}
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// A day saved earlier may lack the English text (older version, or the AI failed): redo the AI step from the saved list,
// without Gmail. Tried once per day per page load so a failing AI does not loop.
const orRetried = new Set();
async function orReEnrich(date) {
  const hit = orCache[date];
  if (!hit || !C.groqKey || orRetried.has(date) || !hit.ops.some(o => !o.cat || (o.diagnosis && !o.dx_en) || (o.procedure && !o.en) ) && !shownPriors(hit.ops).some(p => !p.en)) return;
  orRetried.add(date);
  const box = document.getElementById('orday-' + date); box?.insertAdjacentHTML('afterbegin', '<p class="small muted" id="oraiwait">Translating with AI…</p>');
  const ops = await ORS.enrichSafe(hit.ops.map(o => ({ ...o })), orEnrich);
  orStore(date, ops, ops.ai, ops.aiError, hit.headers);
  if (location.hash === '#or' && orView === 'sched') renderOR();
}
function orStore(date, ops, ai, aiError, headers) {
  orCache[date] = { ops, at: Date.now(), ai: !!ai, ...(aiError ? { aiError } : {}), ...(headers ? { headers } : {}) };
  const keep = ymd(new Date(Date.now() - 7 * 864e5)); Object.keys(orCache).forEach(k => k < keep && delete orCache[k]);
  try { localStorage.setItem(OR_KEY, JSON.stringify(orCache)); } catch {}
  statPut(date, ops, !!ai);
}
const orCat = op => (ORS.ascArch(op.diagnosis, op.procedure) ? 'cardiac' : op.cat || ORS.category(op.diagnosis, op.procedure));
const plural = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;

// ---------- OR statistics: per operating day ONLY the number of cases per category (no names, no diagnosis text), kept on this device ----------
const OR_STATS_KEY = 'trieusnote_ttba_orstats';
let orStats = {}; try { orStats = JSON.parse(localStorage.getItem(OR_STATS_KEY)) || {}; } catch {}
// updated_at of the account copy last merged or sent: a different one on Supabase = another device changed it → fetch and merge
const OR_STATS_SYNC = 'trieusnote_ttba_orstats_sync';
function statSynced(t) { if (t === undefined) { try { return +(localStorage.getItem(OR_STATS_SYNC) || 0); } catch { return 0; } } try { localStorage.setItem(OR_STATS_SYNC, String(t)); } catch {} }
function statSave() {
  try { localStorage.setItem(OR_STATS_KEY, JSON.stringify(orStats)); } catch {}
  Sync.soon();
}
function statPut(date, ops, ai) {
  const c = {}; ops.forEach(op => { const k = orCat(op); c[k] = (c[k] || 0) + 1; });
  orStats[date] = { c, ...(ai ? { ai: 1 } : {}) };
  statSave();
}
/** Merge days from the account or an imported file. force = the file wins for every day it has; otherwise a day is taken
    when missing here or when it is AI-grouped and ours is not. Only well-formed days are taken. Returns the number of days taken. */
const STAT_DAY = /^\d{4}-\d{2}-\d{2}$/;
function statMerge(days, force) {
  let n = 0;
  for (const [d, v] of Object.entries(days || {})) {
    if (!STAT_DAY.test(d) || !v || typeof v.c !== 'object') continue;
    const c = Object.fromEntries(Object.entries(v.c).filter(([k, x]) => ORS.CATS.some(z => z[0] === k) && Number.isInteger(x) && x > 0 && x < 500));
    const cur = orStats[d];
    if (force || !cur || (v.ai && !cur.ai)) { orStats[d] = { c, ...(v.ai ? { ai: 1 } : {}) }; n++; }
  }
  if (n) statSave();
  return n;
}
Object.entries(orCache).forEach(([d, h]) => !orStats[d] && h.ops && statPut(d, h.ops, h.ai)); // days loaded before 3.14.0

let orView = 'sched'; // 'sched' (tomorrow + today) | 'stats'
// One day of the Schedule view: one section per category (vascular from most to least complex, cardiac collapsed at the end);
// each case = name · OR/order, English operation. Tap a case for the English diagnosis and the Vietnamese original.
function orDayHtml(hit) {
  if (!hit.ops.length) return '<p class="empty">No Pt tim cases on this day.</p>';
  const by = new Map(ORS.CATS.map(c => [c[0], []]));
  hit.ops.forEach(op => by.get(orCat(op)).push(op));
  const n = id => by.get(id).length;
  const vasc = ORS.CATS.filter(([id]) => id !== 'cardiac' && n(id)), nC = n('cardiac');
  const rooms = new Set(hit.ops.map(o => o.room)).size;
  const caseLi = op => `<li><p class="orname">${op.name ? `<b>${esc(op.name)}</b>` : `<b class="muted">${'name' in op ? 'No name in the sheet' : 'Name: tap Reload from Gmail'}</b>`}${op.age ? `<small>${esc(op.age)} y</small>` : ''}<span class="orwhere">OR ${esc(op.room || '?')}${op.position ? ` · #${op.position}` : ''}</span></p>
    <p class="orop"${op.en ? '' : ' lang="vi"'}>${esc(op.en || op.procedure || '(procedure not specified)')}</p>
    <div class="orvi" hidden>${op.dx_en ? `<p><i>Dx</i>${esc(op.dx_en)}</p>` : ''}${op.diagnosis ? `<p lang="vi"><i>CĐ</i>${esc(op.diagnosis)}</p>` : ''}${op.procedure && op.en ? `<p lang="vi"><i>PT</i>${esc(op.procedure)}</p>` : ''}${op.position && op.count ? `<p><i>OR</i>${esc(op.room || '?')}: case ${op.position} of ${op.count} (all departments)</p>` : ''}</div></li>`;
  const sortOps = l => l.sort((a, b) => String(a.room).localeCompare(String(b.room), 'vi', { numeric: true }) || (a.position ?? 99) - (b.position ?? 99));
  const grp = ([id, lab, tier]) => `<details class="card orgrp" data-cat="${id}" data-tier="${(tier || 'cardiac').toLowerCase()}"${orOpen(id) ? ' open' : ''}><summary><b>${esc(lab)}</b><small>${tier ? tier + ' · ' : ''}${n(id)}</small></summary>${tier === 'Minor' ? priorHtml(by.get(id)) : ''}<ol>${sortOps(by.get(id)).map(caseLi).join('')}</ol></details>`;
  return `<div class="orday">${vasc.map(grp).join('')}${nC ? grp(['cardiac', 'Cardiac surgery', '']) : ''}</div>
    <p class="small muted" style="margin:0">${plural(hit.ops.length, 'case')} · ${plural(rooms, 'OR')} · loaded ${fmtTime(hit.at)} · ${hit.ai ? 'grouped and translated by AI' : 'grouped by keywords'} — tap a case for the diagnosis and the Vietnamese original</p>${hit.ops.some(op => !('name' in op)) ? '<p class="notice small">This list was saved by an older version without patient names: tap <b>Reload from Gmail</b>.</p>' : hit.headers ? `<p class="notice small">No patient-name column found. Column titles in this sheet: <b>${esc(hit.headers.join(' | '))}</b> — send these to update the app.</p>` : ''}${hit.aiError ? `<p class="flag">AI could not translate this list (${esc(hit.aiError)}), so the Vietnamese original is shown. Tap Reload from Gmail to try again.</p>` : ''}`;
}
// Minor groups only: for each OR, the operations done there before this group's first case — one short line per OR, shown once
// under the group header ("OR 2 · after 2 cases: thyroid tumour RFA ×2").
const isMinor = id => ORS.CATS.find(c => c[0] === id)?.[2] === 'Minor';
function priorHeads(ops) {
  const first = new Map();
  ops.forEach(o => { const k = String(o.room); const f = first.get(k); if (!f || (o.position ?? 99) < (f.position ?? 99)) first.set(k, o); });
  return [...first.values()].filter(o => o.prior?.length).sort((a, b) => String(a.room).localeCompare(String(b.room), 'vi', { numeric: true }));
}
// the earlier cases that are shown (Minor groups, first case of the group in each OR), for the AI labels
function shownPriors(ops) {
  const catOf = o => orCat({ ...o, cat: orAiCache[orKey(o)]?.cat || o.cat });
  const minor = new Map(); ops.forEach(o => { const c = catOf(o); if (isMinor(c)) (minor.get(c) || minor.set(c, []).get(c)).push(o); });
  return [...minor.values()].flatMap(priorHeads).flatMap(o => o.prior).filter(p => p.procedure);
}
function priorHtml(ops) {
  const label = p => p.en || p.procedure || 'operation not specified';
  const line = o => {
    const n = new Map(); o.prior.forEach(p => n.set(label(p), (n.get(label(p)) || 0) + 1));
    const sum = [...n].map(([k, c]) => `${k}${c > 1 ? ` ×${c}` : ''}`).join(', ');
    return `<p class="orprior"><b>OR ${esc(o.room || '?')} · after ${plural(o.prior.length, 'case')}:</b> <span${o.prior.some(p => !p.en) ? ' lang="vi"' : ''}>${esc(sum)}</span></p>`;
  };
  return priorHeads(ops).map(line).join('');
}
// groups open by default (cardiac closed); what the user opens or closes is kept for this session
const orGrpState = {};
const orOpen = id => orGrpState[id] ?? id !== 'cardiac';
const dayCount = hit => { const v = hit.ops.filter(op => orCat(op) !== 'cardiac').length, c = hit.ops.length - v; return `${plural(v, 'vascular case')}${c ? ` · ${c} cardiac` : ''}`; };
function renderOR() {
  $app.innerHTML = `${appTabs('or')}
    ${Cred.banner()}
    <div class="tabs daytabs" role="tablist">${[['sched', 'Schedule'], ['stats', 'Statistics']].map(([k, l]) => `<button type="button" role="tab" data-v="${k}" aria-selected="${k === orView}">${l}</button>`).join('')}</div>
    <div id="orview" class="orview"></div>`;
  wireTabs();
  $app.querySelectorAll('.daytabs [data-v]').forEach(b => (b.onclick = () => { orView = b.dataset.v; renderOR(); }));
  const box = document.getElementById('orview');
  if (orView === 'stats') return renderORStats(box);
  // tomorrow first, then today
  const days = [1, 0].map(k => { const d = new Date(); d.setDate(d.getDate() + k); return { k, d, date: ymd(d) }; });
  // 3.16.1: Tomorrow is shown only once its schedule is loaded (no "not loaded / no email yet" box); it is still fetched in the background
  box.innerHTML = days.filter(({ k, date }) => !k || orCache[date]).map(({ k, d, date }) => { const hit = orCache[date]; return `<section class="orsec">
      <h2 class="orsec-h"><span>${k ? 'Tomorrow' : 'Today'}</span><small>${esc(d.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: '2-digit' }))}${hit ? ' · ' + dayCount(hit) : ''}</small></h2>
      <div id="orday-${date}">${hit ? orDayHtml(hit) : '<p class="empty">Not loaded yet.</p>'}</div></section>`; }).join('') + `
    <button type="button" class="ghost" id="orload">Reload from Gmail</button>
    <div class="card orcal">
      <button type="button" id="orsync">${ICON.cal} Check new schedule emails</button>
      <div id="orres">${Or.html || (C.orLast ? `<p class="small muted">Last updated ${fmtTime(C.orLast)}</p>` : '')}</div>
      <div id="orics" class="orcal" style="padding:0"></div>
      <p class="small muted" style="margin:0">Makes one all-day event per operating day from new schedule emails (last ${C.orDays || 2} days, set in Settings). Tap <b>Add to iPhone Calendar</b>, then <b>Add All</b> on the iPhone.</p>
    </div>
    <p class="small muted" style="margin:0">Read from the “lịch mổ” emails in your Gmail (Pt tim cases only). Patient names stay on this device: only the diagnosis and operation text (names removed) go to the AI, and calendar events have no names. Lists are kept on this device for 7 days; the Statistics tab keeps only case counts.</p>`;
  document.getElementById('orsync').onclick = orButton; orBtnState(); orIcsPaint();
  box.querySelectorAll('details.orgrp').forEach(d => d.addEventListener('toggle', () => (orGrpState[d.dataset.cat] = d.open)));
  box.querySelectorAll('.orgrp li').forEach(li => { const v = li.querySelector('.orvi'); if (v.childElementCount) li.onclick = () => (v.hidden = !v.hidden); });
  document.getElementById('orload').onclick = () => googleSignIn(err => (err ? (document.getElementById('orday-' + days[1].date).innerHTML =`<p class="flag">${esc(err)}</p>`) : days.reduce((p, x) => p.then(() => orFetch(x.date)), Promise.resolve())));
  days.forEach(({ date }) => { if (!orCache[date] && gOk()) orFetch(date); else if (orCache[date]) orReEnrich(date); });
}
const orBusy = new Set(); // dates being fetched (a re-render must not start a second fetch for the same day)
async function orFetch(date) {
  if (orBusy.has(date)) return;
  // the page may be re-rendered while waiting (the other day finished first): always write into the box that is on screen now
  const put = h => { const b = document.getElementById('orday-' + date); if (b) b.innerHTML = h; };
  orBusy.add(date);
  put('<p class="small muted">Reading the schedule email…' + (C.groqKey ? ' Grouping and translating with AI…' : '') + '</p>');
  try {
    await loadScript(XLSX_URL);
    let r;
    if (window.__TTBA_OR_MOCK__) { r = await window.__TTBA_OR_MOCK__(date); if (r?.ops) { r.ops = await ORS.enrichSafe(r.ops, orAI()); r.ai = !!r.ops.ai; r.aiError = r.ops.aiError; } } // mock for tests only
    else r = await ORS.fetchDay({ token: Gtok.token, date, readXlsx, enrich: orAI() });
    if (!r?.ops) { put(orNoneHtml(date, r?.seen)); return; }
    orStore(date, r.ops, r.ai, r.aiError, r.headers || r.ops.headers);
    orBusy.delete(date); if (location.hash === '#or' && orView === 'sched') renderOR();
  } catch (e) {
    if (e.status === 401) { Gtok.token = ''; try { localStorage.removeItem('rounds_gtok'); sessionStorage.removeItem('rounds_gtok'); } catch {} Cred.paint(); put('<p class="flag">Google sign-in expired. Tap Reload again.</p>'); }
    else put(`<p class="flag">${esc(e.status === 403 ? 'Access denied by Google (check the OAuth setup / test user in Settings).' : e.message)}</p>`);
  } finally { orBusy.delete(date); }
}
/** No email for this date: list the schedule emails Gmail returned (last 7 days) and the date read from each subject. */
function orNoneHtml(date, seen) {
  const d = x => (x ? x.split('-').reverse().join('/') : 'no date found');
  if (!seen) return '<p class="empty">No schedule email for this date in Gmail yet.</p>';
  return `<p class="empty">No schedule email for ${d(date)} in Gmail yet.</p>${seen.length ? `<details class="small orseen"><summary>Schedule emails found in the last 7 days (${seen.length})</summary><ul>${seen.map(x => `<li><b>${d(x.date)}</b>${x.noSheet ? ' · no Excel attachment' : ''} — ${esc(x.subject || '(no subject)')}</li>`).join('')}</ul><p class="muted">If one of these is for ${d(date)} but shows another date or “no date found”, send its subject so the app can read it.</p></details>` : '<p class="small muted">Gmail returned no “lịch mổ” email with an Excel file in the last 7 days.</p>'}`;
}

// Statistics view: a month or a year; vascular cases by category (cardiac apart), operating days, and for a year the cases per month.
const ST = { mode: 'month', y: new Date().getFullYear(), m: new Date().getMonth() }; // m = 0–11
function statPeriod() {
  const pad2 = n => String(n).padStart(2, '0');
  const from = ST.mode === 'year' ? `${ST.y}-01-01` : `${ST.y}-${pad2(ST.m + 1)}-01`;
  const to = ST.mode === 'year' ? `${ST.y}-12-31` : ymd(new Date(ST.y, ST.m + 1, 0));
  const label = ST.mode === 'year' ? String(ST.y) : new Date(ST.y, ST.m, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  return { from, to, label };
}
// Weekdays (Mon–Fri) in the period, from the first day with data up to today, that have no data and were not already checked
// and found without a schedule email (orNone, this device only: holidays, days without surgery).
const OR_NONE_KEY = 'trieusnote_ttba_ornone';
let orNone = {}; try { orNone = JSON.parse(localStorage.getItem(OR_NONE_KEY)) || {}; } catch {}
function statMissing(from, to) {
  const first = Object.keys(orStats).sort()[0], today = ymd(new Date());
  if (!first) return [];
  const out = [], d = new Date((from > first ? from : first) + 'T12:00:00'), end = to < today ? to : today;
  for (; ymd(d) <= end; d.setDate(d.getDate() + 1)) { const k = ymd(d), w = d.getDay(); if (w && w < 6 && !orStats[k] && !orNone[k]) out.push(k); }
  return out;
}
function renderORStats(box) {
  const { from, to, label } = statPeriod();
  const days = Object.keys(orStats).filter(d => d >= from && d <= to).sort();
  const missing = statMissing(from, to), dm = k => k.slice(8) + '/' + k.slice(5, 7);
  const tot = Object.fromEntries(ORS.CATS.map(c => [c[0], 0]));
  days.forEach(d => Object.entries(orStats[d].c).forEach(([k, v]) => (tot[k in tot ? k : 'other'] += v)));
  const n = id => tot[id], vasc0 = ORS.CATS.filter(([id]) => id !== 'cardiac' && n(id));
  const nV = vasc0.reduce((a, [id]) => a + n(id), 0), nC = n('cardiac');
  // Year view: groups with fewer than 1 case a month on average (e.g. < 6 cases in 6 months; months = months with data) are merged
  // into "Other vascular" so the list and the heatmap are not diluted. The columns by complexity still count each case in its own tier.
  const nMonths = new Set(days.map(d => d.slice(0, 7))).size;
  const rare = ST.mode === 'year' ? vasc0.filter(([id]) => id !== 'other' && n(id) < nMonths) : [];
  const otherIds = ['other', ...rare.map(c => c[0])], nOther = otherIds.reduce((a, id) => a + n(id), 0);
  const vasc = rare.length ? vasc0.filter(([id]) => !otherIds.includes(id)) : vasc0;
  const opDays = days.filter(d => Object.values(orStats[d].c).some(Boolean)).length, aiDays = days.filter(d => orStats[d].ai).length;
  const max = Math.max(1, ...vasc.map(([id]) => n(id)), rare.length ? nOther : 0);
  const bar = (lab, k, mx) => `<div class="orbar"><span>${esc(lab)}</span><i><em style="width:${Math.round(k / mx * 100)}%"></em></i><b>${k}</b></div>`;
  const tiers = ['Major', 'Intermediate', 'Minor'].map(t => [t, vasc.filter(c => c[2] === t)]).filter(([, l]) => l.length);
  // charts: year = cases per month (stacked by complexity) + group × month heatmap; month = cases by weekday
  const charts = [];
  const sumTiers = ds => ds.reduce((a, d) => tierVals(orStats[d].c).map((x, i) => x + a[i]), [0, 0, 0]);
  if (ST.mode === 'year' && days.length) {
    const mon = i => new Date(ST.y, i, 1).toLocaleDateString('en-GB', { month: 'short' });
    const byM = Array.from({ length: 12 }, (_, i) => days.filter(d => +d.slice(5, 7) === i + 1));
    charts.push(chartCard('Vascular cases per month', colChart('stm', byM.map((ds, i) => ({ lab: mon(i)[0], v: sumTiers(ds), name: `${mon(i)} ${ST.y}`, extra: plural(ds.filter(d => Object.values(orStats[d].c).some(Boolean)).length, 'operating day') })))));
    const rowOf = (lab, ids) => ({ lab, v: byM.map(ds => ds.reduce((a, d) => a + ids.reduce((x, id) => x + (orStats[d].c[id] || 0), 0), 0)) });
    const rows = vasc.map(([id, lab]) => rowOf(lab, [id])).concat(rare.length ? [rowOf('Other vascular', otherIds)] : []);
    charts.push(chartCard('Groups by month', heatStrips('sth', rows, Array.from({ length: 12 }, (_, i) => mon(i))), false));
  }
  if (ST.mode === 'month' && days.length) {
    const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], wd = d => (new Date(d + 'T00:00').getDay() + 6) % 7;
    const byW = WD.map((_, i) => days.filter(d => wd(d) === i && Object.values(orStats[d].c).some(Boolean)));
    charts.push(chartCard('By weekday', colChart('stw', byW.map((ds, i) => ({ lab: WD[i], v: sumTiers(ds), name: WD[i], extra: plural(ds.length, 'operating day') })))));
  }
  const months = charts.join('');
  // change against the previous period. A period still running is compared with the same point of the previous one
  // (month: up to the same day of the month; year: up to the same date). Skipped when the previous period's data does not
  // start within its first 10 days (history not loaded), so a partial period never looks like a drop.
  const prev = (() => {
    const pf = ST.mode === 'year' ? `${ST.y - 1}-01-01` : ymd(new Date(ST.y, ST.m - 1, 1)), pt = ST.mode === 'year' ? `${ST.y - 1}-12-31` : ymd(new Date(ST.y, ST.m, 0));
    const today = ymd(new Date()), running = today >= from && today <= to;
    const cut = running ? (ST.mode === 'year' ? `${ST.y - 1}${today.slice(4)}` : pf.slice(0, 8) + today.slice(8)) : pt;
    const ds = Object.keys(orStats).filter(d => d >= pf && d <= pt).sort();
    if (!ds.length || (new Date(ds[0]) - new Date(pf)) / 864e5 > 10) return '';
    const vOf = d => Object.entries(orStats[d].c).reduce((x, [k, v]) => x + (k === 'cardiac' ? 0 : v), 0);
    const pv = ds.filter(d => d <= cut).reduce((a, d) => a + vOf(d), 0), dv = nV - pv;
    const pl = ST.mode === 'year' ? String(ST.y - 1) : new Date(ST.y, ST.m - 1, 1).toLocaleDateString('en-GB', { month: 'long' });
    return ` · ${dv > 0 ? '▲ ' + dv : dv < 0 ? '▼ ' + -dv : 'same as'} vs ${running ? 'same point in ' : ''}${pl} (${pv})`;
  })();
  const now = new Date(), atEnd = ST.mode === 'year' ? ST.y >= now.getFullYear() : ST.y * 12 + ST.m >= now.getFullYear() * 12 + now.getMonth();
  box.innerHTML = `<div class="statbar">
      <div class="chips" role="tablist">${[['month', 'Month'], ['year', 'Year']].map(([k, l]) => `<button type="button" role="tab" data-m="${k}" aria-selected="${ST.mode === k}">${l}</button>`).join('')}</div>
      <div class="statnav"><button type="button" class="ghost" id="stprev" aria-label="Previous">‹</button><b>${esc(label)}</b><button type="button" class="ghost" id="stnext" aria-label="Next"${atEnd ? ' disabled' : ''}>›</button></div>
    </div>
    ${days.length ? `<section class="card orsum"><p class="orsum-h"><b>${nV}</b><span>vascular case${nV === 1 ? '' : 's'}</span><small>${plural(opDays, 'operating day')}${prev}${nC ? ` · + ${nC} cardiac, not counted` : ''}</small></p>
      ${tiers.map(([t, l]) => `<div class="ortier"><p class="ortier-h">${t}<small>${l.reduce((a, [id]) => a + n(id), 0)}</small></p>${l.map(([id, lab]) => bar(lab, n(id), max)).join('')}</div>`).join('')}
      ${rare.length ? `<div class="ortier"><p class="ortier-h">Other<small>${nOther}</small></p>${bar('Other vascular', nOther, max)}<p class="small muted orrare">Includes ${rare.map(([id, lab]) => `${esc(lab)} (${n(id)})`).join(', ')}${n('other') ? ` and ${n('other')} other` : ''} — groups with fewer than 1 case a month on average.</p></div>` : ''}</section>${months}`
      : '<p class="empty">No data for this period yet.</p>'}
    ${missing.length ? `<div class="card stmiss"><p><b>${plural(missing.length, 'weekday')} without data</b> in ${esc(label)}: ${missing.slice(0, 12).map(dm).join(', ')}${missing.length > 12 ? '…' : ''}</p>
      <button type="button" id="stmiss">Check and add missing days</button></div>` : ''}
    <button type="button" class="ghost" id="stload">${C.groqKey && days.length > aiDays ? `Load ${esc(label)} + regroup by AI` : `Load ${esc(label)} from Gmail`}</button>
    <div id="stmsg"></div>
    <p class="small muted" style="margin:0">${days.length ? `Data for ${plural(days.length, 'day')} (${dmy(new Date(days[0]))} – ${dmy(new Date(days.at(-1)))}): ${aiDays} grouped by AI, ${days.length - aiDays} by keywords${C.groqKey && days.length > aiDays ? ' (the button above reloads these from Gmail and regroups them by AI)' : ''}. ` : ''}Only the number of cases per group is kept for each day, on this device — no names, no diagnoses.</p>`;
  box.querySelectorAll('[data-m]').forEach(b => (b.onclick = () => { ST.mode = b.dataset.m; renderOR(); }));
  wireCharts(box);
  const step = k => { if (ST.mode === 'year') ST.y += k; else { const t = ST.y * 12 + ST.m + k; ST.y = Math.floor(t / 12); ST.m = t % 12; } renderOR(); };
  document.getElementById('stprev').onclick = () => step(-1);
  document.getElementById('stnext').onclick = () => step(1);
  document.getElementById('stload').onclick = () => googleSignIn(err => (err ? (document.getElementById('stmsg').innerHTML = `<p class="flag">${esc(err)}</p>`) : statLoad(from, to)));
  const $miss = document.getElementById('stmiss');
  if ($miss) $miss.onclick = () => googleSignIn(err => (err ? (document.getElementById('stmsg').innerHTML = `<p class="flag">${esc(err)}</p>`) : statLoad(missing[0], missing.at(-1), missing)));
}
// --- small hand-drawn charts for the Statistics view (inline SVG / HTML, no library). Complexity tiers = one hue, dark → light. ---
// 3.16.0: one hue per tier, same as the Schedule groups (teal · ochre · blue; all ≥ 3:1 on the card)
const TIERS = [['Major', '#0f6b66'], ['Intermediate', '#9a7322'], ['Minor', '#2f5f80']];
const tierVals = c => { const v = [0, 0, 0]; Object.entries(c).forEach(([k, n]) => { const t = (ORS.CATS.find(x => x[0] === k) || ORS.CATS.find(x => x[0] === 'other'))[2], i = TIERS.findIndex(x => x[0] === t); if (i >= 0) v[i] += n; }); return v; };
const chartCard = (title, body, legend = true) => `<section class="card stchart"><p class="ortier-h">${title}</p>${legend ? `<p class="stlegend">${TIERS.map(([t, col]) => `<span><i style="background:${col}"></i>${t}</span>`).join('')}</p>` : ''}${body}</section>`;
const CHART_TIP = {}; // chart id → tooltip text per mark
/** Stacked columns (Major at the base). cols = [{lab, v: [major, intermediate, minor], name, extra}] */
function colChart(id, cols) {
  const W = 340, H = 110, top = 16, left = 24, n = cols.length, slot = (W - left) / n, bw = Math.min(24, slot * 0.6);
  const tot = cols.map(c => c.v.reduce((a, b) => a + b, 0)), max = Math.max(1, ...tot);
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500].find(s => max / s <= 4) || 1000, ymax = Math.ceil(max / step) * step;
  const Y = v => top + H - (v / ymax) * H;
  let g = '';
  for (let t = 0; t <= ymax; t += step) g += `<line x1="${left}" x2="${W}" y1="${Y(t)}" y2="${Y(t)}" class="${t ? 'grid' : 'base'}"/><text x="${left - 5}" y="${Y(t) + 3.5}" class="tick" text-anchor="end">${t}</text>`;
  CHART_TIP[id] = cols.map((c, i) => `${c.name}: ${plural(tot[i], 'vascular case')}${tot[i] ? ' — ' + TIERS.map(([t], k) => `${t} ${c.v[k]}`).join(' · ') : ''}${c.extra ? ' · ' + c.extra : ''}`);
  const bars = cols.map((c, i) => {
    const x = left + i * slot + (slot - bw) / 2; let y0 = Y(0), s = '';
    const last = c.v.reduce((a, v, k) => (v ? k : a), -1);
    c.v.forEach((v, k) => {
      if (!v) return;
      const h = (v / ymax) * H, y = y0 - h, hh = Math.max(1, h - (k === last ? 0 : 2)); // 2px surface gap between segments
      if (k === last) { const r = Math.min(4, hh / 2, bw / 2); s += `<path d="M${x},${y + hh}V${y + r}Q${x},${y} ${x + r},${y}H${x + bw - r}Q${x + bw},${y} ${x + bw},${y + r}V${y + hh}Z" fill="${TIERS[k][1]}"/>`; }
      else s += `<rect x="${x}" y="${y + 2}" width="${bw}" height="${hh}" fill="${TIERS[k][1]}"/>`;
      y0 = y;
    });
    return `<g class="mk" data-c="${id}" data-i="${i}">${s}${tot[i] ? `<text x="${x + bw / 2}" y="${Y(tot[i]) - 4}" class="cap" text-anchor="middle">${tot[i]}</text>` : ''}<text x="${x + bw / 2}" y="${top + H + 14}" class="xl" text-anchor="middle">${esc(c.lab)}</text><rect class="hit" x="${left + i * slot}" y="0" width="${slot}" height="${top + H + 18}"/></g>`;
  }).join('');
  return `<svg class="stsvg" viewBox="0 0 ${W} ${top + H + 20}" role="img" aria-label="${esc(cols.map((c, i) => `${c.name} ${tot[i]}`).join(', '))}">${g}${bars}</svg><p class="stread" id="read-${id}">Tap a column for details.</p>`;
}
/** Heatmap as one strip per group (name + total above 12 cells), one shared scale. rows = [{lab, v: [12 numbers]}] */
function heatStrips(id, rows, cols) {
  const max = Math.max(1, ...rows.flatMap(r => r.v)), tips = [];
  const html = rows.map(r => `<div class="hrow"><p><span>${esc(r.lab)}</span><b>${r.v.reduce((a, b) => a + b, 0)}</b></p><div class="hcells">${r.v.map((v, j) => {
    const f = v / max, i = tips.push(`${r.lab} · ${cols[j]}: ${plural(v, 'case')}`) - 1;
    return `<span class="mk" data-c="${id}" data-i="${i}" style="background:${v ? `color-mix(in srgb, var(--accent) ${Math.round(15 + f * 85)}%, var(--card))` : 'var(--bg)'};color:${f > 0.55 ? '#fff' : 'var(--ink)'}">${v || ''}</span>`;
  }).join('')}</div></div>`).join('');
  CHART_TIP[id] = tips;
  return `<div class="heat"><div class="hcells hhead">${cols.map(c => `<span>${esc(c[0])}</span>`).join('')}</div>${html}</div><p class="stread" id="read-${id}">Darker = more cases (same scale for every row). Tap a cell for details.</p>`;
}
function wireCharts(box) {
  box.querySelectorAll('.mk[data-c]').forEach(m => {
    const show = () => {
      const id = m.dataset.c, r = document.getElementById('read-' + id); if (r) r.textContent = CHART_TIP[id][+m.dataset.i];
      box.querySelectorAll(`.mk[data-c="${id}"]`).forEach(x => x.classList.toggle('dim', x !== m));
    };
    m.addEventListener('click', show); m.addEventListener('pointerenter', e => e.pointerType === 'mouse' && show());
  });
}
/** Fill in the days of [from, to] not counted yet from the Gmail history (keyword grouping, or the AI result already cached for that text). */
/** missing (optional): the days being checked; those still without data afterwards had no schedule email → remembered in orNone. */
async function statLoad(from, to, missing) {
  const say = h => { const m = document.getElementById('stmsg'); if (m) m.innerHTML = h; };
  const end = ymd(new Date(Date.now() + 864e5)); if (to > end) to = end;
  const btn = document.getElementById('stload'); if (btn) btn.disabled = true;
  say('<p class="small muted">Searching Gmail…</p>');
  try {
    await loadScript(XLSX_URL);
    const opts = { token: Gtok.token, from, to, readXlsx, skip: d => !!orStats[d] && (!C.groqKey || !!orStats[d].ai), progress: (st, k, n) => say(`<p class="small muted">${st === 'emails' ? 'Checking emails' : 'Reading schedules'} ${k}/${n}…</p>`) };
    const res = window.__TTBA_OR_RANGE_MOCK__ ? await window.__TTBA_OR_RANGE_MOCK__(opts) : await ORS.fetchRange(opts); // mock for tests only
    const aiErr = C.groqKey && res.length ? await orCatBatch(res.flatMap(r => r.ops), (k, n, wait) => say(`<p class="small muted">Grouping with AI ${k}/${n} operations…${wait ? ` (free-tier limit: waiting ${wait} s)` : ''}</p>`)) : '';
    res.forEach(({ date, ops }) => { let ai = !!C.groqKey; ops.forEach(op => { const x = orAiCache[orKey(op)]; if (x?.cat) op.cat = x.cat; else ai = false; }); statPut(date, ops, ai); });
    let none = 0;
    if (missing && !aiErr) { missing.forEach(d => { if (!orStats[d]) { orNone[d] = Date.now(); none++; } }); try { localStorage.setItem(OR_NONE_KEY, JSON.stringify(orNone)); } catch {} }
    if (location.hash === '#or' && orView === 'stats') renderOR();
    if (none) setTimeout(() => document.getElementById('stmsg')?.insertAdjacentHTML('beforeend', `<p class="small muted">${plural(none, 'day')} had no schedule email (holiday or no surgery) — marked as checked.</p>`), 0);
    say(`<p class="small muted">${res.length ? `✓ Loaded ${plural(res.length, 'day')}${C.groqKey ? ' and grouped them by AI' : ''}.` : 'Nothing new: every schedule email in this period is already counted.'}</p>${aiErr ? `<p class="flag">AI grouping stopped (${esc(aiErr)}); the rest are grouped by keywords. Tap Load again later to finish.</p>` : ''}`);
  } catch (e) {
    if (e.status === 401) { Gtok.token = ''; try { localStorage.removeItem('rounds_gtok'); sessionStorage.removeItem('rounds_gtok'); } catch {} Cred.paint(); say('<p class="flag">Google sign-in expired. Tap Load again.</p>'); }
    else say(`<p class="flag">${esc(e.status === 403 ? 'Access denied by Google (check the OAuth setup / test user in Settings).' : e.message)}</p>`);
  } finally { const b = document.getElementById('stload'); if (b) b.disabled = false; }
}

// ---------- ward: rooms / beds (S.ward, synced via the WARD_ID row of ttba_cases) ----------
const roomById = id => S.ward.rooms.find(r => r.id === id);
const isActive = c => !c.archived;
const bedCase = (rid, b) => S.cases.find(c => isActive(c) && c.loc?.room === rid && c.loc?.bed === b);
const saveWard = () => { S.ward.updated = Date.now(); save(); };
// r.rows = beds per row (1–2 rows); beds are numbered on across rows. Older rooms without rows = one row.
const rowsOf = r => (Array.isArray(r.rows) && r.rows.length ? r.rows : [r.beds]);
const ROW_MAX = 20;
const OPEN_KEY = 'trieusnote_ttba_open';
let openRooms = {}; try { openRooms = JSON.parse(localStorage.getItem(OPEN_KEY)) || {}; } catch {}
const dmy = t => new Date(t).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit' });
function newCase(loc) {
  const c = { id: uid(), label: '', bn: { ...PATIENT_DEF }, loc: loc || null, created: Date.now(), updated: Date.now(), status: 'draft', segs: [], form: null, meta: null, todos: [], notes: [] };
  if (loc) c.bn.phong = roomById(loc.room)?.no || '';
  S.cases.push(c); return c;
}
function archiveCase(c) { c.archived = Date.now(); c.lastLoc = c.loc; c.loc = null; touch(c); }
const caseBtn = c => `<button class="case" type="button" data-id="${c.id}"><b>${esc(caseName(c))}</b><span>${esc(caseSub(c)) || '—'}</span><i><span class="st ${c.status}">${STATUS[c.status]}</span></i>${tagsHtml(c)}</button>`;
// one line per bed: number · name, age/sex, tags on one line · counters (open to-dos, notes, DC) with line icons
function bedHtml(r, b) {
  const c = bedCase(r.id, b);
  if (!c) return '';
  const pt = patientOf(c), todo = (c.todos || []).filter(t => !t.done).length, notes = (c.notes || []).length;
  const tags = caseTags(c).filter(([k]) => k !== 'dc');
  const meta = [pt.tuoi, pt.gioi && (pt.gioi === 'nu' ? 'F' : 'M')].filter(Boolean).join(' ');
  return `<div class="bedrow"><button type="button" class="bed${c.discharge ? ' dc' : ''}" data-r="${r.id}" data-b="${b}"><span class="bno">${b}</span>
    <span class="bmain"><span class="bname"><b>${esc(caseName(c))}</b>${meta ? `<small>${esc(meta)}</small>` : ''}</span>${tags.length ? `<span class="tags">${tags.map(([k, l]) => `<em class="tag ${k}">${esc(l)}</em>`).join('')}</span>` : ''}</span>
    <span class="bflags">${c.discharge ? '<em class="dcpill" title="Discharged">DC</em>' : ''}${todo ? `<i title="Open to-dos">${ICON.todo}${todo}</i>` : ''}${notes ? `<i class="nt" title="Notes">${ICON.note}${notes}</i>` : ''}</span></button><button type="button" class="bmore" data-id="${c.id}" aria-label="More for ${esc(caseName(c))}">⋯</button></div>`;
}
function renderWard() {
  const rooms = S.ward.rooms;
  $app.innerHTML = `${appTabs('ward')}
    ${Cred.banner()}
    ${rooms.length ? rooms.map(r => {
      const n = Array.from({ length: r.beds }, (_, i) => bedCase(r.id, i + 1)).filter(Boolean).length;
      const rs = rowsOf(r); let k = 0;
      const row = n => {
        const nos = Array.from({ length: n }, () => ++k), free = nos.filter(x => !bedCase(r.id, x));
        return nos.map(x => bedHtml(r, x)).join('') + (free.length ? `<div class="bfree"><span>Empty</span>${free.map(x => `<button type="button" class="bed free" data-r="${r.id}" data-b="${x}" aria-label="Empty bed ${x}">${x}</button>`).join('')}</div>` : '');
      };
      return `<details class="room" data-r="${r.id}"${openRooms[r.id] === false ? '' : ' open'}><summary><span><b>Room ${esc(r.no)}</b></span><span class="occ">${n}/${r.beds}</span></summary>
        <div class="rrows${rs.length > 1 ? ' two' : ''}">${rs.map((x, i) => `<div class="brow">${rs.length > 1 ? `<span class="rlab">Row ${i + 1}</span>` : ''}<div class="beds">${row(x)}</div></div>`).join('')}</div></details>`;
    }).join('') : '<div class="notice"><b>Set up your ward:</b> tap <b>+ Set up rooms</b> and say or type the layout, e.g. “Phòng 201 đến 205, mỗi phòng 6 giường chia 2 dãy”. Then tap a bed and speak, e.g. “Giường này có bệnh nhân mới, tên …, 68 tuổi”.</div>'}
    <button class="ghost" type="button" id="editrooms">${rooms.length ? 'Edit ward layout' : '+ Set up rooms'}</button>
    ${S.ward.rooms.length ? '<p class="small muted" style="margin:0">Tip: tap ⋯ (or touch and hold a patient) to edit, discharge, archive or delete.</p>' : ''}
`;
  $app.querySelectorAll('details.room[data-r]').forEach(d => d.addEventListener('toggle', () => { openRooms[d.dataset.r] = d.open; try { localStorage.setItem(OPEN_KEY, JSON.stringify(openRooms)); } catch {} }));
  wireTabs();
  $app.querySelectorAll('.bed').forEach(b => {
    b.onclick = () => { if (b.dataset.held) { delete b.dataset.held; return; } go(`bed/${b.dataset.r}/${b.dataset.b}`); };
    const c = bedCase(b.dataset.r, +b.dataset.b); if (c) onHold(b, () => quickEdit(c));
  });
  $app.querySelectorAll('.bmore').forEach(b => (b.onclick = () => { const c = caseById(b.dataset.id); if (c) quickEdit(c); }));
  document.getElementById('editrooms').onclick = () => go('layout');
}
/** Touch and hold (or right-click) el → fn(); the click that follows the hold is swallowed by the caller via el.dataset.held. */
function onHold(el, fn) {
  let t = null, x0 = 0, y0 = 0;
  const cancel = () => { clearTimeout(t); t = null; };
  // pointerdown first drops a flag left by an earlier hold whose click never came
  el.addEventListener('pointerdown', e => { delete el.dataset.held; x0 = e.clientX; y0 = e.clientY; cancel(); t = setTimeout(() => { t = null; el.dataset.held = 1; navigator.vibrate?.(15); fn(); }, 550); });
  el.addEventListener('pointermove', e => { if (t && Math.hypot(e.clientX - x0, e.clientY - y0) > 10) cancel(); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => el.addEventListener(ev, cancel));
  el.addEventListener('contextmenu', e => { e.preventDefault(); cancel(); el.dataset.held = 1; fn(); });
}
/** Touch-and-hold a patient line on the Ward: edit name, age and sex in place (names are typed here, never dictated). */
function quickEdit(c) {
  document.querySelector('.qe')?.remove();
  const pt = patientOf(c), box = document.createElement('div');
  box.className = 'qe'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Edit patient');
  box.innerHTML = `<form class="card qe-in" autocomplete="off">
    <b>Edit patient</b>
    <label class="lbl">Full name<input name="ten" value="${esc(pt.ten)}" autocapitalize="words"></label>
    <div class="frow"><label class="lbl">Age<input name="tuoi" type="number" inputmode="numeric" min="0" max="120" value="${esc(pt.tuoi)}"></label>
      <label class="lbl">Sex<select name="gioi">${[['', '—'], ['nam', 'Male'], ['nu', 'Female']].map(([v, l]) => `<option value="${v}"${pt.gioi === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <div class="row"><button type="submit" class="grow">Save</button><button type="button" class="ghost" id="qeopen">Open bed</button><button type="button" class="ghost" id="qex">Cancel</button></div>
    <div class="row qe-more">${c.discharge ? '' : '<button type="button" class="ghost grow" id="qedc">Discharge</button>'}<button type="button" class="ghost grow" id="qearch">Archive (free the bed)</button></div>
    <button type="button" class="danger" id="qedel">Delete patient</button>
  </form>`;
  document.body.append(box);
  const f = box.querySelector('form'), close = () => box.remove();
  box.onclick = e => { if (e.target === box) close(); };
  box.querySelector('#qex').onclick = close;
  box.querySelector('#qedc')?.addEventListener('click', () => { c.discharge = { at: Date.now(), note: '' }; touch(c); close(); toast('Marked as discharged'); route(); });
  box.querySelector('#qearch').onclick = () => { archiveCase(c); close(); toast(`${caseName(c)} archived — see Records`); route(); };
  box.querySelector('#qedel').onclick = () => {
    if (!confirm(`Permanently delete ${caseName(c)} and the whole record${c._s ? ' (also on Supabase)' : ''}? This cannot be undone.`)) return;
    forget(c.id); close(); toast('Patient deleted'); route();
  };
  box.querySelector('#qeopen').onclick = () => { close(); if (c.loc) go(`bed/${c.loc.room}/${c.loc.bed}`); };
  f.onsubmit = e => {
    e.preventDefault();
    const fd = new FormData(f);
    c.bn = { ...patientOf(c), ten: String(fd.get('ten') || '').trim(), tuoi: String(fd.get('tuoi') || '').trim(), gioi: String(fd.get('gioi') || '') };
    touch(c); close(); toast('Saved'); route();
  };
  setTimeout(() => f.ten.focus(), 50);
}
// Records tab: cases without a bed, archive, sample case
// Records tab: patients who were discharged (still in a bed or not) or archived; filter + search
const REC = { f: 'all', q: '' };
const recDate = c => c.archived || c.discharge?.at || c.updated;
const fold = x => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
function recList() {
  const all = S.cases.filter(c => c.archived || c.discharge);
  const n = { all: all.length, dc: all.filter(c => c.discharge && !c.archived).length, arch: all.filter(c => c.archived).length };
  const q = fold(REC.q.trim());
  const list = all.filter(c => REC.f === 'all' || (REC.f === 'dc' ? c.discharge && !c.archived : c.archived))
    .filter(c => !q || fold([caseName(c), caseSub(c), ...caseTags(c).map(t => t[1])].join(' ')).includes(q))
    .sort((a, b) => recDate(b) - recDate(a));
  return { n, list };
}
function renderRecords() {
  const { n } = recList();
  $app.innerHTML = `${appTabs('records')}
    <div class="recbar">
      <div class="chips" role="tablist">${[['all', 'All'], ['dc', 'Discharged'], ['arch', 'Archived']].map(([k, l]) => `<button type="button" role="tab" data-f="${k}" aria-selected="${REC.f === k}">${l} <small>${n[k]}</small></button>`).join('')}</div>
      <input id="recq" type="search" placeholder="Search name or tag" value="${esc(REC.q)}" autocomplete="off" spellcheck="false">
    </div>
    <div class="cases" id="reclist"></div>
    <p class="muted small">Touch and hold a patient to delete. Discharged patients still in a bed stay on the Ward until archived (touch and hold → Archive). ${syncLine()}${C.keepDays > 0 ? `; archived cases are deleted after ${C.keepDays} days without edits` : ''}.</p>`;
  wireTabs();
  const draw = () => {
    const { list } = recList();
    const box = document.getElementById('reclist');
    box.innerHTML = list.map(c => caseBtn(c).replace('<button class="case"', `<button class="case${c.archived ? '' : ' dcnow'}"`)).join('') || `<p class="empty">${REC.q ? 'No match.' : 'Nothing here yet.'}</p>`;
    box.querySelectorAll('.case').forEach(b => {
      b.onclick = () => { if (b.dataset.held) { delete b.dataset.held; return; } go('case/' + b.dataset.id); };
      onHold(b, () => setTimeout(() => {
        const c = caseById(b.dataset.id); if (!c) return;
        if (!confirm(`Permanently delete ${caseName(c)} and the whole record${c._s ? ' (also on Supabase)' : ''}? This cannot be undone.`)) return;
        forget(c.id); toast('Patient deleted'); renderRecords();
      }, 30));
    });
  };
  $app.querySelectorAll('.chips [data-f]').forEach(b => (b.onclick = () => { REC.f = b.dataset.f; $app.querySelectorAll('.chips [data-f]').forEach(x => x.setAttribute('aria-selected', x === b)); draw(); }));
  document.getElementById('recq').oninput = e => { REC.q = e.target.value; draw(); };
  draw();
}

// --- ward layout: edit by hand or by a spoken/typed sentence (the AI returns the whole new layout into the table; check, then Save) ---
const LAYOUT_SCHEMA = { type: 'object', properties: {
  hieu: { type: 'string' },
  rooms: { type: 'array', items: { type: 'object', properties: { no: { type: 'string' }, cu: { type: 'string' }, rows: { type: 'array', items: { type: 'integer' } } }, required: ['no', 'cu', 'rows'], additionalProperties: false } },
}, required: ['hieu', 'rooms'], additionalProperties: false };
const LAYOUT_SYSTEM = `Bạn giúp bác sĩ sắp xếp sơ đồ các phòng bệnh mình phụ trách. Đầu vào: sơ đồ hiện tại (JSON, đúng thứ tự hiển thị) và một câu lệnh (chữ từ nhận dạng giọng nói tiếng Việt, có thể sai chính tả, thiếu dấu câu).
Trả về TOÀN BỘ sơ đồ mới sau khi làm theo câu lệnh, theo thứ tự hiển thị mong muốn ("rooms"). Mỗi phòng:
- no = số phòng (chỉ số/ký hiệu, vd "201", "3A"; không có tên phòng).
- cu = số phòng trong sơ đồ hiện tại nếu đây là phòng đã có (kể cả khi đổi số: "đổi phòng 203 thành 213" → no "213", cu "203"); phòng mới = "".
- rows = số giường của từng dãy, 1 hoặc 2 dãy, mỗi dãy 1–${ROW_MAX} giường. Vd [3,3] = 2 dãy mỗi dãy 3 giường; [4] = 1 dãy 4 giường; "6 giường, dãy trái 4 dãy phải 2" = [4,2]. Nói tổng số giường chia 2 dãy mà số lẻ thì dãy đầu nhiều hơn. Không nói số dãy thì 1 dãy.
Hiểu các cách nói: "phòng 201 đến 205" = 201, 202, 203, 204, 205; "mỗi phòng 6 giường" áp cho các phòng vừa nói; "bỏ/xóa phòng 204"; "thêm phòng 210"; "đưa phòng 205 lên đầu", "xếp theo số tăng dần", "đổi chỗ phòng 201 và 202"; "phòng 203 thêm 1 giường" (thêm vào dãy cuối).
Phòng không được nhắc tới giữ nguyên số giường, số dãy và thứ tự tương đối. Không bịa phòng. "hieu" = một câu tiếng Việt tóm tắt thay đổi; chỗ nào không rõ thì nói ra ở đó và giữ nguyên phần đó.`;
async function interpretLayout(rows, text) {
  const cur = JSON.stringify(rows.filter(r => r.no).map(r => ({ no: r.no, rows: rowsOf(r) })));
  return (await llmJSON({ name: 'ward_layout', system: LAYOUT_SYSTEM, content: `Sơ đồ hiện tại: ${cur}\nCâu lệnh của bác sĩ:\n${text}`, schema: LAYOUT_SCHEMA, effort: 'low', max_tokens: 4000 })).out;
}
const clampRow = x => Math.min(ROW_MAX, Math.max(1, parseInt(x, 10) || 1));
function renderLayout() {
  let rows = S.ward.rooms.map(r => ({ ...r, rows: [...rowsOf(r)] })), hieu = '';
  const draw = () => {
    $app.innerHTML = `<button class="back" type="button" id="back">‹ Ward</button><h2>Ward layout</h2>
      <div class="card cmd">
        <b>Say or type the layout</b>
        <textarea id="laytxt" rows="3" placeholder="“Phòng 201 đến 205, mỗi phòng 6 giường chia 2 dãy” · “Phòng 203 chỉ có 4 giường một dãy” · “Bỏ phòng 204, đưa phòng 205 lên đầu”"></textarea>
        <div class="row">${canDictate() ? `<button type="button" class="ghost" id="laymic">${ICON.mic} Speak</button>` : ''}<button type="button" class="grow" id="laygo">Understand →</button></div>
        <p class="small muted" style="margin:0">The AI fills in the table below; check it, then tap Save. Rooms have a number only; each room has 1 or 2 rows of beds, numbered on from row 1.</p>
      </div>
      ${hieu ? `<div class="notice small"><b>Understood:</b> <span lang="vi">${esc(hieu)}</span></div>` : ''}
      <div class="card set"><div class="room-hd small muted"><span>Room</span><span>Row 1 beds</span><span>Row 2 beds</span></div><div class="rooms-ed">${rows.map((r, i) => `<div class="room-ed${r.chg ? ' chg' : ''}" data-i="${i}">
        <input name="no" value="${esc(r.no)}" placeholder="201" aria-label="Room number">
        <input name="r1" type="number" inputmode="numeric" min="1" max="${ROW_MAX}" value="${r.rows[0] || 1}" aria-label="Beds in row 1">
        <input name="r2" type="number" inputmode="numeric" min="0" max="${ROW_MAX}" value="${r.rows[1] || ''}" placeholder="—" aria-label="Beds in row 2 (blank = one row)">
        <button type="button" class="ghost up" aria-label="Move up"${i ? '' : ' disabled'}>↑</button>
        <button type="button" class="ghost del" aria-label="Remove room">✕</button></div>`).join('') || '<p class="muted small">No rooms yet.</p>'}</div>
        <button type="button" class="ghost" id="addroom">+ Add room</button>
        <button type="button" id="saverooms">Save</button>
        <p class="small muted" style="margin:0">Row 2 blank = one row. A bed that still has a patient cannot be removed: archive the patient first.</p></div>`;
    const read = () => $app.querySelectorAll('.room-ed').forEach(el => {
      const r = rows[+el.dataset.i], v = n => el.querySelector(`[name=${n}]`).value;
      r.no = v('no').trim(); r.rows = [clampRow(v('r1')), ...(parseInt(v('r2'), 10) > 0 ? [clampRow(v('r2'))] : [])];
    });
    document.getElementById('back').onclick = () => go('ward');
    document.getElementById('addroom').onclick = () => { read(); rows.push({ id: uid(), no: '', rows: [4] }); draw(); $app.querySelector('.room-ed:last-child [name=no]')?.focus(); };
    $app.querySelectorAll('.room-ed .del').forEach(b => (b.onclick = () => { read(); rows.splice(+b.closest('.room-ed').dataset.i, 1); draw(); }));
    $app.querySelectorAll('.room-ed .up').forEach(b => (b.onclick = () => { read(); const i = +b.closest('.room-ed').dataset.i; [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; draw(); }));
    const $t = document.getElementById('laytxt');
    wireMic(document.getElementById('laymic'), $t);
    document.getElementById('laygo').onclick = async () => {
      const text = await micText($t); if (!text) return toast('Say or type the layout first');
      read(); const busy = busyBox('The AI is reading the layout…');
      try {
        const out = await interpretLayout(rows, text), used = new Set();
        rows = out.rooms.filter(x => String(x.no).trim()).map(x => {
          const no = String(x.no).trim(), old = rows.find(r => !used.has(r.id) && r.no && (r.no === (x.cu || '').trim() || r.no === no));
          const rs = (x.rows || []).slice(0, 2).map(clampRow); const n = { id: old ? old.id : uid(), no, rows: rs.length ? rs : [1] };
          if (old) used.add(old.id);
          n.chg = !old || old.no !== no || old.rows.join() !== n.rows.join(); return n;
        });
        hieu = out.hieu || ''; draw(); toast('Check the table, then tap Save');
      } catch (e) { toast(apiError(e)); } finally { busy.remove(); }
    };
    document.getElementById('saverooms').onclick = () => {
      read(); rows = rows.filter(r => r.no);
      const nos = rows.map(r => r.no); if (new Set(nos).size !== nos.length) return toast('Two rooms have the same number');
      const final = rows.map(r => ({ id: r.id, no: r.no, rows: r.rows, beds: r.rows.reduce((a, b) => a + b, 0) }));
      const moved = S.cases.filter(c => isActive(c) && c.loc && !final.some(r => r.id === c.loc.room && c.loc.bed <= r.beds));
      // every patient must stay in a bed: refuse a layout that removes an occupied bed
      if (moved.length) return alert(`Cannot save: these beds still have a patient —\n${moved.map(c => `Room ${roomById(c.loc.room)?.no || '?'} · Bed ${c.loc.bed}: ${caseName(c)}`).join('\n')}\n\nArchive or discharge them first (touch and hold the patient on the Ward), then remove the bed.`);
      S.ward.rooms = final; S.cases.forEach(c => { if (c.loc) { const r = roomById(c.loc.room); if (r && patientOf(c).phong !== r.no) { c.bn = { ...patientOf(c), phong: r.no }; touch(c); } } });
      saveWard(); toast('Ward layout saved'); go('ward');
    };
  };
  draw();
}

// Case summary sheet (bed page): the template sections in order; missing sections are left blank.
function summaryHtml(c) {
  const pt = patientOf(c), e = egfr(pt), f = c.form || {}, loose = (c.segs || []).filter(x => x.text.trim() && (!c.meta || c.segs.indexOf(x) >= (c.meta.segCount || 0)));
  const who = [pt.gioi && (pt.gioi === 'nu' ? 'Female' : 'Male'), pt.tuoi && pt.tuoi + ' y', pt.can_nang && pt.can_nang + ' kg', e != null && `eGFR ${Math.round(e)}`].filter(Boolean).join(' · ');
  const sec = (title, body, key) => `<section class="sx${body ? '' : ' blank'}"${key ? ` data-k="${key}"` : ''}><h4>${title}</h4>${body ? `<div lang="vi">${body}</div>` : '<i class="gap"></i>'}</section>`;
  const txt = v => (v || '').trim() ? esc(v.trim()).replace(/\n/g, '<br>') : '';
  return `<div class="card sheet">
    <div class="sheet-h"><div><b>${esc(caseName(c))}</b><small>${esc(who) || '—'}</small></div>${tagsHtml(c)}</div>
    ${c.discharge ? `<p class="dcline">Discharged ${dmy(c.discharge.at)}${c.discharge.note ? ' — ' + esc(c.discharge.note) : ''} <button type="button" class="linkbtn" id="undc">undo</button></p>` : ''}
    ${(c.todos || []).length ? `<div class="sx todo"><h4>To do</h4><ul class="todos">${c.todos.map(t => `<li class="${t.done ? 'done' : ''}"><label><input type="checkbox" data-t="${t.id}"${t.done ? ' checked' : ''}> ${esc(t.text)}</label><button type="button" class="linkbtn" data-dt="${t.id}" aria-label="Delete">✕</button></li>`).join('')}</ul></div>` : ''}
    ${(c.notes || []).length ? `<div class="sx note"><h4>Notes</h4><ul class="todos">${c.notes.map(n => `<li><span>${ICON.note} ${esc(n.text)} <small class="muted">${dmy(n.at)}</small></span><button type="button" class="linkbtn" data-dn="${n.id}" aria-label="Delete">✕</button></li>`).join('')}</ul></div>` : ''}
    <div class="sheet-t"><b>Case summary</b>${c.form ? `<small class="muted">organised ${c.meta?.at ? fmtTime(c.meta.at) : ''}</small>` : '<small class="muted">not organised yet</small>'}</div>
    ${FIELDS.filter(([k]) => k !== 'nguoi_benh').map(([k, , , t]) => sec(esc(t), txt(f[k]), k)).join('')}
    ${loose.length ? `<div class="sx loose"><h4>Dictated, not organised yet (${loose.length})</h4><ul>${loose.map(x => `<li lang="vi">${x.topic ? `<em class="tag">${esc(TOPIC_EN[x.topic])}</em> ` : ''}${esc(x.text.trim())}</li>`).join('')}</ul></div>` : ''}
  </div>`;
}
// --- bed page: case summary + natural-language voice commands ---
const CMD_TYPES = { admit: 'Admit new patient', replace: 'Replace patient (current → archive)', discharge: 'Discharge', update: 'Update patient info', clinical: 'Add to medical record', todo: 'To do', note: 'Note / caution' };
const CMD_SCHEMA = { type: 'object', properties: {
  hieu: { type: 'string' },
  actions: { type: 'array', items: { type: 'object', properties: {
    type: { type: 'string', enum: Object.keys(CMD_TYPES) },
    ten: { type: 'string' }, tuoi: { type: 'string' }, gioi: { type: 'string', enum: ['', 'nam', 'nu'] }, can_nang: { type: 'string' },
    dtd: { type: 'string', enum: ['', 'co', 'khong'] }, bmv: { type: 'string', enum: ['', 'co', 'khong'] }, creatinin: { type: 'string' },
    benh_nen_khac: { type: 'string' }, text: { type: 'string' }, topic: { type: 'string', enum: TOPICS.map(t => t[0]) },
  }, required: ['type', 'ten', 'tuoi', 'gioi', 'can_nang', 'dtd', 'bmv', 'creatinin', 'benh_nen_khac', 'text', 'topic'], additionalProperties: false } },
}, required: ['hieu', 'actions'], additionalProperties: false };
const CMD_SYSTEM = `Bạn là trợ lý quản lý giường bệnh cho bác sĩ phẫu thuật mạch máu tại Việt Nam. Đầu vào là một câu lệnh bác sĩ nói về MỘT giường (chữ từ nhận dạng giọng nói tiếng Việt, có thể sai chính tả, thiếu dấu câu) và trạng thái hiện tại của giường.
Hãy tách câu lệnh thành các hành động (mảng "actions", đúng thứ tự cần làm):
- "admit": giường đang trống, có bệnh nhân mới. Điền ten (viết hoa chữ cái đầu mỗi từ), tuoi (số), gioi ("nam"/"nu"), can_nang (kg, số), các bệnh nền nếu nói tới.
- "replace": giường ĐANG có bệnh nhân và câu lệnh nói giường này có bệnh nhân mới / đổi bệnh nhân khác → bệnh nhân cũ chuyển lưu trữ; điền thông tin bệnh nhân mới như admit.
- "discharge": bệnh nhân hiện tại xuất viện (hôm nay hoặc ngày được nói). text = ghi chú kèm theo (vd hẹn tái khám, thuốc về), "" nếu không có.
- "update": bổ sung/sửa thông tin hành chính hoặc bệnh nền của bệnh nhân hiện tại (tuổi, cân nặng, giới, đái tháo đường, bệnh mạch vành mạn đã can thiệp (đặt stent/PCI hoặc CABG), creatinin, bệnh nền khác). Chỉ điền trường được nói tới, còn lại "".
- "clinical": thông tin chuyên môn đưa vào bệnh án (triệu chứng, vết loét ở vị trí…, nhiễm trùng…, kết quả cận lâm sàng, diễn biến, thủ thuật đã làm). text = câu bệnh án ngắn gọn, chuẩn thuật ngữ y khoa tiếng Việt; topic = chủ đề phù hợp nhất (benh_su, tien_su, kham, mach_mau, cls, cd, dieu_tri, ra_vien hoặc "").
- "todo": việc cần làm (xét nghiệm, chụp, hội chẩn, thay băng, gọi người nhà…). Mỗi việc một action, text ngắn gọn bắt đầu bằng động từ.
- "note": lưu ý cần nhớ nhưng không phải việc cần làm (dị ứng, nguy cơ té ngã, nhịn ăn, người nhà…).
Quy tắc: dtd/bmv = "co" hoặc "khong" chỉ khi được nói tới, còn lại "". creatinin đổi ra µmol/L, chỉ ghi số. benh_nen_khac = các bệnh nền khác (ngoài đái tháo đường, bệnh mạch vành) bằng thuật ngữ y khoa TIẾNG ANH chuẩn (như trong problem list), cách nhau bằng dấu phẩy, vd "Hypertension, Heart failure, Atrial fibrillation". Một bệnh nền mới vừa là "update" (để gắn thẻ) — không cần thêm "clinical" trừ khi có chi tiết chuyên môn. Không bịa thông tin. Trường không dùng để "". Họ tên đã được app thay bằng [TÊN] (bệnh nhân đang nằm giường) và [TÊN MỚI] (bệnh nhân được nói tên trong câu lệnh; người khác là [TÊN 2], [TÊN 3]…): khi admit/replace mà câu lệnh có [TÊN MỚI] thì ten = "[TÊN MỚI]"; giữ nguyên các chỗ này, không đoán tên thật. "hieu" = một câu tiếng Việt tóm tắt bạn đã hiểu gì; nếu có phần không rõ thì nói ở đó.`;
async function interpret(rid, b, text) {
  const r = roomById(rid), c = bedCase(rid, b), pt = c && patientOf(c);
  const st = c ? `đang có bệnh nhân: ${pt.ten ? NAME_NOW : '(chưa có tên)'}${pt.tuoi ? ', ' + pt.tuoi + ' tuổi' : ''}${pt.gioi ? ', ' + (pt.gioi === 'nu' ? 'nữ' : 'nam') : ''}${c.discharge ? ', đã ghi xuất viện' : ''}` : 'trống';
  const g = glossaryText();
  const m = maskNames(text, [pt?.ten]);
  const content = `Hôm nay: ${new Date().toLocaleDateString('vi-VN')}. Phòng ${r.no}, giường ${b}. Trạng thái giường: ${st}.\n${g ? `Từ điển cá nhân (cách đọc = cách viết):\n${g}\n` : ''}Câu lệnh của bác sĩ:\n${m.text}`;
  const out = (await llmJSON({ name: 'bed_command', system: CMD_SYSTEM, content, schema: CMD_SCHEMA, effort: 'low', max_tokens: 3000 })).out;
  const back = x => unmask(x, pt?.ten, m.found);
  out.hieu = back(out.hieu);
  out.actions.forEach(a => { a.ten = back(a.ten); a.text = back(a.text); a.benh_nen_khac = back(a.benh_nen_khac); });
  return out;
}
function applyPatientFields(c, a, rid) {
  const b = patientOf(c), yn = v => (v === 'co' ? true : v === 'khong' ? false : undefined);
  for (const [k, f] of [['ten', 'ten'], ['tuoi', 'tuoi'], ['gioi', 'gioi'], ['can_nang', 'can_nang'], ['creatinin', 'creat']]) if ((a[k] || '').trim()) b[f] = a[k].trim();
  if (yn(a.dtd) !== undefined) b.dtd = yn(a.dtd);
  if (yn(a.bmv) !== undefined) b.bmv = yn(a.bmv);
  const more = enTerms((a.benh_nen_khac || '').split(/[,;]/).map(s => s.trim()).filter(Boolean));
  if (more.length) b.khac = [...new Set([...(b.khac || []), ...more])];
  if (rid) b.phong = roomById(rid)?.no || b.phong;
  c.bn = b;
}
const PRIO = { replace: 0, admit: 0, update: 1, discharge: 2, clinical: 3, todo: 4, note: 5 };
function applyActions(rid, b, acts) {
  let c = bedCase(rid, b); const now = Date.now(), done = [];
  for (const a of [...acts].sort((x, y) => PRIO[x.type] - PRIO[y.type])) {
    if (a.type === 'admit' || a.type === 'replace') {
      if (c) { archiveCase(c); done.push('archived ' + caseName(c)); }
      c = newCase({ room: rid, bed: b }); applyPatientFields(c, a, rid); done.push('admitted'); continue;
    }
    if (!c) { if (a.type === 'update') { c = newCase({ room: rid, bed: b }); applyPatientFields(c, a, rid); continue; } done.push(`skipped “${CMD_TYPES[a.type]}” (bed is empty)`); continue; }
    c.todos ||= []; c.notes ||= [];
    if (a.type === 'update') applyPatientFields(c, a, rid);
    else if (a.type === 'discharge') c.discharge = { at: now, note: (a.text || '').trim() };
    else if (a.type === 'clinical' && a.text.trim()) { c.segs.push({ id: uid(), at: now, topic: a.topic || '', text: a.text.trim(), src: 'cmd' }); c.status = c.form ? 'review' : 'draft'; }
    else if (a.type === 'todo' && a.text.trim()) c.todos.push({ id: uid(), text: a.text.trim(), done: false, at: now });
    else if (a.type === 'note' && a.text.trim()) c.notes.push({ id: uid(), text: a.text.trim(), at: now });
  }
  if (c) touch(c); else save();
  return done;
}
function actionForm(a, i, cur) {
  const f = (k, l, extra = '') => `<label class="lbl">${l}<input data-f="${k}" value="${esc(a[k])}" ${extra}></label>`;
  const yn = (k, l) => `<label class="lbl">${l}<select data-f="${k}">${[['', '—'], ['co', 'Yes'], ['khong', 'No']].map(([v, t]) => `<option value="${v}"${a[k] === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
  const who = ['admit', 'replace', 'update'].includes(a.type);
  return `<div class="act" data-i="${i}"><label class="act-h"><input type="checkbox" checked> <b>${CMD_TYPES[a.type]}</b>${a.type === 'replace' && cur ? ` <small>— ${esc(caseName(cur))} → archive</small>` : ''}</label>
    ${who ? `<div class="frow">${f('ten', 'Full name')}${f('tuoi', 'Age', 'inputmode="numeric"')}
      <label class="lbl">Sex<select data-f="gioi">${[['', '—'], ['nam', 'Male'], ['nu', 'Female']].map(([v, t]) => `<option value="${v}"${a.gioi === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      ${f('can_nang', 'Weight (kg)', 'inputmode="decimal"')}${yn('dtd', 'Diabetes')}${yn('bmv', 'CAD s/p PCI/CABG')}${f('creatinin', 'Creatinine (µmol/L)', 'inputmode="decimal"')}${f('benh_nen_khac', 'Other comorbidities')}</div>` : ''}
    ${a.type === 'clinical' ? `<label class="lbl">Topic<select data-f="topic">${TOPICS.map(([k, , l]) => `<option value="${k}"${a.topic === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
    ${['discharge', 'clinical', 'todo', 'note'].includes(a.type) ? `<textarea data-f="text" rows="2" placeholder="${a.type === 'discharge' ? 'Discharge note (optional)' : ''}">${esc(a.text)}</textarea>` : ''}</div>`;
}
const cmdDraft = {};
function renderBed(rid, b) {
  const r = roomById(rid); if (!r || b > r.beds) return go('ward');
  let pending = null;
  const draw = () => {
    const cur = bedCase(rid, b), pt = cur && patientOf(cur);
    $app.innerHTML = `<div class="row"><button class="back" type="button" id="back">‹ Ward</button></div>
      <h2>Room ${esc(r.no)} · Bed ${b}</h2>
      ${cur ? `${summaryHtml(cur)}
      <div class="row sheet-act"><button type="button" class="grow" id="open">${cur.form ? 'Edit summary →' : 'Open record →'}</button>${cur.discharge ? '' : '<button type="button" class="ghost" id="dc">Discharge</button>'}<button type="button" class="ghost" id="arch">Archive</button></div>` : `<div class="card bedpt"><p class="muted" style="margin:0">Empty bed.</p><button type="button" class="ghost" id="manual">Admit manually</button></div>`}
      <div id="cmdprev"></div>
      <p class="small muted" style="margin:0">Command bar below: speak or type, e.g. “Bệnh nhân mới, 68 tuổi, đái tháo đường” · “Xuất viện hôm nay” · “Loét gót chân phải 2 cm” · “Cần làm siêu âm Doppler”. The AI shows the changes to check before anything is saved; names are replaced by [TÊN] before sending.</p>`;
    document.getElementById('back').onclick = () => go('ward');
    if (cur) {
      document.getElementById('open').onclick = () => go('case/' + cur.id);
      $app.querySelectorAll('.sheet .sx[data-k]').forEach(x => (x.onclick = () => go(`case/${cur.id}/${cur.form ? 'review' : 'record'}`)));
      document.getElementById('dc')?.addEventListener('click', () => { cur.discharge = { at: Date.now(), note: '' }; touch(cur); draw(); });
      document.getElementById('undc')?.addEventListener('click', () => { delete cur.discharge; touch(cur); draw(); });
      document.getElementById('arch').onclick = () => { if (confirm(`Move ${caseName(cur)} to the archive and free this bed?`)) { archiveCase(cur); draw(); } };
      $app.querySelectorAll('[data-t]').forEach(x => (x.onchange = () => { const t = cur.todos.find(y => y.id === x.dataset.t); t.done = x.checked; touch(cur); draw(); }));
      $app.querySelectorAll('[data-dt]').forEach(x => (x.onclick = () => { cur.todos = cur.todos.filter(y => y.id !== x.dataset.dt); touch(cur); draw(); }));
      $app.querySelectorAll('[data-dn]').forEach(x => (x.onclick = () => { cur.notes = cur.notes.filter(y => y.id !== x.dataset.dn); touch(cur); draw(); }));
    } else document.getElementById('manual').onclick = () => { const n = newCase({ room: rid, bed: b }); save(); go('case/' + n.id + '/record'); };
    if (pending) drawPreview();
  };
  // fixed command bar (kept across redraws; route() removes .dock when leaving the page)
  document.querySelector('.dock')?.remove();
  const bar = document.createElement('div');
  bar.className = 'dock cmdbar';
  bar.innerHTML = `<div class="cmdin"><textarea id="cmdtxt" rows="1" placeholder="Command for bed ${b}…" aria-label="Command for this bed"></textarea>${canDictate() ? `<button type="button" class="ghost" id="cmdmic" aria-label="Dictate a command">${ICON.mic}</button>` : ''}<button type="button" id="cmdgo">Go</button></div>`;
  document.body.append(bar);
  const $t = bar.querySelector('#cmdtxt'), $mic = bar.querySelector('#cmdmic');
  const key = rid + '/' + b, fit = () => { $t.style.height = 'auto'; $t.style.height = Math.min($t.scrollHeight + 2, 120) + 'px'; $t.style.overflowY = $t.scrollHeight > 118 ? 'auto' : 'hidden'; };
  $t.value = cmdDraft[key] || ''; // a sync redraw must not lose a half-typed command
  $t.addEventListener('input', () => { cmdDraft[key] = $t.value; fit(); });
  fit();
  wireMic($mic, $t, ICON.mic, ICON.stop);
  bar.querySelector('#cmdgo').onclick = async () => {
    const text = await micText($t); if ($mic) { $mic.classList.remove('on'); $mic.innerHTML = ICON.mic; }
    if (!text) return toast('Say or type a command first');
    const busy = busyBox('The AI is reading the command…');
    try { pending = await interpret(rid, b, text); pending.text = text; $t.value = ''; delete cmdDraft[key]; fit(); drawPreview(); }
    catch (e) { toast(apiError(e)); } finally { busy.remove(); }
  };
  const drawPreview = () => {
    const box = document.getElementById('cmdprev'), cur = bedCase(rid, b);
    if (!pending.actions.length) { box.innerHTML = `<div class="notice">${esc(pending.hieu || 'Nothing to change.')}</div>`; return; }
    box.innerHTML = `<div class="card cmdprev"><p class="small" style="margin:0"><b>Understood:</b> <span lang="vi">${esc(pending.hieu)}</span></p>
      ${pending.actions.map((a, i) => actionForm(a, i, cur)).join('')}
      <div class="row"><button type="button" class="grow" id="apply">Apply</button><button type="button" class="ghost" id="cancel">Cancel</button></div></div>`;
    box.scrollIntoView({ block: 'start', behavior: 'smooth' });
    box.querySelector('#cancel').onclick = () => { pending = null; box.innerHTML = ''; };
    box.querySelector('#apply').onclick = () => {
      const acts = [];
      box.querySelectorAll('.act').forEach(el => {
        if (!el.querySelector('.act-h input').checked) return;
        const a = { ...pending.actions[+el.dataset.i] };
        el.querySelectorAll('[data-f]').forEach(x => (a[x.dataset.f] = x.value));
        acts.push(a);
      });
      const msgs = applyActions(rid, b, acts);
      pending = null; toast('Applied' + (msgs.filter(m => m.startsWith('skipped')).length ? ' — ' + msgs.filter(m => m.startsWith('skipped')).join('; ') : ''));
      draw();
    };
  };
  draw();
}

// ---------- one case ----------
function renderCase(c, tab) {
  $app.innerHTML = `
    <div class="casehead">
      <div class="row"><button class="back" type="button" id="back">${c.loc ? '‹ Bed' : c.archived || c.discharge ? '‹ Records' : '‹ Ward'}</button><button class="back delcase" type="button" id="delcase">Delete case</button></div>
      ${patientForm(c)}
      <div class="tabs" role="tablist">${[['record', 'Record'], ['review', 'Review'], ['heparin', 'Heparin'], ['export', 'Export']].map(([k, l]) => `<button type="button" role="tab" data-t="${k}" aria-selected="${k === tab}">${l}</button>`).join('')}</div>
    </div>
    <div id="pane" style="display:grid;gap:12px"></div>`;
  document.getElementById('back').onclick = () => go(c.loc ? `bed/${c.loc.room}/${c.loc.bed}` : c.archived || c.discharge ? 'records' : '');
  document.getElementById('delcase').onclick = () => { if (confirm(`Permanently delete "${caseName(c)}"${c._s ? ' (also on Supabase)' : ''}?`)) { forget(c.id); go('ward'); } };
  wirePatientForm(c, $app.querySelector('.casehead'));
  $app.querySelectorAll('.tabs [data-t]').forEach(b => (b.onclick = () => go(`case/${c.id}/${b.dataset.t}`)));
  document.querySelector('.dock')?.remove();
  ({ record: paneRecord, review: paneReview, heparin: paneHeparin, export: paneExport })[tab](c, document.getElementById('pane'));
}

// --- Ghi ---
function paneRecord(c, $p) {
  let topic = '';
  $p.innerHTML = `
    <div class="topics" role="group" aria-label="Topic of the next segment">${TOPICS.map(([k, , l]) => `<button type="button" data-k="${k}" aria-pressed="${k === topic}">${l}</button>`).join('')}</div>
    ${canDictate() ? '' : `<div class="notice">This browser has no speech recognition. Tap <b>Type</b>, then use the <b>microphone on the iPhone keyboard</b> to dictate.</div>`}
    <div class="segs" id="segs"></div>`;
  const $segs = $p.querySelector('#segs');
  const syncOrg = () => { const b = document.getElementById('org'); if (b) b.disabled = !c.segs.some(s => s.text.trim()); };
  $p.querySelectorAll('.topics button').forEach(b => (b.onclick = () => { topic = b.dataset.k; $p.querySelectorAll('.topics button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); }));
  const drawSegs = () => {
    $segs.innerHTML = c.segs.map((s, i) => `<div class="seg" data-i="${i}"><div class="meta"><b>Segment ${i + 1}</b>${s.topic ? '· ' + esc(TOPIC_EN[s.topic]) : ''}${s.dur ? ' · ' + mmss(s.dur) : ''}<button class="ghost" type="button" data-del="${i}">Delete</button></div><textarea aria-label="Segment ${i + 1} text">${esc(s.text)}</textarea></div>`).join('')
      || '<p class="empty">Pick a topic (optional), then tap the red button to dictate. Dictate in segments, in any order.</p>';
    $segs.querySelectorAll('textarea').forEach(t => { autosize(t); t.oninput = () => autosize(t); t.onchange = () => { c.segs[+t.closest('.seg').dataset.i].text = t.value; touch(c); syncOrg(); }; });
    $segs.querySelectorAll('[data-del]').forEach(b => (b.onclick = () => { if (confirm('Delete this segment?')) { c.segs.splice(+b.dataset.del, 1); touch(c); drawSegs(); syncOrg(); } }));
  };
  drawSegs();

  const dock = document.createElement('div');
  dock.className = 'dock';
  dock.innerHTML = `<div class="in"><button class="side" type="button" id="type">Type</button><div><button class="rec" type="button" id="rec" aria-label="Start recording"></button><div class="timer" id="timer"></div></div><button class="side" type="button" id="org" ${c.segs.some(s => s.text.trim()) ? '' : 'disabled'}>Organise →</button></div>`;
  document.body.append(dock);
  const $rec = dock.querySelector('#rec'), $timer = dock.querySelector('#timer'), $org = dock.querySelector('#org');
  let live = null, tick = null;
  const finish = async () => {
    const dur = Math.round((Date.now() - Dict.started) / 1000);
    clearInterval(tick); $rec.classList.remove('on'); $rec.setAttribute('aria-label', 'Start recording'); $timer.textContent = '';
    const t = await Dict.stop();
    live?.remove(); live = null;
    if (t) { c.segs.push({ id: uid(), at: Date.now(), topic, text: t, dur }); c.status = c.form ? 'review' : 'draft'; touch(c); drawSegs(); syncOrg(); }
  };
  $rec.onclick = async () => {
    if (Dict.pending) return;
    if (!canDictate()) return dock.querySelector('#type').click();
    if (Dict.active) return finish();
    live = document.createElement('div');
    live.className = 'seg live';
    live.innerHTML = `<div class="meta"><b>Listening…</b>${topic ? '· ' + esc(TOPIC_EN[topic]) : ''}</div><p><span class="fin"></span> <span class="interim"></span></p>`;
    $segs.querySelector('.empty')?.remove(); $segs.append(live);
    const ok = await Dict.start((fin, interim, failed) => {
      if (!live) return;
      live.querySelector('.fin').textContent = fin; live.querySelector('.interim').textContent = interim;
      if (failed) finish();
    });
    if (!ok) return;
    $rec.classList.add('on'); $rec.setAttribute('aria-label', 'Stop recording');
    tick = setInterval(() => { $timer.textContent = mmss(Math.round((Date.now() - Dict.started) / 1000)); }, 500);
  };
  dock.querySelector('#type').onclick = async () => {
    if (Dict.active) await finish();
    c.segs.push({ id: uid(), at: Date.now(), topic, text: '' }); touch(c); drawSegs();
    const ts = $segs.querySelectorAll('textarea'); ts[ts.length - 1].focus();
  };
  $org.onclick = async () => { if (Dict.active) await finish(); runOrganize(c); };
}

async function runOrganize(c) {
  if (!c.segs.some(s => s.text.trim())) return toast('No segment has any text yet.');
  const risks = idRisks(c);
  if (risks.length && !confirm(`Possible identifying information (${risks.join('; ')}).\nNames are masked on this device; the AI is told to replace other identifiers with [ẩn], but the text is still sent. Continue?`)) return;
  const busy = document.createElement('div');
  busy.className = 'busy';
  busy.innerHTML = `<div><div class="spin"></div><p>The AI is organising the case…<br>usually 5–30 seconds</p></div>`;
  document.body.append(busy);
  try {
    const { out, usage } = await organize(c);
    c.form = Object.fromEntries(FKEYS.map(k => [k, String(out[k] ?? '')]));
    c.meta = { can_kiem_tra: out.can_kiem_tra || [], chuan_hoa: out.chuan_hoa || [], usage, at: Date.now(), segCount: c.segs.length };
    const bx = out.benh_nen || {}, b = patientOf(c);
    if (bx.dai_thao_duong) b.dtd = true;
    if (bx.bmv_can_thiep) b.bmv = true;
    if (!b.creat && numv(bx.creatinin_umol_l) > 0) b.creat = String(numv(bx.creatinin_umol_l));
    c.bn = b;
    c.status = 'review'; touch(c);
    go(`case/${c.id}/review`);
  } catch (e) {
    toast(apiError(e));
  } finally { busy.remove(); }
}

// --- Review ---
// --- PAD staging (Fontaine / Rutherford / WIfI) — logic in pad.js (ported from scripts/pad/classification.py) ---
const FONT_VI = { I: 'không triệu chứng', IIa: 'đau cách hồi nhẹ, đi > 200 m', IIb: 'đau cách hồi vừa–nặng, đi ≤ 200 m', III: 'đau khi nghỉ do thiếu máu', IV: 'loét hoặc hoại tử' };
const RUTH_VI = ['không triệu chứng', 'đau cách hồi nhẹ', 'đau cách hồi vừa', 'đau cách hồi nặng', 'đau khi nghỉ do thiếu máu', 'mất mô nhỏ, dưới mức khớp cổ–bàn ngón', 'mất mô lớn, trên mức khớp cổ–bàn ngón'];
const LVL_VI = { 1: 'rất thấp', 2: 'thấp', 3: 'trung bình', 4: 'cao' };
const PAD_DEF = { side: 'phải', sym: 'none', dist: '', tread: 'na', post: '', tm: 'below', w: '1', fi: '0', abi: '', rap: '', tp: '', tc: '' };
function padForm(v) {
  const r = (n, val, l) => `<label class="pc-o"><input type="radio" name="${n}" value="${val}"${v[n] === val ? ' checked' : ''}> ${l}</label>`;
  const n = (k, l, u, step = 1) => `<label class="pc-n">${l}<input name="${k}" type="number" inputmode="decimal" min="0" step="${step}" value="${esc(v[k])}">${u ? `<small>${u}</small>` : ''}</label>`;
  return `<form class="pc" onsubmit="return false" autocomplete="off">
    <div class="pc-g pc-in"><b>Leg</b>${r('side', 'phải', 'Right')}${r('side', 'trái', 'Left')}</div>
    <div class="pc-g pc-in"><b>Worst symptom</b>${r('sym', 'none', 'Asymptomatic')}${r('sym', 'claud', 'Claudication')}${r('sym', 'rest', 'Rest pain')}${r('sym', 'tissue', 'Ulcer / gangrene')}</div>
    <div class="pc-g" data-if="claud"><b>Claudication</b>${n('dist', 'Pain-free walking distance', 'm')}
      <span class="pc-sub">Treadmill (5 min, 12% grade, 2 mph):</span>${r('tread', 'yes', 'Completed')}${r('tread', 'no', 'Not completed')}${r('tread', 'na', 'Not done')}${n('post', 'Post-exercise ankle pressure', 'mmHg')}</div>
    <div class="pc-g" data-if="tissue"><b>Tissue loss</b>${r('tm', 'below', 'Distal to transmetatarsal level')}${r('tm', 'above', 'Proximal to TM level / foot not salvageable')}${r('tm', 'unknown', 'Unknown')}
      <span class="pc-sub">W — wound:</span>${r('w', '1', '1 · Small shallow ulcer, no exposed bone')}${r('w', '2', '2 · Deeper ulcer with exposed tendon/capsule/bone, or shallow heel ulcer')}${r('w', '3', '3 · Extensive deep forefoot ± midfoot ulcer, or deep heel ulcer')}
      <span class="pc-sub">fI — foot infection:</span>${r('fi', '0', '0 · None')}${r('fi', '1', '1 · Mild, local (erythema 0.5–2 cm)')}${r('fi', '2', '2 · Moderate (erythema > 2 cm, lymphangitis, deep abscess, gangrene)')}${r('fi', '3', '3 · Severe (≥ 2 SIRS criteria)')}</div>
    <div class="pc-g"><b>Haemodynamics</b><div class="pc-ns">${n('abi', 'ABI', '', 0.01)}${n('rap', 'Ankle pressure', 'mmHg')}${n('tp', 'Toe pressure', 'mmHg')}${n('tc', 'TcPO₂', 'mmHg')}</div></div>
  </form><div class="pc-res"></div>`;
}
function padCalc(v) {
  const num = k => { const x = parseFloat(String(v[k]).replace(',', '.')); return Number.isFinite(x) ? x : null; };
  const sym = v.sym, tissue = sym === 'tissue', rest = sym === 'rest', claud = sym === 'claud';
  const f = PAD.classifyFontaine({ abi: num('abi'), hasClaudication: claud, walkingDistanceM: num('dist'), hasRestPain: rest, hasTissueLoss: tissue });
  const ru = PAD.classifyRutherford({ hasTissueLoss: tissue, tissueLossAboveTm: tissue ? ({ above: true, below: false }[v.tm] ?? null) : null,
    hasRestPain: rest, restingApMmhg: num('rap'), toePressureMmhg: num('tp'), hasClaudication: claud,
    completesTreadmill: { yes: true, no: false }[v.tread] ?? null, postExerciseApMmhg: num('post'), restingApForClaudication: num('rap') });
  const lines = [`Fontaine ${f.stage} (${FONT_VI[f.stage]})`, `Rutherford độ ${ru.grade}, nhóm ${ru.category} (${RUTH_VI[ru.category]})`];
  const linesEn = [`Fontaine ${f.stage} — ${f.description}`, `Rutherford grade ${ru.grade}, category ${ru.category} — ${ru.description}`];
  const warns = [...f.warnings, ...ru.warnings];
  let wifi = '', ws = '';
  if (rest || tissue) {
    const m = { abi: num('abi'), anklePressureMmhg: num('rap'), toePressureMmhg: num('tp'), tcpo2Mmhg: num('tc') };
    if (Object.values(m).every(x => x == null)) wifi = 'WIfI: needs at least one perfusion measure (ABI, ankle pressure, toe pressure or TcPO₂).';
    else {
      const w = tissue ? +v.w : 0, fi = tissue ? +v.fi : 0, i = PAD.scoreWifiIschemia(m), r = PAD.classifyWifi({ w, i, fi });
      ws = ` · WIfI ${r.clinical_stage}`;
      lines.push(`WIfI W${w} I${i} fI${fi} → giai đoạn ${r.clinical_stage} (nguy cơ cắt cụt 1 năm ${LVL_VI[r.clinical_stage]}; lợi ích tái thông ${LVL_VI[r.revasc_benefit]})`);
      linesEn.push(`WIfI W${w} I${i} fI${fi} → stage ${r.clinical_stage} (${r.amp_risk_description}; ${r.revasc_benefit_description})`);
      warns.push(...r.notes);
    }
  }
  return { text: `- Phân độ (chân ${v.side}): ${lines.join('; ')}.`, lines, linesEn, wifi, warns, short: `Fontaine ${f.stage} · R${ru.category}${ws}` };
}
// t = the field to insert into; without t (Utilities tab) the result is only shown, inputs kept by keep()
function padPanel(c, box, t, onInsert, keep = touch) {
  const v = Object.assign({}, PAD_DEF, c.pad || {});
  box.innerHTML = padForm(v) + (t ? '<div class="row"><button type="button" class="grow pc-ins">Insert into field</button><button type="button" class="ghost pc-x">Close</button></div>' : '') + `
    <p class="small muted" style="margin:0">Per Fontaine 1954, Rutherford 1986, WIfI (Mills 2014). Decision support only.${t ? ' The inserted line is in Vietnamese.' : ''}</p>`;
  const fm = box.querySelector('form'), res = box.querySelector('.pc-res');
  let out;
  const upd = () => {
    new FormData(fm).forEach((x, k) => (v[k] = x));
    fm.querySelectorAll('[data-if]').forEach(g => (g.hidden = g.dataset.if !== v.sym));
    out = padCalc(v);
    res.innerHTML = `<ul>${out.linesEn.map(l => `<li>${esc(l)}</li>`).join('')}</ul>${out.wifi ? `<p class="small muted">${esc(out.wifi)}</p>` : ''}
      ${out.warns.length ? `<details><summary>Notes (${out.warns.length})</summary><ul class="small">${out.warns.map(w => `<li>${esc(w)}</li>`).join('')}</ul></details>` : ''}`;
  };
  fm.addEventListener('input', upd); fm.addEventListener('change', upd); upd();
  if (!t) {
    fm.addEventListener('change', () => { c.pad = { ...v }; keep(c); });
    return;
  }
  box.querySelector('.pc-x').onclick = () => { c.pad = { ...v }; touch(c); box.hidden = true; };
  box.querySelector('.pc-ins').onclick = () => {
    const ls = t.value.split('\n'), i = ls.findIndex(l => /^\s*-?\s*Phân độ/i.test(l));
    if (i >= 0) ls[i] = out.text; else if (t.value.trim()) ls.push(out.text); else ls.splice(0, ls.length, out.text);
    c.pad = { ...v };
    onInsert(ls.join('\n'));
    box.hidden = true;
  };
}

function paneReview(c, $p) {
  if (!c.form) {
    $p.innerHTML = `<div class="notice">Not organised yet. Dictate segments in the <b>Record</b> tab, then tap <b>Organise</b>.</div>
      ${c.segs.length ? `<button type="button" id="org">Organise ${c.segs.length} segment${c.segs.length > 1 ? 's' : ''} into the form</button>` : ''}`;
    $p.querySelector('#org')?.addEventListener('click', () => runOrganize(c));
    return;
  }
  const m = c.meta || {}, flags = m.can_kiem_tra || [], norm = m.chuan_hoa || [];
  const nEmpty = FKEYS.filter(k => !c.form[k].trim()).length;
  const newSegs = c.segs.length - (m.segCount || 0);
  $p.innerHTML = `
    <div class="notice">${nEmpty ? `<b>${nEmpty} empty field${nEmpty > 1 ? 's' : ''}</b> (yellow) — tap the mic to dictate straight into a field, or type. ` : ''}${flags.length ? `<b>${flags.length} item${flags.length > 1 ? 's' : ''} to check</b> (orange). ` : ''}ICD-10 codes are suggestions only — confirm them. The summary text stays in Vietnamese.${newSegs > 0 ? ` <b>${newSegs} new segment${newSegs > 1 ? 's' : ''}</b> not organised yet.` : ''}</div>
    ${norm.length ? `<details class="norm"><summary>Normalised terms (${norm.length})</summary><ul>${norm.map(n => `<li>“${esc(n.goc)}” → <b>${esc(n.chuan)}</b></li>`).join('')}</ul></details>` : ''}
    <div class="fields">${FIELDS.map(([k, , , t, h]) => {
      const fl = flags.filter(f => f.muc === k);
      return `<div class="field${c.form[k].trim() ? '' : ' blank'}" data-k="${k}">
        <div class="fh"><b>${esc(t)}${h ? `<small>${esc(h)}</small>` : ''}</b>${k === 'mach_mau' && typeof PAD !== 'undefined' ? '<button class="padbtn" type="button">Staging</button>' : ''}${canDictate() ? `<button class="mic" type="button" aria-label="Dictate into ${esc(t)}">${ICON.mic}</button>` : ''}</div>
        <textarea aria-label="${esc(t)}" placeholder="Empty — dictate or type">${esc(c.form[k])}</textarea>
        ${k === 'mach_mau' ? '<div class="padbox" hidden></div>' : ''}
        ${fl.length ? `<div class="flags">${fl.map(f => `<div class="flag"><b>Check:</b> ${esc(f.noi_dung)} — ${esc(f.ly_do)}</div>`).join('')}</div>` : ''}
      </div>`;
    }).join('')}</div>
    <div class="row"><button type="button" id="reorg" class="grow">${newSegs > 0 ? `Organise ${newSegs} new segment${newSegs > 1 ? 's' : ''}` : 'Re-organise'}</button><button type="button" id="toexp" class="grow">View export →</button></div>
    ${m.usage ? `<p class="cost">${esc(m.usage.model)} · ${m.usage.in.toLocaleString('en-US')} + ${m.usage.out.toLocaleString('en-US')} tokens</p>` : ''}`;
  $p.querySelectorAll('.field').forEach(f => {
    const k = f.dataset.k, t = f.querySelector('textarea'), mic = f.querySelector('.mic'), pb = f.querySelector('.padbtn');
    autosize(t);
    if (pb) pb.onclick = () => {
      const box = f.querySelector('.padbox');
      if (!box.hidden) { box.hidden = true; return; }
      box.hidden = false;
      padPanel(c, box, t, val => { t.value = val; c.form[k] = val; touch(c); autosize(t); f.classList.remove('blank'); toast('Staging inserted'); });
      box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    t.oninput = () => { autosize(t); f.classList.toggle('blank', !t.value.trim()); };
    t.onchange = () => { c.form[k] = t.value; touch(c); };
    if (mic) mic.onclick = async () => {
      if (mic.classList.contains('on')) {
        mic.classList.remove('on');
        const add = await Dict.stop();
        $p.querySelectorAll('.mic').forEach(x => (x.disabled = false));
        t.value = joinText(t.dataset.base, add, '\n'); c.form[k] = t.value; touch(c); autosize(t); f.classList.toggle('blank', !t.value.trim());
        return;
      }
      if (Dict.active || Dict.pending) return;
      const base = t.dataset.base = t.value.trim();
      const ok = await Dict.start((fin, interim, failed) => {
        t.value = joinText(base, joinText(fin, interim), '\n'); autosize(t);
        if (failed) { mic.classList.remove('on'); $p.querySelectorAll('.mic').forEach(x => (x.disabled = false)); }
      });
      if (!ok) return;
      mic.classList.add('on');
      $p.querySelectorAll('.mic').forEach(x => (x.disabled = x !== mic));
    };
  });
  $p.querySelector('#reorg').onclick = () => {
    if (!newSegs && !confirm('Re-organise everything? The AI keeps your edits and only adds to them.')) return;
    runOrganize(c);
  };
  $p.querySelector('#toexp').onclick = () => go(`case/${c.id}/export`);
}

// --- Export ---
function asText(c) {
  // only sections with content, numbered consecutively
  const lines = ['TÓM TẮT BỆNH ÁN', ''];
  filled(c).forEach(([t, v], i) => lines.push(`${i + 1}. ${t}: ${v.includes('\n') ? '\n' + v : v}`));
  return lines.join('\n');
}
function filled(c) { return FIELDS.map(([k, t]) => [t, (c.form?.[k] || '').trim()]).filter(([, v]) => v); }
function asDocHtml(c) {
  const body = filled(c).map(([t, v], i) => `<p><b>${i + 1}. ${esc(t)}:</b>${v.includes('\n') ? '<br>' : ' '}${esc(v).replace(/\n/g, '<br>')}</p>`).join('');
  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>Tóm tắt bệnh án</title><style>body{font-family:"Times New Roman",serif;font-size:13pt;line-height:1.4}h1{font-size:15pt;text-align:center}p{margin:0 0 6pt}</style></head><body><h1>TÓM TẮT BỆNH ÁN</h1>${body}</body></html>`;
}
function paneExport(c, $p) {
  if (!c.form) { $p.innerHTML = `<div class="notice">Nothing to export yet. Organise the case in the <b>Review</b> tab first.</div>`; return; }
  const flags = (c.meta?.can_kiem_tra || []).length, nEmpty = FKEYS.filter(k => !c.form[k].trim()).length;
  $p.innerHTML = `
    ${flags || nEmpty ? `<div class="notice">${nEmpty ? `<b>${nEmpty} empty field${nEmpty > 1 ? 's' : ''}</b>` : ''}${nEmpty && flags ? ' and ' : ''}${flags ? `<b>${flags} item${flags > 1 ? 's' : ''} to check</b>` : ''} left in the Review tab. The export only includes fields with content (in Vietnamese).</div>` : ''}
    <div class="preview">${esc(asText(c))}</div>
    <div class="expbtns">
      <button type="button" id="copy" class="wide">Copy all</button>
      <button type="button" id="doc">Download Word (.doc)</button>
      <button type="button" id="share">Share…</button>
      <button type="button" id="done" class="wide ghost">${c.status === 'done' ? 'Marked as exported' : 'Mark as exported'}</button>
    </div>`;
  const fname = `TTBA ${caseName(c).replace(/[\\/:*?"<>|]/g, '-')} ${new Date().toISOString().slice(0, 10)}.doc`;
  const docBlob = () => new Blob(['\ufeff', asDocHtml(c)], { type: 'application/msword' });
  $p.querySelector('#copy').onclick = async () => {
    try { await navigator.clipboard.writeText(asText(c)); toast('Copied — paste into the hospital system'); }
    catch { toast('Could not copy; select and copy from the preview'); }
  };
  $p.querySelector('#doc').onclick = () => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(docBlob()); a.download = fname;
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  };
  const $share = $p.querySelector('#share');
  const file = new File([docBlob()], fname, { type: 'application/msword' });
  if (!navigator.canShare?.({ files: [file] }) && !navigator.share) $share.disabled = true;
  $share.onclick = async () => {
    try {
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'Case summary' });
      else await navigator.share({ title: 'Case summary', text: asText(c) });
    } catch (e) { if (e.name !== 'AbortError') toast('Could not share: ' + e.message); }
  };
  $p.querySelector('#done').onclick = () => { c.status = 'done'; touch(c); toast('Marked'); paneExport(c, $p); };
}

// ---------- settings ----------
// ---------- Utilities tab: Heparin calculator + PAD staging without a patient (inputs kept on this device only, never synced) ----------
const TOOLS_KEY = 'trieusnote_ttba_tools';
let toolTab = 'heparin';
function renderTools() {
  let u = {}; try { u = JSON.parse(localStorage.getItem(TOOLS_KEY)) || {}; } catch {}
  u.bn = u.bn || {};
  const keep = x => { try { localStorage.setItem(TOOLS_KEY, JSON.stringify({ bn: { can_nang: x.bn.can_nang || '' }, hep: x.hep, pad: x.pad })); } catch {} };
  $app.innerHTML = `${appTabs('tools')}
    <div class="tabs daytabs" role="tablist">${[['heparin', 'Heparin IV'], ['pad', 'PAD staging']].map(([k, l]) => `<button type="button" role="tab" data-u="${k}" aria-selected="${k === toolTab}">${l}</button>`).join('')}</div>
    <div id="upane"></div>
    <p class="small muted" style="margin:0">Not linked to a patient. To put a result into a case summary, use the Heparin tab or the Staging button inside the case.</p>`;
  wireTabs();
  $app.querySelectorAll('[data-u]').forEach(b => (b.onclick = () => { toolTab = b.dataset.u; renderTools(); }));
  const box = document.getElementById('upane');
  if (toolTab === 'heparin') return paneHeparin(u, box, keep, true);
  if (typeof PAD === 'undefined') { box.innerHTML = '<div class="notice">Could not load PAD staging.</div>'; return; }
  box.className = 'card ptool'; padPanel(u, box, null, null, keep);
}

const setOpen = {}; // Settings sections opened in this session
function renderSettings() {
  document.querySelector('.dock')?.remove();
  const sec = (k, title, sub, open) => `<details class="card setsec" data-s="${k}"${(setOpen[k] ?? open) ? ' open' : ''}><summary><b>${title}</b><span class="small muted">${sub}</span></summary><div class="set">`;
  $app.innerHTML = `${appTabs('settings')}
    ${sec('ai', 'AI · Groq', C.groqKey ? 'Key set · ' + esc((MODELS.find(m => m[0] === C.model) || [, C.model])[1]) : 'No key yet', !C.groqKey)}
      <label>Groq API key (free)
        <div class="row"><input id="key" type="password" autocomplete="off" spellcheck="false" placeholder="gsk_…" class="grow" value="${esc(C.groqKey)}"><button type="button" id="show" class="ghost">Show</button></div>
        <small>${Sync.user ? 'Saved on this device and in your Trieu&#39;s Note account (only you can read it), so every device you sign in on gets it.' : 'Stored on this device only — sign in to Trieu&#39;s Note to keep it in your account for every device.'} Patient names are masked before sending. Do not use the key on a shared device.</small>
      </label>
      <div class="row"><button type="button" id="test">Test key</button><a class="ghost btnlink" href="https://console.groq.com/keys" target="_blank" rel="noopener">Get a free key ↗</a><span id="testres" class="small muted"></span></div>
      <details class="small keyhelp"${C.groqKey ? '' : ' open'} id="keyhelp"><summary><b>How to get a free Groq key (about 1 minute)</b></summary><ol>
        <li>Tap <b>Get a free key ↗</b> (opens <a href="https://console.groq.com/keys" target="_blank" rel="noopener">console.groq.com/keys</a>). Sign in with your Google account — no credit card needed.</li>
        <li>Tap <b>Create API Key</b>, give it a name (e.g. “Rounds”), tap <b>Submit</b>.</li>
        <li>Tap <b>Copy</b> next to the key (starts with <code>gsk_</code>). Groq shows it only once.</li>
        <li>Come back here, paste it into <b>Groq API key</b> above, tap <b>Test key</b>, then <b>Save settings</b>.</li>
        <li>Recommended: in the Groq console open <b>Settings › Data Controls</b> and turn on <b>Zero Data Retention</b>, so Groq keeps no logs of your requests.</li>
      </ol><p style="margin:0">Free plan: about 1,000 requests and 200,000 tokens a day — enough for a normal ward round. If a key is ever exposed, delete it on the same page and create a new one.</p></details>
      <label>Model
        <select id="model">${MODELS.map(([id, l]) => `<option value="${id}"${id === C.model ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>
        <small>Free tier: about 1,000 requests and 200,000 tokens per day, 8,000 tokens per minute; one case summary uses roughly 4,000–8,000 tokens.</small>
      </label>
      <label>Personal glossary
        <textarea id="gloss" rows="7" spellcheck="false">${esc(C.glossary)}</textarea>
        <small>One per line: “as heard = standard spelling”. The AI uses it to normalise terms; add words the recogniser often mishears.</small>
      </label>
      <button type="button" id="saveset">Save settings</button>
    </div></details>
    ${sec('stt', 'Speech recognition', C.stt === 'whisper' ? 'Groq Whisper' : 'iPhone', false)}
      <label>Engine
        <select id="stt"><option value="whisper"${C.stt === 'whisper' ? ' selected' : ''}>Groq Whisper — more accurate for medical terms (text appears after Stop)</option><option value="device"${C.stt !== 'whisper' ? ' selected' : ''}>iPhone — live text while speaking</option></select>
        <small>Whisper sends the recorded audio to Groq (same free key; the personal glossary steers the spelling). Audio cannot be masked, so do not say patient names — enter names in the patient card instead. iPhone recognition: ${SR ? 'available' : 'not available in this browser'}. The first time, the iPhone asks for microphone access: tap Allow.</small>
      </label>
      <button type="button" id="savestt">Save</button>
    </div></details>
    ${sec('or', 'OR schedule → iPhone Calendar', C.gClientId ? 'Client ID set' : 'Not set up', false)}
      <p class="small" style="margin:0">The <b>Check new schedule emails</b> button in the OR tab reads schedule emails (“lịch mổ” with an .xlsx) in your Gmail, keeps the Pt tim cases and makes one all-day event per operating day in a calendar file; <b>Add to iPhone Calendar</b> opens it on the iPhone. The spreadsheet is read in this browser only; the event has no patient names.</p>
      <label>Google OAuth Client ID
        <input id="gcid" autocomplete="off" spellcheck="false" placeholder="…apps.googleusercontent.com" value="${esc(C.gClientId)}">
      </label>
      <label>Look back (days)
        <input id="ordays" type="number" min="1" max="30" step="1" value="${C.orDays || 2}">
      </label>
      <details class="small"><summary>One-time Google setup</summary><ol style="padding-left:18px;line-height:1.55">
        <li>console.cloud.google.com → the same project as operation-schedule (Gmail API enabled; the Calendar API is no longer used).</li>
        <li>APIs &amp; Services → Credentials → Create credentials → OAuth client ID → <b>Web application</b>.</li>
        <li>Authorized JavaScript origins: <code>https://theodore-ng.github.io</code> → Create → copy the Client ID here and save.</li>
        <li>OAuth consent screen: keep the app in Testing with your Gmail as a test user. The first time, Google warns the app is unverified: tap Continue and allow Gmail.</li>
        <li>After it works, the old GitHub Action schedule can be turned off.</li>
      </ol></details>
      <button type="button" id="saveor">Save</button>
    </div></details>
    ${sec('data', 'Data', `${S.cases.length} case${S.cases.length === 1 ? '' : 's'} · ${{ on: 'synced', err: 'sync failed' }[Sync.state] || 'this device only'}`, false)}
      <p class="small" style="margin:0 0 8px">${syncLine()}</p>
      <label>Auto-delete cases after (days)
        <input id="keep" type="number" min="0" max="365" step="1" value="${C.keepDays}">
        <small>Counted from the last edit; 0 = never.</small>
      </label>
      <button type="button" id="savekeep">Save</button>
      <p class="small muted" style="margin:6px 0 0">OR statistics: ${Object.keys(orStats).length} days${Sync.state === 'on' ? ', saved to your account' : ' on this device'}.</p>
      <button type="button" class="ghost" id="statimp">Import OR statistics (.json)</button><input type="file" id="statfile" accept=".json,application/json" hidden>
      <button type="button" id="wipe" class="danger">Delete all cases (${S.cases.length})</button>
    </div></details>`;
  wireTabs();
  $app.querySelectorAll('details.setsec').forEach(d => d.addEventListener('toggle', () => (setOpen[d.dataset.s] = d.open)));
  const $k = document.getElementById('key');
  document.getElementById('show').onclick = e => { $k.type = $k.type === 'password' ? 'text' : 'password'; e.target.textContent = $k.type === 'password' ? 'Show' : 'Hide'; };
  const collect = () => { C.groqKey = $k.value.trim(); C.model = document.getElementById('model').value; C.glossary = document.getElementById('gloss').value; C.keepDays = Math.max(0, parseInt(document.getElementById('keep').value, 10) || 0); C.stt = document.getElementById('stt').value; saveCfg(); };
  const where = () => (Sync.user ? ' — also saved to your account' : '');
  document.getElementById('saveset').onclick = () => { collect(); touchCfg(); toast('Settings saved' + where()); Cred.check(); };
  const $sf = document.getElementById('statfile');
  document.getElementById('statimp').onclick = () => $sf.click();
  $sf.onchange = async () => {
    const f = $sf.files[0]; if (!f) return;
    try { const j = JSON.parse(await f.text()); const n = statMerge(j.days || j, true); toast(n ? `Imported ${plural(n, 'day')} of OR statistics` + where() : 'No valid days in this file'); renderSettings(); }
    catch (e) { toast('Not a statistics file: ' + e.message); }
  };
  document.getElementById('savekeep').onclick = () => { collect(); touchCfg(); toast('Saved' + where()); renderSettings(); };
  document.getElementById('saveor').onclick = () => {
    C.gClientId = document.getElementById('gcid').value.trim();
    C.orDays = Math.min(30, Math.max(1, parseInt(document.getElementById('ordays').value, 10) || 2)); touchCfg(); Gtok.token = ''; try { localStorage.removeItem('rounds_gtok'); sessionStorage.removeItem('rounds_gtok'); } catch {} Cred.paint(); orPreload(); toast('Saved');
  };
  document.getElementById('test').onclick = async () => {
    collect();
    const $r = document.getElementById('testres'); $r.textContent = 'Testing…';
    try { $r.textContent = '✓ Key works: ' + (await checkGroqKey()); }
    catch (e) { $r.textContent = '✗ ' + apiError(e); }
  };
  document.getElementById('savestt').onclick = () => { C.stt = document.getElementById('stt').value; saveCfg(); toast(C.stt === 'whisper' && !C.groqKey ? 'Saved — Whisper needs the Groq key above' : 'Saved'); };
  document.getElementById('wipe').onclick = () => {
    if (!S.cases.length || !confirm(`Permanently delete ${S.cases.length} case${S.cases.length > 1 ? 's' : ''}${Sync.user ? ' (on this device and on Supabase)' : ' on this device'}?`)) return;
    S.cases.map(c => c.id).forEach(forget); toast('All cases deleted'); renderSettings();
  };
}

expired();
route();
Cred.check();
(window.requestIdleCallback || (f => setTimeout(f, 1500)))(orPreload); // preload Google sign-in when idle (a tap must open its popup at once: see GIS_URL)
// 3.10.1: no more sample case or bed-less cases — delete sample cases, archive active cases without a bed
S.cases.filter(c => c.demo).forEach(c => forget(c.id));
S.cases.filter(c => isActive(c) && !c.loc).forEach(archiveCase);
englishTags().then(ch => ch && quietRoute());
Sync.init().then(() => { if (Sync.state !== 'off') { S.cases.filter(c => isActive(c) && !c.loc).forEach(archiveCase); quietRoute(); } });
})();
