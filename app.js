// app.js — draws the screens and handles taps.
// Pattern used everywhere: change `data` → saveData(data) → redraw.

let data = loadData();
let viewKey = todayKey();   // which day the Today screen shows (arrows can go back)
let tab = "today";
let undoStack = [];         // last quick-adds, so "↶" can take one back
let editing = null;         // "protein" or "calories" while typing an exact number

const screen = document.getElementById("screen");

// Small helper: escape text people typed before putting it in HTML.
function esc(s) {
  return String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}
// Read a typed number. Accepts a comma as the decimal mark ("72,5"),
// which is what the iPhone keypad gives in many regions.
// Returns null for an empty or unreadable entry.
function parseNum(text) {
  const t = String(text ?? "").trim().replace(",", ".");
  if (t === "" || isNaN(t)) return null;
  return Number(t);
}
function niceDate(key) {
  return keyToDate(key).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
}
function toast(msg) {
  document.querySelectorAll(".toast").forEach(t => t.remove());
  const t = document.createElement("div");
  t.className = "toast"; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 1600);
}

// ---------------------------------------------------------------
// Icons (simple line drawings, coloured by the text colour)
// ---------------------------------------------------------------
const ICON_PATHS = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  dumbbell: '<path d="M6.5 6.5v11M3.5 9v6M17.5 6.5v11M20.5 9v6M6.5 12h11"/>',
  flame: '<path d="M12 3c.5 3 4.5 5 4.5 10a4.5 4.5 0 0 1-9 0c0-2.5 1.5-3.5 2-5.5 1 1 1.5 2 1.5 3.5C12 8 11 5.5 12 3z"/>',
  pen: '<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19l-4 1z"/><path d="M14.5 6.5l3 3"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  mountain: '<path d="M3 20l6.5-11 4 6.5 2.5-3.5L21 20z"/>',
  book: '<path d="M5 5.5A2.5 2.5 0 0 1 7.5 3H19v15H7.5A2.5 2.5 0 0 0 5 20.5z"/><path d="M5 20.5A2.5 2.5 0 0 1 7.5 18H19v3H7.5"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7M10 17h4"/>',
};
function icon(name) {
  return `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name]}</svg>`;
}

// ---------------------------------------------------------------
// TODAY screen
// ---------------------------------------------------------------
// Layout: the mountain header (day score, altitude, chain), then the
// day as 4 tiles you can see at a glance, then Fuel (used all day),
// then the next trophy. Tapping a tile opens a panel from the bottom.
function todaySteps(key) {
  const plan = planFor(key);
  return [
    { id: "ritual",   title: "Morning ritual", icon: "sun",      reqs: ["ritual"] },
    { id: "training", title: plan.type === "rest" ? "Rest day" : plan.type === "bjj" ? "BJJ" : "Training", icon: "dumbbell", reqs: ["training"] },
    { id: "fuel",     title: "Fuel",           icon: "flame",    reqs: ["protein", "calories"] },
    { id: "copy",     title: "Copywriting",    icon: "pen",      reqs: ["copy"] },
    { id: "evening",  title: "Evening",        icon: "moon",     reqs: ["evening"] },
  ];
}
function stepDone(step, reqs) {
  return step.reqs.every(id => reqs.find(r => r.id === id).done);
}
// Which steps are finished right now, e.g. { ritual: true, training: false, ... }
function stepState(key) {
  const reqs = requirements(data, key);
  const out = {};
  todaySteps(key).forEach(st => { out[st.id] = stepDone(st, reqs); });
  return out;
}

// The short line on each tile.
function stepSummary(id, key) {
  const day = readDay(data, key);
  const plan = planFor(key);
  const floor = isFloorDay(key, day);
  const s = data.settings;
  const r = day.ritual;
  if (id === "ritual") {
    const items = ritualItems(key, day);
    return `${items.filter(Boolean).length} of ${items.length}${floor ? " · floor" : ""}`;
  }
  if (id === "training") {
    if (plan.type === "rest") return "Recover today";
    if (day.training === "full") return "Full session";
    if (day.training === "floor") return "Short version";
    return plan.workout;
  }
  if (id === "fuel") return `${day.protein} / ${s.proteinTarget} g · ${day.calories.toLocaleString("en-GB")} / ${calorieTargetFor(key).toLocaleString("en-GB")} kcal`;
  if (id === "copy") {
    const done = ["read", "write", "idea"].filter(t => day.copy[t]);
    return done.length ? done.map(t => t[0].toUpperCase() + t.slice(1)).join(" · ") : "Read, write or idea";
  }
  if (id === "evening") return day.eveningJournal ? "Journal written" : "Journal + one win";
  return "";
}

// Ring of 6 segments: one per requirement.
function ringSVG(reqs) {
  const r = 40, C = 2 * Math.PI * r, part = C / reqs.length, gap = 5;
  const segs = reqs.map((q, i) =>
    `<circle cx="50" cy="50" r="${r}" class="seg-arc ${q.done ? "on" : ""}" stroke-dasharray="${part - gap} ${C - part + gap}" stroke-dashoffset="${-(i * part)}"/>`).join("");
  const done = reqs.filter(q => q.done).length;
  return `<svg viewBox="0 0 100 100" class="ring" role="img" aria-label="${done} of ${reqs.length} done">
      <g transform="rotate(-90 50 50)">${segs}</g>
      <text x="50" y="49" class="ring-num">${done}<tspan class="ring-of">/${reqs.length}</tspan></text>
      <text x="50" y="66" class="ring-label">today</text>
    </svg>`;
}

// The live part of the header: ring, altitude, camp progress, chain.
function heroStats(key) {
  const reqs = requirements(data, key);
  const alt = totalAltitude();
  const { camp, next } = campFor(alt);
  const today = dayMeters(key).total;
  const chain = currentChain();
  const left = reqs.filter(r => !r.done).length;
  const campPct = next ? Math.round(((alt - camp.m) / (next.m - camp.m)) * 100) : 100;
  return `
    <div class="hero-main">
      <div class="ring-wrap">${ringSVG(reqs)}</div>
      <div class="alt">
        <div class="alt-num">${alt.toLocaleString("en-GB")}<span> m</span></div>
        <div class="alt-today">${today ? `+${today} m today` : "Every tap adds altitude"}</div>
        <div class="camp-bar" aria-hidden="true"><div style="width:${campPct}%"></div></div>
        <div class="camp-line">${next ? `${(next.m - alt).toLocaleString("en-GB")} m to ${next.name}` : "Summit reached"}</div>
      </div>
    </div>
    <div class="hero-foot">
      <span class="chain ${chain ? "on" : ""}">${icon("flame")}${chain ? `${chain}-day chain` : "Start a chain today"}</span>
      <span class="kept-msg">${left === 0 ? "Day kept" : `${left} to go · +${KEPT_BONUS} m bonus`}</span>
    </div>`;
}

// The 4 tiles. Fuel has its own card below because you use it all day.
function tilesHTML(key) {
  const state = stepState(key);
  return todaySteps(key).filter(st => st.id !== "fuel").map(st => {
    const done = state[st.id];
    return `
      <button class="tile-step ${done ? "done" : ""}" data-action="open.${st.id}" aria-label="${st.title}: ${esc(stepSummary(st.id, key))}">
        <span class="tile-top">
          <span class="step-icon">${icon(done ? "check" : st.icon)}</span>
          <span class="tile-m">${done ? "+10 m" : "+10"}</span>
        </span>
        <span class="tile-title">${st.title}</span>
        <span class="tile-sum">${esc(stepSummary(st.id, key))}</span>
      </button>`;
  }).join("");
}

function nextTrophyHTML() {
  const stats = climbStats();
  const t = nextTrophy(stats);
  if (!t) return "";
  const pct = Math.round((t.have / t.goal) * 100);
  return `
    <button class="next-trophy" data-action="climb">
      <span class="trophy-badge locked">${icon("trophy")}</span>
      <span class="nt-text"><small>Next trophy</small><b>${t.name}</b>
        <span class="bar thin"><span style="width:${pct}%"></span></span>
        <small>${t.desc} · ${t.stat === "altitude" ? `${t.have.toLocaleString("en-GB")} / ${t.goal.toLocaleString("en-GB")} m` : `${t.have} of ${t.goal}`}</small></span>
    </button>`;
}

let sheet = null;          // which panel is open: "ritual" | "training" | "copy" | "evening" | null
let sheetFresh = false;    // true right after opening, so it slides in only once

function renderToday() {
  const key = viewKey;
  const day = readDay(data, key);
  const plan = planFor(key);
  const floor = isFloorDay(key, day);
  const s = data.settings;
  const n = programDay(data, key);
  const isToday = key === todayKey();

  // "Day X of 90" or a countdown before the start.
  let counter;
  if (n < 1) counter = `Starts ${startLabel()} · ${1 - n} day${1 - n === 1 ? "" : "s"} to go`;
  else if (n <= 90) counter = `Day ${n} of 90`;
  else counter = `90 days done · day ${n}`;

  // Never miss twice: calm reminder if yesterday wasn't kept.
  const yKey = addDays(key, -1);
  const showNeverMissTwice = isToday && programDay(data, yKey) >= 1 && !isKept(data, yKey);
  const pct = (v, t) => Math.min(100, Math.round((v / t) * 100));

  screen.innerHTML = `
    <header class="hero">
      <div class="hero-nav">
        <button class="icon-btn" data-action="prev" aria-label="Previous day">‹</button>
        <div class="hero-date">${isToday ? "Today" : niceDate(key).split(" ")[0]}<span>${counter}${isToday ? "" : " · " + niceDate(key).split(" ").slice(1).join(" ")}</span></div>
        <button class="icon-btn" data-action="next" aria-label="Next day" ${isToday ? "disabled" : ""}>›</button>
      </div>
      <div id="hero-stats">${heroStats(key)}</div>
      <svg class="ridge" viewBox="0 0 400 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 60 L0 44 L60 30 L95 40 L150 12 L190 32 L230 22 L290 46 L330 34 L400 48 L400 60 Z"/></svg>
    </header>

    ${n < 1 && isToday ? `<div class="banner calm">Practice week. Get used to logging. The 90 days start ${startLabel(true)}.</div>` : ""}
    ${showNeverMissTwice ? `<div class="banner">Today counts. Never miss twice.</div>` : ""}
    ${currentFocus(key) ? `<div class="focus"><span class="eyebrow">This week's focus</span>${esc(currentFocus(key))}</div>` : ""}

    <div class="plan-strip">
      <span>${icon(plan.type === "rest" ? "moon" : "dumbbell")}<span class="ps-text"><b>${plan.type === "rest" ? "Rest day" : plan.workout}</b><small>${plan.other}</small></span></span>
      ${plan.floor ? `<span class="chip gold">Floor day</span>`
        : `<button class="chip ${day.hardDay ? "gold" : ""}" data-action="hardDay" aria-pressed="${day.hardDay}">${day.hardDay ? "Hard day" : "Hard day?"}</button>`}
    </div>

    ${key >= PLAN_CHANGE ? bigThreeHTML(day) : ""}

    ${timelineCardHTML(key)}

    <div class="tile-grid" id="tiles">${tilesHTML(key)}</div>

    <section class="card fuel-card" id="fuel">
      <h2>${icon("flame")} Fuel <span class="muted" style="text-transform:none;letter-spacing:0">+10 m each target</span></h2>
      ${meter("protein", "Protein", day.protein, s.proteinTarget, "g", [20, 30, 40], pct)}
      ${meter("calories", "Calories", day.calories, calorieTargetFor(key), "kcal", [300, 500, 1000], pct)}
    </section>

    ${courseCardHTML(key)}
    ${prepCardHTML(key)}

    ${nextTrophyHTML()}

    ${sheet ? sheetHTML(sheet, key, day, plan, floor) : ""}
  `;
  document.body.classList.toggle("sheet-open", Boolean(sheet));
  sheetFresh = false;
}

// Your big three as a checklist on Today, plus today's reminder.
function bigThreeHTML(day) {
  const j = day.journal;
  const tasks = j.big.map((t, i) => ({ t: t.trim(), i })).filter(x => x.t);
  const reminder = j.reminder.trim();
  if (!tasks.length && !reminder) {
    return `<button class="big3 empty" data-action="open.ritual">
      <span class="eyebrow">My big three</span>
      <span>Write today's 3 most important tasks in your morning journal. They show up here to tick off.</span></button>`;
  }
  return `
    <section class="big3" id="big3">
      ${tasks.length ? `<div class="big3-head"><span class="eyebrow">My big three</span><small>+5 m each</small></div>
      ${tasks.map(({ t, i }) => `
        <button class="big3-task ${j.bigDone[i] ? "on" : ""}" data-action="bigdone.${i}" aria-pressed="${j.bigDone[i]}">
          <span class="box">${j.bigDone[i] ? icon("check") : ""}</span><span>${esc(t)}</span></button>`).join("")}` : ""}
      ${reminder ? `<div class="reminder"><span class="eyebrow">Today's reminder</span>${esc(reminder)}</div>` : ""}
    </section>`;
}

// Your why, full screen. Reading it ticks the first step of the morning ritual.
function showWhy() {
  const text = (data.settings.why || "").trim();
  document.querySelectorAll(".why-screen").forEach(w => w.remove());
  const w = document.createElement("div");
  w.className = "why-screen";
  w.setAttribute("role", "dialog");
  w.innerHTML = `
    <div class="why-inner">
      <div class="eyebrow">My why</div>
      ${text ? text.split(/\n\s*\n/).map(p => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("") + `
      <button class="btn primary" data-why="read">I read it</button>` : `
      <p>Write or paste your why here, once. It stays on this phone only. You can change it later under Review → Settings.</p>
      <textarea id="why-first" rows="10" placeholder="I choose to become…"></textarea>
      <button class="btn primary" data-why="save">Save my why</button>`}
      <button class="btn why-later" data-why="close">Close</button>
    </div>`;
  w.addEventListener("click", e => {
    const b = e.target.closest("[data-why]");
    if (!b) return;
    if (b.dataset.why === "save") {
      const t = w.querySelector("#why-first").value.trim();
      if (!t) return toast("Write your why first");
      data.settings.why = t;
      saveData(data);
      w.remove();
      return showWhy();   // show it properly, then "I read it"
    }
    w.remove();
    if (b.dataset.why !== "read") return;
    const before = snapshot();
    getDay(data, viewKey).ritual.why = true;
    saveData(data);
    const r = b.getBoundingClientRect();
    rewardChange(before, { x: r.left + r.width / 2, y: r.top });
    renderToday();
  });
  document.body.appendChild(w);
}

// The panel that slides up when you tap a tile.
function sheetHTML(id, key, day, plan, floor) {
  const st = todaySteps(key).find(x => x.id === id);
  const done = stepState(key)[id];
  const check = (on, action, label, note = "") =>
    `<button class="check ${on ? "on" : ""}" data-action="${action}" aria-pressed="${on}">
       <span class="box">${on ? icon("check") : ""}</span>
       <span class="check-label">${label}${note ? `<small>${note}</small>` : ""}</span>
     </button>`;
  const bodies = {
    ritual: (key < PLAN_CHANGE ? `
      ${check(day.ritual.phone, "ritual.phone", "No phone for 10 minutes", "Water and vitamins first")}
      ${check(day.ritual.breath, "ritual.breath", floor ? "One calm breath" : "5 minutes of breathing")}
      <div class="journal">
        <div class="journal-title">3-line journal${floor ? " <small>one line is enough today</small>" : ""}</div>
        <input type="text" id="j-grateful" data-field="journal.grateful" value="${esc(day.journal.grateful)}" placeholder="I'm grateful for…" aria-label="Grateful for">
        <input type="text" id="j-who" data-field="journal.who" value="${esc(day.journal.who)}" placeholder="Today I want to be…" aria-label="Who I want to be today">
        <input type="text" id="j-priority" data-field="journal.priority" value="${esc(day.journal.priority)}" placeholder="My one priority…" aria-label="Today's one priority">
      </div>` : `
      ${check(day.ritual.why, "why", "Read my why", "1 minute · it opens full screen")}
      ${check(day.ritual.phone, "ritual.phone", "No phone for 10 minutes", "Water and vitamins first")}
      ${check(day.ritual.breath, "ritual.breath", floor ? "One calm breath" : "5 minutes of breathing")}
      <div class="journal">
        <div class="journal-title">Morning journal${floor ? " <small>one line is enough today</small>" : ""}</div>
        ${check(day.journal.onPaper, "paper", "Written in my notebook", "Counts as the full journal. Type your big three below to tick them off today.")}
        <label class="jl">1 · Who am I becoming?
          <input type="text" id="j-becoming" data-field="journal.becoming" value="${esc(day.journal.becoming)}" placeholder="Today I choose to become a man who…"></label>
        <div class="jl">2 · Grateful for</div>
        ${[0, 1, 2].map(i => `<input type="text" id="j-thanks-${i}" data-field="journal.thanks.${i}" value="${esc(day.journal.thanks[i])}" placeholder="${i + 1}." aria-label="Grateful for ${i + 1}">`).join("")}
        <div class="jl">3 · My big three <small>today's most important tasks</small></div>
        ${[0, 1, 2].map(i => `<input type="text" id="j-big-${i}" data-field="journal.big.${i}" value="${esc(day.journal.big[i])}" placeholder="${i + 1}." aria-label="Big three task ${i + 1}">`).join("")}
        <label class="jl">4 · Today's reminder
          <input type="text" id="j-reminder" data-field="journal.reminder" value="${esc(day.journal.reminder)}" placeholder="Remind yourself…"></label>
      </div>`) + `
      ${floor ? "" : check(day.ritual.breakfast, "ritual.breakfast", "Big breakfast")}
      <div class="row2 extras">
        <label class="field">Sleep <small>+2 m</small><input type="text" inputmode="decimal" autocomplete="off" id="f-sleep" data-field="sleep" data-num value="${day.sleep ?? ""}" placeholder="hours"></label>
        <label class="field">Weight <small>+3 m</small><input type="text" inputmode="decimal" autocomplete="off" id="f-weight" data-field="weight" data-num value="${day.weight ?? ""}" placeholder="kg"></label>
      </div>`,
    training: plan.type === "rest"
      ? `<p class="note big-note">${plan.restNote || "Resting is the plan."} This one is already done.</p>`
      : `<div class="plan-title-sheet">${plan.workout}</div>
         ${workoutFor(key) && key === todayKey() ? `<button class="btn primary big" data-action="gym">${icon("dumbbell")} Open the workout</button>` : ""}
         <div class="choice">
           <button data-action="training.full" class="${day.training === "full" ? "on" : ""}">${icon("check")}Full session</button>
           <button data-action="training.floor" class="${day.training === "floor" ? "on" : ""}">Short version<small>20 min</small></button>
         </div>
         <p class="note">${floor ? "Hard day: the short version keeps the day." : "On a normal day the full session keeps the day."} No cold shower within 4–6 hours after lifting.</p>`,
    copy: `
      <div class="tiles">
        <button data-action="copy.read" class="tile ${day.copy.read ? "on" : ""}"><b>Read</b><small>Study an ad's subtext</small></button>
        <button data-action="copy.write" class="tile ${day.copy.write ? "on" : ""}"><b>Write</b><small>A page of copy or an ad</small></button>
        <button data-action="copy.idea" class="tile ${day.copy.idea ? "on" : ""}"><b>Idea</b><small>Research or save an ad</small></button>
      </div>
      <label class="field">Idea of the day <small>+5 m</small><input type="text" id="f-idea" data-field="idea" value="${esc(day.idea)}" placeholder="A hook or an ad that stopped your scroll"></label>`,
    evening: `
      ${check(day.eveningJournal, "eveningJournal", "Evening journal written")}
      <label class="field">One win today <small>+5 m</small><input type="text" id="f-win" data-field="win" value="${esc(day.win)}" placeholder="Something you're proud of"></label>
      <div class="field">Learning today · <b>${day.learningMin} min</b> <small>+5 m per 15 min</small></div>
      <div class="quick">
        <button data-action="add.learningMin.15">+15</button>
        <button data-action="add.learningMin.30">+30</button>
        <button data-action="add.learningMin.60">+60</button>
        <button class="undo" data-action="undo.learningMin" aria-label="Undo">↶</button>
      </div>
      <div class="field">Energy <small>+2 m</small></div>${scale("energy", day.energy)}
      <div class="field">Mood <small>+2 m</small></div>${scale("mood", day.mood)}`,
  };
  return `
    <div class="sheet-backdrop ${sheetFresh ? "fresh" : ""}" data-action="close"></div>
    <section class="sheet ${sheetFresh ? "fresh" : ""} ${done ? "done" : ""}" role="dialog" aria-label="${st.title}">
      <div class="sheet-grip" data-action="close"></div>
      <div class="sheet-head">
        <span class="step-icon">${icon(done ? "check" : st.icon)}</span>
        <div class="sheet-title">${st.title}<small id="sheet-sum">${esc(stepSummary(id, key))}</small></div>
        <button class="icon-btn" data-action="close" aria-label="Close">×</button>
      </div>
      <div class="sheet-body" id="sheet-body">${bodies[id]}</div>
    </section>`;
}

// Protein or calories: big number, bar, quick-add buttons.
function meter(field, label, value, target, unit, adds, pct) {
  const num = editing === field
    ? `<input type="number" inputmode="numeric" id="edit-${field}" data-field="${field}" value="${value}" aria-label="${label}">`
    : `<button class="big-num" data-action="set.${field}" aria-label="Type ${label.toLowerCase()}">${value.toLocaleString("en-GB")}</button>`;
  const left = Math.max(0, target - value);
  return `
    <div class="meter ${left ? "" : "hit"}">
      <div class="meter-head">
        <span class="meter-label">${label}<small>${left ? `${left.toLocaleString("en-GB")} ${unit} to go` : "Target hit · +10 m"}</small></span>
        <span class="meter-val">${num}<span class="of"> / ${target.toLocaleString("en-GB")} ${unit}</span></span>
      </div>
      <div class="bar"><div style="width:${pct(value, target)}%"></div></div>
      <div class="quick">
        ${adds.map(a => `<button data-action="add.${field}.${a}">+${a}</button>`).join("")}
        <button class="undo" data-action="undo.${field}" aria-label="Undo">↶</button>
      </div>
    </div>`;
}

// 1–10 tap scale, one row.
function scale(field, value) {
  let b = "";
  for (let i = 1; i <= 10; i++) b += `<button data-action="scale.${field}.${i}" class="${value === i ? "on" : ""}" aria-label="${field} ${i}">${i}</button>`;
  return `<div class="scale">${b}</div>`;
}

// While typing we don't redraw the whole screen (the keyboard would
// close). We only refresh the header, the tiles and the panel title.
function updateLive() {
  const stats = document.getElementById("hero-stats");
  if (!stats) return;
  stats.innerHTML = heroStats(viewKey);
  document.getElementById("tiles").innerHTML = tilesHTML(viewKey);
  const sum = document.getElementById("sheet-sum");
  if (sum && sheet) sum.textContent = stepSummary(sheet, viewKey);
}

// A small cheer at the top of the screen when a step is finished.
function cheer(title, line, meters = 10) {
  document.querySelectorAll(".cheer").forEach(c => c.remove());
  const c = document.createElement("div");
  c.className = "cheer";
  c.innerHTML = `<b>${title}${meters ? ` · +${meters} m` : ""}</b><span>${line}</span>`;
  document.body.appendChild(c);
  setTimeout(() => c.remove(), 2600);
}

// Compare before and after a change and hand out the rewards.
// `at` is where the tap happened, so "+10 m" floats up from your finger.
function rewardChange(before, at) {
  const key = viewKey;
  const after = { state: stepState(key), meters: dayMeters(key).total, kept: isKept(data, key) };
  const gain = after.meters - before.meters;
  if (gain > 0) { floatGain(`+${gain} m`, at && at.x, at && at.y); buzz(15); }

  const finished = todaySteps(key).filter(st => !before.state[st.id] && after.state[st.id]);
  if (after.kept && !before.kept) {
    const chain = currentChain();
    const fresh = takeNewTrophies();
    bigMoment({
      eyebrow: "Day kept",
      title: praise("kept"),
      meters: after.meters,
      sub: (chain > 1 ? `${chain} days in a row.` : "The chain starts here.") +
        (fresh.length ? ` Trophy unlocked: ${fresh.map(t => t.name).join(", ")}.` : ""),
    });
    return { closeSheet: true };
  }
  if (finished.length) {
    const st = finished[0];
    const kind = st.id === "fuel" ? (before.reqs.protein ? "calories" : "protein") : st.id;
    cheer(st.title + " done", praise(kind));
    confetti(false);
    buzz([20, 40, 20]);
  } else {
    // Protein or calories alone hitting target is worth a cheer too.
    const reqsNow = requirements(data, key);
    ["protein", "calories"].forEach(id => {
      if (!before.reqs[id] && reqsNow.find(r => r.id === id).done) {
        cheer(id === "protein" ? "Protein target" : "Calorie target", praise(id));
        confetti(false);
      }
    });
  }
  celebrateTrophies();
  return { closeSheet: finished.some(st => st.id === sheet) };
}
function snapshot() {
  const reqs = {};
  requirements(data, viewKey).forEach(r => { reqs[r.id] = r.done; });
  return { state: stepState(viewKey), meters: dayMeters(viewKey).total, kept: isKept(data, viewKey), reqs };
}

function render() {
  document.querySelectorAll(".tabs button").forEach(b => {
    b.classList.toggle("active", b.dataset.tab === tab);
    b.setAttribute("aria-current", b.dataset.tab === tab ? "page" : "false");
  });
  if (tab === "today") renderToday();
  else if (tab === "week") { weekViewStart = mondayOf(todayKey()); renderWeek(); }
  else if (tab === "gym") renderGym();
  else if (tab === "goals") renderGoals();
  else renderReview();
}

// ---------------------------------------------------------------
// Taps (one listener for the whole screen: "event delegation")
// ---------------------------------------------------------------
screen.addEventListener("click", e => {
  const el = e.target.closest("[data-action]");
  if (!el) return;
  const [what, a, b] = el.dataset.action.split(".");
  const at = { x: e.clientX, y: e.clientY };

  if (what !== "set") editing = null;
  if (what === "prev" || what === "next") {
    viewKey = addDays(viewKey, what === "prev" ? -1 : 1);
    undoStack = []; sheet = null;
    renderToday();
    return;
  }
  if (what === "open") { sheet = a; sheetFresh = true; renderToday(); return; }
  if (what === "close") { sheet = null; renderToday(); return; }
  if (what === "why") { showWhy(); return; }
  if (what === "gym") {
    sheet = null; tab = "gym";
    gymView = activeSession() ? "workout" : "home";
    render(); window.scrollTo(0, 0);
    return;
  }
  if (what === "timeline") {
    timelineOpen = !timelineOpen;
    const y = window.scrollY; renderToday(); window.scrollTo(0, y);
    return;
  }
  if (what === "climb") { tab = "goals"; render(); window.scrollTo(0, 0); return; }
  if (what === "set") {
    // Show a number field in place of the number (pop-up boxes don't work everywhere).
    editing = a;
    renderToday();
    const input = document.getElementById("edit-" + a);
    input.focus(); input.select();
    return;
  }
  const before = snapshot();
  const day = getDay(data, viewKey);   // a real change: now the day gets a saved record
  if (what === "hardDay") day.hardDay = !day.hardDay;
  else if (what === "eveningJournal") day.eveningJournal = !day.eveningJournal;
  else if (what === "ritual") day.ritual[a] = !day.ritual[a];
  else if (what === "copy") day.copy[a] = !day.copy[a];
  else if (what === "tick") toggleTimelineItem(day, viewKey, Number(a));
  else if (what === "paper") day.journal.onPaper = !day.journal.onPaper;
  else if (what === "bigdone") {
    day.journal.bigDone[a] = !day.journal.bigDone[a];
    const filled = day.journal.big.map((t, i) => t.trim() && i).filter(i => i !== false && i !== "");
    if (day.journal.bigDone[a] && filled.every(i => day.journal.bigDone[i])) {
      setTimeout(() => { cheer("Big three done", "One more brick laid. That's how a builder spends a day.", 0); confetti(false); }, 50);
    }
  }
  else if (what === "training") day.training = day.training === a ? "" : a;   // tap again to clear
  else if (what === "scale") day[a] = day[a] === Number(b) ? null : Number(b);
  else if (what === "add") {
    day[a] += Number(b);
    undoStack.push({ field: a, amount: Number(b) });
  }
  else if (what === "undo") {
    // Take back the most recent quick-add for this field.
    const i = undoStack.map(u => u.field).lastIndexOf(a);
    if (i === -1) return toast("Nothing to undo");
    day[a] = Math.max(0, day[a] - undoStack[i].amount);
    undoStack.splice(i, 1);
  }
  saveData(data);

  const { closeSheet } = rewardChange(before, at);
  const scrollY = window.scrollY;
  const bodyScroll = document.getElementById("sheet-body")?.scrollTop || 0;
  renderToday();
  window.scrollTo(0, scrollY);
  const sb = document.getElementById("sheet-body");
  if (sb) sb.scrollTop = bodyScroll;
  // A finished step: let the tick show for a moment, then close its panel.
  if (closeSheet && sheet) {
    const was = sheet;
    setTimeout(() => { if (sheet === was) { sheet = null; renderToday(); } }, 650);
  }
});

// Typing: save every keystroke, only refresh the live parts.
screen.addEventListener("input", e => {
  const field = e.target.dataset.field;
  if (!field) return;
  const before = snapshot();
  const day = getDay(data, viewKey);
  if (field.startsWith("journal.")) {
    const [, k, i] = field.split(".");
    if (i !== undefined) day.journal[k][Number(i)] = e.target.value;
    else day.journal[k] = e.target.value;
  }
  else if (e.target.type === "number" || "num" in e.target.dataset) day[field] = parseNum(e.target.value);
  else day[field] = e.target.value;
  if (field === "protein" || field === "calories") day[field] = Math.max(0, Math.round(day[field] || 0));
  saveData(data);
  // Rewards while typing, but the panel stays open so the keyboard doesn't jump.
  const r = e.target.getBoundingClientRect();
  rewardChange(before, { x: r.right - 30, y: r.top });
  updateLive();
});

// When you leave the exact-number field (or press Enter), close it and redraw the bars.
screen.addEventListener("change", e => {
  if (editing && e.target.id === "edit-" + editing) { editing = null; renderToday(); }
});

// Bottom tabs
document.querySelector(".tabs").addEventListener("click", e => {
  const b = e.target.closest("button[data-tab]");
  if (!b) return;
  tab = b.dataset.tab;
  if (tab === "today") { viewKey = todayKey(); sheet = null; }
  if (tab !== "today") { sheet = null; document.body.classList.remove("sheet-open"); }
  if (tab !== "gym") document.body.classList.remove("in-workout");
  if (tab === "review") reviewWeek = null;
  render();
  window.scrollTo(0, 0);
});

// Draw icons into the tab bar.
document.querySelectorAll(".tabs button").forEach(b => {
  const name = { today: "sun", gym: "dumbbell", week: "grid", goals: "mountain", review: "book" }[b.dataset.tab];
  b.insertAdjacentHTML("afterbegin", icon(name));
});

// If the app stays open past midnight, jump to the new day when you come back.
let lastSeenToday = todayKey();
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && todayKey() !== lastSeenToday) {
    lastSeenToday = todayKey();
    viewKey = lastSeenToday;
    sheet = null;
    render();
  }
});

render();
// Get the latest program (docs/program.json). Redraw when it changed,
// unless you're typing (a redraw would close the keyboard).
refreshProgram(() => {
  const typing = document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName);
  if (!typing) render();
});
// Opening the app: show any trophies earned since last time.
setTimeout(celebrateTrophies, 600);
