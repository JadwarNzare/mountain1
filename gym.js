// gym.js — the Gym tab: start today's workout, log sets, rest timer,
// progression hints, swaps and history per exercise.
// The workouts come from docs/program.json (PROGRAM, see data.js).
// The logs live in data.gym.sessions, apart from the program.

let gymView = "home";       // "home" | "workout" | "history"
let gymHistoryName = null;  // which exercise the history screen shows
let gymSwapOpen = false;    // the swap list in workout mode
let gymEntry = null;        // the set being entered: { kg, reps, rir }
let gymDelete = null;       // index of a logged set waiting for "tap again to delete"

const gymScreen = document.getElementById("screen");

// Other files add to the Gym tab here (track.js, course.js):
// GYM_CARDS: functions that return a card for the Gym home screen.
// GYM_VIEWS: extra screens, by name, opened with gymView = name.
const GYM_CARDS = [];
const GYM_VIEWS = {};

// ---------------------------------------------------------------
// Program helpers
// ---------------------------------------------------------------
function workoutDef(id) {
  return PROGRAM && PROGRAM.workouts[id] ? { id, ...PROGRAM.workouts[id] } : null;
}
function mediaFor(name) {
  return (PROGRAM && PROGRAM.media && PROGRAM.media[name]) || null;
}
function weightStep(spec) {
  return spec.step_kg || (PROGRAM.training_rules && PROGRAM.training_rules.weight_step_kg) || 2.5;
}
function hasRange(spec) {
  return Array.isArray(spec.reps) && spec.reps.length === 2;
}
function repsText(spec) {
  if (spec.reps_text) return spec.reps_text;
  const r = hasRange(spec) ? (spec.reps[0] === spec.reps[1] ? `${spec.reps[0]}` : `${spec.reps[0]}–${spec.reps[1]}`) : "";
  return r + (spec.per_side ? " per side" : "") + (spec.each_direction ? " each way" : "") + (spec.reps_text_alt ? ` or ${spec.reps_text_alt}` : "");
}
function restText(spec) {
  const [a, b] = spec.rest_s || [90, 90];
  const f = s => (s % 60 === 0 ? `${s / 60} min` : s > 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} min` : `${s} s`);
  if (a === b) return f(a);
  return a % 60 === 0 && b % 60 === 0 ? `${a / 60}–${b / 60} min` : `${a}–${b} s`;
}
function kgText(n) {
  return n === null || n === undefined ? "–" : Number(n).toLocaleString("en-GB", { maximumFractionDigits: 2 });
}
function setText(s) {
  return `${kgText(s.kg)} kg × ${s.reps ?? "–"}`;
}

// ---------------------------------------------------------------
// Sessions and history
// ---------------------------------------------------------------
function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function activeSession() {
  return data.gym.sessions.find(s => s.id === data.gym.active) || null;
}
function startWorkout(id) {
  const w = workoutDef(id);
  if (!w) return;
  // Resume an unfinished session of the same workout from today.
  const open = data.gym.sessions.find(s => s.date === todayKey() && s.workout === id && !s.finished);
  const session = open || {
    id: newId(), date: todayKey(), workout: id, started: Date.now(), finished: null, idx: 0,
    exercises: w.exercises.map((e, slot) => ({ slot, name: e.name, sets: [] })),
  };
  if (!open) data.gym.sessions.push(session);
  data.gym.active = session.id;
  saveData(data);
  gymView = "workout"; gymEntry = null; gymSwapOpen = false;
}
// The program's exercise for a slot, with the name of the one actually done.
function slotSpec(session, i) {
  const w = workoutDef(session.workout);
  const def = (w && w.exercises[i]) || {};
  const spec = { ...def, planned: def.name, name: session.exercises[i].name };
  if (isDeloadWeek(session.date) && spec.sets) spec.sets = Math.ceil(spec.sets / 2);   // deload: half the sets
  return spec;
}

// ---------------------------------------------------------------
// Deload: every 6-8 weeks, or when a main lift drops 2 sessions in a row
// ---------------------------------------------------------------
function isDeloadWeek(key) { return data.gym.deloads.includes(mondayOf(key)); }
function deloadState() {
  const finished = data.gym.sessions.filter(s => s.finished).map(s => s.date).sort();
  if (!finished.length) return null;
  const last = data.gym.deloads.slice().sort().pop();
  const since = last && addDays(last, 7) > finished[0] ? addDays(last, 7) : finished[0];
  const weeks = Math.floor(daysBetween(since, todayKey()) / 7);
  const [lo] = (PROGRAM.training_rules && PROGRAM.training_rules.deload_every_weeks) || [6, 8];
  // Main lifts whose best set went down twice in a row.
  const lifts = ((PROGRAM.tracking && PROGRAM.tracking.main_lifts) || []).filter(name => {
    const h = historyFor(name).slice(0, 3).map(x => e1rm(bestSet(x.sets)));
    return h.length === 3 && h[0] < h[1] && h[1] < h[2];
  });
  return { weeks, due: weeks >= lo, lifts };
}
function deloadCard() {
  if (!PROGRAM) return "";
  if (isDeloadWeek(todayKey())) {
    return `<section class="card deload"><h2>Deload week</h2>
      <p class="note big-note">Half the sets on every exercise this week. Same weights, easy effort. Workout mode already shows the lower set count.</p>
      <button class="btn" data-g="deload-end">End the deload</button></section>`;
  }
  const st = deloadState();
  if (!st || (!st.due && !st.lifts.length) || (data.gym.deloadSnooze || "") > todayKey()) return "";
  return `<section class="card deload"><h2>Time to deload?</h2>
    <p class="note big-note">${st.lifts.length ? `${esc(st.lifts.join(", "))} dropped 2 sessions in a row.` : `${st.weeks} weeks of training since the last deload.`}
    ${esc((PROGRAM.training_rules && PROGRAM.training_rules.deload) || "")}</p>
    <div class="choice"><button class="on" data-g="deload-start">Deload this week</button><button data-g="deload-snooze">Not now</button></div></section>`;
}
GYM_CARDS.push(deloadCard);

// All earlier logs of one exercise (by the name actually done), newest first.
function historyFor(name, excludeId = null) {
  const out = [];
  data.gym.sessions.forEach(s => {
    if (s.id === excludeId) return;
    s.exercises.forEach(e => {
      if (e.name === name && e.sets.length) out.push({ date: s.date, started: s.started, workout: s.workout, sets: e.sets });
    });
  });
  return out.sort((a, b) => (b.started || 0) - (a.started || 0));
}
// Estimated 1-rep max, to compare sets of different reps.
function e1rm(s) { return (Number(s.kg) || 0) * (1 + (Number(s.reps) || 0) / 30); }
function bestSet(sets) {
  return sets.reduce((best, s) => (!best || e1rm(s) > e1rm(best) ? s : best), null);
}

// Prefill: this session's last set, else the same set from last time.
function prefill(session, i) {
  const ex = session.exercises[i];
  const spec = slotSpec(session, i);
  if (ex.sets.length) { const l = ex.sets[ex.sets.length - 1]; return { kg: l.kg, reps: l.reps, rir: l.rir }; }
  const last = historyFor(ex.name, session.id)[0];
  if (last) { const s = last.sets[0]; return { kg: s.kg, reps: s.reps, rir: s.rir }; }
  return { kg: null, reps: hasRange(spec) ? spec.reps[0] : null, rir: spec.type === "compound" ? 2 : 1 };
}
// What the same set number was last time (for the "last time" line).
function lastTimeSet(session, i, n) {
  const last = historyFor(session.exercises[i].name, session.id)[0];
  return last ? last.sets[n] || null : null;
}

// Double progression: all sets at the top of the range → add weight.
function progressionHint(session, i) {
  const spec = slotSpec(session, i);
  const last = historyFor(spec.name, session.id)[0];
  if (!last) {
    return `First time: pick a weight you can lift for ${repsText(spec)} reps, stopping ${spec.type === "compound" ? "1–3" : "0–1"} reps before failure.`;
  }
  const line = last.sets.map(s => setText(s)).join(" · ");
  if (!hasRange(spec)) return `Last time: ${line}. Beat it by a little.`;
  const top = spec.reps[1];
  const allTop = last.sets.length >= (spec.sets || 1) && last.sets.every(s => Number(s.reps) >= top);
  if (allTop) {
    const kg = Math.max(...last.sets.map(s => Number(s.kg) || 0));
    const next = Math.round((kg + weightStep(spec)) * 100) / 100;
    return `<b>Go up: ${kgText(next)} kg.</b> Every set hit ${top} last time. Start near ${spec.reps[0]} reps.`;
  }
  return `<b>Beat last time:</b> ${line}`;
}

// ---------------------------------------------------------------
// Screens
// ---------------------------------------------------------------
function renderGym() {
  document.body.classList.toggle("in-workout", gymView === "workout");
  if (!PROGRAM) {
    gymScreen.innerHTML = `<div class="top"><h1>Gym</h1></div>
      <section class="card"><p class="note">Loading your program… Open the app once with signal so it can save the program on this phone.</p></section>`;
    return;
  }
  if (gymView === "workout" && activeSession()) return renderWorkout();
  if (gymView === "history" && gymHistoryName) return renderHistory();
  if (GYM_VIEWS[gymView]) return GYM_VIEWS[gymView]();
  gymView = "home";
  renderGymHome();
}

function renderGymHome() {
  const key = todayKey();
  const pd = programWeekDay(key);
  const w = workoutFor(key);
  const act = activeSession();
  const others = Object.keys(PROGRAM.workouts).filter(id => !w || id !== w.id);
  const names = new Set();
  data.gym.sessions.forEach(s => s.exercises.forEach(e => { if (e.sets.length) names.add(e.name); }));

  gymScreen.innerHTML = `
    <div class="top"><h1>Gym<span class="sub">${esc(pd ? `${pd.day} · ${pd.type}` : "")}</span></h1></div>

    ${act ? `
      <button class="gym-continue" data-g="continue">
        <span class="eyebrow">In progress</span>
        <b>${esc(shortWorkoutName(workoutDef(act.workout) || { name: act.workout }))}</b>
        <small>Exercise ${act.idx + 1} of ${act.exercises.length} · tap to continue</small>
      </button>` : ""}

    ${w ? `
      <section class="card gym-today">
        <h2>Today's workout <span class="muted" style="text-transform:none;letter-spacing:0">${w.duration_min ? `${w.duration_min[0]}–${w.duration_min[1]} min` : ""}</span></h2>
        <div class="gym-title">${esc(w.name)}</div>
        ${w.notes ? `<p class="note">${esc(w.notes)}</p>` : ""}
        ${act && act.workout === w.id ? "" : `<button class="btn primary big" data-g="start.${w.id}">Start ${esc(shortWorkoutName(w))}</button>`}
        <ol class="ex-list">${w.exercises.map(e => `<li><span>${esc(e.name)}</span><small>${e.sets} × ${esc(repsText(e))}</small></li>`).join("")}</ol>
      </section>` : `
      <section class="card"><h2>Today</h2><p class="note big-note">No gym today${pd ? ` · ${esc(pd.type)}` : ""}. You can still start any workout below.</p></section>`}

    ${GYM_CARDS.map(f => f()).join("")}

    <section class="card">
      <h2>Other workouts</h2>
      <div class="gym-others">${others.map(id => `
        <button class="btn" data-g="start.${id}">${esc(shortWorkoutName(workoutDef(id)))}<small>${esc((workoutDef(id).name.split(" - ")[1]) || "")}</small></button>`).join("")}</div>
    </section>

    <section class="card">
      <h2>Exercise history</h2>
      ${names.size ? `<div class="hist-names">${[...names].sort().map(n => `
        <button class="hist-name" data-g="history" data-name="${esc(n)}"><span>${esc(n)}</span>${icon("chevron")}</button>`).join("")}</div>`
      : `<p class="note">Your logged sets show up here, per exercise.</p>`}
    </section>`;
}

function renderWorkout() {
  const session = activeSession();
  const w = workoutDef(session.workout);
  const i = Math.min(session.idx, session.exercises.length - 1);
  const ex = session.exercises[i];
  const spec = slotSpec(session, i);
  const media = mediaFor(ex.name) || mediaFor(spec.planned);
  const video = (ex.name === spec.planned && spec.video) || (media && media.video) || "";
  if (!gymEntry) gymEntry = prefill(session, i);
  const done = ex.sets.length;
  const target = spec.sets || 1;
  const isLast = i === session.exercises.length - 1;
  const totalSets = session.exercises.reduce((n, e) => n + e.sets.length, 0);
  const options = [spec.planned, ...(spec.alternatives || [])];
  const lastSame = lastTimeSet(session, i, done);

  gymScreen.innerHTML = `
    <div class="wo-head">
      <button class="icon-btn" data-g="home" aria-label="Back to Gym">‹</button>
      <div class="wo-title">${esc(shortWorkoutName(w || { name: session.workout }))}<small>${isDeloadWeek(session.date) ? "Deload · " : ""}Exercise ${i + 1} of ${session.exercises.length} · ${totalSets} sets logged</small></div>
      <button class="icon-btn" data-g="prev" aria-label="Previous exercise" ${i === 0 ? "disabled" : ""}>‹</button>
      <button class="icon-btn" data-g="next" aria-label="Next exercise" ${isLast ? "disabled" : ""}>›</button>
    </div>
    <div class="wo-dots" aria-hidden="true">${session.exercises.map((e, j) =>
      `<span class="${j === i ? "on" : ""} ${e.sets.length >= (slotSpec(session, j).sets || 1) ? "done" : ""}"></span>`).join("")}</div>

    <section class="card wo-card">
      ${media && media.images && media.images.length ? `
        <div class="ex-pics" aria-label="Picture of ${esc(ex.name)}">
          <img src="${esc(media.images[0])}" alt="${esc(ex.name)}: start position" loading="eager">
          ${media.images[1] ? `<img class="b" src="${esc(media.images[1])}" alt="${esc(ex.name)}: end position">` : ""}
        </div>` : ""}
      <div class="ex-name-row">
        <div class="ex-name">${esc(ex.name)}${ex.name !== spec.planned ? `<small>instead of ${esc(spec.planned)}</small>` : ""}</div>
        ${options.length > 1 ? `<button class="chip-btn" data-g="swap" aria-expanded="${gymSwapOpen}">Swap</button>` : ""}
      </div>
      ${gymSwapOpen ? `<div class="swap-list">${options.map(o => `
        <button class="check ${o === ex.name ? "on" : ""}" data-g="pick" data-name="${esc(o)}"><span class="box">${o === ex.name ? icon("check") : ""}</span><span class="check-label">${esc(o)}${o === spec.planned ? "<small>planned</small>" : ""}</span></button>`).join("")}
        <p class="note">Each exercise keeps its own history.</p></div>` : ""}
      <div class="ex-meta">
        <span><b>${target} × ${esc(repsText(spec))}</b>sets × reps</span>
        <span><b>${restText(spec)}</b>rest</span>
        <span><b>${spec.type === "compound" ? "1–3" : "0–1"}</b>RIR</span>
      </div>
      ${spec.muscles ? `<div class="muted">${esc(spec.muscles.join(", "))}</div>` : ""}
      ${spec.cues ? `<p class="cues">${esc(spec.cues)}</p>` : ""}
      ${i === 0 && w && w.notes ? `<p class="note">${esc(w.notes)}</p>` : ""}
      ${video ? `<a class="video-link" href="${esc(video)}" target="_blank" rel="noopener">Watch demo ↗</a>` : ""}
      <div class="hint">${progressionHint(session, i)}</div>
    </section>

    <section class="card log-card">
      ${ex.sets.length ? `<div class="sets">${ex.sets.map((s, j) => `
        <div class="set-row">
          <span class="set-n">${j + 1}</span>
          <span class="set-v">${setText(s)}${s.rir !== null && s.rir !== undefined ? ` <small>RIR ${s.rir}</small>` : ""}</span>
          <button class="set-del ${gymDelete === j ? "armed" : ""}" data-g="del.${j}" aria-label="Delete set ${j + 1}">${gymDelete === j ? "Delete?" : "×"}</button>
        </div>`).join("")}</div>` : ""}

      <div class="entry-title">Set ${done + 1}${done >= target ? " (extra)" : ` of ${target}`}${lastSame ? `<small>last time ${setText(lastSame)}</small>` : ""}</div>
      <div class="steppers">
        <div class="stepper">
          <button data-g="kg.-" aria-label="Less weight">−</button>
          <label><input type="text" inputmode="decimal" autocomplete="off" data-g-field="kg" value="${gymEntry.kg ?? ""}" placeholder="kg" aria-label="Weight in kg"><small>kg</small></label>
          <button data-g="kg.+" aria-label="More weight">+</button>
        </div>
        <div class="stepper">
          <button data-g="reps.-" aria-label="One rep less">−</button>
          <label><input type="text" inputmode="numeric" autocomplete="off" data-g-field="reps" value="${gymEntry.reps ?? ""}" placeholder="reps" aria-label="Reps"><small>${spec.reps_text && /m\b/.test(spec.reps_text) ? "m" : spec.reps_text && /time/.test(spec.reps_text) ? "sec" : "reps"}</small></label>
          <button data-g="reps.+" aria-label="One rep more">+</button>
        </div>
      </div>
      <div class="rir" role="group" aria-label="Reps in reserve">
        <span>RIR</span>${[0, 1, 2, 3, 4].map(n => `<button class="${gymEntry.rir === n ? "on" : ""}" data-g="rir.${n}" aria-pressed="${gymEntry.rir === n}">${n}${n === 4 ? "+" : ""}</button>`).join("")}
      </div>
      ${done >= target
        ? `<button class="btn primary big" data-g="${isLast ? "finish" : "next"}">${isLast ? "Finish workout" : "Next exercise ›"}</button>
           <button class="btn ghost" data-g="log">Log an extra set</button>`
        : `<button class="btn primary big" data-g="log">Log set ${done + 1} · ${kgText(gymEntry.kg)} kg × ${gymEntry.reps ?? "–"}</button>`}
    </section>

    <div class="wo-foot">
      <button class="btn ghost" data-g="history" data-name="${esc(ex.name)}">History</button>
      ${isLast && done >= target ? "" : `<button class="btn ghost" data-g="finish">Finish workout</button>`}
    </div>`;
}

function renderHistory() {
  const name = gymHistoryName;
  const hist = historyFor(name);
  const fromWorkout = Boolean(activeSession());
  gymScreen.innerHTML = `
    <div class="wo-head">
      <button class="icon-btn" data-g="${fromWorkout && gymHistoryBack === "workout" ? "back-workout" : "home"}" aria-label="Back">‹</button>
      <div class="wo-title">${esc(name)}<small>${hist.length} session${hist.length === 1 ? "" : "s"}</small></div>
    </div>
    ${typeof historyChart === "function" ? historyChart(hist) : ""}
    <section class="card">
      ${hist.length ? hist.map(h => {
        const b = bestSet(h.sets);
        return `<div class="hist-row">
          <div class="hist-date">${esc(shortDate(h.date))}<small>${esc(shortWorkoutName(workoutDef(h.workout) || { name: h.workout }))}</small></div>
          <div class="hist-sets">${h.sets.map(s => `${kgText(s.kg)}×${s.reps ?? "–"}`).join(" · ")}</div>
          <div class="hist-best">Best ${setText(b)}</div>
        </div>`;
      }).join("") : `<p class="note">No sets logged yet.</p>`}
    </section>`;
}
let gymHistoryBack = "home";

// ---------------------------------------------------------------
// Rest timer: a bar above the tabs. Uses the clock, not a counter,
// so it stays right when the phone sleeps or you switch apps.
// ---------------------------------------------------------------
let rest = null;       // { end, total }
let restTick = null;
let audioCtx = null;

function unlockAudio() {
  // iPhone only plays sound that was started from a tap, so we wake
  // the audio up when you log a set and use it when the timer ends.
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
  } catch (e) {}
}
function beep() {
  if (!audioCtx) return;
  [0, 0.25, 0.5].forEach(t => {
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.frequency.value = 880; o.type = "sine";
    g.gain.setValueAtTime(0.0001, audioCtx.currentTime + t);
    g.gain.exponentialRampToValueAtTime(0.4, audioCtx.currentTime + t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + t + 0.18);
    o.connect(g); g.connect(audioCtx.destination);
    o.start(audioCtx.currentTime + t); o.stop(audioCtx.currentTime + t + 0.2);
  });
}
function startRest(seconds) {
  rest = { end: Date.now() + seconds * 1000, total: seconds, rang: false };
  drawRest();
  clearInterval(restTick);
  restTick = setInterval(drawRest, 250);
}
function stopRest() {
  rest = null;
  clearInterval(restTick);
  document.getElementById("rest-timer")?.remove();
  document.body.classList.remove("resting");
}
function drawRest() {
  if (!rest) return;
  let el = document.getElementById("rest-timer");
  if (!el) {
    el = document.createElement("div");
    el.id = "rest-timer";
    el.setAttribute("role", "timer");
    el.innerHTML = `<div class="rt-bar"><div></div></div>
      <div class="rt-row"><div class="rt-time"></div>
      <button class="rt-btn" data-rest="add">+30 s</button>
      <button class="rt-btn" data-rest="skip">Skip</button></div>`;
    el.addEventListener("click", e => {
      const b = e.target.closest("[data-rest]");
      if (!b) return;
      if (b.dataset.rest === "add") { rest.end = Math.max(rest.end, Date.now()) + 30000; rest.total += 30; rest.rang = false; el.classList.remove("over"); drawRest(); }
      else stopRest();
    });
    document.body.appendChild(el);
    document.body.classList.add("resting");
  }
  const left = Math.max(0, Math.round((rest.end - Date.now()) / 1000));
  el.querySelector(".rt-time").innerHTML = left > 0
    ? `<small>Rest</small>${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`
    : `<small>Rest done</small>Go`;
  el.querySelector(".rt-bar div").style.width = `${100 - (left / rest.total) * 100}%`;
  if (left === 0 && !rest.rang) {
    rest.rang = true;
    el.classList.add("over");
    beep();
    buzz([300, 120, 300]);
    // Close by itself a little later.
    const was = rest;
    setTimeout(() => { if (rest === was) stopRest(); }, 6000);
  }
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) drawRest(); });

// ---------------------------------------------------------------
// Taps and typing on the Gym screen
// ---------------------------------------------------------------
gymScreen.addEventListener("click", e => {
  const el = e.target.closest("[data-g]");
  if (!el || tab !== "gym") return;
  const [what, arg] = el.dataset.g.split(".");
  const session = activeSession();
  if (what !== "del") gymDelete = null;

  if (what === "start") { startWorkout(arg); }
  else if (what === "continue" || what === "back-workout") { gymView = "workout"; gymEntry = null; }
  else if (what === "home") { gymView = "home"; }
  else if (what === "history") { gymHistoryBack = gymView; gymHistoryName = el.dataset.name; gymView = "history"; }
  else if (session && (what === "prev" || what === "next")) {
    session.idx = Math.max(0, Math.min(session.exercises.length - 1, session.idx + (what === "next" ? 1 : -1)));
    gymEntry = null; gymSwapOpen = false;
    saveData(data);
  }
  else if (what === "swap") gymSwapOpen = !gymSwapOpen;
  else if (what === "pick" && session) {
    const ex = session.exercises[session.idx];
    if (ex.sets.length && ex.name !== el.dataset.name) return toast("Delete this exercise's sets to swap");
    ex.name = el.dataset.name;
    gymSwapOpen = false; gymEntry = null;
    saveData(data);
  }
  else if ((what === "kg" || what === "reps") && session) {
    const spec = slotSpec(session, session.idx);
    const step = what === "kg" ? weightStep(spec) : 1;
    const v = (Number(gymEntry[what]) || 0) + (arg === "+" ? step : -step);
    gymEntry[what] = Math.max(0, Math.round(v * 100) / 100);
  }
  else if (what === "rir") gymEntry.rir = Number(arg);
  else if (what === "log" && session) {
    unlockAudio();
    const ex = session.exercises[session.idx];
    const spec = slotSpec(session, session.idx);
    if (gymEntry.reps === null || gymEntry.reps === "" || isNaN(gymEntry.reps)) return toast("Enter your reps first");
    ex.sets.push({ kg: gymEntry.kg === "" ? null : gymEntry.kg, reps: gymEntry.reps, rir: gymEntry.rir, t: Date.now() });
    saveData(data);
    buzz(15);
    const allDone = session.exercises.every((x, j) => x.sets.length >= (slotSpec(session, j).sets || 1));
    if (!allDone) startRest((spec.rest_s || [90])[0]);
  }
  else if (what === "del" && session) {
    const j = Number(arg);
    if (gymDelete !== j) { gymDelete = j; }
    else { session.exercises[session.idx].sets.splice(j, 1); gymDelete = null; gymEntry = null; saveData(data); }
  }
  else if (what === "finish" && session) { return finishWorkout(session); }
  else if (what === "deload-start") { data.gym.deloads.push(mondayOf(todayKey())); saveData(data); toast("Deload week: half the sets"); }
  else if (what === "deload-end") { data.gym.deloads = data.gym.deloads.filter(m => m !== mondayOf(todayKey())); saveData(data); }
  else if (what === "deload-snooze") { data.gym.deloadSnooze = addDays(todayKey(), 7); saveData(data); }

  const y = window.scrollY;
  renderGym();
  if (what === "log" || what === "kg" || what === "reps" || what === "rir" || what === "del" || what === "swap" || what === "pick") window.scrollTo(0, y);
  else window.scrollTo(0, 0);
});

gymScreen.addEventListener("input", e => {
  const f = e.target.dataset.gField;
  if (!f || !gymEntry) return;
  gymEntry[f] = parseNum(e.target.value);
  // Update the big button's text without redrawing (the keyboard stays open).
  const btn = gymScreen.querySelector('[data-g="log"].big');
  if (btn) btn.textContent = btn.textContent.replace(/·.*$/, `· ${kgText(gymEntry.kg)} kg × ${gymEntry.reps ?? "–"}`);
});

// End the workout. If it was today's, Training on the Today screen is ticked.
function finishWorkout(session) {
  const sets = session.exercises.reduce((n, e) => n + e.sets.length, 0);
  stopRest();
  if (!sets) {
    data.gym.sessions = data.gym.sessions.filter(s => s.id !== session.id);
    data.gym.active = null;
    saveData(data);
    gymView = "home";
    renderGym();
    return toast("Workout discarded (no sets)");
  }
  session.finished = Date.now();
  data.gym.active = null;
  gymView = "home"; gymEntry = null;
  const isToday = session.date === todayKey();
  tab = "today"; viewKey = todayKey(); sheet = null;
  document.body.classList.remove("in-workout");
  const before = snapshot();
  if (isToday) getDay(data, viewKey).training = "full";
  saveData(data);
  render();
  window.scrollTo(0, 0);
  if (isToday) rewardChange(before, { x: innerWidth / 2, y: innerHeight / 2 });
  // rewardChange cheers when Training gets ticked; otherwise cheer here.
  if (!isToday || before.state.training) cheer("Workout done", `${sets} sets logged. Eat your next meal.`, 0);
}
