// review.js — the Sunday review: three questions about the week,
// a short snapshot of the numbers, and a history of past reviews.
// One review per week, stored in data.reviews with the week's Monday.

let reviewWeek = null;   // Monday of the week being reviewed

// Which week to review by default: on Sunday it's this week,
// on any other day it's last week (you review a finished week).
function defaultReviewWeek() {
  const today = todayKey();
  const monday = mondayOf(today);
  return keyToDate(today).getDay() === 0 ? monday : addDays(monday, -7);
}

// Read-only: the saved review for that week, or a blank one that is NOT saved.
function findReview(monday) {
  return data.reviews.find(x => x.weekStart === monday)
    || { weekStart: monday, wentWell: "", avoided: "", adjustment: "", done: false };
}
// For changes: the saved review for that week, created if needed.
function getReview(monday) {
  let r = data.reviews.find(x => x.weekStart === monday);
  if (!r) {
    r = { weekStart: monday, wentWell: "", avoided: "", adjustment: "", done: false };
    data.reviews.push(r);
  }
  return r;
}
function hasText(r) {
  return Boolean((r.wentWell + r.avoided + r.adjustment).trim());
}

// The adjustment from the most recent finished review before `key`.
// Shown on the Today screen as this week's focus.
function currentFocus(key) {
  const done = data.reviews
    .filter(r => r.done && r.adjustment.trim() && r.weekStart < mondayOf(key))
    .sort((a, b) => (a.weekStart < b.weekStart ? 1 : -1));
  return done.length ? done[0].adjustment.trim() : "";
}

function renderReview() {
  if (!reviewWeek) reviewWeek = defaultReviewWeek();
  const monday = reviewWeek;
  const r = findReview(monday);
  const st = weekStats(monday);
  const keptPct = st.days.length ? Math.round((st.kept.length / st.days.length) * 100) : 0;
  const isNewest = monday >= mondayOf(todayKey());
  const n7 = programDay(data, st.keys[6]);

  const past = data.reviews
    .filter(x => x.weekStart !== monday && hasText(x))
    .sort((a, b) => (a.weekStart < b.weekStart ? 1 : -1));

  screen.innerHTML = `
    <div class="top">
      <button class="icon-btn" data-rv="prev" aria-label="Previous week">‹</button>
      <h1>Sunday review<span class="sub">${shortDate(monday)} – ${shortDate(st.keys[6])}${n7 < 1 ? " · practice run" : ""}</span></h1>
      <button class="icon-btn" data-rv="next" aria-label="Next week" ${isNewest ? "disabled" : ""}>›</button>
    </div>

    ${backupNudge()}

    <section class="card">
      <h2>The week in numbers</h2>
      <div class="stats">
        <div><b>${st.kept.length}/${st.days.length}</b><span>days kept · ${keptPct}%</span></div>
        <div><b>${fmt(st.averages.protein)}</b><span>protein g/day</span></div>
        <div><b>${st.weightChange === null ? "–" : (st.weightChange >= 0 ? "+" : "") + fmt(st.weightChange, 1)}</b><span>kg this week</span></div>
      </div>
      <button class="btn primary" data-rv="copy" style="width:100%">Copy my week for Claude</button>
      <p class="note" style="margin-top:8px">Your answers below are included in the copied text.</p>
    </section>

    ${gymWeekCard(monday)}

    <section class="card review-form">
      <h2>Three questions ${r.done ? `<span class="badge done-badge">Reviewed</span>` : ""}</h2>
      <label class="field" for="rv-wentWell">What went well?</label>
      <textarea id="rv-wentWell" data-review="wentWell" rows="3" placeholder="Wins, habits that held, moments you're proud of">${esc(r.wentWell)}</textarea>
      <label class="field" for="rv-avoided">What did I avoid?</label>
      <textarea id="rv-avoided" data-review="avoided" rows="3" placeholder="Be honest. What did you skip or put off, and why?">${esc(r.avoided)}</textarea>
      <label class="field" for="rv-adjustment">One adjustment for next week</label>
      <textarea id="rv-adjustment" data-review="adjustment" rows="2" placeholder="One small, concrete change">${esc(r.adjustment)}</textarea>
      <button class="btn ${r.done ? "" : "primary"}" data-rv="finish" style="width:100%;margin-top:12px">${r.done ? "Save changes" : "Finish review"}</button>
      <p class="note" style="margin-top:8px">${r.done ? `Reviewed on ${shortDate(r.reviewedOn || monday)}. Changes save as you type.` : "Your adjustment shows on the Today screen all next week."}</p>
    </section>

    ${past.length ? `
    <section class="card">
      <h2>Past reviews</h2>
      ${past.map(p => {
        const ps = weekStats(p.weekStart);
        const pct = ps.days.length ? Math.round((ps.kept.length / ps.days.length) * 100) : 0;
        return `
        <details class="past">
          <summary><span>${shortDate(p.weekStart)} – ${shortDate(addDays(p.weekStart, 6))}</span><span class="muted">${ps.kept.length}/${ps.days.length} kept · ${pct}%</span></summary>
          ${p.wentWell.trim() ? `<div class="qa"><b>Went well</b>${esc(p.wentWell)}</div>` : ""}
          ${p.avoided.trim() ? `<div class="qa"><b>Avoided</b>${esc(p.avoided)}</div>` : ""}
          ${p.adjustment.trim() ? `<div class="qa"><b>Adjustment</b>${esc(p.adjustment)}</div>` : ""}
          <button class="btn" data-rv="open" data-week="${p.weekStart}" style="width:100%;margin-top:10px">Open this review</button>
        </details>`;
      }).join("")}
    </section>` : ""}

    ${settingsCard()}

    ${backupCard()}
  `;
}

// Typing: save as you go (no button needed), no redraw so the keyboard stays.
document.getElementById("screen").addEventListener("input", e => {
  const f = e.target.dataset.review;
  if (!f) return;
  getReview(reviewWeek)[f] = e.target.value;
  saveData(data);
});

document.getElementById("screen").addEventListener("click", e => {
  const el = e.target.closest("[data-rv]");
  if (!el) return;
  const what = el.dataset.rv;
  if (what === "prev") reviewWeek = addDays(reviewWeek, -7);
  else if (what === "next") reviewWeek = addDays(reviewWeek, 7);
  else if (what === "open") reviewWeek = el.dataset.week;
  else if (what === "copy") { weekViewStart = reviewWeek; return copyWeek(); }
  else if (what === "finish") {
    // Tapping again only re-saves; it never takes the review back to unfinished.
    if (!hasText(findReview(reviewWeek))) return toast("Answer at least one question first");
    const r = getReview(reviewWeek);
    if (r.done) toast("Changes saved");
    else { r.done = true; r.reviewedOn = todayKey(); toast("Review saved. New week, fresh start."); }
    saveData(data);
  }
  renderReview();
  window.scrollTo(0, 0);
});

// ---------------------------------------------------------------
// Gym week: workouts, routine, weight trend, PRs, sleep, pain, course
// ---------------------------------------------------------------
function gymWeekStats(monday) {
  const keys = weekKeys(monday), sunday = keys[6];
  const end = sunday < todayKey() ? sunday : todayKey();
  const inWeek = s => s.date >= monday && s.date <= sunday;
  const sessions = data.gym.sessions.filter(s => s.finished && inWeek(s));
  const planned = PROGRAM ? keys.filter(k => workoutFor(k)).length : 0;
  const counted = keys.filter(k => k <= todayKey());
  const routine = counted.filter(k => data.days[k] && data.days[k].routineDone).length;
  const vals = f => counted.map(k => data.days[k] && data.days[k][f]).filter(v => v !== null && v !== undefined && v !== "" && !isNaN(v)).map(Number);
  const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  // PRs: best set this week beats every earlier best of that exercise.
  const prs = [];
  const names = new Set();
  sessions.forEach(s => s.exercises.forEach(e => { if (e.sets.length) names.add(e.name); }));
  names.forEach(name => {
    const hist = historyFor(name);
    const before = hist.filter(h => h.date < monday).flatMap(h => h.sets);
    const now = hist.filter(h => h.date >= monday && h.date <= sunday).flatMap(h => h.sets);
    const b = bestSet(now);
    if (b && before.length && e1rm(b) > e1rm(bestSet(before))) prs.push({ name, set: b });
  });
  const a0 = avg7(end), a1 = avg7(addDays(end, -7));
  const acts = data.gym.courseActions.filter(a => a.date >= monday && a.date <= sunday);
  return {
    sessions: sessions.length, planned, routine, routineOf: counted.length, streak: routineStreak(),
    avgWeight: a0, weightChange: a0 !== null && a1 !== null ? a0 - a1 : null,
    prs, sleep: mean(vals("sleep")), pain: mean(vals("pain")),
    actionsDone: acts.filter(a => a.done).length, actions: acts.length,
  };
}
function gymWeekCard(monday) {
  if (!PROGRAM) return "";
  const g = gymWeekStats(monday);
  return `
    <section class="card">
      <h2>Training week</h2>
      <div class="stats">
        <div><b>${g.sessions}/${g.planned}</b><span>workouts</span></div>
        <div><b>${g.routine}/${g.routineOf}</b><span>routine · ${g.streak}-day streak</span></div>
        <div><b>${signed(g.weightChange)}</b><span>kg/week (7-day avg)</span></div>
        <div><b>${fmt(g.sleep, 1)}</b><span>sleep h avg</span></div>
        <div><b>${fmt(g.pain, 1)}</b><span>neck pain avg</span></div>
        <div><b>${g.actionsDone}/${g.actions}</b><span>course actions</span></div>
      </div>
      ${g.prs.length ? `<div class="field">Personal records</div>${g.prs.map(p => `<div class="hrow"><span>${esc(p.name)}</span><b>${setText(p.set)}</b></div>`).join("")}` : `<p class="note">No new personal records this week.</p>`}
    </section>`;
}
function gymWeekText(monday) {
  if (!PROGRAM) return [];
  const g = gymWeekStats(monday);
  return ["", "TRAINING",
    `- Workouts: ${g.sessions}/${g.planned}`,
    `- Daily routine: ${g.routine}/${g.routineOf} days (streak ${g.streak})`,
    `- Weight 7-day avg: ${g.avgWeight === null ? "–" : fmt(g.avgWeight, 1) + " kg"} (${signed(g.weightChange)} kg/week; goal +0.2–0.4)`,
    `- Sleep avg: ${fmt(g.sleep, 1)} h · Neck/levator pain avg: ${fmt(g.pain, 1)}/10`,
    `- Course actions done: ${g.actionsDone}/${g.actions}`,
    `- PRs: ${g.prs.length ? g.prs.map(p => `${p.name} ${setText(p.set)}`).join("; ") : "none"}`];
}
