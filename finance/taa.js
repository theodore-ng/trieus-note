"use strict";
/* Tactical asset allocation (TAA, CFA Level III) around the strategic allocation (SAA, plan.js).
   Scores market signals per class (+1 favourable / −1 unfavourable) → tilts weights by at most ±TAA_BAND percentage points,
   total tilt = 0 (the remainder goes to cash + savings), keeping the IPS constraints (bounds()).
   Tilts are saved to S.settings.tilt only when the user taps "Áp dụng" (Apply); targetMix() adds them to the current SAA,
   so the SAA still updates with the CME. Satellite is not tilted (CFA assumes alpha = 0). Uses helpers from app.js, macro.js, plan.js. */
const TAA_BAND = 5;     // max percentage points per class
const TAA_REVIEW = 90;  // days: after that, remind to review
const TAA_KEYS = ["liquid", "bond", "equity", "gold"];

/** Signals per class. Some signals (VN-Index/MA200, recession) are already in the SAA's CME, so they are not repeated for equity. */
function taaSignals() {
  const sig = { liquid: [], bond: [], equity: [], gold: [] };
  const add = (k, name, value, dir, why) => sig[k].push({ name, value, dir, why });
  const m = M?.markets || {}, p = planCfg(), c = cme(p, p.horizon), dep = depNow(p), cpi = vn("cpiYoy");
  const ph = cyclePhase();
  const rec = recessionChecks().reduce((s, x) => s + (x.level === "alert" ? 2 : x.level === "warn" ? 1 : 0), 0);

  // Gold: the Vietnam gold factor table (Market › Vietnam gold) + post-peak bottom status
  const g = goldStats();
  if (g) goldFactors(g).forEach((f) => add("gold", f.name, f.value, f.dir, f.why));
  const b = goldBottom();
  if (b && b.dd <= -0.1) add("gold", "Đáy sau đỉnh (vàng thế giới)", `${b.hits}/${b.checks.length} mốc · ${b.status[0]}`,
    b.hits >= 5 ? 1 : b.hits >= 3 ? 0 : -1, b.hits >= 5 ? "Đáy đã được xác nhận: rủi ro giảm tiếp thấp hơn." : b.hits >= 3 ? "Đáy đang hình thành, chưa chắc chắn." : "Chưa xác nhận đáy: có thể còn giảm.");

  // Core equity: fund flows, cycle phase, equity risk premium over savings
  const ff = flowFactors(), fs = ff.reduce((s, x) => s + x.dir, 0);
  if (ff.length) add("equity", "Dòng tiền (tổng hợp)", `${fs >= 0 ? "+" : ""}${fs} điểm / ${ff.length} yếu tố`, fs >= 2 ? 1 : fs <= -2 ? -1 : 0,
    fs >= 2 ? "Lãi suất thực, thanh khoản, tỷ giá, khẩu vị rủi ro nghiêng về tài sản rủi ro." : fs <= -2 ? "Dòng tiền nghiêng về tài sản an toàn." : "Trung tính, phân hóa (xem Vĩ mô & dòng tiền).");
  if (ph) add("equity", "Pha chu kỳ Việt Nam", ph.name, ph.key === "recovery" ? 1 : ph.key === "stagflation" ? -1 : 0,
    ph.key === "recovery" ? "Phục hồi: cổ phiếu thường tốt nhất (Investment Clock)." : ph.key === "stagflation" ? "Đình lạm: lợi nhuận doanh nghiệp bị bào mòn." : `Pha ${ph.name.toLowerCase()}: trung tính với cổ phiếu.`);
  const erp = c.r.equity - dep;
  add("equity", "Phần bù rủi ro cổ phiếu so với tiết kiệm", `${nf(erp, 1)} điểm % (${nf(c.r.equity, 1)}% − ${nf(dep, 1)}%)`, erp >= 5 ? 1 : erp < 2 ? -1 : 0,
    erp >= 5 ? "Phần bù dày: đáng nhận thêm rủi ro." : erp < 2 ? "Phần bù mỏng: rủi ro cổ phiếu chưa được trả công xứng đáng." : "Phần bù vừa phải.");

  // Bond fund: yield vs savings, rate direction, cycle phase
  if (INV?.bondMedian12m != null) {
    const d = INV.bondMedian12m - dep;
    add("bond", "Lợi nhuận quỹ trái phiếu so với tiết kiệm", `${nf(INV.bondMedian12m, 2)}% so với ${nf(dep, 1)}%`, d > 0.5 ? 1 : d < -0.5 ? -1 : 0,
      d > 0.5 ? "Quỹ trái phiếu trả cao hơn tiết kiệm, lại rút linh hoạt." : d < -0.5 ? "Tiết kiệm có kỳ hạn đang trả tốt hơn." : "Tương đương tiết kiệm.");
  }
  if (m.us10y?.chg3m != null) add("bond", "Lợi suất Mỹ 10 năm 3 tháng", `${m.us10y.chg3m >= 0 ? "+" : "−"}${nf(Math.abs(m.us10y.chg3m), 2)} điểm`,
    m.us10y.chg3m > 0.15 ? -1 : m.us10y.chg3m < -0.15 ? 1 : 0, "Lãi suất tăng làm giá trái phiếu giảm; lãi suất giảm thì ngược lại.");
  if (ph) add("bond", "Pha chu kỳ Việt Nam", ph.name, ph.key === "reflation" ? 1 : ph.key === "overheat" ? -1 : 0,
    ph.key === "reflation" ? "Suy giảm: ngân hàng trung ương nới lỏng, trái phiếu thường tốt nhất." : ph.key === "overheat" ? "Tăng trưởng nóng: lãi suất có xu hướng tăng." : "Trung tính với trái phiếu.");

  // Cash + savings: real interest rate, recession risk, stagflation
  if (cpi) {
    const r = dep - cpi.value;
    add("liquid", "Lãi suất thực tiết kiệm", `${nf(r, 1)}% (${nf(dep, 1)}% − CPI ${nf(cpi.value, 2)}%)`, r > 2 ? 1 : r < 0 ? -1 : 0,
      r > 2 ? "Lãi thực cao: giữ tiền ở ngân hàng có lợi." : r < 0 ? "Lãi thực âm: tiền nhàn rỗi mất sức mua." : "Trung tính.");
  }
  add("liquid", "Rủi ro suy thoái toàn cầu", `${rec} điểm`, rec >= 6 ? 1 : 0, rec >= 6 ? "Cao: tăng thanh khoản để phòng thủ và chờ cơ hội." : "Chưa đến mức cần phòng thủ thêm.");
  if (ph) add("liquid", "Pha chu kỳ Việt Nam", ph.name, ph.key === "stagflation" ? 1 : ph.key === "recovery" ? -1 : 0,
    ph.key === "stagflation" ? "Đình lạm: tiền mặt, tiết kiệm ngắn hạn thường tốt nhất." : ph.key === "recovery" ? "Phục hồi: chi phí cơ hội của việc giữ tiền cao." : "Trung tính.");
  return sig;
}

/** Apply tilts to the SAA weights (%): keep constraints; cash + savings take the remainder (never below the emergency fund). */
function applyTilt(w, t, bd) {
  const r = { ...w }, clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));
  for (const k of ["bond", "equity", "gold"]) r[k] = clamp(w[k] + (t[k] || 0), bd[k]);
  r.liquid = 100 - r.bond - r.equity - r.gold - r.sat;
  if (r.liquid < bd.liquid[0]) { // short of liquidity: take back part of the increases, largest increases first
    let need = bd.liquid[0] - r.liquid;
    for (const k of ["equity", "gold", "bond"].sort((a, b) => (r[b] - w[b]) - (r[a] - w[a]))) {
      const cut = Math.min(need, Math.max(0, r[k] - Math.max(w[k], bd[k][0])));
      r[k] -= cut; need -= cut;
    }
    r.liquid = 100 - r.bond - r.equity - r.gold - r.sat;
  }
  return r;
}

function taaStats(w, c) {
  let er = 0, v = 0;
  for (const i of OPT_KEYS) {
    er += (w[i] / 100) * c.r[i];
    for (const j of OPT_KEYS) v += (w[i] / 100) * (w[j] / 100) * c.v[i] * c.v[j] * CORR[i][j];
  }
  return { er, sd: Math.sqrt(v) };
}

/** Compute the proposal: class scores → tilts (balanced to sum 0, rounded to percentage points) → TAA. */
function taaCompute(total) {
  const p = profCfg(), o = optimal(p.profile, total), bd = bounds(total, p), sig = taaSignals();
  const score = {}, raw = {};
  for (const k of TAA_KEYS) {
    const s = sig[k].reduce((a, x) => a + x.dir, 0), n = sig[k].length;
    score[k] = s;
    raw[k] = n ? Math.max(-1, Math.min(1, s / Math.max(2, Math.ceil(n / 2)))) * TAA_BAND : 0; // half of the signals pointing the same way = maximum tilt
  }
  const mean = TAA_KEYS.reduce((a, k) => a + raw[k], 0) / TAA_KEYS.length;
  const tilt = Object.fromEntries(TAA_KEYS.map((k) => [k, Math.round(raw[k] - mean)]));
  const taa = applyTilt(o.w, tilt, bd);
  return { p, saa: o.w, taa, tilt, score, sig, c: o.cme, before: taaStats(o.w, o.cme), after: taaStats(taa, o.cme) };
}

/** Tilt currently applied for profile `k` (null if none). Used in targetMix(). */
const activeTilt = (k) => (S.settings.tilt && S.settings.tilt.profile === k ? S.settings.tilt.t : null);

let taaAt = null; // time of the last "Phân tích lại toàn bộ" (re-analyse all) in this session
function renderTAA(st) {
  const box = $("#taaBox");
  if (!box) return;
  const cur = currentMix(st), total = Object.values(cur).reduce((a, b) => a + b, 0);
  const r = taaCompute(total), applied = S.settings.tilt;
  const curW = { liquid: cur.cash + cur.dep, bond: cur.bond, equity: cur.equity, gold: cur.gold, sat: cur.sat };
  const dirTxt = { 1: ["Thuận", "ok"], 0: ["Trung tính", "warn"], "-1": ["Nghịch", "alert"] };
  const pp = (v) => nf(v, 0) + "%", sgn = (v) => (v > 0 ? "+" : v < 0 ? "−" : "±") + nf(Math.abs(v), 0);
  const months = Math.max(1, S.settings.dcaMonths || 12);
  const rows = [...TAA_KEYS, "sat"].map((k) => {
    const t = Math.round(r.taa[k] - r.saa[k]), money0 = (total * (r.taa[k] / 100)) - curW[k];
    const sg = r.sig[k] || [];
    return `<tr><td>${LABEL[k]}</td><td>${pp(curW[k] / total * 100)}</td><td>${pp(r.saa[k])}</td>
      <td>${sg.length ? `<span class="chip ${r.score[k] > 0 ? "ok" : r.score[k] < 0 ? "alert" : "warn"}">${r.score[k] >= 0 ? "+" : ""}${r.score[k]}</span> <span class="muted small">/ ${sg.length}</span>` : '<span class="muted small">không nghiêng</span>'}</td>
      <td>${t ? chg(t, sgn(t)) : '<span class="muted">0</span>'}</td><td><b>${pp(r.taa[k])}</b></td>
      <td>${Math.abs(money0) < 1 ? '<span class="muted">—</span>' : `${chg(money0, money(Math.abs(money0)))}<br><span class="muted small">≈ ${money(Math.abs(money0) / months)}/tháng</span>`}</td></tr>`;
  }).join("");
  const sigList = TAA_KEYS.map((k) => `<details class="gvsec" data-k="taa.${k}"><summary>${LABEL[k]}: ${r.sig[k].length} tín hiệu, tổng ${r.score[k] >= 0 ? "+" : ""}${r.score[k]}</summary>
    <div class="tablewrap"><table><tr><th>Tín hiệu</th><th>Hiện tại</th><th>Chiều</th><th class="tip">Ý nghĩa</th></tr>
    ${r.sig[k].map((x) => `<tr><td>${esc(x.name)}</td><td>${esc(x.value)}</td><td><span class="chip ${dirTxt[x.dir][1]}">${dirTxt[x.dir][0]}</span></td><td class="tip">${esc(x.why)}</td></tr>`).join("")}</table></div></details>`).join("");
  const same = applied && TAA_KEYS.every((k) => (applied.t[k] || 0) === r.tilt[k]);
  const age = applied ? Math.round(daysBetween(applied.at, today())) : 0;
  const status = !applied ? `<span class="chip warn">Chưa áp dụng</span> Mục tiêu hiện tại = phân bổ chiến lược (SAA).`
    : `<span class="chip ok">Đang áp dụng</span> từ ${fmtDate(applied.at)} (${TAA_KEYS.map((k) => `${LABEL[k]} ${sgn(applied.t[k] || 0)}`).join(" · ")})`
      + (applied.profile !== r.p.profile ? ` <span class="warn">cho khẩu vị khác, không có tác dụng với khẩu vị đang chọn.</span>` : "")
      + (same ? "" : ` <span class="warn">Tín hiệu hiện tại đề xuất mức khác.</span>`)
      + (age >= TAA_REVIEW ? ` <span class="warn">Đã ${age} ngày, nên phân tích lại.</span>` : "");
  const dEr = r.after.er - r.before.er, dSd = r.after.sd - r.before.sd;
  box.innerHTML = `
    <p class="small">${status}</p>
    <div class="tablewrap"><table class="taa"><tr><th>Lớp tài sản</th><th>Hiện tại</th><th>SAA</th><th>Tín hiệu</th><th>Nghiêng</th><th>TAA</th><th>Cần chuyển</th></tr>${rows}</table></div>
    <p class="advice">Theo CME hiện tại: lợi nhuận kỳ vọng ${nf(r.before.er, 2)}% → <b>${nf(r.after.er, 2)}%</b>/năm (${chg(dEr, nf(Math.abs(dEr), 2) + " điểm")}),
      độ biến động ${nf(r.before.sd, 1)}% → <b>${nf(r.after.sd, 1)}%</b> (${dSd >= 0 ? "+" : "−"}${nf(Math.abs(dSd), 1)} điểm).
      ${TAA_KEYS.every((k) => !r.tilt[k]) ? "Tín hiệu chưa đủ mạnh để lệch khỏi SAA." : "Chuyển dần trong " + months + " tháng như lộ trình giải ngân; vàng giảm theo lịch bán."}</p>
    <div class="row wrap gap">
      <button type="button" id="taaApply"${TAA_KEYS.every((k) => !r.tilt[k]) || same ? " disabled" : ""}>Áp dụng điều chỉnh</button>
      <button type="button" class="ghost" id="taaClear"${applied ? "" : " hidden"}>Bỏ điều chỉnh, về SAA</button>
      <button type="button" class="ghost" id="taaExport" title="Tải webapp_plan.json, lưu vào thư mục dự án để run.py dùng cùng mục tiêu và quy tắc bán vàng">Xuất cho run.py</button>
      <span class="muted small">${taaAt ? `Phân tích lúc ${taaAt.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })} với dữ liệu mới nhất.` : ""}</span>
    </div>
    <h3 class="sub">Tín hiệu theo lớp tài sản</h3>${sigList}
    <p class="muted small">Mỗi tín hiệu +1 (thuận) / −1 (nghịch) / 0; đủ nửa số tín hiệu của một lớp cùng chiều thì nghiêng tối đa ±${TAA_BAND} điểm %. Tổng mức nghiêng bằng 0 (lớp này tăng thì lớp khác giảm), phần dư vào tiền mặt + tiết kiệm; vẫn giữ ràng buộc vàng ${r.p.goldMin}–${r.p.goldMax}%, cổ phiếu ≤ ${r.p.eqMax}%, quỹ khẩn cấp ${money(r.p.emergency)}. Vệ tinh không nghiêng (CFA giả định alpha = 0). VN-Index/MA200 và rủi ro suy thoái đã nằm trong CME của SAA nên không tính lại cho cổ phiếu. TAA là điều chỉnh ngắn hạn (thường 3–6 tháng) dựa trên quy tắc, không phải dự báo; xem lại khi tín hiệu đổi chiều.</p>`;
  $("#taaApply").onclick = () => { S.settings.tilt = { at: today(), profile: r.p.profile, t: r.tilt }; save(); render(); };
  $("#taaClear").onclick = () => { delete S.settings.tilt; save(); render(); };
  $("#taaExport").onclick = () => exportRunPlan(st);
}

/** Export targets (SAA + applied TAA), gold to keep and sell rules for run.py (file webapp_plan.json at the project root).
    run.py classes: cash = cash + savings, equity = core equity + satellite. Weights as fractions (0–1). */
function exportRunPlan(st) {
  const p = planCfg(), cur = currentMix(st), total = Object.values(cur).reduce((a, b) => a + b, 0);
  const saa = optimal(p.profile, total).w, tgt = targetMix(total), t = activeTilt(p.profile), gs = S.settings;
  const r4 = (x) => Math.round(x * 1e4) / 1e4;
  const w = total ? { cash: r4((tgt.cash + tgt.dep) / total), bond: r4(tgt.bond / total), equity: r4((tgt.equity + tgt.sat) / total), gold: r4(tgt.gold / total) } : null;
  const s = { cash: r4(saa.liquid / 100), bond: r4(saa.bond / 100), equity: r4((saa.equity + saa.sat) / 100), gold: r4(saa.gold / 100) };
  const plan = {
    _note: "Xuất từ Trieu's Note › Quản lý tài chính › Chiến lược › Điều chỉnh chiến thuật. run.py dùng file này thay cho target_weights và glide_path trong config.json. Không đưa vào repo.",
    as_of: today(),
    profile: PROFILES[p.profile].name,
    saa_weights: s,
    target_weights: w,
    // actual tilt after the IPS constraints (target − SAA, percentage points); may be smaller than the signalled tilt
    tactical: t && w ? { applied_at: S.settings.tilt.at, tilt_points: Object.fromEntries(Object.keys(s).map((k) => [k, Math.round((w[k] - s[k]) * 100)])) } : null,
    glide_path: {
      keep_luong: goldKeep(st).keep, tranche_luong: gs.tranche, extra_tranche_luong: gs.extra,
      premium_high: gs.premHigh / 100, premium_low: gs.premLow / 100,
      world_usd_levels: { confirm_bottom: gs.xauConfirm, support: gs.xauSupport },
    },
  };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(plan, null, 2)], { type: "application/json" }));
  a.download = "webapp_plan.json";
  a.click();
  URL.revokeObjectURL(a.href);
}

/** "Phân tích lại toàn bộ" (re-analyse all) button: reload gold prices, macro, funds (server updates 4×/day; SJC live), recompute every analysis and the TAA. */
async function reanalyzeAll() {
  const b = $("#taaRun");
  b.disabled = true; b.textContent = "Đang tải dữ liệu mới…";
  try {
    await Promise.all([loadPrices(), loadMacro()]);
    goldVNKey = null; simKey = ""; profileCardKey = ""; // recompute even if the data did not change
    taaAt = new Date();
    renderMacroStatic(); render();
    b.textContent = "✓ Đã phân tích lại";
  } catch (e) { b.textContent = "Lỗi, thử lại"; console.error(e); }
  setTimeout(() => { b.disabled = false; b.textContent = "↻ Phân tích lại toàn bộ"; }, 2500);
}
document.getElementById("taaRun")?.addEventListener("click", reanalyzeAll);
