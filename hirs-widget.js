// حرص · home-screen widget for Scriptable (free app: https://scriptable.app)
// Shows today's routine from your حرص schedule: what's on now, what's next, and the rest of the day.
// Made for you by حرص → Settings → Home-screen widget. It holds your private widget link, so don't share it.
// Works as a small, medium or large home-screen widget, and on the lock screen.
// One script, several widgets: long-press the widget → Edit Widget → Parameter, and type one of these:
//   (empty)  today's schedule: now, next and the rest of the day
//   goals    this week's goals and how many are done
//   routine  today's routine checklist
//   quran    your Sūrat al-Baqarah portion and this week's reading
//   why      your "why" and a daily reminder

const KEY = "__KEY__";
const FEED = "https://firestore.googleapis.com/v1/projects/__PROJECT__/databases/(default)/documents/detoxWidget/" + KEY + "?key=__APIKEY__";
const SITE = "__SITE__";

// ---------- data ----------
const fm = FileManager.local();
const CACHE = fm.joinPath(fm.documentsDirectory(), "hirs-widget-" + KEY.slice(0, 8) + ".json");

async function load() {
  let problem = "";
  try {
    const r = new Request(FEED);
    r.timeoutInterval = 12;
    const j = await r.loadJSON();
    if (j && j.fields && j.fields.s) {
      const feed = JSON.parse(j.fields.s.stringValue);
      try { fm.writeString(CACHE, JSON.stringify(feed)); } catch (e) {}
      return { feed, live: true };
    }
    const code = j && j.error && j.error.code;
    if (code === 404) problem = "Widget is switched off in حرص. Turn it on in Settings.";
    else if (code === 403) problem = "Finish the one-time Firebase step in حرص → Settings → Home-screen widget.";
  } catch (e) { /* offline: fall back to the saved copy */ }
  if (fm.fileExists(CACHE)) {
    try { return { feed: JSON.parse(fm.readString(CACHE)), live: false, problem }; } catch (e) {}
  }
  return { feed: null, live: false, problem: problem || "Can't reach حرص. Check your connection." };
}

// ---------- helpers ----------
const pad = n => String(n).padStart(2, "0");
const dkey = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
function fmtT(m) { m = ((m % 1440) + 1440) % 1440; let h = Math.floor(m / 60), ap = h < 12 ? "AM" : "PM"; h = h % 12 || 12; return h + ":" + pad(m % 60) + " " + ap; }
function fmtLeft(m) { if (m < 60) return m + "m"; const h = Math.floor(m / 60), r = m % 60; return h + "h" + (r ? " " + r + "m" : ""); }
const endOf = it => it.s + Math.max(it.d || 0, 1);

const BG = Color.dynamic(new Color("#f4ece0"), new Color("#1f1a17"));
const FG = Color.dynamic(new Color("#1f1a17"), new Color("#f4ece0"));
const DIM = Color.dynamic(new Color("#1f1a17", 0.55), new Color("#f4ece0", 0.55));
const NOWBG = Color.dynamic(new Color("#1f1a17", 0.07), new Color("#f4ece0", 0.1));
const ACC = new Color("#e0603f");
function col(hex) { try { return new Color(hex || "#9aa0a6"); } catch (e) { return new Color("#9aa0a6"); } }

const SYM = { alarm: "alarm.fill", moon: "moon.fill", sun: "sun.max.fill", pray: "moon.stars.fill", quran: "book.fill", drop: "drop.fill",
  tooth: "cross.case.fill", grad: "graduationcap.fill", pen: "pencil", list: "checklist", work: "briefcase.fill", laptop: "laptopcomputer",
  phone: "phone.fill", users: "person.2.fill", dumbbell: "dumbbell.fill", pulse: "figure.run", food: "fork.knife", coffee: "cup.and.saucer.fill",
  cart: "cart.fill", train: "tram.fill", plane: "airplane", heart: "heart.fill", bed: "bed.double.fill", leaf: "leaf.fill", music: "music.note",
  star: "star.fill", calendar: "calendar", arabic: "character.book.closed.fill", lighthouse: "light.beacon.max.fill",
  mosque: "building.columns.fill", kaaba: "cube.fill", dua: "hands.sparkles.fill", beads: "circle.dotted", lantern: "lamp.desk.fill",
  scale: "scalemass.fill", flask: "flask.fill", stethoscope: "stethoscope", bulb: "lightbulb.fill", mic: "mic.fill",
  money: "sterlingsign.circle.fill", gift: "gift.fill", home: "house.fill", car: "car.fill", bike: "bicycle", mountain: "mountain.2.fill",
  globe: "globe", camera: "camera.fill", code: "chevron.left.forwardslash.chevron.right", target: "target" };
function icon(stack, name, color, size) {
  let s = SFSymbol.named(SYM[name] || "circle.fill");
  if (!s || !s.image) s = SFSymbol.named("circle.fill");
  s.applyFont(Font.systemFont(size));
  const im = stack.addImage(s.image);
  im.imageSize = new Size(size + 2, size + 2);
  im.tintColor = color;
  return im;
}

// ---------- today's plan ----------
function plan(feed) {
  const now = new Date(), k = dkey(now), nowM = now.getHours() * 60 + now.getMinutes();
  const day = feed && feed.days ? feed.days[k] : null;
  if (!day) return { stale: true, nowM };
  const allDay = day.filter(it => it.a);
  const timed = day.filter(it => !it.a).sort((a, b) => a.s - b.s || (a.d || 0) - (b.d || 0));
  const cur = timed.filter(it => nowM >= it.s && nowM < endOf(it));
  const upcoming = timed.filter(it => it.s > nowM);
  const first = timed.findIndex(it => endOf(it) > nowM);
  // tomorrow's first item, for when today is finished
  const t = new Date(now); t.setDate(t.getDate() + 1);
  const tom = feed.days[dkey(t)] ? feed.days[dkey(t)].filter(it => !it.a).sort((a, b) => a.s - b.s)[0] : null;
  // next time the widget's contents change
  const marks = [];
  timed.forEach(it => { if (it.s > nowM) marks.push(it.s); if (endOf(it) > nowM) marks.push(endOf(it)); });
  const nextM = marks.length ? Math.min(...marks) : 24 * 60;
  return { nowM, allDay, timed, cur, upcoming, first: first < 0 ? timed.length : first, tom, nextM };
}

// ---------- layouts ----------
function header(w, live, title) {
  const h = w.addStack(); h.centerAlignContent();
  const n = h.addText(title || "حرص"); n.font = Font.boldSystemFont(13); n.textColor = ACC;
  h.addSpacer();
  const d = h.addText(new Date().toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) + (live ? "" : " · saved"));
  d.font = Font.mediumSystemFont(11); d.textColor = DIM;
}

function message(w, text) {
  w.addSpacer();
  const t = w.addText(text); t.font = Font.mediumSystemFont(13); t.textColor = FG; t.minimumScaleFactor = 0.7;
  w.addSpacer();
}

function row(w, it, p, big) {
  const now = p.nowM, isNow = now >= it.s && now < endOf(it), past = endOf(it) <= now;
  const r = w.addStack(); r.centerAlignContent(); r.spacing = 7;
  r.setPadding(big ? 4 : 3, 5, big ? 4 : 3, 6); r.cornerRadius = 8;
  if (isNow) r.backgroundColor = NOWBG;
  const bar = r.addStack(); bar.size = new Size(3.5, big ? 28 : 24); bar.cornerRadius = 2; bar.backgroundColor = col(it.c);
  icon(r, it.i, past || it.x ? DIM : col(it.c), big ? 14 : 12);
  const tx = r.addStack(); tx.layoutVertically(); tx.spacing = 1;
  const ti = tx.addText((it.x ? "✓ " : "") + it.t);
  ti.font = isNow ? Font.boldSystemFont(big ? 14 : 13) : Font.mediumSystemFont(big ? 14 : 13);
  ti.textColor = past || it.x ? DIM : FG; ti.lineLimit = 1;
  const tm = tx.addText(fmtT(it.s) + (it.d ? " – " + fmtT(it.s + it.d) : ""));
  tm.font = Font.systemFont(big ? 11 : 10); tm.textColor = DIM; tm.lineLimit = 1;
  r.addSpacer();
  const side = isNow ? (it.d ? fmtLeft(endOf(it) - now) + " left" : "now") : (!past && it.s - now <= 180 ? "in " + fmtLeft(it.s - now) : "");
  if (side) { const s = r.addText(side); s.font = Font.semiboldSystemFont(10); s.textColor = isNow ? ACC : DIM; }
}

function listLayout(w, p, slots, big) {
  if (p.allDay.length) {
    const a = w.addText("All day · " + p.allDay.map(x => x.t).join(", "));
    a.font = Font.mediumSystemFont(11); a.textColor = DIM; a.lineLimit = 1;
    w.addSpacer(3); slots--;
  }
  if (!p.timed.length) { message(w, "Nothing planned today."); return; }
  if (p.first >= p.timed.length) {
    message(w, "All done for today ✓" + (p.tom ? "\nTomorrow: " + p.tom.t + " at " + fmtT(p.tom.s) : ""));
    return;
  }
  // start at what's on now; if there's room left over, show a few finished ones above it
  let start = p.first;
  const end = Math.min(p.timed.length, start + slots);
  start = Math.max(0, end - slots);
  for (let i = start; i < end; i++) { row(w, p.timed[i], p, big); if (i < end - 1) w.addSpacer(big ? 3 : 2); }
  const more = p.timed.length - end;
  w.addSpacer();
  if (more > 0) { const m = w.addText("+" + more + " more later"); m.font = Font.systemFont(10); m.textColor = DIM; }
}

function smallLayout(w, p) {
  if (!p.timed.length || p.first >= p.timed.length) {
    message(w, !p.timed.length ? "Nothing planned today." : "All done ✓" + (p.tom ? "\nTomorrow " + fmtT(p.tom.s) + ": " + p.tom.t : ""));
    return;
  }
  const main = p.cur[0] || p.upcoming[0], isNow = !!p.cur[0];
  w.addSpacer(6);
  const lb = w.addText(isNow ? "NOW" : "NEXT · in " + fmtLeft(main.s - p.nowM)); lb.font = Font.boldSystemFont(10); lb.textColor = ACC;
  w.addSpacer(3);
  const tr = w.addStack(); tr.centerAlignContent(); tr.spacing = 5;
  icon(tr, main.i, col(main.c), 14);
  const t = tr.addText(main.t); t.font = Font.boldSystemFont(15); t.textColor = FG; t.lineLimit = 2; t.minimumScaleFactor = 0.8;
  const tm = w.addText(fmtT(main.s) + (main.d ? " – " + fmtT(main.s + main.d) : ""));
  tm.font = Font.systemFont(11); tm.textColor = DIM;
  if (isNow && main.d) { const l = w.addText(fmtLeft(endOf(main) - p.nowM) + " left"); l.font = Font.semiboldSystemFont(11); l.textColor = ACC; }
  w.addSpacer();
  const nx = isNow ? p.upcoming[0] : p.upcoming[1];
  if (nx) {
    const n = w.addText("Then " + fmtT(nx.s) + " · " + nx.t); n.font = Font.mediumSystemFont(10); n.textColor = DIM; n.lineLimit = 2;
  }
}

function lockLayout(w, p, family) {
  const main = p.stale ? null : (p.cur[0] || p.upcoming[0]);
  if (family === "accessoryInline") {
    w.addText(main ? (p.cur[0] ? "Now: " : fmtT(main.s) + " ") + main.t : "حرص · nothing left today");
    return;
  }
  if (family === "accessoryCircular") {
    const t = w.addText(main ? fmtT(main.s).replace(" ", "\n") : "✓"); t.font = Font.boldSystemFont(12); t.centerAlignText();
    return;
  }
  // accessoryRectangular
  if (!main) { const t = w.addText("حرص\nNothing left today"); t.font = Font.mediumSystemFont(13); return; }
  const a = w.addText(p.cur[0] ? "NOW" : "NEXT · " + fmtT(main.s)); a.font = Font.boldSystemFont(11);
  const b = w.addText(main.t); b.font = Font.semiboldSystemFont(14); b.lineLimit = 1;
  const nx = p.cur[0] ? p.upcoming[0] : p.upcoming[1];
  if (nx) { const c = w.addText(fmtT(nx.s) + " " + nx.t); c.font = Font.systemFont(11); c.lineLimit = 1; }
}

// ---------- more widgets ----------
const MODE = ((typeof args !== "undefined" && args.widgetParameter) || "").trim().toLowerCase();
function bar(w, frac, width, color) {
  const b = w.addStack(); b.size = new Size(width, 6); b.cornerRadius = 3; b.backgroundColor = NOWBG;
  const f = Math.max(0, Math.min(1, frac || 0));
  if (f > 0) { const i = b.addStack(); i.size = new Size(Math.max(6, width * f), 6); i.cornerRadius = 3; i.backgroundColor = color || ACC; }
  b.addSpacer();
}
const barW = f => f === "small" ? 126 : 300;
function txt(w, t, font, color, lines) { const x = w.addText(t); x.font = font; x.textColor = color || FG; if (lines) x.lineLimit = lines; x.minimumScaleFactor = 0.75; return x; }
function topRow(w, left, right) {
  const h = w.addStack(); h.centerAlignContent();
  txt(h, left, Font.boldSystemFont(12), ACC); h.addSpacer();
  if (right) txt(h, right, Font.semiboldSystemFont(12), DIM);
}

function goalsLayout(w, x, fam) {
  w.url = SITE + "#weekgoals";
  const gs = x.goals || [], left = gs.filter(g => !g.x), done = gs.length - left.length;
  topRow(w, "Goals · this week", gs.length ? done + "/" + gs.length : "");
  w.addSpacer(6);
  if (!gs.length) { message(w, "No goals set for this week yet. Tap to set some."); return; }
  bar(w, done / gs.length, barW(fam)); w.addSpacer(8);
  if (!left.length) { message(w, "Every goal done this week ✓\nMā shāʾ Allāh."); return; }
  const slots = fam === "small" ? 3 : fam === "medium" ? 3 : 10;
  left.slice(0, slots).forEach((g, i) => {
    const r = w.addStack(); r.spacing = 6; r.centerAlignContent();
    txt(r, "○", Font.boldSystemFont(12), ACC);
    const tx = r.addStack(); tx.layoutVertically();
    txt(tx, g.t, Font.semiboldSystemFont(fam === "small" ? 12 : 14), FG, fam === "small" ? 2 : 1);
    if (fam !== "small") txt(tx, g.s, Font.systemFont(10), DIM, 1);
    if (i < slots - 1) w.addSpacer(fam === "large" ? 6 : 4);
  });
  w.addSpacer();
  if (left.length > slots) txt(w, "+" + (left.length - slots) + " more", Font.systemFont(10), DIM);
}

function routineLayout(w, x, fam) {
  w.url = SITE + "#home";
  if (x.day !== dkey(new Date())) { message(w, "Open حرص once today to see today's routine."); return; }
  const rt = x.rt || [], done = rt.filter(r => r.x).length;
  topRow(w, "Today's routine", rt.length ? done + "/" + rt.length : "");
  w.addSpacer(6);
  if (!rt.length) { message(w, "No routine set for today."); return; }
  bar(w, done / rt.length, barW(fam), new Color("#3f9a78")); w.addSpacer(8);
  if (done === rt.length) { message(w, "Routine done for today ✓\nAlḥamdulillāh."); return; }
  const hr = new Date().getHours(), part = hr < 12 ? "morning" : hr < 17 ? "afternoon" : "evening";
  const order = ["morning", "afternoon", "evening"], pi = order.indexOf(part);
  // what's still to do, starting with this part of the day
  const todo = rt.filter(r => !r.x).sort((a, b) => ((order.indexOf(a.w) - pi + 3) % 3) - ((order.indexOf(b.w) - pi + 3) % 3));
  const slots = fam === "small" ? 4 : fam === "medium" ? 4 : 12;
  todo.slice(0, slots).forEach((r, i) => {
    const s = w.addStack(); s.spacing = 6; s.centerAlignContent();
    txt(s, "○", Font.boldSystemFont(12), new Color("#3f9a78"));
    txt(s, r.t, Font.mediumSystemFont(fam === "small" ? 12 : 13), r.w === part ? FG : DIM, 1);
    if (fam !== "small") { s.addSpacer(); txt(s, r.w[0].toUpperCase() + r.w.slice(1), Font.systemFont(10), DIM); }
    if (i < slots - 1) w.addSpacer(3);
  });
  w.addSpacer();
  if (todo.length > slots) txt(w, "+" + (todo.length - slots) + " more", Font.systemFont(10), DIM);
}

function quranLayout(w, x, fam) {
  w.url = SITE + "#quran/q-baq";
  const b = x.baq, rd = x.read || { w: 0, t: 35 };
  if (b) {
    topRow(w, "Sūrat al-Baqarah", b.done + "/" + b.n);
    w.addSpacer(4);
    txt(w, (b.late ? "Catch up · " : b.today ? "Today · " : "Next · ") + "ayat " + b.from + "–" + b.to, Font.boldSystemFont(fam === "small" ? 15 : 18), FG, 2);
    txt(w, (b.p1 === b.p2 ? "Page " + b.p1 : "Pages " + b.p1 + "–" + b.p2), Font.systemFont(12), DIM);
    w.addSpacer(6); bar(w, b.done / b.n, barW(fam), new Color("#3f9a78"));
  } else {
    topRow(w, "Qur'an", "");
    w.addSpacer(4);
    txt(w, "Start a Sūrat al-Baqarah plan in حرص", Font.semiboldSystemFont(13), DIM, 2);
  }
  if (fam === "small" && b) return;
  w.addSpacer(fam === "large" ? 14 : 8);
  const r = w.addStack(); r.centerAlignContent();
  txt(r, "Reading this week", Font.semiboldSystemFont(12), FG); r.addSpacer();
  txt(r, rd.w + "/" + rd.t + " pages", Font.semiboldSystemFont(12), DIM);
  w.addSpacer(4); bar(w, rd.w / rd.t, barW(fam));
  if (fam === "large") {
    w.addSpacer(10); txt(w, "Bookmark: page " + rd.page + " of 604", Font.systemFont(12), DIM);
    const rm = (x.rem || [])[dayNum() % Math.max(1, (x.rem || []).length)];
    if (rm) { w.addSpacer(); txt(w, "“" + rm[0] + "”", Font.italicSystemFont(13), FG, 3); txt(w, rm[1], Font.systemFont(10), DIM); }
  }
  w.addSpacer();
}

function dayNum() { const n = new Date(); return Math.floor((n - new Date(n.getFullYear(), 0, 0)) / 864e5); }
function whyLayout(w, x, fam) {
  w.url = SITE + "#home";
  const g = new LinearGradient(); g.colors = [new Color("#e0603f"), new Color("#9c3a24")]; g.locations = [0, 1];
  g.startPoint = new Point(0, 0); g.endPoint = new Point(1, 1); w.backgroundGradient = g;
  const W = new Color("#ffffff"), W2 = new Color("#ffffff", 0.8);
  const rm = (x.rem || [])[dayNum() % Math.max(1, (x.rem || []).length)];
  if (x.why && (fam !== "small" || dayNum() % 2 === 0)) {
    txt(w, "YOUR WHY", Font.boldSystemFont(11), W2);
    w.addSpacer(4);
    txt(w, x.why, Font.boldSystemFont(fam === "small" ? 14 : 17), W, fam === "large" ? 6 : 4);
    if (rm && fam !== "small") { w.addSpacer(); txt(w, "“" + rm[0] + "” · " + rm[1], Font.italicSystemFont(11), W2, fam === "large" ? 4 : 2); }
  } else if (rm) {
    txt(w, "REMINDER", Font.boldSystemFont(11), W2);
    w.addSpacer(4);
    txt(w, "“" + rm[0] + "”", Font.boldSystemFont(fam === "small" ? 14 : 17), W, 5);
    w.addSpacer(4); txt(w, rm[1], Font.systemFont(11), W2);
    if (!x.why && fam !== "small") { w.addSpacer(); txt(w, "Write your why on the Overview in حرص", Font.systemFont(10), W2); }
  }
  w.addSpacer();
}

function lockMore(w, x, fam) {
  const one = (a, b) => {
    if (fam === "accessoryInline") { w.addText(a + (b ? ": " + b : "")); return; }
    const t = w.addText(a); t.font = Font.boldSystemFont(11);
    if (b) { const u = w.addText(b); u.font = Font.semiboldSystemFont(13); u.lineLimit = 2; }
  };
  if (MODE === "goals") { const gs = x.goals || [], l = gs.filter(g => !g.x); one("GOALS " + (gs.length - l.length) + "/" + gs.length, l[0] ? l[0].t : "All done ✓"); }
  else if (MODE === "routine") { const rt = x.rt || [], l = rt.filter(r => !r.x); one("ROUTINE " + (rt.length - l.length) + "/" + rt.length, l[0] ? l[0].t : "All done ✓"); }
  else if (MODE === "quran") { const b = x.baq; one("AL-BAQARAH", b ? "Ayat " + b.from + "–" + b.to : "Reading " + (x.read || {}).w + " pages"); }
  else { const rm = (x.rem || [])[dayNum() % Math.max(1, (x.rem || []).length)]; one(x.why ? "MY WHY" : "REMINDER", x.why || (rm ? rm[0] : "")); }
}

// ---------- build ----------
const family = config.widgetFamily || "large";
const data = await load();
const w = new ListWidget();
w.url = SITE;
const lock = family.indexOf("accessory") === 0;
if (!lock) { w.backgroundColor = BG; w.setPadding(12, 12, 10, 12); }

if (!data.feed) {
  if (!lock) header(w, false);
  message(w, data.problem);
  w.refreshAfterDate = new Date(Date.now() + 15 * 60000);
} else if (MODE && MODE !== "day" && MODE !== "schedule") {
  const x = data.feed.x || {};
  if (lock) lockMore(w, x, family);
  else {
    if (MODE !== "why") { header(w, data.live); w.addSpacer(family === "small" ? 2 : 6); }
    if (MODE === "goals") goalsLayout(w, x, family);
    else if (MODE === "routine") routineLayout(w, x, family);
    else if (MODE === "quran" || MODE === "qur'an") quranLayout(w, x, family);
    else whyLayout(w, x, family);
  }
  w.refreshAfterDate = new Date(Date.now() + 30 * 60000);
} else {
  const p = plan(data.feed);
  if (lock) lockLayout(w, p, family);
  else {
    header(w, data.live);
    w.addSpacer(family === "small" ? 2 : 6);
    if (p.stale) message(w, "Open حرص once to refresh your routine.");
    else if (family === "small") smallLayout(w, p);
    else if (family === "medium") listLayout(w, p, 4, false);
    else listLayout(w, p, family === "extraLarge" ? 10 : 8, true);
  }
  // refresh when the next task starts or ends (iOS decides the exact moment)
  const now = new Date(), mins = p.stale ? 60 : Math.max(1, Math.min(30, p.nextM - (now.getHours() * 60 + now.getMinutes())));
  w.refreshAfterDate = new Date(now.getTime() + mins * 60000);
}

if (config.runsInWidget) Script.setWidget(w);
else await w.presentLarge();
Script.complete();
