// حرص · Accountability: talks to Firestore (same project and sign-in as sync.js).
// A person's own data stays private in detox/{uid}. Only what they choose to share is copied to
// hirsUsers/{uid}/share, and the security rules (firestore-social.rules) decide who can read each copy.
import { getApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, collection, query, where, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot as snap, writeBatch }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const app = getApp(), db = getFirestore(app);
const pair = (a, b) => (a < b ? [a, b] : [b, a]);
const linkRef = (a, b) => doc(db, "hirsLinks", pair(a, b).join("_"));
const userRef = (u) => doc(db, "hirsUsers", u);
const shareCol = (u) => collection(db, "hirsUsers", u, "share");
const shareRef = (u, s) => doc(db, "hirsUsers", u, "share", s);
const privRef = (u, d) => doc(db, "hirsUsers", u, "private", d);
const parse = (s, d) => { try { return JSON.parse(s) || d; } catch (e) { return d; } };
const UI = () => window.HirsSocial;
const changed = (what, uid) => { try { UI() && UI().onData(what, uid); } catch (e) { console.error(e); } };

// status: out (not signed in) · loading · none (no profile yet) · ready · rules (Firebase rules not added yet) · error
const N = window.HirsDB = { status: "loading", err: "", uid: null, me: null, links: {}, people: {}, share: {}, mine: null,
  followers: {}, prefs: null, notes: null };
let nt = null, subs = [], inner = [], friendSubs = {}, folSubs = {};
// Offline, Firestore first reports "nothing there" from its empty memory. Wait for the server before believing that.
const onSnapshot = (ref, ok, bad) => snap(ref, { includeMetadataChanges: true }, (s) => {
  if (s.metadata.fromCache && (typeof s.exists === "function" ? !s.exists() : s.empty)) return; ok(s); }, bad);
const isDenied = (e) => e && e.code === "permission-denied";
const msg = (e) => isDenied(e) ? "You don't have permission to do that." : e && e.code === "unavailable" ? "Can't reach the database. Check your connection." : (e && e.message) || "Something went wrong.";
function stopInner() {
  inner.forEach(f => f()); inner = [];
  Object.values(friendSubs).forEach(f => f()); friendSubs = {};
  Object.values(folSubs).forEach(f => f()); folSubs = {};
  Object.assign(N, { links: {}, people: {}, share: {}, mine: null, followers: {}, prefs: null, notes: null, linksReady: false });
}
function stopAll() { subs.forEach(f => f()); subs = []; stopInner(); N.me = null; N.err = ""; }
function broke(e) { N.status = isDenied(e) ? "rules" : "error"; N.err = msg(e); changed("status"); }

onAuthStateChanged(getAuth(app), (u) => {
  stopAll(); N.uid = u ? u.uid : null; N.status = u ? "loading" : "out"; changed("status");
  if (!u) return;
  let started = false;
  const me = onSnapshot(userRef(u.uid), (s) => {
    N.me = s.exists() ? s.data() : null;
    if (N.me) N.people[u.uid] = N.me;
    if (N.me && !started) { started = true; N.status = "ready"; start(u.uid); }
    if (!N.me) { N.status = "none"; started = false; stopInner(); }
    changed("status");
  }, broke);
  subs.push(me);
});

function start(uid) {
  inner.push(onSnapshot(query(collection(db, "hirsLinks"), where("u", "array-contains", uid)), (s) => {
    const L = {};
    s.forEach(d => { const x = d.data(), o = x.from === uid ? x.to : x.from; L[o] = { st: x.st, mine: x.from === uid, t: x.t, wait: d.metadata.hasPendingWrites }; });
    N.links = L;
    Object.keys(L).forEach(o => { person(o); if (L[o].st === "ok" && !L[o].wait) watch(o); });
    Object.keys(friendSubs).forEach(o => { if (!L[o] || L[o].st !== "ok") unwatch(o); });
    N.linksReady = true; changed("links"); publish();
  }, broke));
  inner.push(onSnapshot(shareCol(uid), (s) => {
    const M = {}; s.forEach(d => { M[d.id] = d.data(); }); N.mine = M;
    const R = Object.keys(M).filter(id => M[id].k === "routine");
    R.forEach(id => { if (!folSubs[id]) folSubs[id] = onSnapshot(collection(db, "hirsUsers", uid, "share", id, "followers"),
      (f) => { const a = {}; f.forEach(d => { a[d.id] = d.data().t; }); N.followers[id] = a; changed("followers"); }, () => {}); });
    Object.keys(folSubs).forEach(id => { if (R.indexOf(id) < 0) { folSubs[id](); delete folSubs[id]; delete N.followers[id]; } });
    changed("mine"); publish();
  }, broke));
  inner.push(onSnapshot(privRef(uid, "prefs"), (s) => { N.prefs = s.exists() ? parse(s.data().s, {}) : {}; changed("prefs"); publish(); }, broke));
  inner.push(onSnapshot(privRef(uid, "notes"), (s) => { if (nt || s.metadata.hasPendingWrites) return; N.notes = s.exists() ? parse(s.data().s, {}) : {}; changed("notes"); }, broke));
}
async function person(o) {
  if (N.people[o]) return;
  try { const s = await getDoc(userRef(o)); N.people[o] = s.exists() ? s.data() : { gone: 1, uname: "", name: "Deleted account", bio: "", photo: "" }; changed("people"); } catch (e) {}
}
// a friend's shared things, live: what they share with all friends, plus what they share with me in particular
function watch(o) {
  if (friendSubs[o]) return;
  const part = [null, null], got = () => { if (!part[0] || !part[1]) return; N.share[o] = Object.assign({}, part[0], part[1]); changed("share", o); };
  const read = (i) => (s) => { const m = {}; s.forEach(d => { const x = d.data(); m[d.id] = { k: x.k, vis: x.vis, v: x.v, t: x.t, d: parse(x.s, {}) }; }); part[i] = m; got(); };
  const Q = [where("vis", "==", "friends"), where("who", "array-contains", N.uid)], off = [null, null], wait = [null, null], tries = [0, 0];
  const listen = (i) => { off[i] = onSnapshot(query(shareCol(o), Q[i]), read(i), () => {
    part[i] = {}; got(); if (tries[i]++ < 4) wait[i] = setTimeout(() => listen(i), 3000 * tries[i]); }); };   // refused: no longer friends, or not saved yet
  listen(0); listen(1);
  friendSubs[o] = () => { [0, 1].forEach(i => { off[i](); clearTimeout(wait[i]); }); };
}
function unwatch(o) { friendSubs[o](); delete friendSubs[o]; delete N.share[o]; }

// ---------- my shared copies: make the server match what I've chosen to share ----------
let busy = false, more = false, lastPres = 0;
async function publish() {
  const Y = window.DetoxSync;
  if (N.status !== "ready" || !N.mine || !N.prefs || !N.linksReady || !UI() || !Y || !Y.isReady || !Y.isReady()) return;
  if (busy) { more = true; return; }
  busy = true;
  try {
    const want = UI().build(), uid = N.uid, M = N.mine;
    for (const id of Object.keys(M)) if (!want[id] && !(id === "pres" && N.prefs.active)) await dropShare(uid, id);   // take access away first
    for (const id of Object.keys(want)) {
      const w = want[id], h = M[id], s = JSON.stringify(w.d);
      if (h && h.s === s && h.vis === w.vis && h.who.join() === w.who.join()) continue;
      const rec = { k: w.k, vis: w.vis, who: w.who, s, v: h ? h.v + (h.s === s ? 0 : 1) : 1, t: Date.now() };
      await setDoc(shareRef(uid, id), rec); if (N.mine) N.mine[id] = rec;
    }
    N.pubErr = "";
  } catch (e) { N.pubErr = msg(e); changed("status"); }
  busy = false;
  if (more) { more = false; publish(); }
}
async function dropShare(uid, id) {
  for (const f of Object.keys(N.followers[id] || {})) { try { await deleteDoc(doc(db, "hirsUsers", uid, "share", id, "followers", f)); } catch (e) {} }
  await deleteDoc(shareRef(uid, id)); if (N.mine) delete N.mine[id];
}
N.publish = publish;
setInterval(publish, 15 * 60000);   // a new day changes the schedule window and the progress history
function pres() {
  if (N.status !== "ready" || !N.prefs || !N.prefs.active || document.hidden || Date.now() - lastPres < 4 * 60000) return;
  lastPres = Date.now(); setDoc(shareRef(N.uid, "pres"), { k: "pres", vis: "friends", who: [], s: "{}", v: 1, t: lastPres }).catch(() => {});
}
setInterval(pres, 30000); N.pres = () => { lastPres = 0; pres(); };

// ---------- actions (each one throws a readable message if it fails) ----------
const act = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { throw { message: e && e.nice ? e.nice : msg(e) }; } };
N.saveProfile = act(async (p) => {
  const uid = N.uid, old = N.me && N.me.uname, b = writeBatch(db);
  if (p.uname !== old) {
    const s = await getDoc(doc(db, "hirsNames", p.uname));
    if (s.exists() && s.data().uid !== uid) throw { nice: "@" + p.uname + " is taken. Try another." };
    if (!s.exists()) b.set(doc(db, "hirsNames", p.uname), { uid });
    if (old) b.delete(doc(db, "hirsNames", old));
  }
  b.set(userRef(uid), { uname: p.uname, name: p.name, bio: p.bio || "", photo: p.photo || "", open: p.open !== false, t: Date.now() });
  await b.commit();
});
N.find = act(async (uname) => {
  const s = await getDoc(doc(db, "hirsNames", uname)); if (!s.exists()) return null;
  const uid = s.data().uid, p = await getDoc(userRef(uid)); if (!p.exists()) return null;
  N.people[uid] = p.data(); return { uid, p: p.data() };
});
N.request = act(async (o) => { const me = N.uid; await setDoc(linkRef(me, o), { u: pair(me, o), from: me, to: o, st: "pending", t: Date.now() }); });
N.accept = act(async (o) => { await updateDoc(linkRef(N.uid, o), { st: "ok", t: Date.now() }); });
N.drop = act(async (o) => {   // decline, cancel or remove
  const me = N.uid;
  for (const id of Object.keys(N.followers)) if (N.followers[id][o]) await deleteDoc(doc(db, "hirsUsers", me, "share", id, "followers", o)).catch(() => {});
  for (const id of Object.keys(N.share[o] || {})) if (N.share[o][id].k === "routine") await deleteDoc(doc(db, "hirsUsers", o, "share", id, "followers", me)).catch(() => {});
  await deleteDoc(linkRef(me, o));
});
N.savePrefs = act(async (p) => { N.prefs = p; await setDoc(privRef(N.uid, "prefs"), { s: JSON.stringify(p), t: Date.now() }); await publish(); });
N.saveNotes = () => { clearTimeout(nt); nt = setTimeout(() => { nt = null; if (N.notes && N.uid) setDoc(privRef(N.uid, "notes"), { s: JSON.stringify(N.notes), t: Date.now() }).catch(() => {}); }, 1200); };
N.follow = act(async (o, sid) => { await setDoc(doc(db, "hirsUsers", o, "share", sid, "followers", N.uid), { t: Date.now() }); });
N.unfollow = async (o, sid) => { try { await deleteDoc(doc(db, "hirsUsers", o, "share", sid, "followers", N.uid)); } catch (e) {} };
N.wipe = act(async () => {   // leave: remove the profile, every connection and everything shared
  const uid = N.uid, uname = N.me.uname;
  N.status = "loading";
  for (const o of Object.keys(N.links)) await N.drop(o);
  for (const id of Object.keys(N.mine || {})) await dropShare(uid, id);
  await deleteDoc(privRef(uid, "prefs")); await deleteDoc(privRef(uid, "notes"));
  const b = writeBatch(db); b.delete(doc(db, "hirsNames", uname)); b.delete(userRef(uid)); await b.commit();
});
changed("status");
