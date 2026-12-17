"use strict";
/* Trieu's Note: shared code for the home page and the sub-apps (Notes, Rounds…).
   The Finance app (finance/) has its own copies of these helpers; the Supabase session is stored per origin, so it is shared. */
const TN = (() => {
  const CFG = window.QV_CONFIG || {};
  const sb = CFG.supabaseUrl && CFG.supabaseKey && window.supabase ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey) : null;
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });

  /** The signed-in user (null when signed out or in local mode). */
  async function currentUser() {
    if (!sb) return null;
    const { data } = await sb.auth.getSession();
    return data.session?.user || null;
  }

  /** Sign in with a username (the email domain from config.js is appended) or a full email. */
  async function signIn(name, pass) {
    const u = name.trim().toLowerCase();
    const email = u.includes("@") ? u : `${u}@${CFG.emailDomain}`;
    const { data, error } = await sb.auth.signInWithPassword({ email, password: pass });
    return error ? null : data.user;
  }

  async function signOut() { try { localStorage.removeItem('rounds_gtok'); } catch {} await sb.auth.signOut(); } // also drop Rounds' 1-hour Google token

  /** Personal app (3.23.0): one account, no profiles/roles; the display name is the part of the email before "@". */
  const userName = (u) => u.email.split("@")[0];

  /** Archive of everything the account holds in Supabase + this device's app settings, as one JSON object.
      Every table is read in pages (Supabase returns at most 1000 rows per request). Throws on any read error. */
  async function exportAll() {
    const u = await currentUser();
    if (!u) throw new Error("Not signed in");
    const missing = []; // tables never created in this Supabase project (e.g. Rounds sync not set up): exported as null
    async function all(table) {
      const rows = [];
      for (let i = 0; ; i += 1000) {
        const { data, error } = await sb.from(table).select("*").eq("user_id", u.id).range(i, i + 999);
        if (error && (error.code === "PGRST205" || error.code === "42P01" || /schema cache|does not exist/i.test(error.message || ""))) { missing.push(table); return null; }
        if (error) throw new Error(`${table}: ${error.message}`);
        rows.push(...data);
        if (data.length < 1000) return rows;
      }
    }
    const local = {}; // app settings/data on this device; not the Google token, not the public market-data cache
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (/^(trieusnote_|quyvang_)/.test(k) && k !== "quyvang_datacache_v1") local[k] = localStorage.getItem(k);
    }
    const out = { kind: "trieusnote-archive", v: 1, exported: new Date().toISOString(), app: version(), account: u.email,
      portfolios: await all("portfolios"), notes: await all("notes"), ttba_cases: await all("ttba_cases"), localStorage: local };
    out.missingTables = missing;
    return out;
  }

  /** Version = the ?v= parameter of style.css (bumped on every deploy). */
  function version() {
    return document.querySelector('link[href*="style.css"]')?.getAttribute("href").match(/v=([\w.-]+)/)?.[1] || "—";
  }

  function download(name, obj) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" }));
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return { sb, $, esc, today, currentUser, signIn, signOut, userName, exportAll, version, download };
})();
// offline support: sw.js sits next to this file at the site root
if ("serviceWorker" in navigator && document.currentScript) navigator.serviceWorker.register(new URL("sw.js", document.currentScript.src)).catch(() => {});
