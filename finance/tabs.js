// Main tabs by hash (#portfolio, #market, #strategy, #execution, #account): the Back button and shared links keep working.
// Each tab has sub-sections (.subnav button[data-sub] ↔ .subpage[data-sub]); the open sub-section is remembered per tab.
(() => {
  const SUB_KEY = "quyvang_sub";
  const panels = [...document.querySelectorAll(".panel[data-tab]")];
  const ids = panels.map((p) => p.dataset.tab);
  const panelOf = (id) => panels.find((p) => p.dataset.tab === id);
  // Hashes from the old layout (before 11/2026) → new tabs, so old links/bookmarks still land in the right place
  const OLD = { info: "market", assets: "portfolio", me: "portfolio", about: "account" };
  let subs = {};
  try { subs = JSON.parse(localStorage.getItem(SUB_KEY)) || {}; } catch { /* ignore */ }

  function showSub(panel, name) {
    const secs = [...panel.querySelectorAll(":scope > .subpage[data-sub]")];
    if (!secs.length) return;
    if (!secs.some((s) => s.dataset.sub === name)) name = secs[0].dataset.sub;
    secs.forEach((s) => (s.hidden = s.dataset.sub !== name));
    panel.querySelectorAll(":scope > .subnav button").forEach((b) => b.classList.toggle("on", b.dataset.sub === name));
    subs[panel.dataset.tab] = name;
    try { localStorage.setItem(SUB_KEY, JSON.stringify(subs)); } catch { /* ignore */ }
  }

  function show(id) {
    if (OLD[id]) { id = OLD[id]; history.replaceState(null, "", "#" + id); }
    if (!ids.includes(id)) id = ids[0];
    panels.forEach((p) => (p.hidden = p.dataset.tab !== id));
    document.querySelectorAll("#tabbar a").forEach((a) => a.classList.toggle("on", a.hash === "#" + id));
    showSub(panelOf(id), subs[id]);
    document.dispatchEvent(new CustomEvent("tabshow", { detail: id })); // plan.js runs the Monte Carlo work when Strategy opens
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest(".subnav button[data-sub]");
    if (b) { showSub(b.closest(".panel"), b.dataset.sub); scrollTo(0, 0); return; }

    const a = e.target.closest('a[href^="#"]');
    if (!a || !ids.includes(a.hash.slice(1))) return;
    e.preventDefault();
    if (a.hash !== location.hash) history.pushState(null, "", a.hash);
    show(a.hash.slice(1));
    // Quick links (data-focus): open the sub-section containing the element, scroll to it and focus its first input.
    const f = a.dataset.focus && document.getElementById(a.dataset.focus);
    const sec = f?.closest(".subpage[data-sub]");
    if (sec) showSub(sec.closest(".panel"), sec.dataset.sub);
    if (f) {
      for (let d = f.closest("details"); d; d = d.parentElement.closest("details")) d.open = true;
      f.scrollIntoView({ behavior: "smooth", block: "start" });
      f.querySelector("input:not([type=date]), select")?.focus({ preventScroll: true });
    } else scrollTo(0, 0);
  });
  addEventListener("popstate", () => show(location.hash.slice(1)));
  show(location.hash.slice(1));

  // Collapsible blocks (details[data-k]): open/closed state remembered on the device; charts inside are redrawn on open to fit.
  const OPEN_KEY = "quyvang_open";
  let opened = {};
  try { opened = JSON.parse(localStorage.getItem(OPEN_KEY)) || {}; } catch { /* ignore */ }
  document.querySelectorAll("details[data-k]").forEach((d) => {
    const k = d.dataset.k;
    if (k in opened) d.open = !!opened[k];
    d.addEventListener("toggle", () => {
      opened[k] = d.open;
      try { localStorage.setItem(OPEN_KEY, JSON.stringify(opened)); } catch { /* ignore */ }
      if (d.open) d.querySelectorAll("canvas").forEach((c) => window.Chart?.getChart(c)?.resize());
    });
  });

  // Version = the ?v= parameter of style.css (bumped on every deploy).
  const v = document.querySelector('link[href*="style.css"]')?.getAttribute("href").match(/v=([\w.-]+)/);
  if (v) document.getElementById("appVer").textContent = v[1];
})();
