/* حرص · Accountability — friends, shared schedules, shared routines and progress.
   The screens and the logic. Talks to the database through window.HirsDB (social-db.js).
   Exposes window.HirsSocial. */
(function () {
  "use strict";
  var C = null, V = { tab: "home", friend: null, sched: null, view: null, day: null, find: "", found: null, edit: null, msg: "", busy: false };
  var KEEP = 0.8;                                  // a day counts once 80% of it is done
  var MARKS = [3, 7, 14, 30, 60, 100, 200, 365];   // streaks worth telling a friend about
  var DAYS = 84, GREEN = "#3f9a78";
  var WHEN = { morning: "Morning routine", afternoon: "Afternoon routine", evening: "Evening routine" };
  var invite = null;
  function readInvite() { var m = /^#social\/add-([a-z0-9_]{3,20})$/i.exec(location.hash || ""); if (m) { invite = m[1].toLowerCase(); V.tab = "friends"; V.find = invite; } }
  readInvite(); window.addEventListener("hashchange", function () { readInvite(); if (invite) autoFind(); });

  // ---------- small helpers ----------
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  function btn(c, x, fn) { var b = el("button", c, x); b.type = "button"; b.onclick = fn; return b; }
  function N() { return window.HirsDB || { status: "loading", links: {}, people: {}, share: {}, followers: {} }; }
  function S() { var s = C.state.social = C.state.social || {}; s.custom = s.custom || []; s.follows = s.follows || []; s.hist = s.hist || {}; return s; }
  function P() {   // privacy settings: everything starts private
    var p = N().prefs || {};
    p.sched = p.sched || { vis: "private", who: [] }; p.prog = p.prog || { vis: "private", who: [] }; p.prog.tasks = p.prog.tasks || "none";
    p.rt = p.rt || {}; p.notif = p.notif || {}; return p;
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function dkey(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function pk(k) { var a = String(k).split("-"); return new Date(+a[0], +a[1] - 1, +a[2]); }
  function addDays(k, n) { var d = pk(k); d.setDate(d.getDate() + n); return dkey(d); }
  function today() { return dkey(new Date()); }
  function monday(k) { var d = pk(k); return addDays(k, -((d.getDay() + 6) % 7)); }
  function uid() { return Math.random().toString(36).slice(2, 10); }
  function fmtT(m) { m = ((m % 1440) + 1440) % 1440; var h = Math.floor(m / 60); return (h % 12 || 12) + ":" + pad(m % 60) + (h < 12 ? " AM" : " PM"); }
  function dur(m) { return m < 60 ? m + " min" : Math.floor(m / 60) + "h" + (m % 60 ? " " + m % 60 + "m" : ""); }
  function str(x, n) { return typeof x === "string" ? x.slice(0, n || 200) : ""; }
  function arr(x) { return Array.isArray(x) ? x : []; }
  function num(x) { return typeof x === "number" && isFinite(x) ? x : 0; }
  function hex(c) { return /^#[0-9a-f]{3,8}$/i.test(c || "") ? c : "#9aa0a6"; }
  function plural(n, w) { return n + " " + w + (n === 1 ? "" : "s"); }
  function dayName(k) { var t = today(); return k === t ? "today" : k === addDays(t, -1) ? "yesterday" : "on " + pk(k).toLocaleDateString(undefined, { weekday: "long" }); }
  function rerender() { if (C) C.rerender(); }
  function typing() { var a = document.activeElement; return !!(a && a.matches && a.matches("input,textarea,select")) || !!document.querySelector(".soov"); }
  function run(pr, ok) { V.busy = true; Promise.resolve(pr).then(function () { V.busy = false; if (ok) C.alert(ok); rerender(); }, function (e) { V.busy = false; C.alert((e && e.message) || "Something went wrong."); rerender(); }); }
  function friends() { var L = N().links; return Object.keys(L).filter(function (o) { return L[o].st === "ok"; }).sort(function (a, b) { return nm(a).localeCompare(nm(b)); }); }
  function pending(mine) { var L = N().links; return Object.keys(L).filter(function (o) { return L[o].st === "pending" && L[o].mine === mine; }); }
  function person(o) { return N().people[o] || { name: "…", uname: "", bio: "", photo: "" }; }
  function nm(o) { return str(person(o).name, 40) || "Someone"; }
  function first(o) { return nm(o).split(" ")[0]; }
  function avatar(o, cls) {
    var p = person(o), a = el("span", "soav" + (cls ? " " + cls : ""), (p.name || "?").trim().charAt(0).toUpperCase());
    if (/^https:\/\/lh\d+\.googleusercontent\.com\//.test(p.photo || "")) { var i = el("img"); i.alt = ""; i.referrerPolicy = "no-referrer"; i.onerror = function () { i.remove(); }; i.src = p.photo; a.appendChild(i); }
    if (isActive(o)) { var d = el("i", "soon"); d.title = "Active now"; a.appendChild(d); }
    return a;
  }
  function isActive(o) { var s = N().share[o]; return !!(s && s.pres && Date.now() - s.pres.t < 6 * 60000); }
  function ring(f, label) {
    var r = 17, c = 2 * Math.PI * r, w = el("span", "soring"), pc = Math.round(Math.max(0, Math.min(1, f || 0)) * 100);
    w.innerHTML = '<svg viewBox="0 0 42 42" aria-hidden="true"><circle cx="21" cy="21" r="17" class="bg"/>' + (pc ? '<circle cx="21" cy="21" r="17" class="fg" stroke-dasharray="' + (c * pc / 100) + " " + c + '"/>' : "") + "</svg>";
    w.appendChild(el("b", null, label != null ? label : pc + "%")); w.title = pc + "%"; return w;
  }
  function panel(title, id) { var p = el("div", "panel"); if (id) p.id = id; if (title) p.appendChild(el("h2", null, title)); return p; }
  function overlay(title) {
    var ov = el("div", "mov soov"), b = el("div", "movbox sobox"), h = el("div", "movhd");
    var close = function () { ov.remove(); document.removeEventListener("keydown", esc); }, esc = function (e) { if (e.key === "Escape") close(); };
    h.appendChild(el("b", null, title)); var x = btn("mpb", null, close); x.setAttribute("aria-label", "Close"); x.appendChild(C.icon("x")); h.appendChild(x); b.appendChild(h);
    ov.appendChild(b); ov.onclick = function (e) { if (e.target === ov) close(); }; document.addEventListener("keydown", esc); document.body.appendChild(ov);
    return { box: b, close: close };
  }

  // ---------- my routines, built from the daily routine that's already in the app ----------
  function items() { return C.routine(); }
  function madeIds() { var m = {}; S().follows.forEach(function (f) { arr(f.made).forEach(function (id) { m[id] = f; }); }); return m; }
  function groups() {   // [{ id, name, desc, items, follow }] · tasks made for a named routine belong only to it
    var L = items(), made = madeIds(), by = {}, out = []; S().custom.forEach(function (c) { arr(c.made).forEach(function (i) { made[i] = 1; }); }); L.forEach(function (x) { by[x.id] = x; });
    Object.keys(WHEN).forEach(function (w) { var its = L.filter(function (x) { return x.when === w && !made[x.id]; }); if (its.length) out.push({ id: w, name: WHEN[w], items: its }); });
    S().custom.forEach(function (c) { out.push({ id: c.id, name: c.name, desc: c.desc, custom: c, items: c.ids.map(function (i) { return by[i]; }).filter(Boolean) }); });
    S().follows.forEach(function (f) { out.push({ id: f.id, name: f.name, desc: f.desc, follow: f, items: Object.keys(f.map).map(function (s) { return by[f.map[s]]; }).filter(Boolean) }); });
    return out;
  }
  function count(its, k) { var d = pk(k), done = (C.state.routineDone || {})[k] || {}, s = its.filter(function (x) { return C.shows(x, d); }); return [s.filter(function (x) { return done[x.id]; }).length, s.length]; }
  // History per day: { "2026-12-30": { _all:[done,total], morning:[done,total], … } }. Ticks are only kept for
  // 14 days by the app, so each day is summed up here and kept for longer.
  function histNow() {
    var h = JSON.parse(JSON.stringify(S().hist)), tk = today(), G = groups(), all = items(), RD = C.state.routineDone || {};
    var ks = Object.keys(h).concat(Object.keys(RD).filter(function (k) { return Object.keys(RD[k] || {}).length; })).sort(), start = ks[0] || tk;
    if (start < addDays(tk, -DAYS)) start = addDays(tk, -DAYS);
    for (var k = start; k <= tk; k = addDays(k, 1)) {
      var old = h[k], row = old || {}, put = function (id, its) {
        var c = count(its, k), o = row[id];
        if (k !== tk && o) c = [Math.max(o[0], Math.min(c[0], o[1])), o[1]];   // past days only ever fill in ticks that arrived late
        row[id] = c; };
      if (k === tk || !old || k >= addDays(tk, -13)) { put("_all", all); G.forEach(function (g) { if (k === tk || !old || old[g.id]) if (!(k < ((g.follow || g.custom || {}).day || ""))) put(g.id, g.items); }); }
      h[k] = row;
    }
    Object.keys(h).forEach(function (d) { if (d < addDays(tk, -DAYS - 40)) delete h[d]; });
    return h;
  }
  function series(h, id) { var ks = Object.keys(h).filter(function (k) { return h[k][id]; }).sort(); if (!ks.length) return { from: today(), h: [] };
    var out = [], from = ks[0]; if (from < addDays(today(), -DAYS + 1)) from = addDays(today(), -DAYS + 1);
    for (var k = from; k <= today(); k = addDays(k, 1)) out.push(h[k] && h[k][id] ? h[k][id] : [0, 0]); return { from: from, h: out }; }
  function kept(c) { return c[1] > 0 && c[0] / c[1] >= KEEP; }
  // Everything shown about a routine comes from its series, so mine and a friend's are worked out the same way
  function stats(sr) {
    var h = arr(sr && sr.h).map(function (c) { return [num(c && c[0]), num(c && c[1])]; }), from = str(sr && sr.from, 10), tk = today(), by = {}, run = 0, best = 0, marks = [], full = [];
    h.forEach(function (c, i) { var k = addDays(from, i); if (k > tk) return; by[k] = c; if (!c[1]) return;
      if (kept(c)) { run++; if (run > best) best = run; if (MARKS.indexOf(run) >= 0) marks.push([k, run]); } else if (k !== tk) run = 0;
      if (c[0] >= c[1]) full.push(k); });
    var last = h.length ? addDays(from, h.length - 1) : null; if (last && last < addDays(tk, -1)) run = 0;   // no news since before yesterday
    var mo = monday(tk), sum = function (a, b) { var d = 0, n = 0, kd = 0, days = 0; for (var k = a; k <= b; k = addDays(k, 1)) { var c = by[k]; if (!c || !c[1]) continue; d += c[0]; n += c[1]; if (k !== tk || kept(c)) days++; if (kept(c)) kd++; } return { d: d, n: n, f: n ? d / n : 0, kept: kd, days: days }; };
    var weeks = []; for (var w = 11; w >= 0; w--) { var a = addDays(mo, -7 * w); weeks.push(sum(a, addDays(a, 6))); }
    return { by: by, streak: run, best: best, marks: marks, full: full, today: by[tk] || null, week: sum(mo, tk), month: sum(tk.slice(0, 8) + "01", tk), weeks: weeks, last: last };
  }
  function myStats(id) { return stats(series(histNow(), id)); }

  // ---------- what gets copied to the server for friends (and nothing else) ----------
  function audience(v) {   // null = private
    if (!v || v.vis === "private" || !v.vis) return null;
    if (v.vis === "friends") return { vis: "friends", who: [] };
    var fr = friends(), w = arr(v.who).filter(function (o) { return fr.indexOf(o) >= 0; }).sort(); return w.length ? { vis: "selected", who: w } : null;
  }
  function both(a, b) { if (!a || !b) return null; if (a.vis === "friends") return b; if (b.vis === "friends") return a; var w = a.who.filter(function (o) { return b.who.indexOf(o) >= 0; }); return w.length ? { vis: "selected", who: w } : null; }
  function slim(x) { var o = { id: x.id, t: str(x.text, 120), w: x.when }; if (x.days && x.days.length) o.days = x.days; if (x.on) o.on = x.on; if (x.at) o.at = x.at; if (x.to) o.to = x.to; return o; }
  function build() {
    var p = P(), out = {}, add = function (id, k, a, d) { if (a) out[id] = { k: k, vis: a.vis, who: a.who, d: d }; };
    var sa = audience(p.sched);
    if (sa && window.DetoxSchedule) try {
      var days = DetoxSchedule.range(monday(today()), 21).days;
      Object.keys(days).forEach(function (k) { days[k] = days[k].map(function (o) { delete o.x; if (p.sched.hide) { o.t = "Busy"; o.i = "clock"; o.c = "#9aa0a6"; } else o.t = str(o.t, 120); return o; }); });
      add("sched", "sched", sa, { days: days });
    } catch (e) { console.error(e); }
    var G = groups(), h = null, pa = audience(p.prog), hist = function () { return h || (h = histNow()); };
    var prog = function (g, tasks, extra) {
      var sr = series(hist(), g.id), d = { n: g.name, from: sr.from, h: sr.h }, k = today();
      Object.keys(extra || {}).forEach(function (x) { d[x] = extra[x]; });
      if (tasks && p.prog.tasks !== "none") { var done = (C.state.routineDone || {})[k] || {};
        d.day = k; d.tk = g.items.filter(function (x) { return C.shows(x, new Date()) && (p.prog.tasks === "all" || done[x.id]); }).map(function (x) { return [str(x.text, 120), done[x.id] ? 1 : 0]; }); }
      return d;
    };
    add("p__all", "prog", pa, pa && prog({ id: "_all", name: "Whole routine", items: [] }, false));
    G.forEach(function (g) {
      var f = g.follow;
      if (!f) { var a = audience(p.rt[g.id]); if (!a) return;
        add("r_" + g.id, "routine", a, { n: g.name, desc: str(g.custom ? g.desc : p.rt[g.id].desc, 300), items: g.items.map(slim) });
        var b = both(a, pa); add("p_" + g.id, "prog", b, b && prog(g, true)); return; }
      // a routine I follow: its owner sees the tasks; my other friends only see its name and numbers,
      // and nobody else sees anything if the owner shared it with selected people
      var src = { src: [f.owner, f.rid] }, fr = friends().indexOf(f.owner) >= 0;
      if (pa && fr && (pa.vis === "friends" || pa.who.indexOf(f.owner) >= 0)) add("p_" + f.id, "prog", { vis: "selected", who: [f.owner] }, prog(g, true, src));
      if (pa && f.vis !== "selected") { var w = pa.vis === "friends" ? friends() : pa.who; w = w.filter(function (o) { return o !== f.owner; }); if (w.length) add("n_" + f.id, "prog", { vis: "selected", who: w }, prog(g, false, { fol: 1 })); }
    });
    return out;
  }

  // ---------- notifications: worked out from what friends share, so nobody can send me anything directly ----------
  var KINDS = [["req", "Friend requests"], ["acc", "Accepted requests"], ["follow", "Someone follows my routine"], ["share", "A friend shares a routine"], ["mile", "Friends' milestones"], ["upd", "Updates to routines I follow"]];
  var diffT = null;
  function note(id, k, u, x) {
    var n = N().notes; n.n = n.n || []; if (n.n.some(function (y) { return y.id === id; })) return false;
    if (P().notif[k] === false) return false;
    n.n.unshift({ id: id, k: k, u: u, x: x, t: Date.now() }); n.n = n.n.slice(0, 60);
    try { if (typeof Notification !== "undefined" && Notification.permission === "granted" && (document.hidden || !document.hasFocus())) {
      var o = { body: x, tag: "hirs-" + id, icon: "icon-512.png" };
      if (navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.ready.then(function (r) { r.showNotification("حرص", o); }); else new Notification("حرص", o); } } catch (e) {}
    return true;
  }
  function diff() {
    var D = N(), n = D.notes; if (D.status !== "ready" || !n || !D.linksReady || !D.prefs) return;
    var was = JSON.stringify(n); n.base = n.base || {};
    pending(false).forEach(function (o) { if (D.people[o]) note("req_" + o + "_" + D.links[o].t, "req", o, nm(o) + " wants to connect"); });
    Object.keys(n.base).forEach(function (o) { if (!D.links[o] || D.links[o].st !== "ok") delete n.base[o]; });
    friends().forEach(function (o) {
      var sh = D.share[o]; if (!sh || !D.people[o]) return;
      var b = n.base[o], fresh = !b; if (fresh) { b = n.base[o] = { r: {}, m: [], f: {} }; if (D.links[o].mine) note("acc_" + o + "_" + D.links[o].t, "acc", o, nm(o) + " accepted your request"); }
      Object.keys(sh).forEach(function (id) { var x = sh[id];
        if (x.k === "routine") {
          if (b.r[id] == null) { if (!fresh) note("sh_" + o + "_" + id + "_" + x.t, "share", o, first(o) + " shared “" + str(x.d.n, 60) + "” with you"); }
          else if (x.v > b.r[id]) { var f = S().follows.filter(function (y) { return y.owner === o && y.rid === id; })[0]; if (f && x.v > (f.v || 0) && changes(f, x).length) note("up_" + o + "_" + id + "_" + x.v, "upd", o, first(o) + " updated “" + str(x.d.n, 60) + "”"); }
          b.r[id] = x.v;
        }
        if (x.k === "prog") stats(x.d).marks.forEach(function (m) { if (m[0] < addDays(today(), -3)) return; var mid = id.replace(/^[pn]_/, "") + m[1] + m[0]; if (b.m.indexOf(mid) >= 0) return; b.m.push(mid);
          if (!fresh) note("mi_" + o + mid, "mile", o, first(o) + " reached a " + m[1] + "-day streak on " + (id === "p__all" ? "their whole routine" : "“" + str(x.d.n, 60) + "”")); });
      });
      Object.keys(b.r).forEach(function (id) { if (!sh[id]) delete b.r[id]; }); b.m = b.m.slice(-40);
      Object.keys(D.followers).forEach(function (sid) { if (D.followers[sid][o] && !b.f[sid]) { b.f[sid] = 1; note("fo_" + sid + "_" + o + "_" + D.followers[sid][o], "follow", o, first(o) + " is following your “" + sharedName(sid) + "”"); } else if (!D.followers[sid][o]) delete b.f[sid]; });
    });
    if (JSON.stringify(n) !== was) { D.saveNotes(); C.nav(); if (C.state.tab === "social" && !typing()) rerender(); }
  }
  function sharedName(sid) { var g = groups().filter(function (x) { return "r_" + x.id === sid; })[0]; return g ? g.name : "routine"; }
  function unread() { var n = N().notes; return n && n.n ? n.n.filter(function (x) { return !x.r; }).length : 0; }
  function badge() { return N().status === "ready" ? unread() : 0; }
  function markRead() { var n = N().notes; if (!n || !unread()) return; n.n.forEach(function (x) { x.r = 1; }); N().saveNotes(); C.nav(); }

  var paintT = null;
  function onData(what, o) {
    if (!C) return;
    if (what === "share" || what === "links") syncFollows();
    clearTimeout(diffT); diffT = setTimeout(diff, 900);
    if (what === "links" || what === "status" || what === "notes") C.nav();
    if (what === "status" && N().status === "ready" && invite) autoFind();
    if (C.state.tab === "social" || (C.state.tab === "schedule" && ((V.sched && o === V.sched) || friends().filter(schedOf).map(nm).join() !== V.chips))) {
      clearTimeout(paintT); paintT = setTimeout(function () { if (!typing()) rerender(); }, 120); }
  }
  function syncFollows() { S().follows.forEach(function (f) { var x = (N().share[f.owner] || {})[f.rid]; if (x) f.vis = x.vis; }); }

  // ---------- following ----------
  function srcItems(x) { return arr(x && x.d && x.d.items).filter(function (i) { return i && typeof i.id === "string" && str(i.t); }).slice(0, 60).map(function (i) {
    var o = { id: i.id.slice(0, 40), t: str(i.t, 120), w: WHEN[i.w] ? i.w : "morning", days: arr(i.days).filter(function (d) { return d >= 0 && d < 7; }), on: /^(week|month|year)$/.test(i.on) ? i.on : "", at: /^\d\d:\d\d$/.test(i.at) ? i.at : "", to: C.label(i.to) ? i.to : "" }; return o; }); }
  function when(i) { var a = [WHEN[i.w].split(" ")[0]]; if (i.at) a.push(fmtT(+i.at.slice(0, 2) * 60 + +i.at.slice(3))); var t = C.tag({ days: i.days, on: i.on }); a.push(t || "every day"); return a.join(" · "); }
  function same(a, b) { return a.t === b.t && a.w === b.w && a.on === b.on && a.at === b.at && a.to === b.to && a.days.join() === b.days.join(); }
  function changes(f, x) {
    var now = srcItems(x), old = {}, out = [], seen = {}; arr(f.src).forEach(function (i) { old[i.id] = i; });
    now.forEach(function (i) { seen[i.id] = 1; if (!old[i.id]) out.push(["add", i]); else if (!same(old[i.id], i)) out.push(["change", i, old[i.id]]); });
    arr(f.src).forEach(function (i) { if (!seen[i.id]) out.push(["remove", i]); }); return out;
  }
  function mineLike(i) { var used = {}; S().follows.forEach(function (f) { Object.keys(f.map).forEach(function (s) { used[f.map[s]] = 1; }); });
    return items().filter(function (x) { return !used[x.id] && x.when === i.w && ((i.to && x.to === i.to) || x.text.trim().toLowerCase() === i.t.trim().toLowerCase()); })[0]; }
  function toMine(i, x) { x.text = i.t; x.when = i.w; x.days = i.days.slice(); if (i.on) x.on = i.on; else delete x.on; if (i.to) x.to = i.to; else delete x.to; return x; }
  function addItem(f, i) { var m = mineLike(i); if (m) { f.map[i.id] = m.id; return; } var x = toMine(i, { id: uid() }); if (i.at) x.at = i.at; items().push(x); f.map[i.id] = x.id; f.made.push(x.id); }
  function follow(o, sid) {
    var x = (N().share[o] || {})[sid]; if (!x) return;
    run(N().follow(o, sid).then(function () {
      var f = { id: "f" + uid(), owner: o, on: first(o), rid: sid, name: str(x.d.n, 60) || "Routine", desc: str(x.d.desc, 300), v: x.v, vis: x.vis, src: srcItems(x), map: {}, made: [], day: today() };
      S().follows.push(f); f.src.forEach(function (i) { addItem(f, i); }); C.save(); N().publish();
    }), "Following. Its tasks are now in your own daily routine.");
  }
  function adopt(f, x) {
    var L = items(); changes(f, x).forEach(function (c) { var i = c[1], id = f.map[i.id], it = L.filter(function (y) { return y.id === id; })[0], made = f.made.indexOf(id) >= 0;
      if (c[0] === "add") addItem(f, i);
      else if (c[0] === "change") { if (!it) { delete f.map[i.id]; addItem(f, i); } else if (made) { toMine(i, it); if ((it.at || "") === (c[2].at || "")) { if (i.at) it.at = i.at; else delete it.at; } } }
      else { delete f.map[i.id]; if (made) { f.made = f.made.filter(function (y) { return y !== id; }); drop(id); } } });
    f.src = srcItems(x); f.v = x.v; f.name = str(x.d.n, 60) || f.name; f.desc = str(x.d.desc, 300); delete f.skip; C.save(); N().publish(); C.alert("Your copy is up to date."); rerender();
  }
  function drop(id) { var L = items(), i = L.map(function (x) { return x.id; }).indexOf(id); if (i >= 0) L.splice(i, 1); }
  function unfollow(f, keep) { if (!keep) f.made.forEach(drop); S().follows = S().follows.filter(function (x) { return x !== f; }); C.save(); N().unfollow(f.owner, f.rid); N().publish(); C.alert(keep ? "Unfollowed. The tasks are still in your routine." : "Unfollowed, and its tasks are out of your routine."); rerender(); }
  function followState(f) { var x = (N().share[f.owner] || {})[f.rid], L = N().links[f.owner];
    if (!L || L.st !== "ok") return { gone: "You're no longer connected, so there won't be updates. Your copy is still yours." };
    if (!x) return N().share[f.owner] ? { gone: "It's no longer shared with you. Your copy is still yours." } : {};
    var ch = x.v > (f.v || 0) ? changes(f, x) : []; return { x: x, ch: ch, upd: ch.length && f.skip !== x.v }; }
  // shown on each task of the daily routine that came from a friend
  function tag(id) { if (!C || !(C.state.social && C.state.social.follows)) return ""; var f = madeIds()[id]; return f ? "from " + f.on : ""; }

  // ---------- page ----------
  function render(app) {
    var D = N(); app.appendChild(C.head(D.status === "ready" ? plural(friends().length, "friend") : ""));
    if (D.status === "out") return gate(app, "Sign in to use this", "Friends need an account to find each other. Sign in with Google in Settings, then come back here.", "Go to Settings", function () { C.go("settings"); });
    if (D.status === "loading" || !window.HirsDB) return gate(app, "Loading…", "Getting your connections. If this doesn't change, check your internet connection.");
    if (D.status === "error") return gate(app, "Couldn't load", D.err, "Try again", function () { location.reload(); });
    if (D.status === "rules") return rules(app);
    if (D.status === "none") return setup(app);
    if (V.friend && (!D.links[V.friend] || D.links[V.friend].st !== "ok")) V.friend = null;
    var bar = el("div", "subtabs"); [["home", "Overview", "home"], ["friends", "Friends", "people"], ["routines", "Routines", "check"], ["privacy", "Sharing", "settings"]].forEach(function (t) {
      var b = btn(V.tab === t[0] ? "on" : null, null, function () { V.tab = t[0]; V.friend = V.found = null; V.find = V.msg = ""; rerender(); window.scrollTo(0, 0); }); b.appendChild(C.icon(t[2])); b.appendChild(document.createTextNode(t[1]));
      if (t[0] === "friends" && pending(false).length) b.appendChild(el("span", "sobadge", pending(false).length)); bar.appendChild(b); });
    app.appendChild(bar);
    if (D.pubErr) { var e = panel(); e.appendChild(el("p", "toast", "Your latest changes haven't reached your friends yet: " + D.pubErr)); app.appendChild(e); }
    if (V.friend) friendPage(app, V.friend); else ({ home: home, friends: friendsTab, routines: routinesTab, privacy: privacyTab })[V.tab](app);
  }
  function gate(app, h, t, b, fn) { var p = panel(h); p.appendChild(el("p", "meta", t)); if (b) p.appendChild(btn("cta", b, fn)); app.appendChild(p); }
  function rules(app) {
    var p = panel("One-time setup needed"), r = el("div", "accrules"); p.appendChild(el("p", "meta", "Friends need new security rules in the app's database. Whoever runs this app only has to add them once."));
    var ol = el("ol"); ["Open console.firebase.google.com and choose the project arabic-website-2674b.", "Go to Firestore Database → Rules. Don't delete anything that's there.", "Paste the block below just above the line that starts with match /detox/, then press Publish.", "Wait a minute, then refresh this page."].forEach(function (t) { ol.appendChild(el("li", null, t)); });
    r.appendChild(ol); var pre = el("pre", "rulescode sorules", "Loading…"), cp = btn("cta", "Copy rules", function () { C.copy(pre.textContent, cp); }); r.appendChild(cp); r.appendChild(pre); p.appendChild(r); app.appendChild(p);
    fetch("firestore-social.rules", { cache: "no-cache" }).then(function (x) { if (!x.ok) throw 0; return x.text(); }).then(function (t) { pre.textContent = t; }, function () { pre.textContent = "Couldn't load the rules. Refresh the page."; });
  }
  function setup(app) {
    var p = panel("Find an accountability partner"); p.appendChild(el("p", null, "Connect with a friend, share a routine, and see each other keep it up."));
    p.appendChild(el("p", "meta", "Everything starts private. Choosing a username only lets people who know it send you a request. They see your name, photo and bio, and nothing else until you choose to share it."));
    p.appendChild(profileForm(true)); app.appendChild(p);
  }
  function profileForm(isNew) {
    var D = N(), me = D.me || {}, u = (window.DetoxSync && DetoxSync.user) || {}, f = el("div", "soform");
    var fld = function (l, i, hint) { var w = el("label", "sofld"); w.appendChild(el("b", null, l)); w.appendChild(i); if (hint) w.appendChild(el("small", null, hint)); f.appendChild(w); return i; };
    var a = el("input"); a.type = "text"; a.maxLength = 20; a.value = me.uname || ""; a.placeholder = "e.g. ahmad_r"; a.autocapitalize = "none"; a.spellcheck = false; a.oninput = function () { a.value = a.value.toLowerCase().replace(/[^a-z0-9_]/g, ""); };
    fld("Username", a, "3 to 20 letters, numbers or _. Friends type this exactly to find you.");
    var n = el("input"); n.type = "text"; n.maxLength = 40; n.value = me.name || u.displayName || ""; fld("Name", n);
    var b = el("input"); b.type = "text"; b.maxLength = 160; b.value = me.bio || ""; b.placeholder = "What are you working towards? (optional)"; fld("About", b);
    var ph = el("input"); ph.type = "checkbox"; ph.checked = isNew ? true : !!me.photo; var pl = el("label", "mchk"); pl.appendChild(ph); pl.appendChild(document.createTextNode(" Show my Google photo")); if (u.photoURL) f.appendChild(pl);
    var err = el("p", "toast"); err.hidden = true; f.appendChild(err);
    var r = el("div", "row"), sv = btn("cta", isNew ? "Create my profile" : "Save", function () {
      var bad = !/^[a-z0-9_]{3,20}$/.test(a.value) ? "Choose a username with at least 3 letters or numbers." : !n.value.trim() ? "Add your name." : ""; if (bad) { err.textContent = bad; err.hidden = false; return; }
      sv.disabled = true; sv.textContent = "Saving…"; var pic = ph.checked && /^https:\/\/lh\d+\.googleusercontent\.com\//.test(u.photoURL || "") ? u.photoURL : "";
      N().saveProfile({ uname: a.value, name: n.value.trim(), bio: b.value.trim(), photo: pic, open: me.open !== false }).then(function () { V.edit = null; document.activeElement.blur(); rerender(); }, function (e) { err.textContent = e.message; err.hidden = false; sv.disabled = false; sv.textContent = isNew ? "Create my profile" : "Save"; }); });
    r.appendChild(sv); if (!isNew) r.appendChild(btn("ghost", "Cancel", function () { V.edit = null; rerender(); })); f.appendChild(r); return f;
  }

  // ---------- overview ----------
  function dots(st, small) {   // this week, Monday to Sunday
    var w = el("span", "sodots" + (small ? " sm" : "")), mo = monday(today());
    for (var i = 0; i < 7; i++) { var k = addDays(mo, i), c = st.by[k], d = el("i", k > today() ? "f" : c && c[1] ? (kept(c) ? "ok" : c[0] ? "some" : "no") : "na");
      d.title = pk(k).toLocaleDateString(undefined, { weekday: "long" }) + (c && c[1] ? ": " + c[0] + " of " + c[1] : ""); d.textContent = "MTWTFSS".charAt(i); w.appendChild(d); }
    return w;
  }
  function progs(o) {   // a friend's progress docs, one per routine
    var s = N().share[o] || {}, seen = {}; return Object.keys(s).filter(function (id) { return s[id].k === "prog"; }).sort().reverse().filter(function (id) { var g = id.slice(2); if (seen[g]) return false; seen[g] = 1; return true; }).map(function (id) { return { id: id, d: s[id].d, st: stats(s[id].d), all: id === "p__all" }; });
  }
  function overall(o) { return progs(o).filter(function (x) { return x.all; })[0]; }
  function personRow(o, st, me) {
    var r = btn("sorow", null, function () { if (me) { V.tab = "routines"; } else V.friend = o; rerender(); window.scrollTo(0, 0); }); r.appendChild(avatar(o));
    var t = el("span", "sotx"); t.appendChild(el("b", null, me ? "You" : nm(o)));
    if (!st) { t.appendChild(el("small", null, "Not sharing progress")); r.appendChild(t); return r; }
    t.appendChild(el("small", null, (st.week.days ? st.week.kept + " of " + plural(st.week.days, "day") + " kept this week" : "Today is still open") + (st.streak > 1 ? " · " + st.streak + "-day streak" : "")));
    t.appendChild(dots(st)); r.appendChild(t); r.appendChild(ring(st.today && st.today[1] ? st.today[0] / st.today[1] : 0)); return r;
  }
  function home(app) {
    var D = N(), fr = friends();
    requests(app);
    if (!fr.length && !pending(false).length) { var e = panel("Add your first friend"); e.appendChild(el("p", "meta", "Search for their username, or send them your invite link.")); var r0 = el("div", "row"); r0.appendChild(btn("cta", "Find a friend", function () { V.tab = "friends"; rerender(); })); r0.appendChild(inviteBtn()); e.appendChild(r0); app.appendChild(e); }
    // this week
    var p = panel("This week"), mine = myStats("_all"), rows = fr.map(function (o) { return [o, overall(o)]; }), kd = mine.week.kept, dn = mine.week.days;
    p.appendChild(personRow(D.uid, mine, true));
    rows.forEach(function (x) { var st = x[1] && x[1].st; if (st) { kd += st.week.kept; dn += st.week.days; } p.appendChild(personRow(x[0], st)); });
    if (dn && rows.some(function (x) { return x[1]; })) p.appendChild(el("p", "sotog", "Together you've kept " + kd + " of " + plural(dn, "day") + " this week."));
    p.appendChild(el("p", "meta", "The ring is today. A day is kept when at least 80% of the routine is done."));
    if (fr.length && !audience(P().prog)) { var a = el("div", "sohint"); a.appendChild(el("span", null, "Your friends can't see your progress yet.")); a.appendChild(btn("linkbtn", "Choose what to share", function () { V.tab = "privacy"; rerender(); })); p.appendChild(a); }
    app.appendChild(p);
    // following
    if (S().follows.length) { var q = panel("Routines I'm following"); S().follows.forEach(function (f) { q.appendChild(followRow(f)); }); app.appendChild(q); }
    // friends following
    var ff = []; fr.forEach(function (o) { progs(o).forEach(function (x) { if (x.d.src || x.d.fol) ff.push([o, x]); }); });
    if (ff.length) { var g = panel("Routines my friends are following"); ff.forEach(function (x) { var o = x[0], d = x[1], r = btn("sorow", null, function () { V.friend = o; rerender(); }); r.appendChild(avatar(o)); var t = el("span", "sotx"); t.appendChild(el("b", null, str(d.d.n, 60)));
      t.appendChild(el("small", null, nm(o) + (d.d.src && d.d.src[0] === D.uid ? " · your routine" : "") + (d.st.streak > 1 ? " · " + d.st.streak + "-day streak" : ""))); t.appendChild(dots(d.st)); r.appendChild(t); r.appendChild(ring(d.st.today && d.st.today[1] ? d.st.today[0] / d.st.today[1] : 0)); g.appendChild(r); }); app.appendChild(g); }
    // schedules
    var sc = fr.filter(function (o) { return (D.share[o] || {}).sched; });
    if (sc.length) { var s = panel("Shared schedules"), cs = el("div", "fplanchips"); sc.forEach(function (o) { var b = btn("fpchip sochip", null, function () { openSched(o); }); b.appendChild(avatar(o, "xs")); b.appendChild(document.createTextNode(nm(o))); var n = nowOf(o); if (n) b.appendChild(el("small", null, n)); cs.appendChild(b); }); s.appendChild(cs); app.appendChild(s); }
    // activity
    var act = activity(fr); if (act.length) { var ap = panel("Recent activity"); act.slice(0, 8).forEach(function (x) { var r = el("div", "soact"); r.appendChild(avatar(x[1], "xs")); r.appendChild(el("span", null, x[2])); r.appendChild(el("small", null, x[0] === today() ? "Today" : pk(x[0]).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }))); ap.appendChild(r); }); app.appendChild(ap); }
    // notifications
    var L = (D.notes && D.notes.n) || []; if (L.length) { var np = panel("Notifications"); L.slice(0, 10).forEach(function (x) { var r = btn("soact" + (x.r ? "" : " new"), null, function () { if (x.k === "req") V.tab = "friends"; else if (x.k === "upd" || x.k === "follow") V.tab = "routines"; else if (D.links[x.u] && D.links[x.u].st === "ok") V.friend = x.u; rerender(); }); r.appendChild(avatar(x.u, "xs")); r.appendChild(el("span", null, x.x)); r.appendChild(el("small", null, ago(x.t))); np.appendChild(r); });
      np.appendChild(btn("linkbtn", "Clear all", function () { D.notes.n = []; D.saveNotes(); C.nav(); rerender(); })); app.appendChild(np); if (unread()) setTimeout(markRead, 1500); }
  }
  function ago(t) { var m = Math.round((Date.now() - t) / 60000); return m < 1 ? "Now" : m < 60 ? m + "m" : m < 1440 ? Math.round(m / 60) + "h" : Math.round(m / 1440) + "d"; }
  function activity(fr) {
    var out = [], lo = addDays(today(), -6);
    fr.forEach(function (o) { progs(o).forEach(function (x) { var n = x.all ? "their whole routine" : "“" + str(x.d.n, 60) + "”";
      x.st.marks.forEach(function (m) { if (m[0] >= lo) out.push([m[0], o, first(o) + " reached a " + m[1] + "-day streak on " + n, 1]); });
      x.st.full.forEach(function (k) { if (k >= lo) out.push([k, o, first(o) + " finished " + n, 0]); }); }); });
    return out.sort(function (a, b) { return a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : b[3] - a[3]; });
  }
  function followRow(f) {
    var st = myStats(f.id), fs = followState(f), w = el("div", "sofol"), r = el("div", "sorow"), t = el("span", "sotx"); t.appendChild(el("b", null, f.name));
    t.appendChild(el("small", null, "From " + (N().links[f.owner] ? nm(f.owner) : f.on) + (st.streak > 1 ? " · " + st.streak + "-day streak" : "") + (st.today && st.today[1] ? " · " + st.today[0] + " of " + st.today[1] + " today" : ""))); t.appendChild(dots(st)); r.appendChild(t); r.appendChild(ring(st.today && st.today[1] ? st.today[0] / st.today[1] : 0)); w.appendChild(r);
    if (fs.upd) { var u = el("div", "sohint"); u.appendChild(el("span", null, first(f.owner) + " changed this routine.")); u.appendChild(btn("cta sm", "See the update", function () { updateBox(f, fs); })); w.appendChild(u); }
    if (fs.gone) w.appendChild(el("p", "meta", fs.gone));
    var a = el("div", "row soacts"); a.appendChild(btn("ghost sm", "Do it now", function () { C.go("home"); setTimeout(function () { var x = document.getElementById("routine"); if (x) x.scrollIntoView({ block: "start" }); }, 60); })); a.appendChild(btn("ghost sm", "Unfollow", function () { unfollowBox(f); })); w.appendChild(a); return w;
  }
  function updateBox(f, fs) {
    var o = overlay("Update to “" + f.name + "”"), names = { add: "Added", change: "Changed", remove: "Removed" }; fs.ch.forEach(function (c) { var r = el("div", "sochg " + c[0]); r.appendChild(el("i", null, names[c[0]])); var t = el("span"); t.appendChild(el("b", null, c[1].t)); t.appendChild(el("small", null, when(c[1]) + (c[0] === "change" ? " (was: " + c[2].t + ", " + when(c[2]) + ")" : ""))); r.appendChild(t); o.box.appendChild(r); });
    o.box.appendChild(el("p", "meta", "Only your copy changes. Your ticks and streak stay."));
    var r = el("div", "row"); r.appendChild(btn("cta", "Update my copy", function () { o.close(); adopt(f, fs.x); })); r.appendChild(btn("ghost", "Keep mine as it is", function () { f.skip = fs.x.v; C.save(); o.close(); rerender(); })); o.box.appendChild(r);
  }
  function unfollowBox(f) { var o = overlay("Unfollow “" + f.name + "”?"); o.box.appendChild(el("p", "meta", f.made.length ? "It added " + plural(f.made.length, "task") + " to your daily routine. If you keep " + (f.made.length === 1 ? "it, it becomes" : "them, they become") + " part of your own morning, afternoon or evening routine, and shared with it if you share that." : "Your own tasks stay as they are.")); var r = el("div", "row"); r.appendChild(btn("cta", f.made.length ? "Remove them" : "Unfollow", function () { o.close(); unfollow(f, false); })); if (f.made.length) r.appendChild(btn("ghost", "Keep them as mine", function () { o.close(); unfollow(f, true); })); o.box.appendChild(r); }

  // ---------- friends ----------
  function idLine(o) { var p = person(o), t = el("span", "sotx"); t.appendChild(el("b", null, nm(o))); t.appendChild(el("small", null, (p.uname ? "@" + p.uname : "") + (isActive(o) ? " · active now" : ""))); if (p.bio) t.appendChild(el("small", "sobio", str(p.bio, 160))); return t; }
  function requests(app) {
    var inc = pending(false); if (!inc.length) return; var p = panel(plural(inc.length, "friend request"));
    inc.forEach(function (o) { var r = el("div", "sorow"); r.appendChild(avatar(o)); r.appendChild(idLine(o)); var a = el("span", "row"); a.appendChild(btn("cta sm", "Accept", function () { run(N().accept(o), "You're connected with " + nm(o) + "."); })); a.appendChild(btn("ghost sm", "Decline", function () { run(N().drop(o)); })); r.appendChild(a); p.appendChild(r); }); app.appendChild(p);
  }
  function inviteBtn() { var b = btn("ghost", "Copy my invite link", function () { C.copy(location.origin + location.pathname.replace(/index\.html$/, "") + "#social/add-" + N().me.uname, b); }); return b; }
  function doFind() { var q = V.find.trim().toLowerCase().replace(/^@/, ""); V.found = null; if (!/^[a-z0-9_]{3,20}$/.test(q)) { V.msg = "Type their full username, e.g. ahmad_r."; rerender(); return; } V.msg = "Searching…"; rerender();
    N().find(q).then(function (r) { V.msg = r ? "" : "Nobody has the username @" + q + ". Check the spelling with them."; V.found = r && r.uid; rerender(); }, function (e) { V.msg = e.message; rerender(); }); }
  function autoFind() { if (N().status !== "ready") return; V.tab = "friends"; V.friend = null; V.find = invite; invite = null; if (C.state.tab !== "social") C.go("social"); doFind(); }
  function friendsTab(app) {
    var D = N(), me = D.me;
    var f = panel("Find a friend"), r = el("div", "row"), i = el("input"); i.type = "text"; i.placeholder = "Their username"; i.maxLength = 21; i.value = V.find; i.autocapitalize = "none"; i.spellcheck = false; i.setAttribute("aria-label", "Username"); i.oninput = function () { V.find = i.value; }; i.onkeydown = function (e) { if (e.key === "Enter") { i.blur(); doFind(); } };
    r.appendChild(i); r.appendChild(btn("cta", "Search", doFind)); r.appendChild(inviteBtn()); f.appendChild(r); if (V.msg) f.appendChild(el("p", "meta", V.msg));
    if (V.found) { var o = V.found, L = D.links[o], c = el("div", "sorow"); c.appendChild(avatar(o)); c.appendChild(idLine(o));
      if (o === D.uid) c.appendChild(el("small", "meta", "That's you")); else if (!L) c.appendChild(person(o).open === false ? el("small", "meta", "Not accepting requests") : btn("cta sm", "Send request", function () { run(D.request(o), "Request sent to " + nm(o) + "."); }));
      else c.appendChild(el("small", "meta", L.st === "ok" ? "Already connected" : L.mine ? "Request sent" : "Sent you a request")); f.appendChild(c); }
    app.appendChild(f); requests(app);
    var out = pending(true); if (out.length) { var p = panel("Waiting for a reply"); out.forEach(function (o) { var r = el("div", "sorow"); r.appendChild(avatar(o)); r.appendChild(idLine(o)); r.appendChild(btn("ghost sm", "Cancel request", function () { run(D.drop(o)); })); p.appendChild(r); }); app.appendChild(p); }
    var fr = friends(), q = panel("Friends" + (fr.length ? " · " + fr.length : "")); if (!fr.length) q.appendChild(el("p", "empty", "Nobody yet. Requests you send or receive show up here once accepted."));
    fr.forEach(function (o) { var r = btn("sorow", null, function () { V.friend = o; rerender(); window.scrollTo(0, 0); }); r.appendChild(avatar(o)); r.appendChild(idLine(o)); r.appendChild(el("span", "rtarrow", "›")); q.appendChild(r); }); app.appendChild(q);
    var m = panel("My profile"); if (V.edit === "me") m.appendChild(profileForm(false)); else { var w = el("div", "sorow"); w.appendChild(avatar(D.uid)); w.appendChild(idLine(D.uid)); w.appendChild(btn("ghost sm", "Edit", function () { V.edit = "me"; rerender(); })); m.appendChild(w); } app.appendChild(m);
  }
  function weeksBar(st) { var w = el("div", "soweeks"); st.weeks.forEach(function (x, i) { var b = el("span"), f = el("i"); f.style.height = Math.max(x.n ? 6 : 0, Math.round(x.f * 100)) + "%"; if (i === 11) f.className = "now"; b.title = (i === 11 ? "This week" : plural(11 - i, "week") + " ago") + (x.n ? ": " + Math.round(x.f * 100) + "%" : ": no record"); b.appendChild(f); w.appendChild(b); }); return w; }
  function progCard(name, st, d) {
    var w = el("div", "sofol"), r = el("div", "sorow"), t = el("span", "sotx"); t.appendChild(el("b", null, name));
    t.appendChild(el("small", null, st.today && st.today[1] ? st.today[0] + " of " + st.today[1] + " done today" : "Nothing yet today")); t.appendChild(dots(st)); r.appendChild(t); r.appendChild(ring(st.today && st.today[1] ? st.today[0] / st.today[1] : 0)); w.appendChild(r);
    var g = el("div", "sonums"); [[Math.round(st.week.f * 100) + "%", "this week"], [st.month.kept + "/" + st.month.days, "days this month"], [st.streak, "day streak"], [st.best, "best streak"]].forEach(function (x) { var c = el("span"); c.appendChild(el("b", null, x[0])); c.appendChild(el("small", null, x[1])); g.appendChild(c); }); w.appendChild(g);
    w.appendChild(weeksBar(st)); w.appendChild(el("small", "meta", "Last 12 weeks"));
    if (d && d.day === today() && arr(d.tk).length) { var u = el("ul", "sotasks"); d.tk.slice(0, 60).forEach(function (x) { var l = el("li", x[1] ? "ok" : null); l.appendChild(C.icon(x[1] ? "check" : "clock")); l.appendChild(el("span", null, str(x[0], 120))); u.appendChild(l); }); w.appendChild(u); }
    return w;
  }
  function friendPage(app, o) {
    var D = N(), sh = D.share[o] || {}, p = panel(), r = el("div", "sorow"); p.appendChild(btn("linkbtn", "‹ Back", function () { V.friend = null; rerender(); })); r.appendChild(avatar(o, "lg")); r.appendChild(idLine(o)); p.appendChild(r);
    var a = el("div", "row soacts"); if (sh.sched) a.appendChild(btn("cta", "See schedule", function () { openSched(o); })); a.appendChild(btn("ghost danger", "Remove friend", function () { if (!confirm("Remove " + nm(o) + "? You'll both lose access to what the other shares straight away.")) return;
      var pr = P(), cut = function (v) { if (v && v.who) v.who = v.who.filter(function (x) { return x !== o; }); }; cut(pr.sched); cut(pr.prog); Object.keys(pr.rt).forEach(function (k) { cut(pr.rt[k]); }); V.friend = null; run(D.drop(o).then(function () { return D.savePrefs(pr); }), nm(o) + " was removed."); })); p.appendChild(a); app.appendChild(p);
    var L = progs(o), q = panel("Progress"); if (!L.length) q.appendChild(el("p", "empty", first(o) + " isn't sharing progress with you."));
    L.sort(function (x, y) { return (y.all ? 1 : 0) - (x.all ? 1 : 0); }).forEach(function (x) { q.appendChild(progCard(x.all ? "Whole routine" : str(x.d.n, 60) + (x.d.src && x.d.src[0] === D.uid ? " (yours)" : ""), x.st, x.d)); }); app.appendChild(q);
    var R = Object.keys(sh).filter(function (id) { return sh[id].k === "routine"; }), z = panel("Shared routines"); if (!R.length) z.appendChild(el("p", "empty", first(o) + " hasn't shared a routine with you.")); R.forEach(function (id) { z.appendChild(sharedCard(o, id)); }); app.appendChild(z);
  }
  function sharedCard(o, id) {
    var x = N().share[o][id], w = el("details", "soshared"), s = el("summary"), t = el("span", "sotx"), its = srcItems(x); t.appendChild(el("b", null, str(x.d.n, 60))); t.appendChild(el("small", null, nm(o) + " · " + plural(its.length, "task"))); s.appendChild(t); w.appendChild(s);
    w.open = V.open === o + id; w.ontoggle = function () { if (w.open) V.open = o + id; else if (V.open === o + id) V.open = null; };
    if (x.d.desc) w.appendChild(el("p", "meta", str(x.d.desc, 300))); var u = el("ol", "sosteps"); its.forEach(function (i) { var l = el("li"); l.appendChild(el("b", null, i.t)); l.appendChild(el("small", null, when(i))); u.appendChild(l); }); w.appendChild(u);
    var f = S().follows.filter(function (y) { return y.owner === o && y.rid === id; })[0];
    if (f) w.appendChild(el("p", "meta", "You're following this.")); else { w.appendChild(btn("cta", "Follow this routine", function () { follow(o, id); })); w.appendChild(el("p", "meta", "You get your own copy in your daily routine. Tasks you already have are used instead of being added twice.")); } return w;
  }

  // ---------- who can see it ----------
  function visRow(label, hint, v, save) {
    var w = el("div", "sovis"), r = el("div", "setrow"), l = el("div", "sl"); l.appendChild(el("b", null, label)); if (hint) l.appendChild(el("span", null, hint)); r.appendChild(l);
    var s = el("select", "tutsel"); s.setAttribute("aria-label", "Who can see: " + label); [["private", "Private"], ["friends", "Friends"], ["selected", "Selected friends"]].forEach(function (o) { var p = el("option", null, o[1]); p.value = o[0]; s.appendChild(p); }); s.value = v.vis || "private"; s.onchange = function () { v.vis = s.value; v.who = arr(v.who); s.blur(); save(); }; r.appendChild(s); w.appendChild(r);
    if (v.vis === "selected") { var c = el("div", "fplanchips"), fr = friends(); fr.forEach(function (o) { var on = arr(v.who).indexOf(o) >= 0, b = btn("fpchip" + (on ? " on" : ""), nm(o), function () { v.who = on ? v.who.filter(function (x) { return x !== o; }) : arr(v.who).concat([o]); save(); }); b.setAttribute("aria-pressed", on); c.appendChild(b); }); w.appendChild(c);
      if (!fr.length) w.appendChild(el("p", "meta", "Add a friend first.")); else if (!audience(v)) w.appendChild(el("p", "meta", "Nobody can see this until you pick someone.")); }
    return w;
  }
  function savePrefs(p) { run(N().savePrefs(p)); }
  function toggle(label, hint, on, fn) { var r = el("div", "setrow"), l = el("div", "sl"); l.appendChild(el("b", null, label)); if (hint) l.appendChild(el("span", null, hint)); r.appendChild(l); var s = btn("switch" + (on ? " on" : ""), null, function () { fn(!on); }); s.setAttribute("role", "switch"); s.setAttribute("aria-checked", on ? "true" : "false"); s.setAttribute("aria-label", label); r.appendChild(s); return r; }
  function privacyTab(app) {
    if (!N().prefs) { app.appendChild(el("p", "empty", "Loading your settings…")); return; } var p = P(), save = function () { savePrefs(p); };
    var a = panel("Who can see what"); a.appendChild(el("p", "meta", "Changes apply straight away. Anything private is never uploaded for others to read."));
    a.appendChild(visRow("My schedule", "This week and the next two", p.sched, save)); if (audience(p.sched)) a.appendChild(toggle("Hide what it is", "Friends see when you're busy, not the task names", !!p.sched.hide, function (v) { p.sched.hide = v; save(); }));
    a.appendChild(visRow("My progress", "Percentages, streaks and which days you kept", p.prog, save));
    if (audience(p.prog)) { var r = el("div", "setrow"), l = el("div", "sl"); l.appendChild(el("b", null, "Today's tasks")); l.appendChild(el("span", null, "Only for routines you've shared, and for the owner of a routine you follow")); r.appendChild(l); var s = el("select", "tutsel"); s.setAttribute("aria-label", "Today's tasks"); [["none", "Don't show"], ["done", "Finished only"], ["all", "All tasks"]].forEach(function (o) { var q = el("option", null, o[1]); q.value = o[0]; s.appendChild(q); }); s.value = p.prog.tasks; s.onchange = function () { p.prog.tasks = s.value; s.blur(); save(); }; r.appendChild(s); a.appendChild(r); }
    a.appendChild(toggle("Show when I'm active", "Friends see a green dot while you have حرص open", !!p.active, function (v) { p.active = v; savePrefs(p); if (v) N().pres(); }));
    a.appendChild(toggle("Accept friend requests", "Off: nobody can send you a new request", N().me.open !== false, function (v) { var m = N().me; run(N().saveProfile({ uname: m.uname, name: m.name, bio: m.bio, photo: m.photo, open: v })); }));
    a.appendChild(btn("linkbtn", "Choose which routines to share", function () { V.tab = "routines"; rerender(); window.scrollTo(0, 0); })); app.appendChild(a);
    var n = panel("Notifications"); n.appendChild(el("p", "meta", "They show on the Accountability page. You also get a pop-up while حرص is open in the background.")); KINDS.forEach(function (k) { n.appendChild(toggle(k[1], "", p.notif[k[0]] !== false, function (v) { p.notif[k[0]] = v; save(); })); });
    if (typeof Notification !== "undefined" && Notification.permission === "default") n.appendChild(btn("ghost", "Allow pop-ups", function () { Notification.requestPermission().then(rerender); })); app.appendChild(n);
    var z = panel("Leave"); z.appendChild(el("p", "meta", "Deletes your profile, your connections and everything you've shared. Your own routine, schedule and data stay.")); z.appendChild(btn("ghost danger", "Delete my profile", function () { if (!confirm("Delete your profile and remove all your friends? This can't be undone.")) return; run(N().wipe(), "Your profile is deleted."); })); app.appendChild(z);
  }

  // ---------- routines ----------
  function routinesTab(app) {
    if (!N().prefs) { app.appendChild(el("p", "empty", "Loading…")); return; }
    var D = N(), p = P(), G = groups();
    if (S().follows.length) { var q = panel("Routines I'm following"); S().follows.forEach(function (f) { q.appendChild(followRow(f)); }); app.appendChild(q); }
    var sh = []; friends().forEach(function (o) { Object.keys(D.share[o] || {}).forEach(function (id) { if (D.share[o][id].k === "routine" && !S().follows.some(function (f) { return f.owner === o && f.rid === id; })) sh.push([o, id]); }); });
    if (sh.length) { var z = panel("Shared with me"); sh.forEach(function (x) { z.appendChild(sharedCard(x[0], x[1])); }); app.appendChild(z); }
    var m = panel("My routines"); m.appendChild(el("p", "meta", "These come from your daily routine on the Overview, and tasks you add later are shared with them. Friends who follow one get their own copy, so nobody can change yours or tick your tasks."));
    G.filter(function (g) { return !g.follow; }).forEach(function (g) {
      var v = p.rt[g.id] = p.rt[g.id] || { vis: "private", who: [] }, w = visRow(g.name, plural(g.items.length, "task") + ": " + g.items.slice(0, 4).map(function (x) { return x.text; }).join(", ") + (g.items.length > 4 ? "…" : ""), v, function () { savePrefs(p); });
      var fl = Object.keys(D.followers["r_" + g.id] || {}).filter(function (o) { return friends().indexOf(o) >= 0; }); if (fl.length) w.appendChild(el("p", "meta", "Followed by " + fl.map(nm).join(", ")));
      var a = el("div", "row soacts"); a.appendChild(btn("ghost sm", g.custom ? "Edit" : "Description", function () { g.custom ? customBox(g.custom) : descBox(g, v, p); })); if (g.custom) a.appendChild(btn("ghost sm danger", "Delete", function () { if (!confirm("Delete “" + g.name + "”? Friends keep their copies. " + (arr(g.custom.made).length ? "Tasks you made for it go back into your morning, afternoon or evening routine, so anyone you share that with will see them." : "Its tasks stay in your daily routine."))) return; S().custom = S().custom.filter(function (c) { return c !== g.custom; }); delete p.rt[g.id]; C.save(); savePrefs(p); })); w.appendChild(a); m.appendChild(w); });
    m.appendChild(btn("cta", "New routine", function () { customBox(null); })); m.appendChild(el("p", "meta", "For example Gym, Study, Reading or Prayer.")); app.appendChild(m);
  }
  function descBox(g, v, p) { var o = overlay(g.name), t = el("textarea"); t.maxLength = 300; t.value = v.desc || ""; t.placeholder = "What is this routine for, and any tips for following it"; t.setAttribute("aria-label", "Description"); o.box.appendChild(t); o.box.appendChild(btn("cta", "Save", function () { v.desc = t.value.trim(); o.close(); savePrefs(p); })); t.focus(); }
  function customBox(c) {
    var o = overlay(c ? "Edit routine" : "New routine"), b = o.box, ids = c ? c.ids.slice() : [], news = [], n = el("input"), d = el("input"); n.type = d.type = "text"; n.maxLength = 60; d.maxLength = 300; n.placeholder = "Name, e.g. Gym routine"; d.placeholder = "Description (optional)"; n.value = c ? c.name : ""; d.value = (c && c.desc) || ""; n.setAttribute("aria-label", "Name"); d.setAttribute("aria-label", "Description"); b.appendChild(n); b.appendChild(d);
    b.appendChild(el("b", "solab", "Add new tasks")); var list = el("div"); b.appendChild(list);
    var r = el("div", "row"), t = el("input"), w = el("select", "tutsel"), at = el("input"); t.type = "text"; t.maxLength = 120; t.placeholder = "Task, e.g. Warm up"; t.setAttribute("aria-label", "Task"); Object.keys(WHEN).forEach(function (k) { var x = el("option", null, WHEN[k].split(" ")[0]); x.value = k; w.appendChild(x); }); w.setAttribute("aria-label", "Time of day"); at.type = "time"; at.className = "dateinp"; at.setAttribute("aria-label", "Time (optional)");
    var days = [], dw = el("div", "fplanchips"); [1, 2, 3, 4, 5, 6, 0].forEach(function (k) { var x = btn("fpchip", ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][k], function () { var i = days.indexOf(k); if (i >= 0) days.splice(i, 1); else days.push(k); x.classList.toggle("on", i < 0); }); dw.appendChild(x); });
    var paint = function () { list.innerHTML = ""; news.forEach(function (x) { var l = el("div", "sochg add"); l.appendChild(el("i", null, "New")); var s = el("span"); s.appendChild(el("b", null, x.text)); s.appendChild(el("small", null, when(srcItems({ d: { items: [slim(x)] } })[0]))); l.appendChild(s); var q = btn("iconbtn", null, function () { news.splice(news.indexOf(x), 1); paint(); }); q.setAttribute("aria-label", "Remove"); q.appendChild(C.icon("x")); l.appendChild(q); list.appendChild(l); }); };
    var add = function () { var v = t.value.trim(); if (!v) return; var x = { id: uid(), text: v, when: w.value, days: days.length < 7 ? days.slice() : [] }; if (at.value) x.at = at.value; news.push(x); t.value = ""; paint(); }; t.onkeydown = function (e) { if (e.key === "Enter") add(); };
    r.appendChild(t); r.appendChild(w); r.appendChild(at); r.appendChild(btn("ghost", "Add", function () { add(); t.focus(); })); b.appendChild(r); b.appendChild(dw); b.appendChild(el("p", "meta", "No days picked means every day."));
    var mine = items().filter(function (x) { return !madeIds()[x.id]; }); if (mine.length) { b.appendChild(el("b", "solab", "Or pick from your daily routine")); mine.forEach(function (x) { var l = el("label", "mchk"), k = el("input"); k.type = "checkbox"; k.checked = ids.indexOf(x.id) >= 0; k.onchange = function () { if (k.checked) ids.push(x.id); else ids.splice(ids.indexOf(x.id), 1); }; l.appendChild(k); l.appendChild(document.createTextNode(" " + x.text)); b.appendChild(l); }); }
    b.appendChild(btn("cta sosave", c ? "Save" : "Create routine", function () { add(); if (!n.value.trim()) { n.focus(); return; } if (!ids.length && !news.length) { t.focus(); C.alert("Add at least one task."); return; }
      var mk = news.map(function (x) { return x.id; }); news.forEach(function (x) { items().push(x); ids.push(x.id); }); if (c) { c.made = arr(c.made).concat(mk); c.name = n.value.trim(); c.desc = d.value.trim(); c.ids = ids; } else S().custom.push({ id: "c" + uid(), name: n.value.trim(), desc: d.value.trim(), ids: ids, made: mk, day: today() }); C.save(); o.close(); N().publish(); C.alert(c ? "Saved." : "Created. It's in your daily routine, and private until you share it."); rerender(); })); n.focus();
  }

  // ---------- a friend's schedule, on the Schedule page ----------
  function schedOf(o) { var x = (N().share[o] || {}).sched; return x && x.d && x.d.days; }
  function nowOf(o) { var d = (schedOf(o) || {})[today()], n = new Date(), m = n.getHours() * 60 + n.getMinutes(), c = arr(d).filter(function (i) { return i && !i.a && m >= num(i.s) && m < num(i.s) + num(i.d); })[0]; return c ? "now: " + str(c.t, 30) : ""; }
  function openSched(o) { V.sched = o; V.day = today(); C.go("schedule"); }
  // chips above the schedule: mine, or a friend's. Returns true when a friend's schedule is shown instead of mine.
  function schedule(app) {
    if (N().status !== "ready") { V.sched = null; return false; } var fr = friends().filter(schedOf); V.chips = fr.map(nm).join(); if (V.sched && fr.indexOf(V.sched) < 0) V.sched = null; if (!fr.length) return false;
    var c = el("div", "fplanchips sowho"), chip = function (o, l, on, fn) { var b = btn("fpchip sochip" + (on ? " on" : ""), null, fn); b.appendChild(avatar(o, "xs")); b.appendChild(document.createTextNode(l)); b.setAttribute("aria-pressed", on); c.appendChild(b); };
    chip(N().uid, "My schedule", !V.sched, function () { V.sched = null; rerender(); }); fr.forEach(function (o) { chip(o, nm(o), V.sched === o, function () { V.sched = o; V.day = V.day || today(); rerender(); }); }); app.appendChild(c);
    if (!V.sched) return false; var o = V.sched, D = schedOf(o), k = V.day || today(), week = V.view === "week", root = el("div", "sch sofsch"), ks = Object.keys(D).filter(function (x) { return /^\d{4}-\d\d-\d\d$/.test(x); }).sort();
    var h = el("div", "sofhd"); h.appendChild(avatar(o)); var t = el("span", "sotx"); t.appendChild(el("b", null, nm(o) + "’s schedule")); t.appendChild(el("small", null, "You can look, not change · updated " + ago(N().share[o].sched.t).toLowerCase() + (ago(N().share[o].sched.t) === "Now" ? "" : " ago"))); h.appendChild(t); root.appendChild(h);
    var top = el("div", "sch-top"), d = pk(k), ti = el("div", "sch-title"); ti.appendChild(el("b", null, d.toLocaleDateString(undefined, week ? { month: "long" } : { weekday: "long", day: "numeric", month: "short" }))); top.appendChild(ti); var tl = el("div", "sch-tools"), nv = function (l, n) { var b = btn("sch-ib", null, function () { V.day = addDays(k, n); rerender(); }); b.title = l; b.setAttribute("aria-label", l); b.appendChild(DetoxSchedule.icon(n < 0 ? "left" : "right")); var to = week ? monday(addDays(k, n)) : addDays(k, n); if (ks.indexOf(to) < 0) { b.disabled = true; b.style.opacity = .35; } tl.appendChild(b); };
    nv("Earlier", week ? -7 : -1); tl.appendChild(btn("sch-pill", "Today", function () { V.day = today(); rerender(); })); nv("Later", week ? 7 : 1); top.appendChild(tl); root.appendChild(top);
    var sg = el("div", "sch-views"); [["day", "Day"], ["week", "Week"]].forEach(function (x) { sg.appendChild(btn((week ? "week" : "day") === x[0] ? "on" : null, x[1], function () { V.view = x[0]; rerender(); })); }); root.appendChild(sg);
    var col = function (dk) { var L = el("div", "sch-clist"), its = arr(D[dk]).filter(function (i) { return i && typeof i === "object"; }), n = new Date(), m = n.getHours() * 60 + n.getMinutes(); if (!its.length) L.appendChild(el("p", "sch-cempty", D[dk] ? "Nothing planned" : "Not shared yet"));
      its.forEach(function (i) { var live = dk === today() && !i.a && m >= num(i.s) && m < num(i.s) + num(i.d), r = el("div", "sch-citem" + (live ? " solive" : "")); r.style.setProperty("--c", hex(i.c)); var ic = el("span", "ci"); ic.style.background = hex(i.c); ic.appendChild(DetoxSchedule.icon(/^[a-z]+$/.test(i.i || "") ? i.i : "list")); r.appendChild(ic); var b = el("span", "ctx"); b.appendChild(el("span", "ctime", i.a ? "All day" : fmtT(num(i.s)) + (num(i.d) ? " – " + fmtT(num(i.s) + num(i.d)) + (week ? "" : " · " + dur(num(i.d))) : ""))); b.appendChild(el("span", "cname", str(i.t, 120) + (live ? " · now" : ""))); r.appendChild(b); L.appendChild(r); }); return L; };
    if (!week) { var dp = el("div", "sch-col soday"); dp.appendChild(col(k)); root.appendChild(dp); }
    else { var g = el("div", "sch-cols week"), mo = monday(k); for (var i = 0; i < 7; i++) { var dk = addDays(mo, i), cc = el("div", "sch-col" + (dk === today() ? " today" : "")), ch = el("div", "sch-colh"), cb = btn("sch-colday", null, (function (x) { return function () { V.day = x; V.view = "day"; rerender(); }; })(dk)); cb.appendChild(el("span", "wd", pk(dk).toLocaleDateString(undefined, { weekday: "short" }))); cb.appendChild(el("span", "dn", String(pk(dk).getDate()))); ch.appendChild(cb); cc.appendChild(ch); cc.appendChild(col(dk)); g.appendChild(cc); } root.appendChild(g); }
    app.appendChild(root); return true;
  }

  // a slim row on the Overview (always on a phone, where it isn't in the bottom bar; on a computer only when there's news)
  function homeRow(app) {
    V.tab = "home"; V.friend = null;   // coming back to the page later starts at its overview
    var st = N().status; if (st !== "ready" && st !== "none" && st !== "rules") return; var n = unread(), q = pending(false).length, r = btn("sostrip" + (n || q ? " news" : ""), null, function () { V.tab = "home"; V.friend = null; C.go("social"); }); r.appendChild(C.icon("people"));
    r.appendChild(el("b", null, "Accountability")); r.appendChild(el("span", null, q ? plural(q, "friend request") : n ? plural(n, "new update") : st !== "ready" ? "Find a friend" : plural(friends().length, "friend"))); r.appendChild(el("span", "rtarrow", "›")); app.appendChild(r);
  }

  window.HirsSocial = {
    init: function (ctx) { C = ctx; if (invite && N().status === "ready") autoFind(); },
    render: render, schedule: schedule, homeRow: homeRow, badge: badge, tag: tag, build: build, onData: onData,
    beforePush: function () { if (C && C.state.social && N().status === "ready") S().hist = histNow(); }
  };
})();
