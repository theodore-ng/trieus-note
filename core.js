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

  async function profile(u) {
    const { data } = await sb.from("profiles").select("username, role").eq("id", u.id).maybeSingle();
    return { username: data?.username || u.email.split("@")[0], role: data?.role || "user" };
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

  return { sb, $, esc, today, currentUser, signIn, signOut, profile, version, download };
})();
// offline support: sw.js sits next to this file at the site root
if ("serviceWorker" in navigator && document.currentScript) navigator.serviceWorker.register(new URL("sw.js", document.currentScript.src)).catch(() => {});
