// حرص · home-screen widget for Scriptable (free app: https://scriptable.app)
// Shows today's routine from your حرص schedule: what's on now, what's next, and the rest of the day.
// Made for you by حرص → Settings → Home-screen widget. It holds your private widget link, so don't share it.
// Works as a small, medium or large home-screen widget, and on the lock screen.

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
function header(w, live) {
  const h = w.addStack(); h.centerAlignContent();
  const n = h.addText("حرص"); n.font = Font.boldSystemFont(13); n.textColor = ACC;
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
