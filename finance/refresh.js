"use strict";
/* Header ↻ button: reload every data file and recompute everything (macro, cycle, Vietnam gold, TAA signals, to-dos,
   portfolio review), then show a short brief of the new picture. Uses globals from app.js, plan.js, taa.js, macro.js. */

/** Reload data (server files update 4×/day; SJC price live from PNJ) and recompute every analysis (portfolio review included). */
async function refreshData() {
  await Promise.all([loadPrices(true), loadMacro(true), loadNews(true)]);
  cacheData();
  goldVNKey = null; simKey = ""; profileCardKey = ""; // recompute even if the data did not change
  taaAt = new Date();
  renderMacroStatic(); render();
}

const p2 = (n) => String(n).padStart(2, "0");
const GLIDE_SEEN_KEY = "quyvang_glide_seen"; // this month's sale + finish month shown in the last brief (this device only)
const stampTxt = (x) => { if (!x) return "—"; const d = new Date(x); return `${p2(d.getHours())}:${p2(d.getMinutes())} ${p2(d.getDate())}/${p2(d.getMonth() + 1)}`; };
const ageDays = (x) => (x ? (Date.now() - new Date(x).getTime()) / 864e5 : Infinity);

/** The brief: one line per area, each with a link to the place it comes from. Every line is optional (missing data → skipped). */
function briefLines() {
  const out = [], line = (k, v, tab, focus, warn) => out.push({ k, v, tab, focus, warn });
  const tryLine = (f) => { try { f(); } catch (e) { console.warn("brief:", e); } };
  tryLine(() => {
    const L = P.latest;
    line("Vàng SJC", `Mua ${nf(L.sjc_buy, 1)} · Bán ${nf(L.sjc_sell, 1)} triệu/lượng${livePNJ ? " (giá trực tiếp)" : ""}`, "market", "goldVN");
  });
  tryLine(() => {
    const z = goldLag(goldStats()?.s || []);
    if (z && z.rmse < z.rmseNaive) line("SJC phiên tới", `Mua vào khoảng ${nf(z.fBuy, 1)} tr (${z.fBuy >= z.buy ? "+" : "−"}${nf(Math.abs(z.fBuy - z.buy), 1)} so với ${fmtDate(z.last)}), theo phần thế giới đã đi mà SJC chưa theo${z.live ? `; giá trực tiếp hôm nay ${nf(z.live.buy, 1)} tr` : ""}`, "market", "goldVN");
  });
  tryLine(() => { const ph = cyclePhase(); if (ph) line("Chu kỳ kinh tế VN", `${ph.name} (${ph.axis}) — lợi thế: ${ph.best}`, "market", "cycleBox"); });
  tryLine(() => {
    const cur = currentMix(derive()), total = Object.values(cur).reduce((a, b) => a + b, 0);
    if (!(total > 0)) return;
    const r = taaCompute(total), ap = S.settings.tilt;
    const tl = TAA_KEYS.filter((k) => r.tilt[k]).map((k) => `${LABEL[k]} ${r.tilt[k] > 0 ? "+" : "−"}${Math.abs(r.tilt[k])}`);
    const same = ap && ap.profile === r.p.profile && TAA_KEYS.every((k) => (ap.t[k] || 0) === r.tilt[k]);
    line("Điều chỉnh chiến thuật", (tl.length ? `Tín hiệu đề xuất: ${tl.join(" · ")} điểm %` : "Tín hiệu chưa đủ mạnh, giữ theo phân bổ chiến lược")
      + (tl.length && !same ? ". Chưa áp dụng mức này." : tl.length ? ". Đang áp dụng." : ""), "strategy", "taaBox", tl.length && !same);
  });
  // gold sell-down plan, recomputed from the new prices; compared with the plan seen at the previous refresh (kept on this device)
  tryLine(() => {
    const g = glide(derive()), gs = S.settings;
    if (!(g.sold + g.remaining > 0)) return;
    if (g.remaining <= 0) { line("Lộ trình bán vàng", "Đã hoàn tất kế hoạch giảm tỷ trọng vàng", "execution", "glide"); return; }
    const sched = glideSchedule(g, gs), end = sched.at(-1)?.label || "—";
    const now = g.qty === 0 ? "tạm dừng" : g.left === 0 ? "đã bán đủ đợt" : `bán ${nf(g.left, g.left % 1 ? 1 : 0)} lượng`;
    let prev = null; try { prev = JSON.parse(localStorage.getItem(GLIDE_SEEN_KEY)); } catch { /* ignore */ }
    const month = today().slice(0, 7), changed = prev && prev.month === month && (prev.now !== now || prev.end !== end);
    line("Lộ trình bán vàng", `Tháng này ${now} (${g.why}). Dự kiến xong ${end}, còn ${nf(g.remaining, g.remaining % 1 ? 1 : 0)} lượng`
      + (changed ? `. Thay đổi so với lần làm mới trước: ${prev.now !== now ? `tháng này ${prev.now} → ${now}` : ""}${prev.now !== now && prev.end !== end ? ", " : ""}${prev.end !== end ? `xong ${prev.end} → ${end}` : ""}` : ""),
      "execution", "glide", changed);
    try { localStorage.setItem(GLIDE_SEEN_KEY, JSON.stringify({ month, now, end })); } catch { /* ignore */ }
  });
  tryLine(() => {
    const acts = [...document.querySelectorAll("#todoList li.act .tx")].map((x) => x.firstChild?.textContent?.trim()).filter(Boolean);
    line("Việc cần làm", acts.length ? `${acts.length} việc. Trước hết: ${acts[0]}` : "Không có việc cần làm hôm nay", "execution", "todoList", acts.length > 0);
  });
  tryLine(() => {
    const m = ageDays(M?.updated), o = OUTLOOK?.asOf, oAge = ageDays(o), v = VNM?.asOf;
    line("Dữ liệu", `Thị trường ${stampTxt(M?.updated)} · tin tức ${stampTxt(NEWS?.updated)} · số liệu VN đến ${v ? fmtDate(v) : "—"} · nhận định vĩ mô ${o ? fmtDate(o) : "—"}`, "market", "outlookBox");
    if (m > 2) line("Lưu ý", `Dữ liệu thị trường đã ${Math.floor(m)} ngày chưa được máy chủ cập nhật.`, "market", null, true);
    const ga = OUTLOOK?.gold?.asOf || o, gAge = ageDays(ga);
    if (OUTLOOK?.gold && gAge > 35) line("Lưu ý", `Mục Vàng trong nước: chính sách và cung cầu viết ngày ${fmtDate(ga)} (${Math.floor(gAge)} ngày trước), cần cập nhật hằng tháng: nhờ Claude cập nhật.`, "market", "goldVN", true);
    if (oAge > 35) line("Lưu ý", `Nhận định vĩ mô viết ngày ${fmtDate(o)} (${Math.floor(oAge)} ngày trước). Phần này do Claude viết tay, nút ↻ không tự viết lại được: nhờ Claude cập nhật.`, "market", "outlookBox", true);
  });
  return out;
}

function showBrief() {
  const dlg = $("#briefDlg");
  $("#briefWhen").textContent = new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  $("#briefList").innerHTML = briefLines().map((x) => `<li${x.warn ? ' class="warn"' : ""}><b>${esc(x.k)}</b><span>${esc(x.v)}</span>${x.tab ? `<a href="#${x.tab}"${x.focus ? ` data-focus="${x.focus}"` : ""}>Xem ›</a>` : ""}</li>`).join("");
  if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
}

(() => {
  const b = $("#refreshAll"), dlg = $("#briefDlg");
  if (!b || !dlg) return;
  b.onclick = async () => {
    if (b.classList.contains("spin")) return;
    b.classList.add("spin"); b.disabled = true;
    try { await refreshData(); showBrief(); }
    catch (e) { console.error(e); $("#saveState").innerHTML = '<span class="warn">Làm mới lỗi, thử lại.</span>'; }
    finally { b.classList.remove("spin"); b.disabled = false; }
  };
  // a "Xem ›" link closes the brief (tabs.js then opens the tab and scrolls to the section); tap outside also closes
  dlg.addEventListener("click", (e) => { if (e.target === dlg || e.target.closest("a[href^='#'], [data-close]")) dlg.close ? dlg.close() : dlg.removeAttribute("open"); });
})();
