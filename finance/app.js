"use strict";
/* Finance (formerly "Quản trị Vốn", "Quản lý tài sản", "Quỹ Vàng"): tracks the gold / cash / savings / securities portfolio and the gold sell-down path.
   Personal data lives only in the browser's localStorage (or Supabase when signed in). Currency unit: million VND. */

const KEY = "quyvang_v1";
const PRICE_URLS = ["https://raw.githubusercontent.com/theodore-ng/trieus-note/main/data/prices.json", "../data/prices.json"];
const PNJ_URL = "https://edge-api.pnj.io/ecom-frontend/v1/get-gold-price?zone=00";
const DEFAULT_SETTINGS = { minKeep: 0, dcaMonths: 12, tranche: 1, extra: 1, premHigh: 10, premLow: 3, xauConfirm: 4450, xauSupport: 3900, conflictShare: 1 };

/* Gold kinds: valued at the matching buy price; "other" uses the price the user enters (million/lượng). */
const GOLD_KINDS = { sjc: "SJC miếng", ring: "Nhẫn 9999", other: "Khác (nhập giá)" };
/* Securities & other assets (S.sec): price per unit in VND (unit 1e6 → million), except "other", entered in millions.
   cls = asset class used in allocation (plan.js); "other" is left out of allocation. */
const SEC_TYPES = {
  stock: { name: "Cổ phiếu", cls: "sat", unit: 1e6 },
  etf: { name: "ETF", cls: "equity", unit: 1e6 },
  fund: { name: "Chứng chỉ quỹ", cls: null, unit: 1e6 },
  bond: { name: "Trái phiếu", cls: "bond", unit: 1e6 },
  other: { name: "Tài sản khác", cls: "other", unit: 1 },
};

let S = null;          // user state
let P = null;          // prices: {updated, latest, history[]}
let livePNJ = false;
let range = 365;
const charts = {};

/* ---------- helpers ---------- */
const $ = (s) => document.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 10);
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nf = (x, d = 1) => Number(x).toLocaleString("vi-VN", { minimumFractionDigits: d, maximumFractionDigits: d });
const money = (tr) => (Math.abs(tr) >= 1000 ? nf(tr / 1000, 2) + " tỷ" : nf(tr, 1) + " tr");
const signed = (tr) => (tr >= 0 ? "+" : "−") + money(Math.abs(tr));
const pct = (x) => (x >= 0 ? "+" : "−") + nf(Math.abs(x * 100), 1) + "%";
const cls = (x) => (x >= 0 ? "up" : "down");
/** Price-board style change: ▲ green, ▼ red, ■ unchanged. */
const chg = (d, text) => {
  const k = Math.abs(d) < 1e-9 ? "flat" : d > 0 ? "up" : "down";
  return `<span class="chg ${k}">${{ up: "▲", down: "▼", flat: "■" }[k]} ${text}</span>`;
};
const fmtDate = (d) => (d ? d.split("-").reverse().join("/") : "—");
/** Price history for the last `days` calendar days (history has trading days only, so do not cut by point count). */
const historySince = (days) => {
  if (!days || !P.history.length) return P.history;
  const t = new Date(P.history.at(-1).d); t.setDate(t.getDate() - days);
  const k = t.toISOString().slice(0, 10);
  return P.history.filter((h) => h.d >= k);
};
/** Fewer points on long line charts (3.14.4): one point per bucket of calendar days (the last trading day of each week,
    2 weeks, month…) so a chart has at most about `max` points; short series (<= 90 points) are kept daily. */
const thinDates = (arr, dateOf = (x) => x.d, max = 60) => {
  if (arr.length <= 90) return arr;
  const t = (x) => Date.parse(dateOf(x)), t0 = t(arr[0]), span = (t(arr.at(-1)) - t0) / 864e5;
  const b = [7, 14, 30.4, 61, 91].find((d) => span / d <= max) || 182;
  const out = []; let key = null;
  for (const x of arr) { const k = Math.floor((t(x) - t0) / 864e5 / b); if (k !== key) { out.push(x); key = k; } else out[out.length - 1] = x; }
  return out;
};
const num = (v) => (v === "" || v == null ? null : Number(v));
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
if (window.Chart) Chart.defaults.font.family = '"Be Vietnam Pro", system-ui, sans-serif';
const daysBetween = (a, b) => (new Date(b) - new Date(a)) / 864e5;

/* ---------- storage: Supabase (when configured) or the browser ---------- */
const CFG = window.QV_CONFIG || {};
const sb = CFG.supabaseUrl && CFG.supabaseKey && window.supabase ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey) : null;
let user = null, saveTimer = null;
/* Device caches so a reopen shows the last picture at once (and works offline), then refreshes from the network:
   - DATA_CACHE: prices + macro files (public data);
   - ACCT_CACHE: the signed-in user's portfolio (this browser only, removed on sign-out). While it is shown before
     Supabase answers, or when Supabase cannot be reached, saving is blocked so an old copy never overwrites the account. */
const DATA_CACHE = "quyvang_datacache_v1", ACCT_CACHE = "quyvang_acct_v1";
let acctReadOnly = "";   // "" = normal; otherwise the reason saving is blocked
const lsGet = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or blocked: cache is optional */ } };
function cacheData() { if (P?.history?.length) lsSet(DATA_CACHE, { at: Date.now(), P, livePNJ, M, VNM, INV, OUTLOOK }); }
function useDataCache() {
  const c = lsGet(DATA_CACHE);
  if (!c?.P?.history?.length) return false;
  ({ P, livePNJ, M, VNM, INV, OUTLOOK } = c);
  return true;
}

function save() {
  if (!sb) {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { alert("Không lưu được vào trình duyệt: " + e.message); }
    return;
  }
  if (acctReadOnly) { $("#saveState").innerHTML = `<span class="warn">${esc(acctReadOnly)}</span>`; return; }
  if (user) lsSet(ACCT_CACHE, { uid: user.id, S });
  $("#saveState").textContent = "Đang lưu…";
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    const { error } = await sb.from("portfolios").upsert({ user_id: user.id, data: S, updated_at: new Date().toISOString() });
    $("#saveState").innerHTML = error ? `<span class="warn">Lỗi lưu: ${esc(error.message)}</span>` : "Đã lưu ✓";
  }, 600);
}
function load() {
  try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; }
}
function validState(x) {
  return x && x.v === 1 && Array.isArray(x.lots) && Array.isArray(x.tx) && typeof x.cash0 === "number";
}

/* ---------- prices ---------- */
async function loadPrices(fresh = false) {
  const pnj = fetch(PNJ_URL, { cache: "no-store" }).then((r) => r.json()); // live SJC price from PNJ (CORS allowed), in parallel with prices.json
  pnj.catch(() => {});
  const [q, opt] = fetchOpt(fresh);
  for (const u of PRICE_URLS) {
    try {
      const r = await fetch(u + q, opt);
      if (r.ok) { P = await r.json(); break; }
    } catch { /* try the next source */ }
  }
  try {
    const j = await pnj;
    const m = Object.fromEntries(j.data.map((r) => [r.masp, r]));
    const f = (v) => (Number(v) * 10) / 1000;
    const live = { sjc_buy: f(m.SJC.giamua), sjc_sell: f(m.SJC.giaban), ring_buy: f(m.N24K.giamua), ring_sell: f(m.N24K.giaban) };
    if (!P) P = { history: [], latest: { world: null, xau: null } };
    const d = today();
    let h = P.history.find((x) => x.d === d);
    if (!h) { h = { ...(P.history.at(-1) || {}), d }; P.history.push(h); }
    Object.assign(h, live, { est: false });
    Object.assign(P.latest, live, { d });
    livePNJ = true;
  } catch { /* fall back to prices.json */ }
  if (P?.latest?.world) P.latest.premium = P.latest.sjc_sell / P.latest.world - 1;
}
const priceOn = (d) => {
  let best = null;
  for (const h of P.history) { if (h.d <= d) best = h; else break; }
  return best || P.history[0];
};

/* ---------- valuation by asset kind ---------- */
function goldPx(l, p) {
  if (l.kind === "ring") return p.ring_buy ?? p.sjc_buy * ((P.latest.ring_buy ?? P.latest.sjc_buy) / P.latest.sjc_buy);
  if (l.kind === "other") return l.price ?? l.cost ?? p.sjc_buy;
  return p.sjc_buy;
}
const goldValue = (lots, p) => lots.reduce((s, l) => s + l.rem * goldPx(l, p), 0);

/** Automatic price from data/invest.json (VNDirect, fmarket), VND per unit; null if the symbol is not in the data. */
function autoPx(h) {
  if (typeof INV === "undefined" || !INV || !h.code) return null;
  const c = h.code.toUpperCase(), f = (list) => list?.find((x) => x.code === c);
  if (h.type === "stock" || h.type === "etf") return (f(INV.stocks) || f(INV.etfs))?.price ?? null;
  if (h.type === "fund") return (f(INV.equityFunds) || f(INV.bondFunds))?.nav ?? null;
  return null;
}
/** Price in use: manual > automatic > cost (bonds, other assets). */
function secPx(h) {
  if (h.price != null) return { p: h.price, src: "tay" };
  const a = autoPx(h);
  if (a != null) return { p: a, src: "tự động" };
  if (h.cost != null) return { p: h.cost, src: "giá vốn" };
  return { p: 0, src: null };
}
const secQty = (h) => (h.type === "other" ? 1 : h.qty || 0);
const secValue = (h) => (secQty(h) * secPx(h).p) / SEC_TYPES[h.type].unit;
const secGain = (h) => (h.cost == null ? null : (secQty(h) * (secPx(h).p - h.cost)) / SEC_TYPES[h.type].unit);
function secClass(h) {
  if (h.type !== "fund") return SEC_TYPES[h.type].cls;
  if (h.fclass) return h.fclass;
  const c = (h.code || "").toUpperCase();
  return typeof INV !== "undefined" && INV?.bondFunds?.some((x) => x.code === c) ? "bond" : "equity";
}
/** Value of securities & other assets by class; only holdings bought on/before day `d` (no price history: uses today's price). */
function secMix(d = "9999-12-31") {
  const m = { bond: 0, equity: 0, sat: 0, other: 0 };
  for (const h of S.sec || []) if (!h.date || h.date <= d) m[secClass(h)] += secValue(h);
  return m;
}

/* ---------- portfolio maths ---------- */
const txSorted = () => [...S.tx].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.seq - b.seq));

function depValue(dep, d) {
  const days = Math.max(0, Math.min(daysBetween(dep.date, d), dep.months * 30.4375));
  return dep.amount * (1 + (dep.rate / 100) * days / 365);
}

/** Replay transactions up to and including day `upto`. */
function derive(upto = "9999-12-31") {
  const lots = S.lots.map((l) => ({ ...l, rem: l.luong, src: "init" }));
  let cash = S.cash0, realized = 0, unknownSold = 0;
  const deps = {}, sales = [], errors = [];
  for (const t of txSorted()) {
    if (t.date > upto) break;
    if (t.type === "buy") {
      lots.push({ id: t.id, date: t.date, luong: t.luong, rem: t.luong, cost: t.cost, note: t.note, kind: t.kind, price: t.price, src: "tx" });
      if (t.fromCash) cash -= t.luong * (t.cost || 0);
    } else if (t.type === "sell") {
      let q = t.luong, pnl = 0, unknown = 0;
      for (const l of lots) {
        if (q <= 1e-9) break;
        const take = Math.min(l.rem, q);
        if (take <= 0) continue;
        l.rem -= take; q -= take;
        if (l.cost == null) unknown += take; else pnl += take * (t.price - l.cost);
      }
      if (q > 1e-9) errors.push(`Bán ${t.luong} lượng ngày ${fmtDate(t.date)} vượt số vàng đang có`);
      cash += t.luong * t.price; realized += pnl; unknownSold += unknown;
      sales.push({ ...t, pnl, unknown });
    } else if (t.type === "dep_open") {
      if (!t.ext) cash -= t.amount; // ext: deposit that existed before, does not reduce cash
      deps[t.id] = { ...t, closed: null };
    } else if (t.type === "dep_close") {
      const dep = deps[t.depId];
      if (dep) { dep.closed = t.date; dep.received = t.received; cash += t.received; }
    } else if (t.type === "cash") {
      cash += t.amount;
    }
  }
  const depList = Object.values(deps);
  const depOpen = depList.filter((x) => !x.closed);
  return {
    lots, cash, realized, unknownSold, sales, errors, deps: depList,
    gold: lots.reduce((s, l) => s + l.rem, 0),
    depVal: depOpen.reduce((s, x) => s + depValue(x, upto === "9999-12-31" ? today() : upto), 0),
    interest: depList.reduce((s, x) => s + (x.closed ? x.received - x.amount : depValue(x, upto === "9999-12-31" ? today() : upto) - x.amount), 0),
  };
}

function valueOn(d) {
  const st = derive(d), p = priceOn(d), m = secMix(d);
  return { gold: goldValue(st.lots, p), cash: st.cash, dep: st.depVal, sec: m.bond + m.equity + m.sat + m.other, est: !!p.est };
}

/** NAV change vs the previous session, split by cause: price effect (gold = quantity held at the previous session × buy-price change;
    savings = accrued interest), the rest = same-day transactions (sell/buy, deposit/withdraw) and securities (no previous-session price yet). */
function dayDrivers(prevDate, d, dayD) {
  const sp = derive(prevDate), Lp = priceOn(prevDate), L = P.latest, out = [];
  let goldD = 0, qty = 0;
  for (const l of sp.lots) if (l.rem > 1e-9) { goldD += l.rem * (goldPx(l, L) - goldPx(l, Lp)); qty += l.rem; }
  const px = L.sjc_buy - Lp.sjc_buy;
  if (Math.abs(goldD) >= 0.05) out.push({ name: "Vàng", v: goldD, why: `giá mua SJC ${px >= 0 ? "+" : "−"}${nf(Math.abs(px), 1)} tr/lượng × ${nf(qty, 2)} lượng` });
  const depD = sp.deps.filter((x) => !x.closed).reduce((s, x) => s + depValue(x, d) - depValue(x, prevDate), 0);
  if (Math.abs(depD) >= 0.05) out.push({ name: "Lãi tiết kiệm", v: depD });
  const rest = dayD - goldD - depD;
  if (Math.abs(rest) >= 0.05) out.push({ name: "Giao dịch & khác", v: rest, why: "bán/mua, nạp/rút trong ngày" });
  return out.sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
}

/* ---------- sell-down path ---------- */
function glide(st) {
  const g = S.settings, L = P.latest, prem = L.premium ?? 0, xau = L.xau ?? 0;
  const sold = st.sales.reduce((s, x) => s + x.luong, 0);
  const gk = goldKeep(st);
  const remaining = Math.max(st.gold - gk.keep, 0);
  const month = today().slice(0, 7);
  const soldThisMonth = st.sales.filter((x) => x.date.startsWith(month)).reduce((s, x) => s + x.luong, 0);
  const pause = [], extra = [];
  const premLowHit = prem * 100 < g.premLow, supportHit = xau && xau < g.xauSupport, premHighHit = prem * 100 > g.premHigh;
  if (premLowHit) pause.push(`premium ${pct(prem)} < ${g.premLow}%`);
  if (supportHit) pause.push(`vàng TG $${nf(xau, 0)} < $${nf(g.xauSupport, 0)}`);
  if (premHighHit) extra.push(`premium ${pct(prem)} > ${g.premHigh}%`);
  if (xau >= g.xauConfirm) extra.push(`vàng TG $${nf(xau, 0)} ≥ $${nf(g.xauConfirm, 0)}`);
  let qty, why;
  // decision 04/12/2026: world gold below support but premium high → sell one base tranche (no extra) to lock in some of the premium,
  // or pause if conflictShare = 0. Whole lượng only (0.5 lượng cannot be sold); an older saved 0.5 counts as "sell". A low premium still pauses.
  // Same rule in finance/run.py.
  const share = g.conflictShare ?? 1;
  if (premLowHit) { qty = 0; why = pause.join(", ") + " → tạm dừng bán"; }
  else if (supportHit && premHighHit && share > 0) { qty = g.tranche; why = `vàng TG $${nf(xau, 0)} < $${nf(g.xauSupport, 0)} nhưng premium ${pct(prem)} > ${g.premHigh}% → bán 1 đợt (${nf(qty, qty % 1 ? 1 : 0)} lượng, không bán thêm) để giữ một phần premium`; }
  else if (pause.length) { qty = 0; why = pause.join(", ") + " → tạm dừng bán"; }
  else if (extra.length) { qty = g.tranche + g.extra; why = extra.join(", ") + " → bán thêm 1 đợt"; }
  else { qty = g.tranche; why = `premium ${pct(prem)}, vàng TG $${nf(xau, 0)} trong vùng bình thường`; }
  qty = Math.min(qty, remaining);
  return { sold, remaining, qty, why, soldThisMonth, left: Math.max(qty - soldThisMonth, 0), gk };
}

/** Planned sales: this month from the current signals (glide), later months at the base pace. Recomputed on every render / refresh. */
function glideSchedule(g, gs) {
  const sched = [];
  let rem = g.remaining, [yy, mm] = today().split("-").map(Number);
  for (let i = 0; rem > 1e-9 && i < 36; i++) {
    const q = i === 0 ? (g.qty === 0 ? 0 : Math.min(g.left, rem)) : Math.min(gs.tranche, rem);
    sched.push({ label: `${String(mm).padStart(2, "0")}/${yy}`, q, now: i === 0, pause: i === 0 && g.qty === 0 });
    rem -= q;
    if (++mm > 12) { mm = 1; yy++; }
    if (i > 0 && gs.tranche <= 0) break;
  }
  return sched;
}

/** Annualised total-asset growth (CAGR of NAV), excluding external deposits/withdrawals.
    Start = earliest purchase date of the initial gold lots; assets then = gold at cost + initial cash
    + securities/savings held before that date (at cost). After that: cash deposits/withdrawals, gold lots added without spending cash,
    pre-existing savings deposits and securities declared later (without spending cash) are external flows. With no flows this is
    exactly (NAV today ÷ NAV at start)^(1/years) − 1; with flows it is the rate that balances them (XIRR on NAV).
    Not annualised under 1 year (GIPS standard). */
function navGrowth(L, d, total) {
  const dated = S.lots.filter((l) => l.date).map((l) => l.date).sort();
  if (!dated.length) return null;
  const t0 = dated[0];
  let nav0 = S.cash0 || 0, skipGold = 0, skipVal = 0;
  const ext = [], add = (date, v) => { if (v) { if (date <= t0) nav0 += v; else ext.push([date, v]); } };
  for (const l of S.lots) {
    if (l.cost == null) { skipGold += l.luong; continue; }
    add(l.date || t0, l.luong * l.cost);
  }
  for (const t of txSorted()) {
    if (t.date > d) continue;
    if (t.type === "cash") add(t.date, t.amount);
    else if (t.type === "buy" && !t.fromCash && t.cost != null) add(t.date, t.luong * t.cost);
    else if (t.type === "dep_open" && t.ext) add(t.date, t.amount);
  }
  for (const h of S.sec || []) {
    if (h.cost == null) { skipVal += secValue(h); continue; }
    add(h.date || t0, (secQty(h) * h.cost) / SEC_TYPES[h.type].unit);
  }
  // Gold lots without a cost: the starting value is unknown, so today's value is left out as well
  const lotsNow = derive(d).lots;
  for (const l of lotsNow) if (l.cost == null) skipVal += l.rem * goldPx(l, L);
  const navNow = total - skipVal;
  if (nav0 <= 0) return null;
  const years = daysBetween(t0, d) / 365, contrib = ext.reduce((s, f) => s + f[1], 0);
  const flows = [[t0, -nav0], ...ext.map(([dt, v]) => [dt, -v]), [d, navNow]];
  const npv = (r) => flows.reduce((s, [dt, v]) => s + v / Math.pow(1 + r, daysBetween(t0, dt) / 365), 0);
  let lo = -0.99, hi = 10, rate = null;
  if (npv(lo) * npv(hi) < 0) { for (let i = 0; i < 100; i++) { const m = (lo + hi) / 2; if (npv(lo) * npv(m) <= 0) hi = m; else lo = m; } rate = (lo + hi) / 2; }
  return { rate, years, t0, nav0, navNow, contrib, cum: navNow / (nav0 + contrib) - 1, skipGold };
}

/* ---------- rendering ---------- */
function render() {
  const st = derive();
  const L = P.latest, d = today();
  const goldVal = goldValue(st.lots, L);
  const sm = secMix(), secVal = sm.bond + sm.equity + sm.sat + sm.other;
  const total = goldVal + st.cash + st.depVal + secVal;
  const prevDate = P.history.length > 1 ? P.history.at(-2).d : d;
  const prev = valueOn(prevDate), prevTotal = prev.gold + prev.cash + prev.dep + prev.sec;
  const unreal = st.lots.reduce((s, l) => s + (l.cost == null ? 0 : l.rem * (goldPx(l, L) - l.cost)), 0);
  const secUnreal = (S.sec || []).reduce((s, h) => s + (secGain(h) ?? 0), 0);
  const pnl = unreal + st.realized + st.interest + secUnreal;

  // Header bar: today's SJC gold buy/sell price, change vs the previous session
  const Y = P.history.length > 1 ? P.history.at(-2) : null;
  const gp = (label, now, before) => `<span class="gp"><span class="muted">${label}</span> <b>${nf(now, 1)}</b>${before ? " " + chg(now - before, nf(Math.abs(now - before), 1)) : ""}</span>`;
  $("#priceStamp").innerHTML = `<span class="muted">Vàng SJC</span>${gp("Mua", L.sjc_buy, Y?.sjc_buy)}${gp("Bán", L.sjc_sell, Y?.sjc_sell)}`;
  $("#priceStamp").title = `Triệu đồng/lượng · so với ${fmtDate(prevDate)} · giá ${livePNJ ? "trực tiếp PNJ" : "theo file giá"} · vàng thế giới cập nhật ${P.updated ? new Date(P.updated).toLocaleString("vi-VN") : "—"}`;
  const dayD = total - prevTotal, dayTxt = `${chg(dayD, `${money(Math.abs(dayD))} (${pct(prevTotal ? total / prevTotal - 1 : 0)})`)} so với ${fmtDate(prevDate)}`;
  $("#kTotal").textContent = money(total);
  $("#kDay").innerHTML = dayTxt;
  const drv = dayDrivers(prevDate, d, dayD);
  $("#kDayWhy").innerHTML = drv.length ? "Do: " + drv.map((x) => `${x.name} ${chg(x.v, money(Math.abs(x.v)))}${x.why ? ` <span class="muted">(${x.why})</span>` : ""}`).join(" · ") : "";
  $("#fundDay").innerHTML = `Giá trị hôm nay <b>${money(total)}</b> ${dayTxt}`;
  const ng = navGrowth(L, d, total);
  const base = ng ? `${money(ng.nav0)} ngày ${fmtDate(ng.t0)} → ${money(ng.navNow)} hôm nay${Math.abs(ng.contrib) >= 1 ? ` · đã loại nạp/rút ròng ${signed(ng.contrib)}` : ""}` : "";
  const skip = ng?.skipGold ? `<br><span class="warn">Chưa tính ${nf(ng.skipGold, 2)} lượng vàng chưa có giá vốn</span>` : "";
  if (!ng) {
    $("#kPnlHead").textContent = "Tăng trưởng tổng tài sản";
    $("#kPnl").innerHTML = '<span class="muted">—</span>';
    $("#kPnlNote").innerHTML = `Cần ngày mua của lô vàng ban đầu để tính. Lãi/lỗ lũy kế ${signed(pnl)}.`;
  } else if (ng.years >= 1 && ng.rate != null) {
    $("#kPnlHead").textContent = "Tăng trưởng tổng tài sản";
    $("#kPnl").innerHTML = `<span class="${cls(ng.rate)}">${pct(ng.rate)}/năm</span>`;
    $("#kPnlNote").innerHTML = `${base} (${nf(ng.years, 1)} năm)` + skip;
  } else {
    $("#kPnlHead").textContent = "Tăng trưởng tổng tài sản";
    $("#kPnl").innerHTML = `<span class="${cls(ng.cum)}">${pct(ng.cum)}</span>`;
    $("#kPnlNote").innerHTML = `${base}; chưa đủ 1 năm nên chưa quy ra %/năm` + skip;
  }
  if (st.errors.length) alert(st.errors.join("\n"));

  // sell-down path
  const g = glide(st), gs = S.settings;
  const plan = g.sold + g.remaining;
  $("#glideBar").style.width = (plan ? (g.sold / plan) * 100 : 100) + "%";
  const keepTxt = `giữ lại ${nf(g.gk.keep, 0)} lượng (${g.gk.floored ? `mức tối thiểu trong cài đặt; phân bổ chiến lược tính ≈ ${nf(g.gk.exact, 1)}` : `khẩu vị ${PROFILES[g.gk.profile].name}: ≈ ${nf(g.gk.exact, 1)} lượng, làm tròn`})`;
  $("#glideProgress").textContent = `Đã bán ${nf(g.sold, 2)} / ${nf(plan, 2)} lượng · ${keepTxt} · còn ${nf(g.remaining, 2)} lượng`;
  let adv;
  if (g.remaining <= 0) adv = "✓ Đã hoàn tất kế hoạch giảm tỷ trọng vàng.";
  else if (g.qty === 0) adv = `Tháng này: tạm dừng bán. ${g.why}.`;
  else if (g.left === 0) adv = `✓ Tháng này đã bán ${nf(g.soldThisMonth, 2)} lượng, đủ đợt đề xuất (${nf(g.qty, 2)}). Đợt tiếp theo: tháng sau.`;
  else adv = `Đợt tháng này: <b>${nf(g.left, 2)} lượng</b> (≈ ${money(g.left * L.sjc_buy)})${g.soldThisMonth ? `, đã bán ${nf(g.soldThisMonth, 2)}` : ""}. Lý do: ${esc(g.why)}.`;
  $("#glideAdvice").innerHTML = adv;
  $("#glideSum").textContent = `Đã bán ${nf(g.sold, g.sold % 1 ? 1 : 0)}/${nf(plan, plan % 1 ? 1 : 0)} lượng · ` + (g.remaining <= 0 ? "hoàn tất"
    : g.qty === 0 ? "tháng này: tạm dừng" : g.left === 0 ? "tháng này: đã đủ đợt" : `tháng này: bán ${nf(g.left, g.left % 1 ? 1 : 0)} lượng`);
  $("#glideHead").innerHTML = `Khẩu vị rủi ro đang áp dụng: <b>${esc(PROFILES[planCfg().profile]?.name || "")}</b> → giữ <b>${nf(g.gk.keep, 0)} lượng</b>, cần bán <b>${nf(g.remaining, 2)} lượng</b>. Đổi khẩu vị rủi ro ở <a href="#strategy" data-focus="profileCards">Chiến lược › Phân bổ chiến lược</a>.`;

  const sched = glideSchedule(g, gs);
  $("#glideSchedule").innerHTML = g.remaining <= 0 ? "" :
    `<div class="chips">${sched.map((s) => `<span class="sch${s.now ? " now" : ""}${s.pause ? " pause" : ""}"><small>${s.label}</small><b>${s.pause ? "dừng" : nf(s.q, s.q % 1 ? 1 : 0) + " lượng"}</b></span>`).join("")}</div>
     <p class="muted small">Dự kiến hoàn tất: <b>${sched.at(-1)?.label || "—"}</b> (${sched.length} tháng). Các tháng sau tính theo nhịp cơ bản ${gs.tranche} lượng/tháng; khi đến kỳ sẽ tăng/giảm theo premium và giá vàng.</p>`;
  $("#glideRule").textContent = `Số lượng giữ lại đi theo phân bổ chiến lược đang chọn. Quy tắc (chỉnh ở mục bên dưới): ${gs.tranche} lượng/tháng; bán thêm ${gs.extra} khi premium > ${gs.premHigh}% hoặc vàng TG ≥ $${gs.xauConfirm}; dừng khi premium < ${gs.premLow}% hoặc vàng TG < $${gs.xauSupport}, riêng khi vàng TG dưới hỗ trợ mà premium > ${gs.premHigh}% thì ${(gs.conflictShare ?? 1) > 0 ? "bán 1 đợt, không bán thêm" : "tạm dừng"}. Tiền thu về: quỹ khẩn cấp → tiết kiệm bậc thang 3–6–12 tháng.`;

  // Overview: passive income, gold-weight reduction progress, 3M NAV
  const pc = planCfg(), mixNow = currentMix(st), inv = Object.values(mixNow).reduce((a, b) => a + b, 0);
  const incNow = passiveIncome(mixNow, pc) / 12, incTgt = passiveIncome(targetMix(inv), pc) / 12;
  $("#kInc").textContent = `${money(incNow)}/tháng`;
  $("#kIncNote").innerHTML = `Lãi tiết kiệm, quỹ trái phiếu, cổ tức của tài sản đang giữ. Khi đạt mục tiêu ${esc(PROFILES[pc.profile].name)}: <b>${money(incTgt)}/tháng</b>`;
  $("#kGlide").textContent = plan ? `${nf(g.sold, g.sold % 1 ? 2 : 0)} / ${nf(plan, plan % 1 ? 2 : 0)} lượng` : "Không cần bán";
  $("#kGlideBar").style.width = (plan ? (g.sold / plan) * 100 : 100) + "%";
  $("#kGlideNote").innerHTML = (g.remaining > 0
    ? `Còn bán ${nf(g.remaining, 2)} lượng, giữ ${nf(g.gk.keep, 0)} · tháng này: ${g.qty === 0 ? "tạm dừng" : g.left > 0 ? `bán ${nf(g.left, 2)} lượng` : "đã đủ đợt"}`
    : `Đã đạt mức giữ ${nf(g.gk.keep, 0)} lượng`) + ` · <a href="#execution" data-focus="glide">Lịch bán ›</a>`;
  renderSpark();

  renderTodo(st, g, L);
  renderAdjust(st);
  renderTx(st);
  renderAlloc(st);
  renderCharts(st);
  renderPlan(st);
  renderTAA(st);
  renderInvest(st);
  renderInflation(st);
  sellPreview();
}

/** Deploy idle cash (cash above the emergency fund, e.g. gold-sale proceeds) according to the selected strategic allocation:
    core equity in this month's DCA tranche (minus what was bought this month) → bond fund → term deposits
    → the rest in short terms while waiting for later equity tranches. Recomputed on every transaction, so it shrinks as steps are done. */
function deployTodo(st, d) {
  const out = [], cur = currentMix(st), total = Object.values(cur).reduce((a, b) => a + b, 0);
  if (!total) return out;
  const tgt = targetMix(total), months = Math.max(1, S.settings.dcaMonths || 12);
  let free = cur.cash - tgt.cash;
  if (cur.cash < tgt.cash - 1) out.push({ ic: "!", t: `Quỹ khẩn cấp còn thiếu ${money(tgt.cash - cur.cash)}`, s: `Mục tiêu ${money(tgt.cash)} tiền mặt; ưu tiên bù trước khi giải ngân` });
  if (free < 1) return out;
  const ym = d.slice(0, 7), name = PROFILES[planCfg().profile]?.name || "";
  // Core equity: this month's DCA tranche = (shortfall at the start of the month) / months left, minus this month's purchases
  const boughtEq = (S.sec || []).filter((h) => (h.date || "").startsWith(ym) && secClass(h) === "equity").reduce((s, h) => s + secValue(h), 0);
  const gapEq = Math.max(tgt.equity - cur.equity, 0);
  const eqNow = Math.min(Math.max((gapEq + boughtEq) / months - boughtEq, 0), gapEq, free);
  if (eqNow >= 1) {
    const etf = Object.fromEntries((INV?.etfs || []).map((e) => [e.code, e]));
    const split = ETF_SPLIT.filter(([c]) => etf[c]).map(([c, w]) => `${c} ${w}% (~${nf(Math.floor((eqNow * w / 100 * 1e6) / etf[c].price), 0)} CCQ)`).join(" · ");
    out.push({ act: 1, ic: "↑", t: `Mua ETF cổ phiếu lõi ≈ ${money(eqNow)} (đợt DCA tháng ${ym.slice(5)}/${ym.slice(0, 4)})`,
      s: `${split || "ETF chỉ số VN30/VN Diamond"}. Còn thiếu ${money(gapEq - eqNow)} so với mục tiêu ${name}, chia ${months} tháng`, go: ["execution", "investBody", "Chi tiết"] });
    free -= eqNow;
  } else if (boughtEq >= 1) out.push({ done: 1, ic: "✓", t: `Đã mua cổ phiếu lõi tháng này (${money(boughtEq)})`, s: "Đợt DCA tiếp theo: tháng sau" });
  // Satellite (Aggressive growth profile): growth equity funds, same DCA pace
  const boughtSat = (S.sec || []).filter((h) => (h.date || "").startsWith(ym) && secClass(h) === "sat").reduce((s, h) => s + secValue(h), 0);
  const gapSat = Math.max(tgt.sat - cur.sat, 0);
  const satNow = Math.min(Math.max((gapSat + boughtSat) / months - boughtSat, 0), gapSat, free);
  if (satNow >= 1) {
    const gf = typeof growthFunds === "function" ? growthFunds(3).map((f) => f.code) : [];
    out.push({ act: 1, ic: "↑", t: `Mua quỹ cổ phiếu tăng trưởng ≈ ${money(satNow)} (vệ tinh, đợt DCA tháng ${ym.slice(5)}/${ym.slice(0, 4)})`,
      s: `${gf.length ? `Chia đều ${gf.join(", ")} (≈ ${money(satNow / gf.length)} mỗi quỹ). ` : ""}Khi ghi mua, chọn Loại quỹ = Tăng trưởng (vệ tinh). Còn thiếu ${money(gapSat - satNow)}`, go: ["execution", "investBody", "Chi tiết"] });
    free -= satNow;
  }
  const bondNow = Math.min(Math.max(tgt.bond - cur.bond, 0), free);
  if (bondNow >= 1) {
    out.push({ act: 1, ic: "↑", t: `Mua quỹ trái phiếu ≈ ${money(bondNow)}`, s: "Chia 2–3 quỹ của các công ty quản lý khác nhau; danh sách và số CCQ ở Giải ngân", go: ["execution", "investBody", "Chi tiết"] });
    free -= bondNow;
  }
  const depNow = Math.min(Math.max(tgt.dep - cur.dep, 0), free);
  if (depNow >= 1) {
    const rate = vn("deposit")?.value, banks = Math.ceil(depNow / 125);
    const ladder = depNow >= 30 ? `bậc thang 3–6–12 tháng, mỗi kỳ ≈ ${money(depNow / 3)}` : "kỳ hạn 6 tháng";
    out.push({ act: 1, ic: "₫", t: `Gửi tiết kiệm có kỳ hạn ≈ ${money(depNow)}`,
      s: `${ladder}${banks > 1 ? `, chia ít nhất ${banks} ngân hàng (bảo hiểm tối đa 125 tr/người/ngân hàng)` : ""}${rate ? `; lãi bình quân hiện ~${nf(rate, 1)}%/năm` : ""}`, go: ["portfolio", "depForm", "Ghi gửi"] });
    free -= depNow;
  }
  if (free >= 1) out.push({ ic: "…", t: `Giữ ${money(free)} chờ các đợt mua cổ phiếu tháng sau`,
    s: gapEq - eqNow + gapSat - satNow >= 1 ? "Gửi kỳ hạn 1 tháng hoặc quỹ trái phiếu/quỹ tiền tệ để vẫn có lãi, rút ra theo nhịp DCA" : "Đã đủ tỷ trọng các lớp; có thể gửi kỳ hạn ngắn hoặc xem lại phân bổ chiến lược", go: ["strategy", "planTable", "Xem"] });
  return out;
}

/** Today's to-dos: from the gold sell-down path, maturing deposits, idle-cash deployment, missing data. */
function renderTodo(st, g, L) {
  const items = [], d = today();
  if (g.remaining > 0) {
    if (g.qty === 0) items.push({ ic: "‖", t: "Tạm dừng bán vàng tháng này", s: g.why });
    else if (g.left > 0) items.push({ act: 1, ic: "↓", t: `Bán ${nf(g.left, 2)} lượng vàng (đợt tháng này, ≈ ${money(g.left * L.sjc_buy)})`, s: `${g.why}. Tiền bán được: giải ngân theo các việc bên dưới`, go: ["portfolio", "sellForm", "Ghi bán"] });
    else items.push({ done: 1, ic: "✓", t: `Đã đủ đợt bán vàng tháng này (${nf(g.soldThisMonth, 2)} lượng)`, s: "Đợt tiếp theo: tháng sau" });
  }
  for (const x of st.deps) {
    const m = depMature(x);
    if (!x.closed && m <= d) items.push({ act: 1, ic: "₫", t: `Tất toán tiết kiệm ${x.bank} (đáo hạn ${fmtDate(m)})`, s: `Gốc ${money(x.amount)}, sau đó tái tục hoặc phân bổ theo đề xuất`, go: ["portfolio", "adjDeps", "Tất toán"] });
  }
  const unk = st.lots.reduce((s, l) => s + (l.cost == null ? l.rem : 0), 0);
  if (unk > 0) items.push({ act: 1, ic: "?", t: `Nhập giá vốn cho ${nf(unk, 2)} lượng vàng`, s: "Để tính đúng lãi/lỗ", go: ["portfolio", "adjLots", "Nhập"] });
  if (S.lots.length && !S.lots.some((l) => l.date)) items.push({ act: 1, ic: "?", t: "Nhập ngày mua cho lô vàng ban đầu", s: "Để tính tăng trưởng tổng tài sản từ lúc mua vàng (Danh mục › Tổng quan); ngày gần đúng cũng được", go: ["portfolio", "adjLots", "Nhập"] });
  const noPx = (S.sec || []).filter((h) => { const s = secPx(h).src; return !s || (s === "giá vốn" && h.type !== "bond"); });
  if (noPx.length) items.push({ act: 1, ic: "?", t: `Nhập giá hiện tại cho ${noPx.map((h) => h.code).join(", ")}`, s: "Không có trong dữ liệu giá tự động, đang tạm tính theo giá vốn", go: ["portfolio", "secAdjust", "Nhập"] });
  items.push(...deployTodo(st, d));
  $("#todoHead").textContent = `Việc cần làm · ${fmtDate(d)}`;
  $("#todoList").innerHTML = items.length
    ? items.map((i) => `<li class="${i.act ? "act" : i.done ? "done" : ""}"><span class="ic">${i.ic}</span><div class="tx">${esc(i.t)}<small>${esc(i.s || "")}</small></div>${i.go ? `<a href="#${i.go[0]}" data-focus="${i.go[1]}">${i.go[2]} ›</a>` : ""}</li>`).join("")
    : `<li class="done"><span class="ic">✓</span><div class="tx">Không có việc cần làm hôm nay.</div></li>`;
}

/* ---------- Portfolio › Holdings & transactions ----------
   Inline edit cells: data-edit="src:id:field" (src = init → S.lots, tx → S.tx, sec → S.sec).
   Columns: [field, label, type]; type: num | date | text | sel:value=label,... | code (symbol, suggested from data). */
const SEC_GROUPS = {
  eq: { title: "Cổ phiếu & ETF", types: ["stock", "etf"], cols: [["type", "Loại", "sel:stock=Cổ phiếu,etf=ETF"], ["code", "Mã", "code"], ["qty", "Số lượng", "num"], ["cost", "Giá vốn TB (đ)", "num"], ["date", "Ngày mua", "date"], ["broker", "Công ty CK", "text"], ["price", "Giá hiện tại (đ)", "num"]],
    note: "Giá hiện tại để trống = tự động lấy giá (VNDirect, cập nhật 4 lần/ngày) nếu mã có trong dữ liệu; mã khác cần nhập tay. Cổ phiếu tự chọn tính là Vệ tinh, ETF là Cổ phiếu lõi." },
  fund: { title: "Chứng chỉ quỹ mở", types: ["fund"], cols: [["code", "Mã quỹ", "code"], ["fclass", "Loại quỹ", "sel:=Tự động,equity=Cổ phiếu,bond=Trái phiếu,sat=Tăng trưởng (vệ tinh)"], ["qty", "Số CCQ", "num"], ["cost", "NAV lúc mua (đ)", "num"], ["date", "Ngày mua", "date"], ["broker", "Nền tảng", "text"], ["price", "NAV hiện tại (đ)", "num"]],
    note: "NAV hiện tại để trống = tự động lấy từ fmarket nếu quỹ có trong dữ liệu. Loại quỹ tự động: quỹ trái phiếu → Trái phiếu, còn lại → Cổ phiếu lõi." },
  bond: { title: "Trái phiếu", types: ["bond"], cols: [["code", "Mã / tên", "text"], ["qty", "Số lượng", "num"], ["cost", "Giá mua (đ)", "num"], ["coupon", "Coupon (%/năm)", "num"], ["date", "Ngày mua", "date"], ["maturity", "Đáo hạn", "date"], ["price", "Giá hiện tại (đ)", "num"]],
    note: "Giá hiện tại để trống = tính theo giá mua." },
  other: { title: "Tài sản khác", types: ["other"], cols: [["code", "Tên tài sản", "text"], ["cat", "Loại (BĐS, crypto…)", "text"], ["date", "Ngày mua", "date"], ["cost", "Giá vốn (tr)", "num"], ["price", "Giá trị hiện tại (tr)", "num"]],
    note: "Tính vào tổng tài sản nhưng không tham gia bài toán phân bổ (không thanh khoản, không có kỳ vọng thị trường). Đơn vị: triệu VND." },
};
const NUM_FIELDS = ["luong", "cost", "amount", "rate", "months", "qty", "price", "coupon"];
const TEXT_REQUIRED = { bank: "Cần tên ngân hàng.", code: "Cần mã / tên tài sản." };

function cell(src, id, field, val, kind, extra = "") {
  const key = `data-edit="${src}:${id}:${field}"`;
  if (kind.startsWith("sel:")) {
    const opts = kind.slice(4).split(",").map((o) => o.split("="));
    return `<select ${key}>${opts.map(([v, n]) => `<option value="${v}"${(val ?? "") === v ? " selected" : ""}>${n}</option>`).join("")}</select>`;
  }
  const attrs = kind === "num" ? 'type="number" step="any" min="0"' : kind === "date" ? 'type="date"' : kind === "code" ? 'list="dlCodes" class="code" maxlength="20"' : 'class="wide" maxlength="120"';
  return `<input ${attrs} ${extra} value="${esc(val ?? "")}" ${key}>`;
}

/** Build the securities blocks once: table + add form generated from SEC_GROUPS. */
function buildSecAdjust() {
  if ($("#secAdjust").dataset.built) return;
  $("#secAdjust").dataset.built = 1;
  $("#secAdjust").innerHTML = Object.entries(SEC_GROUPS).map(([g, G]) => `
    <details class="card acc" id="acc-${g}">
      <summary><span>${G.title}</span><b id="accSum-${g}"></b></summary>
      <div class="tablewrap"><table id="adj-${g}" class="edit"></table></div>
      <details class="addbox"><summary>+ Thêm: ${G.title}</summary>
        <form class="grid" data-addsec="${g}">
          ${G.cols.map(([f, n, k]) => k.startsWith("sel:")
            ? `<label>${n}<select name="${f}">${k.slice(4).split(",").map((o) => o.split("=")).map(([v, t]) => `<option value="${v}">${t}</option>`).join("")}</select></label>`
            : `<label>${n}<input name="${f}" ${k === "num" ? 'type="number" step="any" min="0"' : k === "date" ? 'type="date"' : k === "code" ? 'list="dlCodes" maxlength="20"' : 'maxlength="120"'}${["code", "qty"].includes(f) || (g === "other" && f === "price") ? " required" : ""}></label>`).join("")}
          <button type="submit">Thêm</button>
        </form>
      </details>
      <p class="muted small">${G.note}</p>
    </details>`).join("");
  const codes = typeof INV !== "undefined" && INV ? [...INV.stocks, ...INV.etfs, ...INV.equityFunds, ...INV.bondFunds] : [];
  $("#dlCodes").innerHTML = codes.map((x) => `<option value="${esc(x.code)}">${esc(x.name || x.index || "")}</option>`).join("");
}

function renderAdjust(st) {
  buildSecAdjust();
  const L = P.latest, del = (attr, id) => `<td><button type="button" class="ghost" ${attr}="${id}">Xóa</button></td>`;
  // Gold
  $("#adjLots").innerHTML = `<tr><th>Loại</th><th>Ngày mua</th><th>Số lượng (lượng)</th><th>Giá vốn (tr/lượng)</th><th>Giá hiện tại (tr/lượng)</th><th>Nơi mua / ghi chú</th><th>Còn lại</th><th>Giá trị</th><th>Lãi/lỗ chưa chốt</th><th></th></tr>` +
    st.lots.map((l) => { const px = goldPx(l, L), gain = l.cost == null ? null : l.rem * (px - l.cost); return `<tr>
      <td>${cell(l.src, l.id, "kind", l.kind || "sjc", "sel:" + Object.entries(GOLD_KINDS).map(([k, n]) => `${k}=${n}`).join(","))}</td>
      <td>${cell(l.src, l.id, "date", l.date, "date")}</td>
      <td>${cell(l.src, l.id, "luong", l.luong, "num")}</td>
      <td>${cell(l.src, l.id, "cost", l.cost, "num", 'placeholder="?"')}</td>
      <td>${l.kind === "other" ? cell(l.src, l.id, "price", l.price, "num", 'placeholder="= giá vốn"') : `<span class="muted">${nf(goldPx(l, L), 1)} (tự động)</span>`}</td>
      <td>${cell(l.src, l.id, "note", l.note, "text")}</td>
      <td>${nf(l.rem, 2)}</td><td>${money(l.rem * px)}</td>
      <td class="${gain == null ? "muted" : cls(gain)}">${gain == null ? "chưa có giá vốn" : `${signed(gain)} (${pct(px / l.cost - 1)})`}</td>
      ${l.src === "init" ? del("data-dellot", l.id) : del("data-del", l.id)}</tr>`; }).join("");
  $("#accSum-gold").textContent = `${nf(st.gold, 2)} lượng · ${money(goldValue(st.lots, L))}`;
  // Cash
  $("#adjCashNow").textContent = money(st.cash);
  $("#accSum-cash").textContent = money(st.cash);
  // Savings
  const open = st.deps.filter((x) => !x.closed), d = today();
  $("#adjDeps").innerHTML = open.length
    ? `<tr><th>Ngân hàng</th><th>Ngày gửi</th><th>Số tiền (tr)</th><th>Lãi (%/năm)</th><th>Kỳ hạn (tháng)</th><th>Lãi dồn tích</th><th>Đáo hạn</th><th></th><th></th></tr>` +
      open.map((x) => { const m = depMature(x); return `<tr>
        <td>${cell("tx", x.id, "bank", x.bank, "text")}</td>
        <td>${cell("tx", x.id, "date", x.date, "date")}</td>
        <td>${cell("tx", x.id, "amount", x.amount, "num")}</td>
        <td>${cell("tx", x.id, "rate", x.rate, "num")}</td>
        <td>${cell("tx", x.id, "months", x.months, "num")}</td>
        <td class="up">${signed(depValue(x, d) - x.amount)}</td>
        <td>${fmtDate(m)}${m <= d ? " <b>· đáo hạn</b>" : ""}</td>
        <td><button type="button" class="ghost" data-close="${x.id}">Tất toán</button></td>${del("data-del", x.id)}</tr>`; }).join("")
    : `<tr><td class="muted">Không có khoản tiết kiệm đang gửi.</td></tr>`;
  $("#accSum-dep").textContent = `${open.length} sổ · ${money(st.depVal)}`;
  // Securities & other assets
  for (const [g, G] of Object.entries(SEC_GROUPS)) {
    const list = (S.sec || []).filter((h) => G.types.includes(h.type));
    $(`#adj-${g}`).innerHTML = list.length
      ? `<tr>${G.cols.map(([, n]) => `<th>${n}</th>`).join("")}<th>Giá trị</th><th>Lãi/lỗ</th><th></th></tr>` +
        list.map((h) => {
          const auto = autoPx(h), gain = secGain(h), px = secPx(h);
          return `<tr>${G.cols.map(([f, , k]) => `<td>${cell("sec", h.id, f, h[f], k, f === "price" ? `placeholder="${auto != null ? "≈ " + nf(auto, 0) : h.type === "bond" ? "= giá mua" : "nhập giá"}" title="${auto != null ? "Giá tự động, nhập số để ghi đè" : ""}"` : "")}</td>`).join("")}
            <td>${money(secValue(h))}${px.src ? "" : ' <span class="warn">chưa có giá</span>'}</td>
            <td class="${gain == null ? "muted" : cls(gain)}">${gain == null ? "—" : `${signed(gain)}${h.cost ? ` (${pct(px.p / h.cost - 1)})` : ""}`}</td>
            ${del("data-delsec", h.id)}</tr>`;
        }).join("")
      : `<tr><td class="muted">Chưa có. Bấm "+ Thêm" bên dưới.</td></tr>`;
    $(`#accSum-${g}`).textContent = list.length ? `${list.length} mục · ${money(list.reduce((s, h) => s + secValue(h), 0))}` : "";
  }
}

/** Apply one inline edit; reject it if it would break existing transactions. */
function applyEdit(el) {
  const [src, id, field] = el.dataset.edit.split(":");
  const obj = src === "init" ? S.lots.find((l) => l.id === id) : src === "sec" ? S.sec.find((h) => h.id === id) : S.tx.find((t) => t.id === id);
  if (!obj) return;
  const raw = el.value.trim();
  let v = NUM_FIELDS.includes(field) ? num(raw) : raw;
  let bad = null;
  if (["luong", "amount", "months", "qty"].includes(field) && !(v > 0)) bad = "Giá trị phải lớn hơn 0.";
  else if (NUM_FIELDS.includes(field) && v != null && (isNaN(v) || v < 0)) bad = "Giá trị không được âm.";
  else if (TEXT_REQUIRED[field] && !v) bad = TEXT_REQUIRED[field];
  else if (field === "date" && !v) { if (src === "tx") bad = "Cần ngày giao dịch."; else v = null; }
  else if ((field === "maturity" || field === "fclass") && !v) v = null;
  if (field === "code" && obj.type !== "other" && obj.type !== "bond") v = v.toUpperCase();
  if (bad) { alert(bad); render(); return; }
  const old = obj[field];
  obj[field] = v;
  const err = derive().errors;
  if (err.length) { obj[field] = old; alert("Không điều chỉnh được: " + err.join("; ")); }
  else save();
  render();
}

const depMature = (x) => { const m = new Date(x.date); m.setMonth(m.getMonth() + Number(x.months)); return m.toLocaleDateString("sv-SE"); };

const TX_LABEL = { sell: "Bán vàng", buy: "Mua vàng", dep_open: "Gửi tiết kiệm", dep_close: "Tất toán TK", cash: "Tiền mặt" };
function renderTx(st) {
  const saleById = Object.fromEntries(st.sales.map((s) => [s.id, s]));
  const rows = txSorted().reverse().map((t) => {
    let detail = "", flow = 0;
    if (t.type === "sell") {
      const s = saleById[t.id]; flow = t.luong * t.price;
      detail = `${nf(t.luong, 2)} lượng × ${nf(t.price, 1)} tr · lãi ${s ? signed(s.pnl) : "—"}${s?.unknown ? ` (${nf(s.unknown, 2)} lượng chưa có giá vốn)` : ""}`;
    } else if (t.type === "buy") { flow = t.fromCash ? -t.luong * (t.cost || 0) : 0; detail = `${nf(t.luong, 2)} lượng${t.cost ? " × " + nf(t.cost, 1) + " tr" : ""}`; }
    else if (t.type === "dep_open") { flow = t.ext ? 0 : -t.amount; detail = `${esc(t.bank)} · ${money(t.amount)} · ${t.months} tháng · ${nf(t.rate, 2)}%${t.ext ? " · sổ có từ trước" : ""}`; }
    else if (t.type === "dep_close") { flow = t.received; detail = "Nhận gốc + lãi"; }
    else if (t.type === "cash") { flow = t.amount; }
    if (t.note) detail += (detail ? " · " : "") + esc(t.note);
    return `<tr><td>${fmtDate(t.date)}</td><td>${TX_LABEL[t.type]}</td><td style="text-align:left">${detail}</td>
      <td class="${flow ? cls(flow) : "muted"}">${flow ? signed(flow) : "—"}</td><td><button class="ghost" data-del="${t.id}">Xóa</button></td></tr>`;
  });
  $("#txTable").innerHTML = rows.length
    ? `<tr><th>Ngày</th><th>Loại</th><th style="text-align:left">Chi tiết</th><th>Tiền mặt</th><th></th></tr>` + rows.join("")
    : `<tr><td class="muted">Chưa có giao dịch.</td></tr>`;
  $("#accSum-tx").textContent = rows.length ? `${rows.length} giao dịch` : "";
}

/** NAV over the last 3 months (sparkline in the NAV tile). */
function renderSpark() {
  const H = historySince(90), v = H.map((h) => { const x = valueOn(h.d); return x.gold + x.cash + x.dep + x.sec; });
  if (v.length < 2) return;
  const c = css("--accent");
  if (charts.spark) charts.spark.destroy();
  charts.spark = new Chart($("#chartSpark"), { type: "line", data: { labels: H.map((h) => h.d), datasets: [{ data: v, borderColor: c, backgroundColor: c + "1f", fill: true, borderWidth: 1.5, pointRadius: 0, tension: 0.25 }] },
    options: { maintainAspectRatio: false, animation: false, plugins: { legend: { display: false }, tooltip: { enabled: false } }, scales: { x: { display: false }, y: { display: false, min: 0 } } } }); // y from 0: the line shows the change in true proportion
  $("#kSpark").innerHTML = `3M ${chg(v.at(-1) - v[0], `${money(Math.abs(v.at(-1) - v[0]))} (${pct(v.at(-1) / v[0] - 1)})`)}`;
}

/** Asset allocation: current vs the selected profile's target, allocation-gap bars (percentage points). */
function renderAlloc(st) {
  const cur = currentMix(st), inv = Object.values(cur).reduce((a, b) => a + b, 0), tgt = targetMix(inv), other = secMix().other;
  const w = (v) => (inv ? (v / inv) * 100 : 0);
  const rows = CLASSES.map(([k, name, color]) => ({ k, name, color: css(color), v: cur[k], w: w(cur[k]), t: w(tgt[k]) })).filter((r) => r.v >= 0.5 || r.t >= 0.5);
  const maxD = Math.max(5, ...rows.map((r) => Math.abs(r.t - r.w)));
  $("#allocTable").innerHTML = `<tr><th>Lớp</th><th>Giá trị</th><th>Hiện tại</th><th>Mục tiêu</th><th class="drift">Lệch (điểm %)</th></tr>` +
    rows.map((r) => {
      const d = r.t - r.w, k = d > 0 ? "up" : "down";
      return `<tr><td><span class="dot" style="background:${r.color}"></span>${r.name}</td>
        <td>${money(r.v)}${r.k === "gold" ? `<br><small class="muted">${nf(st.gold, 2)} lượng</small>` : ""}</td><td>${nf(r.w, 1)}%</td><td class="muted">${nf(r.t, 0)}%</td>
        <td class="drift">${Math.abs(d) < 1 ? '<span class="muted">Khớp</span>' : `<span class="dbar ${k}"><i style="width:${(Math.abs(d) / maxD) * 100}%"></i></span><span class="${k}">${d > 0 ? "+" : "−"}${nf(Math.abs(d), 0)}</span>`}</td></tr>`;
    }).join("") +
    (other > 0 ? `<tr><td><span class="dot" style="background:${css("--muted")}"></span>Tài sản khác</td><td>${money(other)}</td><td colspan="3" class="muted">không tham gia phân bổ</td></tr>` : "");
  // Two pie charts with the same palette: current (incl. other assets) and the selected profile's target
  $("#allocTgtCap").textContent = `Mục tiêu · ${PROFILES[planCfg().profile].name}`;
  const pie = (key, el, items) => {
    const data = { labels: items.map((x) => x[0]), datasets: [{ data: items.map((x) => x[1]), backgroundColor: items.map((x) => x[2]), borderWidth: 0 }] };
    if (charts[key]) { charts[key].data = data; charts[key].update(); return; }
    charts[key] = new Chart($(el), { type: "doughnut", data, options: { cutout: "68%", plugins: { legend: { display: false },
      tooltip: { callbacks: { label: (c) => `${c.label}: ${nf((c.parsed / c.dataset.data.reduce((a, b) => a + b, 0)) * 100, 1)}%` } } }, maintainAspectRatio: false } });
  };
  pie("alloc", "#chartAlloc", rows.map((r) => [r.name, Math.max(r.v, 0), r.color]).concat(other > 0 ? [["Tài sản khác", other, css("--muted")]] : []));
  pie("allocTgt", "#chartAllocTgt", rows.map((r) => [r.name, Math.max(tgt[r.k], 0), r.color]));
}

function renderCharts(st) {
  const H0 = historySince(range), H = thinDates(H0);
  const labels = H.map((h) => fmtDate(h.d).slice(0, 5) + (range === 0 || range >= 365 ? "/" + h.d.slice(2, 4) : ""));
  const vals = H.map((h) => valueOn(h.d));
  const est = H.map((h) => !!h.est);
  const dash = (ctx) => (est[ctx.p1DataIndex] ? [5, 4] : undefined);
  const grid = css("--line"), ink = css("--muted");
  const base = {
    maintainAspectRatio: false, interaction: { mode: "index", intersect: false }, animation: false,
    scales: { x: { ticks: { color: ink, maxTicksLimit: 6, maxRotation: 0 }, grid: { display: false } }, y: { ticks: { color: ink }, grid: { color: grid } } },
    plugins: { legend: { labels: { color: ink, boxWidth: 12 } } },
  };
  const ds = (label, key, color) => ({ label, data: vals.map((v) => v[key]), borderColor: color, backgroundColor: color + "55", fill: true, pointRadius: 0, borderWidth: 1.5, segment: { borderDash: dash } });
  const fund = { labels, datasets: [ds("Vàng", "gold", css("--gold")), ds("Tiền mặt", "cash", css("--cash")), ds("Tiết kiệm", "dep", css("--dep")),
    ...((S.sec || []).length ? [ds("Chứng khoán & khác", "sec", css("--equity"))] : [])] };
  const fundOpt = structuredClone(base);
  fundOpt.scales.y.stacked = true;
  fundOpt.scales.y.beginAtZero = true; // stacked area: axis starts at 0 so the bottom layer (gold) is not cut off when the mix changes
  fundOpt.scales.y.ticks.callback = (v) => money(v);
  fundOpt.plugins.tooltip = { callbacks: { label: (c) => `${c.dataset.label}: ${money(c.parsed.y)}`, footer: (items) => "Tổng: " + money(items.reduce((s, i) => s + i.parsed.y, 0)) + (est[items[0].dataIndex] ? " (giá ước tính)" : "") } };
  if (charts.fund) charts.fund.destroy();
  charts.fund = new Chart($("#chartFund"), { type: "line", data: fund, options: fundOpt });

  // a sale is drawn on the first plotted day on or after its date (the chart may show one point per week)
  const salePts = H.map(() => null);
  st.sales.forEach((s) => { if (!H0.length || s.date < H0[0].d) return; const i = H.findIndex((h) => h.d >= s.date); if (i >= 0) salePts[i] = s.price; });
  const gold = {
    labels, datasets: [
      { label: "SJC mua vào", data: H.map((h) => h.sjc_buy), borderColor: css("--gold"), pointRadius: 0, borderWidth: 2, segment: { borderDash: dash } },
      { label: "Thế giới quy đổi", data: H.map((h) => h.world), borderColor: css("--dep"), pointRadius: 0, borderWidth: 1.5 },
      { label: "Bạn đã bán", data: salePts, type: "scatter", backgroundColor: css("--down"), pointRadius: 6, showLine: false },
    ],
  };
  const goldOpt = structuredClone(base);
  goldOpt.plugins.tooltip = { callbacks: { label: (c) => (c.parsed.y == null ? null : `${c.dataset.label}: ${nf(c.parsed.y, 1)} tr`) } };
  if (charts.gold) charts.gold.destroy();
  charts.gold = new Chart($("#chartGold"), { type: "line", data: gold, options: goldOpt });
}

function sellPreview() {
  const f = $("#sellForm"), q = num(f.luong.value), p = num(f.price.value);
  if (!q || !p) { $("#sellPreview").textContent = ""; return; }
  const st = derive();
  if (q > st.gold + 1e-9) { $("#sellPreview").innerHTML = `<span class="warn">Vượt số vàng đang có (${nf(st.gold, 2)} lượng)</span>`; return; }
  let left = q, pnl = 0, unk = 0;
  for (const l of st.lots) { const t = Math.min(l.rem, left); if (t <= 0) continue; left -= t; if (l.cost == null) unk += t; else pnl += t * (p - l.cost); }
  $("#sellPreview").innerHTML = `Thu về ${money(q * p)} · lãi chốt ${signed(pnl)}${unk ? ` (chưa tính ${nf(unk, 2)} lượng chưa có giá vốn)` : ""} · còn lại ${nf(st.gold - q, 2)} lượng`;
}

/* ---------- actions ---------- */
function addTx(t) {
  t.id = t.id || uid(); t.seq = Date.now();
  S.tx.push(t);
  if (derive().errors.length) { S.tx.pop(); alert("Giao dịch không hợp lệ: " + derive().errors.join("; ")); return false; }
  save(); render(); return true;
}

function bind() {
  document.querySelectorAll('input[type=date]').forEach((i) => (i.value = today()));
  bindPlan();
  bindMacro();

  $("#loginForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target, u = f.user.value.trim().toLowerCase();
    const email = u.includes("@") ? u : `${u}@${CFG.emailDomain}`;
    $("#loginErr").textContent = "";
    f.querySelector("button").disabled = true;
    const { data, error } = await sb.auth.signInWithPassword({ email, password: f.pass.value });
    f.querySelector("button").disabled = false;
    f.pass.value = "";
    if (error) { $("#loginErr").textContent = "Sai tên đăng nhập hoặc mật khẩu."; return; }
    await afterLogin(data.user);
  };
  $("#btnLogout").onclick = async () => { try { localStorage.removeItem(ACCT_CACHE); localStorage.removeItem("rounds_gtok"); } catch { /* ignore */ } await sb.auth.signOut(); location.reload(); };
  $("#pwForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target, msg = $("#pwMsg");
    if (f.pw.value !== f.pw2.value) { msg.className = "small warn"; msg.textContent = "Hai mật khẩu không khớp."; return; }
    f.querySelector("button").disabled = true;
    const { error } = await sb.auth.updateUser({ password: f.pw.value });
    f.querySelector("button").disabled = false;
    f.reset();
    msg.className = error ? "small warn" : "small up";
    msg.textContent = error ? "Không đổi được mật khẩu: " + error.message : "Đã đổi mật khẩu ✓";
  };

  $("#setupForm").onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    S = { v: 1, created: today(), cash0: num(f.cash.value) || 0, lots: [{ id: uid(), date: null, luong: num(f.luong.value), cost: num(f.cost.value), note: "Vàng SJC ban đầu" }], tx: [], settings: { ...DEFAULT_SETTINGS } };
    save(); start();
  };

  $("#sellForm").oninput = sellPreview;
  $("#sellForm").onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    const t = { type: "sell", date: f.date.value, luong: num(f.luong.value), price: num(f.price.value), note: f.note.value.trim() };
    if (!confirm(`Ghi nhận bán ${nf(t.luong, 2)} lượng × ${nf(t.price, 1)} tr = ${money(t.luong * t.price)} vào tiền mặt?`)) return;
    if (addTx(t)) { f.luong.value = ""; f.note.value = ""; alert("Đã ghi nhận. Nhớ xuất file sao lưu."); }
  };

  // Savings deposit: new (reduces cash) or pre-existing (ext, does not)
  $("#depForm").onsubmit = (e) => {
    e.preventDefault();
    const f = e.target, amount = num(f.amount.value), fromCash = f.fromCash.checked;
    if (fromCash && amount > derive().cash + 1e-9 && !confirm("Số tiền lớn hơn tiền mặt đang có. Vẫn ghi nhận?")) return;
    if (amount > 125) alert("Lưu ý: vượt hạn mức bảo hiểm tiền gửi 125 tr/người/ngân hàng.");
    const t = { type: "dep_open", date: f.date.value, bank: f.bank.value.trim(), amount, rate: num(f.rate.value), months: num(f.months.value) };
    if (!fromCash) t.ext = true;
    if (addTx(t)) f.amount.value = "";
  };

  $("#cashForm").onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    if (addTx({ type: "cash", date: f.date.value, amount: num(f.amount.value), note: f.note.value.trim() })) { f.amount.value = ""; f.note.value = ""; }
  };

  // Add a gold lot: new purchase (transaction, reduces cash) or gold already held (initial lot)
  $("#lotForm").onsubmit = (e) => {
    e.preventDefault();
    const f = e.target, kind = f.kind.value;
    const lot = { date: f.date.value || null, luong: num(f.luong.value), cost: num(f.cost.value), kind, note: f.note.value.trim() };
    if (kind === "other") lot.price = num(f.price.value);
    if (f.fromCash.checked) {
      if (lot.cost == null) { alert("Cần giá vốn để trừ vào tiền mặt."); return; }
      if (!addTx({ type: "buy", ...lot, date: lot.date || today(), fromCash: true })) return;
    } else { S.lots.push({ id: uid(), ...lot }); save(); render(); }
    f.reset();
  };

  $("#adjCashForm").onsubmit = (e) => {
    e.preventDefault();
    const f = e.target, diff = num(f.actual.value) - derive().cash;
    if (Math.abs(diff) < 0.005) { alert("Số dư đã khớp, không cần điều chỉnh."); return; }
    if (!confirm(`Ghi điều chỉnh tiền mặt ${signed(diff)} để số dư thành ${money(num(f.actual.value))}?`)) return;
    if (addTx({ type: "cash", date: today(), amount: Math.round(diff * 100) / 100, note: ("Điều chỉnh số dư " + f.note.value.trim()).trim() })) f.reset();
  };

  document.addEventListener("submit", (e) => {
    const f = e.target.closest("form[data-addsec]");
    if (!f) return;
    e.preventDefault();
    const g = f.dataset.addsec, h = { id: uid(), type: SEC_GROUPS[g].types[0] };
    for (const [field] of SEC_GROUPS[g].cols) {
      const raw = f[field].value.trim();
      h[field] = NUM_FIELDS.includes(field) ? num(raw) : raw || null;
    }
    if (h.code && h.type !== "other" && h.type !== "bond") h.code = h.code.toUpperCase();
    (S.sec ||= []).push(h); save(); render(); f.reset();
  });

  document.addEventListener("change", (e) => {
    if (e.target.dataset?.edit) applyEdit(e.target);
  });

  document.addEventListener("click", (e) => {
    const delSec = e.target.dataset?.delsec;
    if (delSec) {
      const h = S.sec.find((x) => x.id === delSec);
      if (!h || !confirm(`Xóa ${SEC_TYPES[h.type].name.toLowerCase()} "${h.code}"?`)) return;
      S.sec = S.sec.filter((x) => x.id !== delSec); save(); render(); return;
    }
    const delLot = e.target.dataset?.dellot;
    if (delLot) {
      const i = S.lots.findIndex((l) => l.id === delLot);
      if (i < 0 || !confirm(`Xóa lô vàng ban đầu "${S.lots[i].note || "Lô vàng"}" (${nf(S.lots[i].luong, 2)} lượng)?`)) return;
      const [lot] = S.lots.splice(i, 1);
      const err = derive().errors;
      if (err.length) { S.lots.splice(i, 0, lot); alert("Không xóa được: " + err.join("; ")); return; }
      save(); render(); return;
    }
    const del = e.target.dataset?.del, close = e.target.dataset?.close;
    if (del) {
      const t = S.tx.find((x) => x.id === del);
      if (!confirm(`Xóa giao dịch "${TX_LABEL[t.type]}" ngày ${fmtDate(t.date)}?`)) return;
      const backup = S.tx;
      S.tx = S.tx.filter((x) => x.id !== del && x.depId !== del);
      const err = derive().errors;
      if (err.length) { S.tx = backup; alert("Không xóa được: " + err.join("; ")); return; }
      save(); render();
    }
    if (close) {
      const dep = derive().deps.find((x) => x.id === close);
      const date = prompt("Ngày tất toán (YYYY-MM-DD):", today());
      if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      const rec = num(prompt("Số tiền nhận về (tr VND, gồm gốc + lãi):", depValue(dep, date).toFixed(2)));
      if (rec == null || isNaN(rec)) return;
      addTx({ type: "dep_close", date, depId: close, received: rec });
    }
    const r = e.target.dataset?.r;
    if (r != null && e.target.closest("#range")) {
      range = Number(r);
      document.querySelectorAll("#range button").forEach((b) => b.classList.toggle("on", b === e.target));
      renderCharts(derive());
    }
  });

  $("#btnExport").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 2)], { type: "application/json" }));
    a.download = `quan-ly-tai-san-${today()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  document.querySelectorAll("[data-import]").forEach((inp) => (inp.onchange = async () => {
    const file = inp.files[0];
    if (!file) return;
    try {
      const x = JSON.parse(await file.text());
      if (!validState(x)) throw new Error("file không đúng định dạng sao lưu của app");
      if (S && !confirm("Thay toàn bộ dữ liệu hiện tại bằng file này?")) return;
      x.settings = { ...DEFAULT_SETTINGS, ...(x.settings || {}) };
      S = x; save(); start();
    } catch (err) { alert("Không nhập được: " + err.message); }
    inp.value = "";
  }));
  $("#btnReset").onclick = async () => {
    if (!confirm("Xóa toàn bộ dữ liệu trong trình duyệt này? Hãy xuất sao lưu trước.")) return;
    if (prompt('Gõ "XOA" để xác nhận') !== "XOA") return;
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
    if (sb) await sb.from("portfolios").delete().eq("user_id", user.id);
    location.reload();
  };

  $("#setForm").onsubmit = (e) => {
    e.preventDefault();
    for (const k of Object.keys(DEFAULT_SETTINGS)) S.settings[k] = num(e.target[k].value) ?? DEFAULT_SETTINGS[k];
    save(); render();
  };
}

function start() {
  $("#setup").hidden = true;
  $("#app").hidden = false;
  S.settings = { ...DEFAULT_SETTINGS, ...(S.settings || {}) };
  S.sec ||= [];
  const f = $("#setForm");
  for (const k of Object.keys(DEFAULT_SETTINGS)) f[k].value = k === "conflictShare" ? ((S.settings[k] ?? 1) > 0 ? 1 : 0) : S.settings[k];
  $("#sellForm").price.value = P.latest.sjc_buy;
  fillAssume();
  renderMacroStatic();
  render();
}

async function afterLogin(u) {
  user = u;
  $("#login").hidden = true;
  const cached = lsGet(ACCT_CACHE);
  const mine = cached?.uid === u.id && validState(cached.S) ? cached.S : null;
  if (mine && $("#app").hidden) { // show the last copy at once, read-only until the account answers
    acctReadOnly = "Đang tải dữ liệu tài khoản, chưa lưu được thay đổi…";
    S = structuredClone(mine); start();
    $("#saveState").textContent = "Đang đồng bộ…";
  }
  const [{ data: prof }, { data, error }] = await Promise.all([
    sb.from("profiles").select("username, role").eq("id", u.id).maybeSingle(),
    sb.from("portfolios").select("data").eq("user_id", u.id).maybeSingle(),
  ]);
  $("#userBox").hidden = false;
  $("#acctLocal").hidden = true;
  $("#userName").textContent = prof?.username || u.email.split("@")[0];
  $("#userRole").hidden = prof?.role !== "admin";
  if (error) {
    if (mine) { // offline / Supabase down: keep showing the device copy, never save it over the account
      acctReadOnly = "Không kết nối được tài khoản: đang xem bản lưu trên máy, thay đổi chưa được lưu. Tải lại trang khi có mạng.";
      $("#saveState").innerHTML = `<span class="warn">Ngoại tuyến · chỉ xem</span>`;
      if ($("#app").hidden) { S = structuredClone(mine); start(); }
      return;
    }
    alert("Không tải được dữ liệu: " + error.message); return;
  }
  acctReadOnly = "";
  if (data && validState(data.data)) { S = data.data; lsSet(ACCT_CACHE, { uid: u.id, S }); start(); $("#saveState").textContent = ""; return; }
  const local = load(); // first sign-in: offer to move the data already in this browser to the account
  if (validState(local) && confirm("Tìm thấy dữ liệu trên trình duyệt này. Chuyển lên tài khoản của bạn?")) {
    S = local; save(); start(); return;
  }
  $("#setupNote").textContent = "Dữ liệu được lưu vào tài khoản của bạn, chỉ bạn xem được. Nhập file sao lưu nếu đã có.";
  $("#setup").hidden = false;
}

(async function main() {
  bind();
  loadNews(); // not awaited: only the Market tab needs it (renders itself when it arrives)
  const net = Promise.all([loadPrices(), loadMacro()]).then(() => cacheData());
  if (useDataCache()) { // last data at once; redraw when the network answers (offline: the cached picture stays)
    net.then(() => { if ($("#app").hidden) return; goldVNKey = null; simKey = ""; profileCardKey = ""; renderMacroStatic(); render(); });
  } else await net;
  if (!P || !P.history?.length) { $("#priceStamp").innerHTML = '<span class="warn">Không tải được giá vàng. Kiểm tra kết nối mạng.</span>'; return; }
  if (sb) {
    const { data } = await sb.auth.getSession();
    if (data.session) await afterLogin(data.session.user);
    else $("#login").hidden = false;
    return;
  }
  S = load();
  if (validState(S)) start();
  else $("#setup").hidden = false;
})();

if ("serviceWorker" in navigator) navigator.serviceWorker.register("../sw.js").catch(() => {}); // offline support (sw.js at the site root)
