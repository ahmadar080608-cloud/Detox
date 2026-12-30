// Google sign-in and cloud sync for Detox (Firebase: same project as the Arabic website).
// Data lives in Firestore at detox/{uid}; Google Calendar and Drive use an access token from the same sign-in.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, deleteDoc, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const app = initializeApp({
  apiKey: "AIzaSyAWRQSmUsWkYkzkBElg5f3MJYMQuFyWOcs",
  authDomain: "arabic-website-2674b.firebaseapp.com",
  projectId: "arabic-website-2674b",
  storageBucket: "arabic-website-2674b.firebasestorage.app",
  messagingSenderId: "577783700891",
  appId: "1:577783700891:web:ddb10104c62e1781a5153e"
});
const auth = getAuth(app), db = getFirestore(app);
const D = () => window.DETOX;
const SCOPES = ["https://www.googleapis.com/auth/calendar.events", "https://www.googleapis.com/auth/drive.file"];

const NICE = {
  "auth/popup-blocked": "The Google window was blocked. Allow pop-ups for this site and try again.",
  "auth/popup-closed-by-user": "The Google window was closed before signing in.",
  "auth/cancelled-popup-request": "The Google window was closed before signing in.",
  "auth/unauthorized-domain": "This website isn't on Firebase's Authorized domains list yet (Authentication → Settings).",
  "auth/operation-not-allowed": "Google sign-in isn't switched on in Firebase (Authentication → Sign-in method).",
  "auth/network-request-failed": "No internet connection.",
  "permission-denied": "RULES",
  "unavailable": "Can't reach the database. Check your connection."
};
const nice = e => NICE[e?.code] || (e?.message || "Something went wrong.").replace(/^Firebase: /, "");

const SY = window.DetoxSync = { ready: true, user: null, status: "out", last: 0, err: "", rules: false, ask: null,
  projectId: app.options.projectId, apiKey: app.options.apiKey, widget: { at: 0, err: "", rules: false } };
const paint = () => { try { D() && D().onSync && D().onSync(); } catch (e) {} };

// ---------- helpers ----------
function hash(obj) {
  const s = JSON.stringify(obj, function (k, v) { return this === obj && k === "_sync" ? undefined : v; });
  let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return s.length + ":" + h;
}
const hkey = () => "detox.syncHash." + SY.user.uid;
function backupLocal(label) {
  try {
    const list = JSON.parse(localStorage.getItem("detox.backups") || "[]");
    list.unshift({ at: Date.now(), label, s: localStorage.getItem(D().KEY) || "{}" });
    localStorage.setItem("detox.backups", JSON.stringify(list.slice(0, 3)));
  } catch (e) {}
}
function looksEmpty(st) {
  const n = (st.tasks || []).length + (st.todos || []).length + Object.keys(st.sciGoals || {}).length + Object.keys(st.notes || {}).length + Math.max(0, ((st.sched && st.sched.items) || []).length - 2);
  return n === 0 && JSON.stringify(st).length < 6000;
}
const ref = () => doc(db, "detox", SY.user.uid);

// ---------- sync ----------
let ready = false, timer = null, pushing = false, again = false, lastPull = 0;
function take(cloudStr, cloudT, why, quiet) {
  let obj = {}; try { obj = JSON.parse(cloudStr || "{}"); } catch (e) {}
  obj._sync = { uid: SY.user.uid, t: cloudT };
  // which page you're on belongs to this device, not to the account: stay where you are
  try { const here = D().getState(); if (here && here.tab && here._sync && here._sync.uid === SY.user.uid) { obj.tab = here.tab; if (here.media && obj.media) obj.media.cur = here.media.cur; } } catch (e) {}
  try {
    localStorage.setItem(D().KEY, JSON.stringify(obj));
    localStorage.setItem(hkey(), hash(obj));
    if (!quiet) sessionStorage.setItem("detox.syncMsg", why || "Loaded your data from your Google account.");
  } catch (e) { SY.status = "error"; SY.err = "Couldn't save on this device: storage is full."; paint(); return; }
  location.reload();
}
async function pull(initial) {
  if (!SY.user) return;
  SY.status = "syncing"; paint(); lastPull = Date.now();
  try {
    const snap = await getDoc(ref());
    const st = D().getState(), same = st._sync && st._sync.uid === SY.user.uid;
    const other = !!(st._sync && st._sync.uid && st._sync.uid !== SY.user.uid);   // this device holds another account's data
    const changed = hash(st) !== localStorage.getItem(hkey());
    if (!snap.exists()) {
      // Never copy one person's data into another person's account
      if (other) return take("{}", 0, "Signed in as " + (SY.user.email || "a new account") + ". This account has no data yet, so it starts empty.");
      ready = true; await push(); return;
    }
    const d = snap.data(), cloudT = d.t || 0;
    if (other) return take(d.s, cloudT, "Signed in as " + (SY.user.email || "another account") + ". Loaded that account's data.");
    if (!same) {
      if (looksEmpty(st)) return take(d.s, cloudT);
      ready = false; SY.status = "ask"; SY.ask = { t: cloudT, s: d.s, name: d.name || "" }; paint(); return;
    }
    if (cloudT > (st._sync.t || 0)) {
      if (changed) backupLocal("This device before syncing");
      return take(d.s, cloudT, "", true);   // routine sync: no message
    }
    ready = true;
    if (changed) await push(); else { SY.status = "synced"; SY.last = Date.now(); SY.err = ""; paint(); publishWidget(false); publishSocial(); }
  } catch (e) { fail(e); }
}
SY.isReady = () => ready;
const publishSocial = () => { try { if (window.HirsDB) HirsDB.publish(); } catch (e) {} };   // what you share with friends (social-db.js)
function fail(e) {
  const m = nice(e); SY.status = "error";
  if (m === "RULES") { SY.rules = true; SY.err = "The database rules need one addition before Detox can save (see below)."; } else SY.err = m;
  paint();
}
async function push() {
  if (!SY.user || !ready) return;
  if (pushing) { again = true; return; }
  pushing = true; SY.status = "syncing"; paint();
  try { if (window.HirsSocial) HirsSocial.beforePush(); } catch (e) {}   // keeps the routine history up to date
  try {
    const st = D().getState(), t = Date.now();
    const copy = Object.assign({}, st, { _sync: { uid: SY.user.uid, t } });
    const str = JSON.stringify(copy);
    if (str.length > 900000) throw { message: "Your data is too big to sync (over 900 KB). Remove old completed tasks and try again." };
    await setDoc(ref(), { s: str, t, name: SY.user.displayName || "", email: SY.user.email || "", updated: serverTimestamp() });
    st._sync = { uid: SY.user.uid, t };
    try { localStorage.setItem(D().KEY, JSON.stringify(st)); localStorage.setItem(hkey(), hash(st)); } catch (e) {}
    SY.status = "synced"; SY.last = Date.now(); SY.err = ""; SY.rules = false;
  } catch (e) { fail(e); }
  pushing = false; paint();
  publishWidget(false); publishSocial();
  if (again) { again = false; push(); }
}
SY.changed = () => { if (!SY.user || !ready) return; clearTimeout(timer); timer = setTimeout(push, 2000); };
SY.syncNow = () => { clearTimeout(timer); return ready ? pull(false) : pull(true); };
SY.choose = (which) => {
  const a = SY.ask; if (!a) return; SY.ask = null;
  if (which === "cloud") { backupLocal("This device before signing in"); take(a.s, a.t, "Loaded your data from your Google account. What was on this device is kept as a backup in Settings."); }
  else { ready = true; push(); }
};
// Offline: keep working on this device, then send changes when the connection comes back
window.addEventListener("offline", () => { if (SY.user) { SY.status = "offline"; paint(); } });
window.addEventListener("online", () => { if (!SY.user) return; if (ready) { clearTimeout(timer); push(); } else pull(true); });
document.addEventListener("visibilitychange", () => {
  if (!SY.user) return;
  if (document.visibilityState === "hidden") { if (timer) { clearTimeout(timer); timer = null; push(); } }
  else if (ready && Date.now() - lastPull > 30000) pull(false);
});

// ---------- home-screen widget ----------
// The widget (Scriptable on iPhone) can't sign in, so the app publishes just the routine (titles, times, colours)
// to detoxWidget/{private random key}. Only someone with that key can read it; only this account can change it.
let wBusy = false, wAgain = false;
const wKey = () => { try { const s = D().getState().sched; return (s && s.widgetKey) || ""; } catch (e) { return ""; } };
async function publishWidget(force) {
  const key = wKey();
  if (!SY.user || !ready || !key || !window.DetoxSchedule || !window.DetoxSchedule.feed) return;
  if (wBusy) { wAgain = true; return; }
  const fd = window.DetoxSchedule.feed();
  try { if (window.HirsWidgetExtra) fd.x = window.HirsWidgetExtra(); } catch (e) {}
  const str = JSON.stringify(fd), hk = "detox.widgetHash." + key;
  const h = str.length + ":" + hash({ s: str });
  if (!force && localStorage.getItem(hk) === h) { if (!SY.widget.at) SY.widget.at = +localStorage.getItem(hk + ".t") || Date.now(); return; }
  wBusy = true;
  try {
    await setDoc(doc(db, "detoxWidget", key), { uid: SY.user.uid, s: str, t: Date.now() });
    SY.widget = { at: Date.now(), err: "", rules: false };
    try { localStorage.setItem(hk, h); localStorage.setItem(hk + ".t", String(SY.widget.at)); } catch (e) {}
  } catch (e) {
    const m = nice(e);
    SY.widget = { at: 0, err: m === "RULES" ? "" : m, rules: m === "RULES" };
  }
  wBusy = false; paint();
  if (wAgain) { wAgain = false; publishWidget(false); }
}
SY.widgetNow = () => publishWidget(true);
SY.widgetOff = async (key) => {
  if (!SY.user || !key) return;
  try { await deleteDoc(doc(db, "detoxWidget", key)); } catch (e) {}
  try { localStorage.removeItem("detox.widgetHash." + key); localStorage.removeItem("detox.widgetHash." + key + ".t"); } catch (e) {}
  SY.widget = { at: 0, err: "", rules: false }; paint();
};
// the feed covers the next 14 days from today, so refresh it at least once a day while the app is open
setInterval(() => publishWidget(false), 30 * 60000);

// ---------- sign in / out ----------
function provider(withScopes) {
  const p = new GoogleAuthProvider();
  if (withScopes) SCOPES.forEach(s => p.addScope(s));
  const prm = { prompt: "select_account" };
  if (SY.user && SY.user.email) { prm.login_hint = SY.user.email; delete prm.prompt; }
  p.setCustomParameters(prm);
  return p;
}
function keepToken(res) {
  const c = GoogleAuthProvider.credentialFromResult(res);
  if (c && c.accessToken) {
    SY.gtoken = { t: c.accessToken, exp: Date.now() + 55 * 60000 };
    try { sessionStorage.setItem("detox.gtoken", JSON.stringify(SY.gtoken)); } catch (e) {}
  }
}
try { const g = JSON.parse(sessionStorage.getItem("detox.gtoken") || "null"); if (g && g.exp > Date.now()) SY.gtoken = g; } catch (e) {}
SY.signIn = async () => {
  SY.err = ""; SY.status = "signing"; paint();
  try { const res = await signInWithPopup(auth, provider(true)); keepToken(res); }
  catch (e) { SY.status = "out"; SY.err = nice(e); paint(); }
};
SY.signOut = async () => {
  clearTimeout(timer);
  if (ready) { await push(); if (SY.status !== "synced") { SY.err = "Couldn't save your latest changes, so you're still signed in. Check your internet and try again."; paint(); return; } }
  ready = false; SY.gtoken = null; try { sessionStorage.removeItem("detox.gtoken"); } catch (e) {}
  await signOut(auth);
  // Remove this account's data from the device so the next person can't see it (it's safe in the account)
  try {
    localStorage.removeItem(D().KEY); localStorage.removeItem("detox.backups");
    Object.keys(localStorage).forEach(k => { if (k.indexOf("detox.syncHash.") === 0) localStorage.removeItem(k); });
    sessionStorage.setItem("detox.syncMsg", "Signed out. Your data was saved to your Google account and removed from this device.");
  } catch (e) {}
  location.reload();
};
// Google API token for Calendar and Drive (lasts about an hour)
SY.hasToken = () => !!(SY.gtoken && SY.gtoken.exp > Date.now());
SY.googleToken = async (interactive) => {
  if (SY.hasToken()) return SY.gtoken.t;
  if (!SY.user) throw { message: "Sign in with Google in Settings first." };
  if (!interactive) throw { message: "Google access has expired. Tap Reconnect in Settings." };
  try { const res = await signInWithPopup(auth, provider(true)); keepToken(res); }
  catch (e) { throw { message: nice(e) }; }
  if (!SY.hasToken()) throw { message: "Google didn't give access to Calendar and Drive. Try again and tick both boxes." };
  paint();
  return SY.gtoken.t;
};
SY.dropToken = () => { SY.gtoken = null; try { sessionStorage.removeItem("detox.gtoken"); } catch (e) {} paint(); };

onAuthStateChanged(auth, (u) => {
  SY.user = u; ready = false;
  if (u) pull(true); else { SY.status = "out"; paint(); }
});
paint();
