// app.js — draws the screens and handles taps.
// Pattern used everywhere: change `data` → saveData(data) → redraw.

let data = loadData();
let viewKey = todayKey();   // which day the Today screen shows (arrows can go back)
let tab = "today";
let undoStack = [];         // last quick-adds, so "↶" can take one back
let editing = null;         // "protein" or "calories" while typing an exact number
let openSteps = null;       // which steps are unfolded on the Today screen

const screen = document.getElementById("screen");

// Small helper: escape text people typed before putting it in HTML.
function esc(s) {
  return String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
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
};
function icon(name) {
  return `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name]}</svg>`;
}

// ---------------------------------------------------------------
// TODAY screen
// ---------------------------------------------------------------
// The day is split into 5 steps. Each step covers one or more of the
// 6 requirements from data.js. Fuel stays open (you use it all day);
// the others fold open one at a time.
function todaySteps(key) {
  const plan = planFor(key);
  return [
    { id: "ritual",   title: "Morning ritual", icon: "sun",      reqs: ["ritual"] },
    { id: "training", title: plan.type === "rest" ? "Rest day" : "Training", icon: "dumbbell", reqs: ["training"] },
    { id: "fuel",     title: "Fuel",           icon: "flame",    reqs: ["protein", "calories"], alwaysOpen: true },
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
// The step to open next: evening after 18:00 (if open), otherwise the first unfinished one.
function nextStep(key) {
  const st = stepState(key);
  const order = ["ritual", "training", "copy", "evening"];
  if (key === todayKey() && new Date().getHours() >= 18 && !st.evening) return "evening";
  return order.find(id => !st[id]) || null;
}

// The short line under each step title.
function stepSummary(id, key) {
  const day = getDay(data, key);
  const plan = planFor(key);
  const floor = isFloorDay(key, day);
  const s = data.settings;
  const r = day.ritual;
  if (id === "ritual") {
    const lines = journalLines(day);
    if (floor) return `${[r.phone, r.breath, lines >= 1].filter(Boolean).length} of 3 · floor version`;
    return `${[r.phone, r.breath, lines === 3, r.cold, r.breakfast].filter(Boolean).length} of 5 · about 25 min`;
  }
  if (id === "training") {
    if (plan.type === "rest") return "Recover. Ten hours on your feet is enough.";
    if (day.training === "full") return `${plan.workout} · done`;
    if (day.training === "floor") return `${plan.workout} · short version`;
    return plan.workout;
  }
  if (id === "fuel") return `${day.protein} / ${s.proteinTarget} g protein · ${day.calories.toLocaleString("en-GB")} / ${s.calorieTarget.toLocaleString("en-GB")} kcal`;
  if (id === "copy") {
    const done = ["read", "write", "idea"].filter(t => day.copy[t]);
    return done.length ? done.map(t => t[0].toUpperCase() + t.slice(1)).join(" · ") : "Read, write or find an idea";
  }
  if (id === "evening") return day.eveningJournal ? "Journal done" : "Journal and one win";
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
      <text x="50" y="66" class="ring-label">done</text>
    </svg>`;
}

function renderToday() {
  const key = viewKey;
  const day = getDay(data, key);
  const plan = planFor(key);
  const floor = isFloorDay(key, day);
  const s = data.settings;
  const n = programDay(data, key);
  const isToday = key === todayKey();
  const reqs = requirements(data, key);
  const state = stepState(key);
  if (!openSteps) openSteps = new Set([nextStep(key)]);

  // "Day X of 90" or a countdown before the start.
  let counter;
  if (n < 1) counter = `Starts Monday 9 Nov · ${1 - n} day${1 - n === 1 ? "" : "s"} to go`;
  else if (n <= 90) counter = `Day ${n} of 90`;
  else counter = `90 days done · day ${n}`;

  // Never miss twice: calm reminder if yesterday wasn't kept.
  const yKey = addDays(key, -1);
  const showNeverMissTwice = isToday && programDay(data, yKey) >= 1 && !isKept(data, yKey);

  const check = (on, action, label, note = "") =>
    `<button class="check ${on ? "on" : ""}" data-action="${action}" aria-pressed="${on}">
       <span class="box">${on ? icon("check") : ""}</span>
       <span class="check-label">${label}${note ? `<small>${note}</small>` : ""}</span>
     </button>`;
  const pct = (v, t) => Math.min(100, Math.round((v / t) * 100));

  // The body of each step.
  const bodies = {
    ritual: `
      ${check(day.ritual.phone, "ritual.phone", "No phone for 10 minutes", "Water and vitamins first")}
      ${check(day.ritual.breath, "ritual.breath", floor ? "One calm breath" : "5 minutes of breathing")}
      <div class="journal">
        <div class="journal-title">3-line journal${floor ? " <small>one line is enough today</small>" : ""}</div>
        <input type="text" id="j-grateful" data-field="journal.grateful" value="${esc(day.journal.grateful)}" placeholder="I'm grateful for…" aria-label="Grateful for">
        <input type="text" id="j-who" data-field="journal.who" value="${esc(day.journal.who)}" placeholder="Today I want to be…" aria-label="Who I want to be today">
        <input type="text" id="j-priority" data-field="journal.priority" value="${esc(day.journal.priority)}" placeholder="My one priority…" aria-label="Today's one priority">
      </div>
      ${floor ? "" : check(day.ritual.cold, "ritual.cold", "Cold shower to finish")}
      ${floor ? "" : check(day.ritual.breakfast, "ritual.breakfast", "Big breakfast")}
      <div class="row2 extras">
        <label class="field">Sleep last night <input type="number" inputmode="decimal" step="0.5" id="f-sleep" data-field="sleep" value="${day.sleep ?? ""}" placeholder="hours"></label>
        <label class="field">Weight <input type="number" inputmode="decimal" step="0.1" id="f-weight" data-field="weight" value="${day.weight ?? ""}" placeholder="kg, optional"></label>
      </div>`,
    training: plan.type === "rest"
      ? `<p class="note">Saturday is the restaurant from 12:00 to 22:00. Eat well, stretch tonight, and you're done.</p>`
      : `<div class="choice">
           <button data-action="training.full" class="${day.training === "full" ? "on" : ""}">${icon("check")}Full session</button>
           <button data-action="training.floor" class="${day.training === "floor" ? "on" : ""}">Short version<small>20 min</small></button>
         </div>
         <p class="note">${floor ? "Hard day: the short version keeps the day." : "On a normal day the full session keeps the day."}</p>`,
    fuel: `
      ${meter("protein", "Protein", day.protein, s.proteinTarget, "g", [20, 30, 40], pct)}
      ${meter("calories", "Calories", day.calories, s.calorieTarget, "kcal", [300, 500, 1000], pct)}`,
    copy: `
      <div class="tiles">
        <button data-action="copy.read" class="tile ${day.copy.read ? "on" : ""}"><b>Read</b><small>Study an ad's subtext</small></button>
        <button data-action="copy.write" class="tile ${day.copy.write ? "on" : ""}"><b>Write</b><small>A page of copy or an ad</small></button>
        <button data-action="copy.idea" class="tile ${day.copy.idea ? "on" : ""}"><b>Idea</b><small>Research or save an ad</small></button>
      </div>
      <label class="field">Idea of the day <input type="text" id="f-idea" data-field="idea" value="${esc(day.idea)}" placeholder="A hook or an ad that stopped your scroll"></label>`,
    evening: `
      ${check(day.eveningJournal, "eveningJournal", "Evening journal written")}
      <label class="field">One win today <input type="text" id="f-win" data-field="win" value="${esc(day.win)}" placeholder="Something you're proud of"></label>
      <div class="field">Learning today · <b>${day.learningMin} min</b></div>
      <div class="quick">
        <button data-action="add.learningMin.15">+15</button>
        <button data-action="add.learningMin.30">+30</button>
        <button data-action="add.learningMin.60">+60</button>
        <button class="undo" data-action="undo.learningMin" aria-label="Undo">↶</button>
      </div>
      <div class="field">Energy</div>${scale("energy", day.energy)}
      <div class="field">Mood</div>${scale("mood", day.mood)}`,
  };

  const steps = todaySteps(key).map(st => {
    const open = st.alwaysOpen || openSteps.has(st.id);
    const done = state[st.id];
    const head = `
      <span class="step-icon">${icon(done ? "check" : st.icon)}</span>
      <span class="step-title">${st.title}<small id="sum-${st.id}">${esc(stepSummary(st.id, key))}</small></span>
      ${st.alwaysOpen ? "" : `<span class="chev">${icon("chevron")}</span>`}`;
    return `
      <section class="step ${done ? "done" : ""} ${open ? "open" : ""}" id="step-${st.id}">
        ${st.alwaysOpen ? `<div class="step-head">${head}</div>` : `<button class="step-head" data-action="toggle.${st.id}" aria-expanded="${open}">${head}</button>`}
        ${open ? `<div class="step-body">${bodies[st.id]}</div>` : ""}
      </section>`;
  }).join("");

  screen.innerHTML = `
    <header class="hero">
      <div class="hero-nav">
        <button class="icon-btn" data-action="prev" aria-label="Previous day">‹</button>
        <div class="hero-date">${isToday ? "Today" : "Looking back"}<span>${niceDate(key)}</span></div>
        <button class="icon-btn" data-action="next" aria-label="Next day" ${isToday ? "disabled" : ""}>›</button>
      </div>
      <div class="hero-main">
        <div id="ring">${ringSVG(reqs)}</div>
        <div class="hero-plan">
          <div class="eyebrow">${counter}</div>
          <div class="plan-title">${plan.type === "rest" ? "Rest day" : plan.workout}</div>
          <div class="plan-other">${plan.type === "gym" ? "Gym · " : plan.type === "bjj" ? "BJJ · " : ""}${plan.other}</div>
          ${plan.floor ? `<span class="chip gold">Floor day</span>`
            : `<button class="chip ${day.hardDay ? "gold" : ""}" data-action="hardDay" aria-pressed="${day.hardDay}">${day.hardDay ? "Hard day · floor counts" : "Hard day?"}</button>`}
        </div>
      </div>
      <div id="kept-line">${keptLine(reqs)}</div>
      <svg class="ridge" viewBox="0 0 400 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 60 L0 44 L60 30 L95 40 L150 12 L190 32 L230 22 L290 46 L330 34 L400 48 L400 60 Z"/></svg>
    </header>

    ${n < 1 && isToday ? `<div class="banner calm">Practice week. Get used to logging. The 90 days start Monday 9 November.</div>` : ""}
    ${showNeverMissTwice ? `<div class="banner">Today counts. Never miss twice.</div>` : ""}

    <div class="steps">${steps}</div>
  `;
}

function keptLine(reqs) {
  const left = reqs.filter(r => !r.done).length;
  if (left === 0) return `<div class="kept">Day kept. You did what you said.</div>`;
  return `<div class="left">${left} to go to keep the day</div>`;
}

// Protein or calories: big number, bar, quick-add buttons.
function meter(field, label, value, target, unit, adds, pct) {
  const num = editing === field
    ? `<input type="number" inputmode="numeric" id="edit-${field}" data-field="${field}" value="${value}" aria-label="${label}">`
    : `<button class="big-num" data-action="set.${field}" aria-label="Type ${label.toLowerCase()}">${value.toLocaleString("en-GB")}</button>`;
  const left = Math.max(0, target - value);
  return `
    <div class="meter">
      <div class="meter-head">
        <span class="meter-label">${label}<small>${left ? `${left.toLocaleString("en-GB")} ${unit} to go` : "Target hit"}</small></span>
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
// close). Instead we only update the ring, the summaries and ticks.
function updateLive() {
  const reqs = requirements(data, viewKey);
  const ring = document.getElementById("ring");
  if (!ring) return;
  ring.innerHTML = ringSVG(reqs);
  document.getElementById("kept-line").innerHTML = keptLine(reqs);
  const state = stepState(viewKey);
  todaySteps(viewKey).forEach(st => {
    const box = document.getElementById("step-" + st.id);
    box.classList.toggle("done", state[st.id]);
    box.querySelector(".step-icon").innerHTML = icon(state[st.id] ? "check" : st.icon);
    document.getElementById("sum-" + st.id).textContent = stepSummary(st.id, viewKey);
  });
}

// ---------------------------------------------------------------
// Placeholder screens (built in the next steps)
// ---------------------------------------------------------------
function renderSoon(title, step) {
  screen.innerHTML = `<div class="top"><h1>${title}</h1></div>
    <section class="card"><div class="muted">Coming in step ${step}.</div></section>`;
}

// Review tab: the Sunday review form comes in step 5. Backup lives here,
// because Sunday is backup day.
function renderReview() {
  screen.innerHTML = `<div class="top"><h1>Sunday review</h1></div>
    <section class="card"><div class="muted">The review form is coming next. For now, use "Copy my week for Claude" on the Week tab.</div></section>
    ${backupCard()}`;
}

function render() {
  document.querySelectorAll(".tabs button").forEach(b => {
    b.classList.toggle("active", b.dataset.tab === tab);
    b.setAttribute("aria-current", b.dataset.tab === tab ? "page" : "false");
  });
  if (tab === "today") renderToday();
  else if (tab === "week") { weekViewStart = mondayOf(todayKey()); renderWeek(); }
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
  const day = getDay(data, viewKey);
  const before = stepState(viewKey);

  if (what !== "set") editing = null;
  if (what === "prev" || what === "next") {
    viewKey = addDays(viewKey, what === "prev" ? -1 : 1);
    undoStack = []; openSteps = null;
    renderToday();
    return;
  }
  if (what === "toggle") {
    openSteps.has(a) ? openSteps.delete(a) : openSteps.add(a);
    renderToday();
    return;
  }
  if (what === "hardDay") day.hardDay = !day.hardDay;
  else if (what === "eveningJournal") day.eveningJournal = !day.eveningJournal;
  else if (what === "ritual") day.ritual[a] = !day.ritual[a];
  else if (what === "copy") day.copy[a] = !day.copy[a];
  else if (what === "training") day.training = day.training === a ? "" : a;   // tap again to clear
  else if (what === "scale") day[a] = day[a] === Number(b) ? null : Number(b);
  else if (what === "add") {
    day[a] += Number(b);
    undoStack.push({ field: a, amount: Number(b) });
    toast(`+${b} ${a === "protein" ? "g protein" : a === "calories" ? "kcal" : "min learning"}`);
  }
  else if (what === "undo") {
    // Take back the most recent quick-add for this field.
    const i = undoStack.map(u => u.field).lastIndexOf(a);
    if (i === -1) return toast("Nothing to undo");
    day[a] = Math.max(0, day[a] - undoStack[i].amount);
    undoStack.splice(i, 1);
  }
  else if (what === "set") {
    // Show a number field in place of the number (pop-up boxes don't work everywhere).
    editing = a;
    renderToday();
    const input = document.getElementById("edit-" + a);
    input.focus(); input.select();
    return;
  }
  saveData(data);

  // A step just got finished? Fold it shut and open the next one.
  const after = stepState(viewKey);
  const finished = todaySteps(viewKey).filter(st => !st.alwaysOpen && !before[st.id] && after[st.id]);
  if (finished.length) {
    finished.forEach(st => openSteps.delete(st.id));
    const next = nextStep(viewKey);
    if (next) openSteps.add(next);
    toast(requirements(data, viewKey).every(r => r.done) ? "Day kept." : `${finished[0].title} done`);
  }
  const scrollY = window.scrollY;
  renderToday();
  window.scrollTo(0, scrollY);
});

// Typing: save every keystroke, only refresh the live parts.
screen.addEventListener("input", e => {
  const field = e.target.dataset.field;
  if (!field) return;
  const day = getDay(data, viewKey);
  if (field.startsWith("journal.")) day.journal[field.split(".")[1]] = e.target.value;
  else if (e.target.type === "number") day[field] = e.target.value === "" ? null : Number(e.target.value);
  else day[field] = e.target.value;
  if (field === "protein" || field === "calories") day[field] = Math.max(0, Math.round(day[field] || 0));
  saveData(data);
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
  if (tab === "today") { viewKey = todayKey(); openSteps = null; }
  render();
  window.scrollTo(0, 0);
});

// Draw icons into the tab bar.
document.querySelectorAll(".tabs button").forEach(b => {
  const name = { today: "sun", week: "grid", goals: "mountain", review: "book" }[b.dataset.tab];
  b.insertAdjacentHTML("afterbegin", icon(name));
});

// If the app stays open past midnight, jump to the new day when you come back.
let lastSeenToday = todayKey();
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && todayKey() !== lastSeenToday) {
    lastSeenToday = todayKey();
    viewKey = lastSeenToday;
    openSteps = null;
    render();
  }
});

render();
