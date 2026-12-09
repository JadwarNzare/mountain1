// track.js — tracking on the Gym tab: daily check-in (weight, sleep,
// neck/levator pain), the daily routine with a streak, the jiu-jitsu log,
// weight trend, measurements every 2 weeks, progress photos and charts.
// What to track comes from docs/program.json (daily_routine, tracking,
// nutrition.adjust_rules). Logs live in the day records and data.gym.

let routineOpen = false;
let measureSel = null;      // which measurement the chart shows

// ---------------------------------------------------------------
// Numbers
// ---------------------------------------------------------------
function weighIns() {
  return Object.keys(data.days).sort()
    .filter(k => data.days[k].weight)
    .map(k => ({ key: k, kg: Number(data.days[k].weight) }));
}
// Average of the weigh-ins in the 7 days ending on `key` (null if none).
function avg7(key, list = weighIns()) {
  const from = addDays(key, -6);
  const w = list.filter(p => p.key >= from && p.key <= key).map(p => p.kg);
  return w.length ? w.reduce((a, b) => a + b, 0) / w.length : null;
}
function weightTrend() {
  const list = weighIns(), t = todayKey();
  const a0 = avg7(t, list), a1 = avg7(addDays(t, -7), list), a2 = avg7(addDays(t, -14), list);
  const change = a0 !== null && a1 !== null ? a0 - a1 : null;
  const prev = a1 !== null && a2 !== null ? a1 - a2 : null;
  const rules = (PROGRAM && PROGRAM.nutrition && PROGRAM.nutrition.adjust_rules) || [];
  let warn = null;
  if (change !== null && prev !== null) {
    if (change < 0.2 && prev < 0.2) warn = { text: "Gained under 0.2 kg/week for 2 weeks.", rule: rules[0] || "" };
    else if (change > 0.5 && prev > 0.5) warn = { text: "Gained over 0.5 kg/week for 2 weeks.", rule: rules[1] || "" };
  }
  return { list, avg: a0, change, prev, warn };
}
function signed(n, d = 1) { return n === null ? "–" : (n >= 0 ? "+" : "") + kgText(Math.round(n * 10 ** d) / 10 ** d); }

// Daily routine: done today, and the streak of days in a row.
function routineStreak() {
  let key = todayKey(), n = 0;
  if (!readDay(data, key).routineDone) key = addDays(key, -1);   // today isn't over yet
  while (data.days[key] && data.days[key].routineDone) { n++; key = addDays(key, -1); }
  return n;
}

// Measurements: names from the program, e.g. "Waist (at navel)".
function measureNames() { return (PROGRAM.tracking && PROGRAM.tracking.every_2_weeks_cm) || []; }
function measureKey(name) { return name.split(" (")[0].toLowerCase().replace(/ /g, "_") + "_cm"; }
function latestMeasure() { const m = data.gym.measurements; return m.length ? m[m.length - 1] : null; }
function measureDue() {
  const l = latestMeasure();
  return !l || daysBetween(l.date, todayKey()) >= 14;
}
function ratioOf(m) {
  if (!m) return null;
  const names = measureNames();
  const sh = names.find(n => /^shoulder/i.test(n)), wa = names.find(n => /^waist/i.test(n));
  const a = m.values[sh], b = m.values[wa];
  return a && b ? a / b : null;
}

// ---------------------------------------------------------------
// A simple line chart. Points: [{ key: "YYYY-MM-DD", y }].
// `dots` are drawn small and muted behind the line (e.g. daily weigh-ins).
// Tap or hover a point to see its value.
// ---------------------------------------------------------------
function trendChart(points, { unit = "", digits = 1, dots = [], label = "Trend", lo: fixLo, hi: fixHi } = {}) {
  const all = points.concat(dots);
  if (points.length < 2) return `<p class="note">The chart appears after 2 entries.</p>`;
  const W = 340, H = 150, L = 36, R = 12, T = 12, B = 22;
  const keys = all.map(p => p.key).sort();
  const k0 = keys[0], span = Math.max(1, daysBetween(k0, keys[keys.length - 1]));
  const ys = all.map(p => p.y);
  let lo = fixLo ?? Math.min(...ys), hi = fixHi ?? Math.max(...ys);
  if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
  const padY = fixLo !== undefined ? 0 : (hi - lo) * 0.15;
  lo -= padY; hi += padY;
  const x = k => L + (daysBetween(k0, k) / span) * (W - L - R);
  const y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const f = v => kgText(Math.round(v * 10 ** digits) / 10 ** digits);
  const line = points.map(p => `${x(p.key).toFixed(1)},${y(p.y).toFixed(1)}`).join(" ");
  const last = points[points.length - 1];
  const grid = [lo + (hi - lo) * 0.1, (lo + hi) / 2, hi - (hi - lo) * 0.1];
  return `<svg viewBox="0 0 ${W} ${H}" class="chart trend" role="img" aria-label="${esc(label)}">
    ${grid.map(g => `<line x1="${L}" x2="${W - R}" y1="${y(g)}" y2="${y(g)}" class="grid"/><text x="${L - 6}" y="${y(g) + 3}" class="axis" text-anchor="end">${f(g)}</text>`).join("")}
    <text x="${L}" y="${H - 4}" class="axis">${esc(shortDate(k0))}</text>
    <text x="${W - R}" y="${H - 4}" class="axis" text-anchor="end">${esc(shortDate(keys[keys.length - 1]))}</text>
    ${dots.map(p => `<circle cx="${x(p.key)}" cy="${y(p.y)}" r="2.5" class="dot-muted"/>`).join("")}
    <polyline points="${line}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${x(last.key)}" cy="${y(last.y)}" r="4.5" fill="var(--accent)" stroke="var(--card)" stroke-width="2"/>
    <text x="${Math.min(x(last.key), W - R)}" y="${Math.max(T + 8, y(last.y) - 9)}" class="axis val" text-anchor="end">${f(last.y)}${unit}</text>
    ${points.map(p => `<circle cx="${x(p.key)}" cy="${y(p.y)}" r="14" class="hit"><title>${esc(shortDate(p.key))}: ${f(p.y)}${unit}</title></circle>`).join("")}
  </svg>`;
}

// History screen of one exercise: best set per session (estimated 1-rep max).
function historyChart(hist) {
  const pts = hist.slice().reverse().map(h => ({ key: h.date, y: e1rm(bestSet(h.sets)) })).filter(p => p.y > 0);
  if (pts.length < 2) return "";
  return `<section class="card"><h2>Best set <span class="muted" style="text-transform:none;letter-spacing:0">estimated 1-rep max, kg</span></h2>${trendChart(pts, { digits: 1, label: "Best set over time" })}</section>`;
}

// ---------------------------------------------------------------
// Cards on the Gym home screen
// ---------------------------------------------------------------
function checkinCard() {
  const day = readDay(data, todayKey());
  let pain = "";
  for (let i = 0; i <= 10; i++) pain += `<button data-t="pain.${i}" class="${day.pain === i ? "on" : ""}" aria-label="Pain ${i}">${i}</button>`;
  return `
    <section class="card" id="checkin">
      <h2>Morning check-in</h2>
      <div class="row2">
        <label class="field">Weight <input type="text" inputmode="decimal" autocomplete="off" data-t-field="weight" value="${day.weight ?? ""}" placeholder="kg"></label>
        <label class="field">Sleep <input type="text" inputmode="decimal" autocomplete="off" data-t-field="sleep" value="${day.sleep ?? ""}" placeholder="hours"></label>
      </div>
      <div class="field">Neck / levator pain today <small>0 = none</small></div>
      <div class="scale s11">${pain}</div>
    </section>`;
}

function routineCard() {
  const r = PROGRAM.daily_routine;
  if (!r) return "";
  const day = readDay(data, todayKey());
  const ticked = r.items.filter(it => day.routine[it.name]).length;
  const streak = routineStreak();
  return `
    <section class="card" id="routine">
      <h2>Daily routine <span class="streak ${streak ? "on" : ""}">${icon("flame")}${streak ? `${streak}-day streak` : "start a streak"}</span></h2>
      <button class="check ${day.routineDone ? "on" : ""}" data-t="routine-open">
        <span class="box">${day.routineDone ? icon("check") : ""}</span>
        <span class="check-label">${esc(r.name)}<small>${day.routineDone ? "Done today" : `${ticked} of ${r.items.length} · tap to ${routineOpen ? "close" : "open"}`}</small></span>
      </button>
      ${routineOpen ? `<div class="routine-list">${r.items.map(it => {
        const on = Boolean(day.routine[it.name]);
        const m = mediaFor(it.name);
        return `<button class="check ${on ? "on" : ""}" data-t="ritem" data-name="${esc(it.name)}">
          <span class="box">${on ? icon("check") : ""}</span>
          <span class="check-label">${esc(it.name)} · ${esc(it.dose)}${it.how ? `<small>${esc(it.how)}</small>` : ""}</span>
          ${m && m.images ? `<img class="r-thumb" src="${esc(m.images[0])}" alt="" loading="lazy">` : ""}
        </button>`;
      }).join("")}
        <button class="btn primary" data-t="routine-all">${day.routineDone ? "Not done yet" : "All done"}</button></div>` : ""}
    </section>`;
}

function bjjCard() {
  const pd = programWeekDay(todayKey());
  if (!pd || !/jiu-jitsu/i.test(pd.type)) return "";
  const b = readDay(data, todayKey()).bjj;
  let sc = "";
  for (let i = 1; i <= 10; i++) sc += `<button data-t="bjjint.${i}" class="${b.intensity === i ? "on" : ""}" aria-label="Intensity ${i}">${i}</button>`;
  return `
    <section class="card" id="bjj">
      <h2>Jiu-jitsu log</h2>
      <label class="field">Duration (min) <input type="text" inputmode="numeric" autocomplete="off" data-t-field="bjj.min" value="${b.min ?? ""}" placeholder="90"></label>
      <div class="field">Intensity</div><div class="scale">${sc}</div>
      <label class="field">Notes <input type="text" data-t-field="bjj.notes" value="${esc(b.notes)}" placeholder="What you drilled, what worked"></label>
      <label class="field">Pain or injury <input type="text" data-t-field="bjj.injury" value="${esc(b.injury)}" placeholder="Leave empty if none"></label>
    </section>`;
}

function progressCard() {
  const t = weightTrend();
  const due = measureDue(), photo = photoDue();
  const btn = (view, label, sub, flag) =>
    `<button class="prog-btn" data-t="view" data-view="${view}"><span>${label}<small>${sub}</small></span>${flag ? `<span class="badge">Due</span>` : ""}${icon("chevron")}</button>`;
  const l = latestMeasure();
  return `
    <section class="card" id="progress">
      <h2>Progress</h2>
      ${t.warn ? `<div class="hint"><b>${esc(t.warn.text)}</b> ${esc(t.warn.rule)}</div>` : ""}
      ${btn("track-weight", "Bodyweight", t.avg !== null ? `7-day avg ${kgText(Math.round(t.avg * 10) / 10)} kg · ${signed(t.change)} kg/week` : "Log your weight each morning", false)}
      ${btn("track-measure", "Measurements", l ? `Last ${shortDate(l.date)}${ratioOf(l) ? ` · shoulder/waist ${ratioOf(l).toFixed(2)}` : ""}` : "Every 2 weeks", due)}
      ${btn("track-photos", "Progress photos", "Every 4 weeks · stays on this phone", photo)}
      ${btn("track-lifts", "Main lifts", "Best set per session", false)}
      ${btn("track-pain", "Neck / levator pain", "Your daily score over time", false)}
      ${btn("track-bjj", "Jiu-jitsu log", "Sessions, intensity, injuries", false)}
    </section>`;
}
GYM_CARDS.push(checkinCard, routineCard, bjjCard, progressCard);

// ---------------------------------------------------------------
// Progress screens
// ---------------------------------------------------------------
function trackHead(title, sub = "") {
  return `<div class="wo-head"><button class="icon-btn" data-g="home" aria-label="Back">‹</button>
    <div class="wo-title">${title}${sub ? `<small>${sub}</small>` : ""}</div></div>`;
}

GYM_VIEWS["track-weight"] = () => {
  const t = weightTrend();
  const recent = t.list.filter(p => p.key >= addDays(todayKey(), -90));
  const avgPts = recent.map(p => ({ key: p.key, y: avg7(p.key, t.list) }));
  const weeks = [];
  for (let i = 0; i < 6; i++) {
    const k = addDays(todayKey(), -7 * i), a = avg7(k, t.list), b = avg7(addDays(k, -7), t.list);
    if (a !== null) weeks.push({ k, a, d: b !== null ? a - b : null });
  }
  gymScreen.innerHTML = `${trackHead("Bodyweight", "7-day average, last 90 days")}
    ${t.warn ? `<div class="hint" style="margin-bottom:12px"><b>${esc(t.warn.text)}</b> ${esc(t.warn.rule)}</div>` : ""}
    <section class="card">
      <h2>7-day average <span class="muted" style="text-transform:none;letter-spacing:0">dots = daily weigh-ins</span></h2>
      ${trendChart(avgPts, { unit: " kg", dots: recent.map(p => ({ key: p.key, y: p.kg })), label: "Bodyweight, 7-day average" })}
    </section>
    <section class="card">
      <h2>Week by week <span class="muted" style="text-transform:none;letter-spacing:0">goal +0.2 to +0.4</span></h2>
      ${weeks.length ? weeks.map(w => `<div class="hrow"><span>Week to ${esc(shortDate(w.k))}</span><span><b>${kgText(Math.round(w.a * 10) / 10)} kg</b> · ${signed(w.d)} kg</span></div>`).join("") : `<p class="note">Weigh in each morning (Morning check-in on the Gym tab, or the morning ritual).</p>`}
    </section>`;
};

GYM_VIEWS["track-measure"] = () => {
  const names = measureNames();
  const ms = data.gym.measurements;
  const first = ms[0], last = latestMeasure();
  const targets = (PROGRAM.tracking && PROGRAM.tracking.targets_12_weeks) || {};
  if (!measureSel || !names.includes(measureSel)) measureSel = names[0];
  const pts = ms.filter(m => m.values[measureSel]).map(m => ({ key: m.date, y: m.values[measureSel] }));
  const ratioPts = ms.filter(m => ratioOf(m)).map(m => ({ key: m.date, y: ratioOf(m) }));
  gymScreen.innerHTML = `${trackHead("Measurements", measureDue() ? "Due today" : `Next on ${shortDate(addDays(last.date, 14))}`)}
    <section class="card">
      <h2>Measure today <span class="muted" style="text-transform:none;letter-spacing:0">cm</span></h2>
      <div class="row2">${names.map(n => `<label class="field">${esc(n)}<input type="text" inputmode="decimal" autocomplete="off" data-m="${esc(n)}" placeholder="${last && last.values[n] ? kgText(last.values[n]) : "cm"}"></label>`).join("")}</div>
      <button class="btn primary big" data-t="measure-save">Save measurements</button>
    </section>
    ${last ? `<section class="card">
      <h2>Since ${esc(shortDate(first.date))} <span class="muted" style="text-transform:none;letter-spacing:0">12-week target</span></h2>
      ${ratioOf(last) ? `<div class="hrow"><span><b>Shoulder ÷ waist</b></span><span><b>${ratioOf(last).toFixed(2)}</b>${ratioOf(first) && first !== last ? ` · was ${ratioOf(first).toFixed(2)}` : ""}</span></div>` : ""}
      ${names.map(n => {
        const now = last.values[n], was = first.values[n];
        return `<div class="hrow"><span>${esc(n.split(" (")[0])} <small class="muted">${esc(targets[measureKey(n)] || "")}</small></span><span>${now ? `${kgText(now)} cm` : "–"}${now && was && first !== last ? ` · ${signed(now - was)}` : ""}</span></div>`;
      }).join("")}
    </section>
    <section class="card">
      <h2>Chart</h2>
      <div class="pills">${names.map(n => `<button class="${n === measureSel ? "on" : ""}" data-t="msel" data-name="${esc(n)}">${esc(n.split(" (")[0])}</button>`).join("")}</div>
      ${trendChart(pts, { unit: " cm", label: measureSel })}
      ${ratioPts.length > 1 ? `<div class="field">Shoulder ÷ waist</div>${trendChart(ratioPts, { digits: 2, label: "Shoulder to waist ratio" })}` : ""}
    </section>` : ""}`;
};

GYM_VIEWS["track-lifts"] = () => {
  const lifts = (PROGRAM.tracking && PROGRAM.tracking.main_lifts) || [];
  const cards = lifts.map(name => {
    const hist = historyFor(name);
    if (!hist.length) return "";
    const best = bestSet(hist.flatMap(h => h.sets));
    const pts = hist.slice().reverse().map(h => ({ key: h.date, y: e1rm(bestSet(h.sets)) })).filter(p => p.y > 0);
    return `<section class="card"><h2>${esc(name)} <span class="muted" style="text-transform:none;letter-spacing:0">best ${setText(best)}</span></h2>
      ${trendChart(pts, { label: `${name}, estimated 1-rep max` })}</section>`;
  }).join("");
  gymScreen.innerHTML = `${trackHead("Main lifts", "Best set per session, as estimated 1-rep max (kg)")}
    ${cards || `<section class="card"><p class="note">Log a few workouts and your main lifts show up here.</p></section>`}`;
};

GYM_VIEWS["track-pain"] = () => {
  const keys = Object.keys(data.days).sort().filter(k => k >= addDays(todayKey(), -90) && data.days[k].pain !== null && data.days[k].pain !== undefined);
  const pts = keys.map(k => ({ key: k, y: data.days[k].pain }));
  const bjjInj = Object.keys(data.days).sort().reverse().filter(k => data.days[k].bjj && data.days[k].bjj.injury).slice(0, 10);
  const high = pts.filter(p => p.key >= addDays(todayKey(), -13) && p.y >= 3).length;
  gymScreen.innerHTML = `${trackHead("Neck / levator pain", "0 = none, 10 = worst · last 90 days")}
    ${high >= 7 ? `<div class="hint" style="margin-bottom:12px"><b>Pain on most days for 2 weeks.</b> ${esc((PROGRAM.safety || []).find(s => /GP|physio/.test(s)) || "See your GP or a physio.")}</div>` : ""}
    <section class="card">${trendChart(pts, { digits: 0, lo: 0, hi: 10, label: "Pain score over time" })}</section>
    ${typeof painNotesHTML === "function" ? painNotesHTML() : ""}
    ${bjjInj.length ? `<section class="card"><h2>Jiu-jitsu injuries</h2>${bjjInj.map(k => `<div class="hrow"><span>${esc(shortDate(k))}</span><span>${esc(data.days[k].bjj.injury)}</span></div>`).join("")}</section>` : ""}`;
};

GYM_VIEWS["track-bjj"] = () => {
  const keys = Object.keys(data.days).sort().reverse().filter(k => {
    const b = data.days[k].bjj; return b && (b.min || b.intensity || (b.notes || "").trim() || (b.injury || "").trim());
  });
  gymScreen.innerHTML = `${trackHead("Jiu-jitsu log", `${keys.length} session${keys.length === 1 ? "" : "s"}`)}
    <section class="card">${keys.length ? keys.map(k => {
      const b = data.days[k].bjj;
      return `<div class="hist-row"><div class="hist-date">${esc(shortDate(k))}<small>${b.min ? `${b.min} min` : ""}${b.intensity ? ` · intensity ${b.intensity}/10` : ""}</small></div>
        ${b.notes ? `<div>${esc(b.notes)}</div>` : ""}${b.injury ? `<div class="hist-best" style="color:var(--gold)">Pain/injury: ${esc(b.injury)}</div>` : ""}</div>`;
    }).join("") : `<p class="note">Log a class on Monday from the Gym tab.</p>`}</section>`;
};

// ---------------------------------------------------------------
// Progress photos: kept in this phone's browser storage (IndexedDB),
// never uploaded and not in the backup file (too big).
// ---------------------------------------------------------------
const PHOTO_DB = "mountain1-photos";
const PHOTO_LAST_KEY = "mountain1-last-photo";
function photoDB() {
  return new Promise((ok, fail) => {
    const r = indexedDB.open(PHOTO_DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("photos", { keyPath: "id" });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}
async function photoStore(mode) { return (await photoDB()).transaction("photos", mode).objectStore("photos"); }
function idbReq(req) { return new Promise((ok, fail) => { req.onsuccess = () => ok(req.result); req.onerror = () => fail(req.error); }); }
function lastPhotoDate() { try { return localStorage.getItem(PHOTO_LAST_KEY) || ""; } catch (e) { return ""; } }
function photoDue() { const l = lastPhotoDate(); return !l || daysBetween(l, todayKey()) >= 28; }

// Shrink a photo before saving it, so storage doesn't fill up.
function shrinkPhoto(file) {
  return new Promise(ok => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, 1200 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => ok(b || file), "image/jpeg", 0.8);
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => ok(file);
    img.src = URL.createObjectURL(file);
  });
}

let photoURLs = [];
GYM_VIEWS["track-photos"] = () => {
  const l = lastPhotoDate();
  gymScreen.innerHTML = `${trackHead("Progress photos", l ? `Last ${shortDate(l)} · next ${shortDate(addDays(l, 28))}` : "Every 4 weeks")}
    <section class="card">
      <h2>Take today's photos</h2>
      <p class="note" style="margin-bottom:10px">Front, side and back. Same light, same time of day. They stay on this phone and are never uploaded. They aren't in the backup file, so also keep them in your Photos app.</p>
      <div class="tiles">${["front", "side", "back"].map(p => `
        <label class="tile photo-pick"><b>${p[0].toUpperCase() + p.slice(1)}</b><small>Tap to add</small>
          <input type="file" accept="image/*" capture="environment" data-photo="${p}" hidden></label>`).join("")}</div>
    </section>
    <section class="card"><h2>Your photos</h2><div id="photo-grid"><p class="note">Loading…</p></div></section>`;
  drawPhotos();
};
async function drawPhotos() {
  const grid = document.getElementById("photo-grid");
  if (!grid) return;
  try {
    const all = await idbReq((await photoStore("readonly")).getAll());
    photoURLs.forEach(u => URL.revokeObjectURL(u)); photoURLs = [];
    if (!all.length) { grid.innerHTML = `<p class="note">No photos yet.</p>`; return; }
    const byDate = {};
    all.forEach(p => (byDate[p.date] = byDate[p.date] || []).push(p));
    grid.innerHTML = Object.keys(byDate).sort().reverse().map(d => `
      <div class="field">${esc(shortDate(d))}</div>
      <div class="photo-row">${byDate[d].sort((a, b) => a.pose.localeCompare(b.pose)).map(p => {
        const u = URL.createObjectURL(p.blob); photoURLs.push(u);
        return `<figure><img src="${u}" alt="${esc(p.pose)} ${esc(d)}"><figcaption>${esc(p.pose)} <button class="set-del" data-t="photo-del" data-id="${esc(p.id)}" aria-label="Delete photo">×</button></figcaption></figure>`;
      }).join("")}</div>`).join("");
  } catch (e) { grid.innerHTML = `<p class="note">Photos can't be stored in this browser.</p>`; }
}

// ---------------------------------------------------------------
// Taps and typing
// ---------------------------------------------------------------
gymScreen.addEventListener("click", async e => {
  const el = e.target.closest("[data-t]");
  if (!el || tab !== "gym") return;
  const [what, arg] = el.dataset.t.split(".");
  const key = todayKey();
  const y = window.scrollY;
  if (what === "view") { gymView = el.dataset.view; renderGym(); window.scrollTo(0, 0); return; }
  if (what === "photo-del") {
    if (el.dataset.armed !== "1") { el.dataset.armed = "1"; el.textContent = "Delete?"; el.classList.add("armed"); return; }
    await idbReq((await photoStore("readwrite")).delete(el.dataset.id));
    return drawPhotos();
  }
  if (what === "msel") { measureSel = el.dataset.name; renderGym(); window.scrollTo(0, y); return; }
  if (what === "measure-save") {
    const values = {};
    gymScreen.querySelectorAll("[data-m]").forEach(i => { const v = parseNum(i.value); if (v) values[i.dataset.m] = v; });
    if (!Object.keys(values).length) return toast("Fill in at least one measurement");
    const ms = data.gym.measurements;
    const same = ms.find(m => m.date === key);
    if (same) Object.assign(same.values, values); else ms.push({ date: key, values });
    ms.sort((a, b) => (a.date < b.date ? -1 : 1));
    saveData(data); toast("Measurements saved");
    renderGym(); window.scrollTo(0, 0); return;
  }
  if (what === "routine-open") routineOpen = !routineOpen;
  else {
    const day = getDay(data, key);
    if (what === "pain") day.pain = day.pain === Number(arg) ? null : Number(arg);
    else if (what === "bjjint") day.bjj.intensity = day.bjj.intensity === Number(arg) ? null : Number(arg);
    else if (what === "ritem") {
      const items = PROGRAM.daily_routine.items;
      const n = el.dataset.name;
      if (day.routine[n]) delete day.routine[n]; else day.routine[n] = true;
      const was = day.routineDone;
      if (items.every(it => day.routine[it.name])) day.routineDone = true;
      else if (!day.routine[n]) day.routineDone = false;   // unticked an item
      if (!was && day.routineDone) { cheer("Daily routine done", `${routineStreak()}-day streak. Posture is built daily.`, 0); buzz([20, 40, 20]); }
    }
    else if (what === "routine-all") {
      day.routineDone = !day.routineDone;
      PROGRAM.daily_routine.items.forEach(it => { if (day.routineDone) day.routine[it.name] = true; else delete day.routine[it.name]; });
      if (day.routineDone) { cheer("Daily routine done", `${routineStreak()}-day streak. Posture is built daily.`, 0); buzz([20, 40, 20]); routineOpen = false; }
    }
    saveData(data);
  }
  renderGym(); window.scrollTo(0, y);
});

// Typed values: saved when you leave the field, so the keyboard stays put.
gymScreen.addEventListener("change", async e => {
  if (tab !== "gym") return;
  const ph = e.target.dataset.photo;
  if (ph && e.target.files[0]) {
    try {
      const blob = await shrinkPhoto(e.target.files[0]);
      const date = todayKey();
      await idbReq((await photoStore("readwrite")).put({ id: `${date}-${ph}`, date, pose: ph, blob }));
      try { localStorage.setItem(PHOTO_LAST_KEY, date); } catch (err) {}
      toast("Photo saved on this phone");
      renderGym();
    } catch (err) { toast("Couldn't save the photo"); }
    return;
  }
  const f = e.target.dataset.tField;
  if (!f) return;
  const day = getDay(data, todayKey());
  if (f === "weight" || f === "sleep") day[f] = parseNum(e.target.value);
  else if (f === "bjj.min") day.bjj.min = parseNum(e.target.value);
  else if (f.startsWith("bjj.")) day.bjj[f.slice(4)] = e.target.value.trim();
  saveData(data);
  toast("Saved");
});
