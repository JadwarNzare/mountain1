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
