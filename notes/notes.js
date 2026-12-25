"use strict";
/* Notes: stored in Supabase (table notes, per-user RLS) when configured, otherwise localStorage (local mode).
   Note: {id, title, body (Markdown), pinned, archived, deleted_at (trash), tags[], created_at, updated_at}.
   The open note lives in the hash (#<id>) so the phone's Back button returns to the list.
   Current folder, tag filter and Write/View mode are remembered in localStorage `trieusnote_ui`. */
(async () => {
  const { $, esc, sb } = TN;
  const KEY = "trieusnote_notes_v1", UI_KEY = "trieusnote_ui", TRASH_DAYS = 30, PENDING = "trieusnote_pending";
  const COLS = "id, title, body, pinned, archived, deleted_at, tags, created_at, updated_at";
  const f = $("#noteForm"), pv = $("#preview");
  let user = null, notes = [], cur = null, pending = null, timer = null;
  const ui = { view: "all", tag: "", mode: "view" };
  try { Object.assign(ui, JSON.parse(localStorage.getItem(UI_KEY)) || {}); } catch { /* ignore */ }
  const saveUi = () => { try { localStorage.setItem(UI_KEY, JSON.stringify(ui)); } catch { /* ignore */ } };

  /** Strip Vietnamese diacritics so searching "ghi chu" also finds "Ghi chú". */
  const fold = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();
  const fmt = (iso) => {
    const d = new Date(iso), tz = { timeZone: "Asia/Ho_Chi_Minh" };
    return d.toLocaleDateString("en-GB", { ...tz, day: "numeric", month: "short", year: "numeric" })
      + ", " + d.toLocaleTimeString("en-GB", { ...tz, hour: "2-digit", minute: "2-digit" });
  };
  const now = () => new Date().toISOString();
  const norm = (n) => ({ pinned: false, archived: false, deleted_at: null, ...n, tags: Array.isArray(n.tags) ? n.tags : [] });
  const blank = (n) => !n.title.trim() && !n.body.trim() && !n.tags.length;
  const byId = (id) => notes.find((n) => n.id === id);
  const viewOf = (n) => (n.deleted_at ? "trash" : n.archived ? "archive" : "all");
  /** Notes that delete themselves: those in Trash, and archived PACS notes whose link VasDesk has taken (no longer waiting). Other
      archived notes are kept. */
  const PACS_WAIT = ["pacs-queued", "pacs-error"];
  const temporary = (n) => !!n.deleted_at || (n.archived && n.tags.includes("pacs") && !n.tags.some((t) => PACS_WAIT.includes(t)));
  const daysLeft = (n) => Math.max(0, Math.ceil(TRASH_DAYS - (Date.now() - new Date(n.deleted_at || n.updated_at)) / 864e5));
  const state = (t, err) => ($("#saveState").innerHTML = err ? `<span class="warn">${esc(t)}</span>` : esc(t));

  const store = sb ? {
    async all() { const { data, error } = await sb.from("notes").select(COLS); if (error) throw error; return data; },
    async put(n) { const { error } = await sb.from("notes").upsert({ ...n, user_id: user.id }); if (error) throw error; },
    async del(id) { const { error } = await sb.from("notes").delete().eq("id", id); if (error) throw error; },
  } : { // local: rewrite the whole array after each change
    async all() { return JSON.parse(localStorage.getItem(KEY) || "[]"); },
    async put() { localStorage.setItem(KEY, JSON.stringify(notes)); },
    async del() { localStorage.setItem(KEY, JSON.stringify(notes)); },
  };

  /* ---------- saving ---------- */
  async function flush() {
    clearTimeout(timer);
    const n = pending;
    if (!n) return;
    pending = null;
    try { await store.put(n); state("Saved ✓"); } catch (e) { pending ||= n; state("Save failed: " + e.message, true); }
  }
  /** Mark a note as changed; `soon` = save now (button action), otherwise wait 600 ms (typing). */
  function changed(n, soon) {
    n.updated_at = now();
    pending = n;
    state("Saving…");
    clearTimeout(timer);
    timer = setTimeout(flush, soon ? 0 : 600);
    renderSide();
    renderMeta();
  }

  /* ---------- Markdown + checklist ---------- */
  if (window.DOMPurify) DOMPurify.addHook("afterSanitizeAttributes", (el) => {
    if (el.tagName === "A") { el.setAttribute("target", "_blank"); el.setAttribute("rel", "noopener noreferrer"); }
  });
  const md = (src) => (window.marked && window.DOMPurify
    ? DOMPurify.sanitize(marked.parse(src, { gfm: true, breaks: true }))
    : `<pre>${esc(src)}</pre>`);
  const TASK = /^(\s*(?:[-*+]|\d+[.)])\s+)\[([ xX])\]/;
  /** Toggle the i-th checklist item in the body (skipping lines inside ```code``` blocks). */
  function toggleTask(body, i) {
    let k = -1, fence = false;
    return body.split("\n").map((line) => {
      if (/^\s*(```|~~~)/.test(line)) fence = !fence;
      if (fence || !TASK.test(line)) return line;
      return ++k === i ? line.replace(TASK, (m, pre, x) => `${pre}[${x === " " ? "x" : " "}]`) : line;
    }).join("\n");
  }
  function renderPreview() {
    pv.innerHTML = cur.body.trim() ? md(cur.body) : '<p class="muted">Empty note. Tap <b>Edit</b> to write.</p>';
    pv.querySelectorAll('input[type="checkbox"]').forEach((cb, i) => { cb.disabled = !!cur.deleted_at; cb.dataset.i = i; });
  }
  pv.addEventListener("change", (e) => {
    const cb = e.target.closest('input[type="checkbox"][data-i]');
    if (!cb || !cur || cur.deleted_at) return;
    cur.body = toggleTask(cur.body, +cb.dataset.i);
    f.body.value = cur.body;
    changed(cur, true);
  });

  /* ---------- list (left) ---------- */
  const inView = () => notes.filter((n) => viewOf(n) === ui.view);
  function renderSide() {
    const counts = { all: 0, archive: 0, trash: 0 };
    notes.forEach((n) => counts[viewOf(n)]++);
    document.querySelectorAll("#views button").forEach((b) => {
      b.classList.toggle("on", b.dataset.v === ui.view);
      b.querySelector("span").textContent = counts[b.dataset.v] || "";
    });
    $("#trashNote").hidden = ui.view !== "trash";
    $("#archiveNote").hidden = ui.view !== "archive" || !notes.some((n) => viewOf(n) === "archive" && temporary(n));
    $("#btnEmptyTrash").hidden = !counts.trash;

    const tagCount = new Map();
    inView().forEach((n) => n.tags.forEach((t) => tagCount.set(t, (tagCount.get(t) || 0) + 1)));
    if (ui.tag && !tagCount.has(ui.tag)) ui.tag = "";
    const tags = [...tagCount.keys()].sort((a, b) => a.localeCompare(b, "vi"));
    $("#tagbar").innerHTML = tags.map((t) => `<button type="button" class="tag${t === ui.tag ? " on" : ""}" data-tag="${esc(t)}">#${esc(t)} <span>${tagCount.get(t)}</span></button>`).join("");
    $("#tagList").innerHTML = [...new Set(notes.flatMap((n) => n.tags))].map((t) => `<option value="${esc(t)}">`).join("");

    const q = fold($("#q").value.trim());
    const shown = inView()
      .filter((n) => (!ui.tag || n.tags.includes(ui.tag)) && (!q || fold(`${n.title} ${n.body} ${n.tags.join(" ")}`).includes(q)))
      .sort((a, b) => (ui.view === "all" ? b.pinned - a.pinned : 0) || b.updated_at.localeCompare(a.updated_at));
    const empty = { all: "No notes yet.", archive: "No archived notes.", trash: "Trash is empty." }[ui.view];
    $("#list").innerHTML = shown.map((n) => {
      const snip = n.body
        .replace(/^\s*\|?[\s:|-]*-{3,}[\s:|-]*\|?\s*$/gm, "")            // table rule lines
        .replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s*)?/gm, "")      // bullets, checklists
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[#>*_`~|]/g, " ")
        .replace(/\s+/g, " ").trim().slice(0, 90);
      return `<li><a href="#${n.id}" class="${n === cur ? "on" : ""}">
        <b>${n.pinned && !n.deleted_at ? '<svg class="pin" style="width:1em;height:1em;vertical-align:-0.15em;margin-right:4px" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5M9 10.8V4h6v6.8l2.6 3.5c.4.6 0 1.4-.7 1.4H7.1c-.7 0-1.1-.8-.7-1.4z"/></svg>' : ""}${esc(n.title.trim() || "(Untitled)")}</b>
        <span class="muted small">${esc(snip)}</span>
        ${n.tags.length ? `<span class="ltags">${n.tags.map((t) => `<i>#${esc(t)}</i>`).join("")}</span>` : ""}
        <span class="muted small">${n.deleted_at ? `Deleted ${fmt(n.deleted_at)} · ${daysLeft(n)} days left` : fmt(n.updated_at) + (temporary(n) ? ` · ${daysLeft(n)} days left` : "")}</span></a></li>`;
    }).join("") || `<li class="muted small">${q || ui.tag ? "No matching notes." : empty}</li>`;
    $("#count").textContent = `${shown.length} note${shown.length === 1 ? "" : "s"}`;
  }

  /* ---------- editor ---------- */
  function renderMeta() {
    if (!cur) return;
    $("#meta").textContent = `Created ${fmt(cur.created_at)} · Edited ${fmt(cur.updated_at)}`
      + (cur.deleted_at ? ` · In Trash, deleted permanently in ${daysLeft(cur)} days` : cur.archived ? " · Archived" + (temporary(cur) ? `, deleted permanently in ${daysLeft(cur)} days` : "") : "");
  }
  function renderTags() {
    $("#noteTags").innerHTML = cur.tags.map((t, i) => `<span class="tag">#${esc(t)}${cur.deleted_at ? "" : `<button type="button" data-rm="${i}" aria-label="Remove tag ${esc(t)}">×</button>`}</span>`).join("");
  }
  function setMode(mode) {
    ui.mode = cur?.deleted_at ? "view" : mode;
    saveUi();
    const view = ui.mode === "view";
    f.body.hidden = view;
    pv.hidden = !view;
    if (view && cur) renderPreview();
    f.querySelectorAll(".seg button").forEach((b) => b.classList.toggle("on", b.dataset.mode === ui.mode));
  }
  function renderEditor() {
    const trash = !!cur.deleted_at;
    f.title.value = cur.title;
    f.body.value = cur.body;
    f.title.readOnly = trash;
    $("#tagIn").hidden = trash;
    $("#btnPin").setAttribute("aria-pressed", cur.pinned);
    $("#btnPin").textContent = cur.pinned ? "Unpin" : "Pin";
    $("#btnArchive").textContent = cur.archived ? "Unarchive" : "Archive";
    for (const id of ["btnPin", "btnArchive", "btnDel"]) $("#" + id).hidden = trash;
    for (const id of ["btnRestore", "btnPurge"]) $("#" + id).hidden = !trash;
    f.querySelector(".seg").hidden = trash;
    renderTags();
    renderMeta();
    setMode(blank(cur) ? "edit" : ui.mode);
  }

  /** Leave the open note: flush the save; drop a new note left empty. */
  async function leave() {
    await flush();
    if (cur && blank(cur) && !cur.deleted_at) {
      const n = cur;
      notes = notes.filter((x) => x !== n);
      try { await store.del(n.id); } catch { /* never saved */ }
    }
    cur = null;
  }

  async function show(id) {
    if (cur && cur.id !== id) await leave();
    cur = byId(id) || null;
    if (cur && viewOf(cur) !== ui.view) { ui.view = viewOf(cur); saveUi(); }
    $("#notes").classList.toggle("editing", !!cur);
    $("#empty").hidden = !!cur;
    f.hidden = !cur;
    if (cur) {
      renderEditor();
      if (blank(cur)) f.title.focus({ preventScroll: true }); // opening an existing note does not pop up the phone keyboard
    }
    renderSide();
  }
  const route = () => show(location.hash.slice(1));

  /* ---------- start-up ---------- */
  if (sb) {
    user = await TN.currentUser();
    if (!user) { // sign-in happens on the home page; keep a note shared from iPhone to import after sign-in
      if (location.hash.startsWith("#import")) try { sessionStorage.setItem(PENDING, location.hash); } catch { /* ignore */ }
      location.replace("../"); return;
    }
  }
  try { notes = (await store.all()).map(norm); } catch (e) {
    const box = $("#loadErr");
    box.hidden = false;
    box.textContent = "Could not load notes: " + e.message
      + (sb ? " — run the notes section of supabase/schema.sql in Supabase (creates the table or adds new columns)." : "");
    return; // never overwrite data after a failed read
  }
  // Delete what has been in Trash, or archived as a PACS note, for TRASH_DAYS
  const expired = notes.filter((n) => temporary(n) && daysLeft(n) === 0);
  if (expired.length) {
    notes = notes.filter((n) => !expired.includes(n));
    for (const n of expired) { try { await store.del(n.id); } catch { /* retry next time */ } }
  }
  $("#notes").hidden = false;
  if (!sb) state("Local mode");

  /* ---------- events ---------- */
  f.addEventListener("input", (e) => {
    if (!cur || cur.deleted_at || e.target.id === "tagIn") return;
    cur.title = f.title.value;
    cur.body = f.body.value;
    changed(cur);
  });
  f.querySelector(".seg").addEventListener("click", (e) => { const b = e.target.closest("[data-mode]"); if (b) setMode(b.dataset.mode); });
  $("#btnPin").onclick = () => { cur.pinned = !cur.pinned; renderEditor(); changed(cur, true); };
  $("#btnArchive").onclick = () => {
    cur.archived = !cur.archived;
    ui.view = viewOf(cur); saveUi();
    renderEditor(); changed(cur, true);
  };
  $("#btnDel").onclick = async () => {
    if (blank(cur)) { location.hash = ""; return; } // empty note: leave() drops it
    cur.deleted_at = now();
    changed(cur, true);
    await flush();
    location.hash = "";
  };
  $("#btnRestore").onclick = () => { cur.deleted_at = null; ui.view = viewOf(cur); saveUi(); renderEditor(); changed(cur, true); };
  $("#btnPurge").onclick = async () => {
    if (!confirm(`Delete "${cur.title.trim() || "(Untitled)"}" forever? This cannot be undone.`)) return;
    const n = cur;
    clearTimeout(timer); pending = null;
    try { notes = notes.filter((x) => x !== n); await store.del(n.id); } catch (e) { notes.push(n); alert("Could not delete: " + e.message); return; }
    cur = null;
    location.hash = "";
  };

  // Tags: Enter or comma to add; × to remove
  function addTags(raw) {
    const add = raw.split(",").map((t) => t.replace(/^#+/, "").trim()).filter(Boolean);
    let n = 0;
    for (const t of add) if (!cur.tags.some((x) => x.toLowerCase() === t.toLowerCase())) { cur.tags.push(t); n++; }
    if (n) { renderTags(); changed(cur, true); }
  }
  $("#tagIn").addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTags(e.target.value); e.target.value = ""; }
  });
  $("#tagIn").addEventListener("change", (e) => { if (e.target.value.trim()) { addTags(e.target.value); e.target.value = ""; } });
  $("#noteTags").addEventListener("click", (e) => {
    const b = e.target.closest("[data-rm]");
    if (b) { cur.tags.splice(+b.dataset.rm, 1); renderTags(); changed(cur, true); }
  });

  $("#views").addEventListener("click", (e) => {
    const b = e.target.closest("[data-v]");
    if (!b) return;
    ui.view = b.dataset.v; ui.tag = ""; saveUi();
    if (cur && viewOf(cur) !== ui.view) location.hash = ""; else renderSide();
  });
  $("#tagbar").addEventListener("click", (e) => {
    const b = e.target.closest("[data-tag]");
    if (b) { ui.tag = ui.tag === b.dataset.tag ? "" : b.dataset.tag; saveUi(); renderSide(); }
  });
  $("#q").addEventListener("input", renderSide);
  $("#btnNew").onclick = () => {
    const t = now();
    const n = norm({ id: crypto.randomUUID(), title: "", body: "", created_at: t, updated_at: t, tags: ui.tag ? [ui.tag] : [] });
    notes.push(n);
    ui.view = "all"; saveUi();
    $("#q").value = "";
    location.hash = n.id;
  };

  // Backup
  $("#btnExport").onclick = () => TN.download(`ghi-chu-${TN.today()}.json`, { v: 2, notes });
  /** Stable id for an iPhone note (title + creation date) so re-imports do not duplicate: v5-style UUID from SHA-256. */
  async function stableId(key) {
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key))).slice(0, 16);
    h[6] = (h[6] & 0x0f) | 0x50; h[8] = (h[8] & 0x3f) | 0x80;
    const x = [...h].map((b) => b.toString(16).padStart(2, "0")).join("");
    return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
  }
  const iso = (v) => { const d = new Date(v); return isNaN(d) ? null : d.toISOString(); };
  /** Note from the iPhone shortcut: {title, body, created, modified, folder} → app note, tagged iPhone + folder. */
  async function fromApple(a) {
    const title = String(a.title ?? "").trim(), body = String(a.body ?? "").replace(/\r\n?/g, "\n");
    const created = iso(a.created) || now(), modified = iso(a.modified) || created;
    // Apple Notes uses the first line as the title: without a title take the first line; drop a first line that repeats the title
    const lines = body.split("\n"), first = (lines[0] || "").replace(/^#+\s*/, "").trim();
    const b = first && (!title || first === title) ? lines.slice(1).join("\n").replace(/^\n+/, "") : body;
    const tags = ["iPhone", ...(a.folder ? [String(a.folder).trim()] : [])].filter(Boolean);
    // stable id from title + original creation date (raw string, so an unparseable date still gives the same id)
    return norm({ id: await stableId(`apple-notes|${title || first}|${a.created ?? ""}`), title: title || first || "(Untitled)", body: b, created_at: created, updated_at: modified, tags });
  }

  /** Create a note from shared text (iPhone shortcut; the Paste button was removed in 3.22.1): first line = title, tag #iPhone; identical content is not re-created. */
  async function addShared({ title = "", body = "", folder = "" }, ask) {
    const n = await fromApple({ title, body, folder });
    n.id = await stableId(`apple-share|${n.title}|${n.body}`);
    const have = byId(n.id);
    if (have) { alert("This note was already imported."); location.replace("#" + have.id); return true; }
    if (ask && !confirm(`Add note from iPhone: "${n.title}"?`)) return false;
    notes.push(n);
    try { await store.put(n); state("Imported from iPhone ✓"); } catch (e) { notes.pop(); alert("Could not save: " + e.message); return false; }
    ui.view = "all"; saveUi();
    location.replace("#" + n.id);
    return true;
  }
  /** Receive one note from the iPhone shortcut via the URL …/notes/#import&title=…&body=… (title optional; body is Markdown).
      The hash never reaches the server. Sending the same content again reports it exists instead of duplicating. */
  async function takeImport(hash) {
    const q = new URLSearchParams(hash.replace(/^#import[?&]?/, ""));
    const body = q.get("body") || q.get("text") || "", title = q.get("title") || "";
    if (!body.trim() && !title.trim()) { history.replaceState(null, "", location.pathname); return false; }
    const ok = await addShared({ title, body, folder: q.get("folder") || "" }, true); // from the page URL: always ask first
    if (!ok) history.replaceState(null, "", location.pathname);
    return ok;
  }

  // + GitHub: paste a repo link → Summary + Review note (github.js). If it exists, refresh the numbers and keep "My notes".
  $("#btnGithub").onclick = async () => {
    const url = prompt("Paste a GitHub repo link (e.g. https://github.com/owner/repo):");
    if (!url) return;
    const p = GH.parse(url);
    if (!p) { alert("That is not a GitHub repo link (github.com/owner/repo)."); return; }
    const id = await stableId(`github|${p.owner}/${p.repo}`.toLowerCase());
    const have = byId(id);
    if (have && !confirm(`A note for "${have.title}" already exists. Refresh it with the latest data? Your "My notes" section is kept.`)) { location.hash = id; return; }
    const b = $("#btnGithub");
    b.disabled = true; state("Fetching from GitHub…");
    try {
      const g = GH.build(await GH.fetchRepo(p.owner, p.repo));
      const mine = have ? (have.body.split(GH.MINE)[1] ?? "").replace(/^\n+/, "") : "";
      const t = now();
      const n = have || norm({ id, created_at: t, title: "", body: "", tags: [] });
      Object.assign(n, { title: g.title, body: g.body + mine, updated_at: t, tags: [...new Set([...g.tags, ...(have?.tags || [])])], deleted_at: null });
      if (!have) notes.push(n);
      await store.put(n);
      state(`GitHub note ${have ? "updated" : "created"} ✓`);
      ui.view = viewOf(n); ui.mode = "view"; saveUi();
      if (location.hash === "#" + id) { cur = null; await show(id); } else location.hash = id;
    } catch (e) { state(e.message, true); alert("Could not fetch from GitHub: " + e.message); }
    b.disabled = false;
  };

  // + PACS: paste a VR-PACS share link or scan its QR code → a queued note. The PC downloads the study (vrpacs_notes.py in the private
  // slicer-vascular-planner repo: the browser cannot reach the hospital's http server): VasDesk keeps the link, takes the tag
  // pacs-queued off and archives the note, which is deleted here after TRASH_DAYS.
  /** A share link as pasted: copied from the PACS without "http://" ("host:port/viewershare/…"), add it. */
  const pacsUrl = (url) => { const s = String(url || "").trim(); return /^https?:\/\//i.test(s) ? s : "http://" + s; };
  /** …/viewershare/?params=<base64 JSON {sid, link}> → {sid, link}; null if it is not a share link. */
  function pacsLink(url) {
    try {
      const u = new URL(pacsUrl(url));
      const p = u.searchParams.get("params");
      if (!/\/viewershare\/?$/.test(u.pathname) || !p) return null;
      const j = JSON.parse(atob(p.replace(/[ -]/g, "+").replace(/_/g, "/")));
      return j && j.sid && j.link ? { sid: String(j.sid), link: String(j.link) } : null;
    } catch { return null; }
  }
  /** Save a share link as a queued note; anything else (another kind of code) as a note tagged pacs-other, which the PC
      leaves alone, to be sorted out later → "" when done, otherwise what went wrong. */
  async function addPacs(pasted) {
    const url = pacsUrl(pasted);  // stored with http:// so the PC's vrpacs_notes.py finds it
    const p = pacsLink(url), text = pasted.trim();
    const id = await stableId(p ? `pacs|${p.sid}|${p.link}` : `pacs-other|${text}`);
    const have = byId(id);
    if (have && !(p && have.archived && !have.deleted_at)) { alert(`This ${p ? "link" : "code"} is already in a note ("${have.title}").`); location.hash = id; return ""; }
    const t = now();
    const n = norm(!p ? { id, created_at: t, updated_at: t, title: `PACS code · to sort out ${fmt(t)}`, tags: ["pacs", "pacs-other"],
      body: ["_Saved as it is, to be sorted out later: not a VR-PACS share link, so VasDesk does not download it._", "", "~~~", text.replace(/~~~/g, "~ ~ ~"), "~~~", "", GH.MINE, ""].join("\n") }
      : { id, created_at: t, updated_at: t, title: `PACS study · queued ${fmt(t)}`, tags: ["pacs", "pacs-queued"],
      body: [`**Link:** ${url}`, "", "_Waiting for the PC: open Data in VasDesk there. It keeps the link and archives this note, which is deleted 30 days later._", "", GH.MINE, ""].join("\n") });
    if (have) { // scanned again after VasDesk took it: wait for the PC once more, "My notes" kept
      Object.assign(n, { created_at: have.created_at, body: n.body + (have.body.split(GH.MINE)[1] || "").trimStart() });
      notes = notes.filter((x) => x !== have);
    }
    notes.push(n);
    try { await store.put(n); state(p ? "PACS link queued ✓" : "Code saved for later ✓"); } catch (e) { notes = notes.filter((x) => x !== n); if (have) notes.push(have); return "Could not save: " + e.message; }
    ui.view = "all"; ui.mode = "view"; saveUi();
    location.hash = id;
    return "";
  }
  // The box: paste the link, or read it from the QR code (camera or photo, qr.js). A scanned link is only filled in: Add saves it.
  const box = $("#pacsDlg"), pf = $("#pacsForm"), cam = $("#pacsCam");
  const say = (t, err) => { $("#pacsSay").textContent = t; $("#pacsSay").classList.toggle("warn", !!err); };
  const camOff = () => { QR.stop(); cam.hidden = true; $("#pacsScan").textContent = "Scan QR code"; };
  function scanned(text) {
    pf.link.value = text;
    say(pacsLink(text) ? "QR code read. Tap Add to queue this study." : "QR code read. Tap Add to save it in a note.");
    $("#pacsAdd").focus();
  }
  $("#btnPacs").onclick = () => { pf.reset(); say(""); box.showModal(); };
  $("#pacsClose").onclick = () => box.close();
  box.addEventListener("close", camOff);
  pf.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = pf.link.value.trim();
    if (!text) { say("Paste a link or scan the QR code first.", true); return; }
    camOff();
    $("#pacsAdd").disabled = true;
    const wrong = await addPacs(text);
    $("#pacsAdd").disabled = false;
    if (wrong) say(wrong, true); else box.close();
  });
  $("#pacsScan").onclick = async () => {
    if (!cam.hidden) { camOff(); say(""); return; }
    cam.hidden = false; $("#pacsScan").textContent = "Stop camera"; say("Hold the QR code inside the picture.");
    try {
      const text = await QR.scan(cam);
      if (text === null) return; // stopped by the user
      camOff(); scanned(text);
    } catch (e) { camOff(); say(e.message, true); }
  };
  $("#pacsPhoto").onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = ""; // the same photo can be chosen again
    if (!file) return;
    camOff(); say("Reading the photo…");
    try {
      const text = await QR.photo(file);
      if (text) scanned(text); else say("No QR code found in this photo. Take it closer and straight on.", true);
    } catch (err) { say(err.message, true); }
  };

  // Empty Trash (permanently delete every note in the trash)
  $("#btnEmptyTrash").onclick = async () => {
    const trash = notes.filter((n) => n.deleted_at);
    if (!trash.length || !confirm(`Permanently delete ${trash.length} note${trash.length === 1 ? "" : "s"} in Trash? This cannot be undone.`)) return;
    if (cur?.deleted_at) { cur = null; history.replaceState(null, "", location.pathname); show(""); }
    notes = notes.filter((n) => !n.deleted_at);
    let fail = 0;
    for (const n of trash) { try { await store.del(n.id); } catch { fail++; } }
    if (fail) { alert(`Could not delete ${fail} note${fail === 1 ? "" : "s"}, try again later.`); notes = (await store.all()).map(norm); }
    state(fail ? "Emptying Trash failed" : `Deleted ${trash.length} note${trash.length === 1 ? "" : "s"} ✓`, !!fail);
    renderSide();
  };
  let pend =location.hash.startsWith("#import") ? location.hash : null;
  try { pend ||= sessionStorage.getItem(PENDING); sessionStorage.removeItem(PENDING); } catch { /* ignore */ }
  if (pend) await takeImport(pend);

  addEventListener("hashchange", () => (location.hash.startsWith("#import") ? takeImport(location.hash) : route()));
  addEventListener("visibilitychange", () => { if (document.hidden) { flush(); if (!cam.hidden) { camOff(); say("Camera stopped."); } } });
  addEventListener("beforeunload", (e) => { if (pending) { flush(); e.preventDefault(); } });
  route();
})();
