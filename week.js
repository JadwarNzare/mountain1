// week.js — the Week screen: 7-day grid, averages, weight trend,
// and the "Copy my week for Claude" summary.
// Weeks run Monday → Sunday. Uses helpers from data.js and app.js.

let weekViewStart = null;   // Monday of the week being shown

function mondayOf(key) {
  const offset = (keyToDate(key).getDay() + 6) % 7;   // Mon=0 ... Sun=6
  return addDays(key, -offset);
}
function weekKeys(monday) {
  return [0, 1, 2, 3, 4, 5, 6].map(i => addDays(monday, i));
}
function shortDate(key) {
  return keyToDate(key).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}
function avg(nums) {
  return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
}
function fmt(n, digits = 0) {
  return n === null ? "–" : n.toLocaleString("en-GB", { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

// ---------------------------------------------------------------
// Crunch the numbers for one week (used by the screen AND the copy text)
// ---------------------------------------------------------------
function weekStats(monday) {
  const today = todayKey();
  const keys = weekKeys(monday);
  const counted = keys.filter(k => k <= today);          // days that have happened (incl. today)
  const days = counted.map(k => ({ key: k, day: readDay(data, k), reqs: requirements(data, k), plan: planFor(k) }));

  const kept = days.filter(d => d.reqs.every(r => r.done));
  const floorDays = days.filter(d => isFloorDay(d.key, d.day));
  const hardDays = days.filter(d => d.day.hardDay);

  // Habit rates: how many of the counted days each requirement was met.
  const habitIds = ["ritual", "training", "protein", "calories", "copy", "evening"];
  const habitNames = { ritual: "Morning ritual", training: "Training", protein: "Protein target", calories: "Calorie target", copy: "Copywriting", evening: "Evening journal" };
  const habits = habitIds.map(id => {
    // Training only counts days where training was planned (rest days aren't "earned").
    const pool = id === "training" ? days.filter(d => d.plan.type !== "rest") : days;
    const done = pool.filter(d => d.reqs.find(r => r.id === id).done).length;
    return { id, name: habitNames[id], done, of: pool.length };
  });

  // Averages. Food counts every day (0 if nothing logged — be honest).
  // Sleep/energy/mood only over days you filled them in.
  const nums = f => days.map(d => d.day[f]).filter(v => v !== null && v !== "" && !isNaN(v)).map(Number);
  const averages = {
    protein: days.length ? avg(days.map(d => d.day.protein)) : null,
    calories: days.length ? avg(days.map(d => d.day.calories)) : null,
    sleep: avg(nums("sleep")),
    energy: avg(nums("energy")),
    mood: avg(nums("mood")),
    learning: days.length ? avg(days.map(d => d.day.learningMin)) : null,
  };

  // Weight: last weigh-in this week vs last weigh-in before this week.
  const allWeights = Object.keys(data.days).sort()
    .filter(k => data.days[k].weight)
    .map(k => ({ key: k, kg: Number(data.days[k].weight) }));
  const before = allWeights.filter(w => w.key < monday).pop();
  const thisWeek = allWeights.filter(w => w.key >= monday && w.key <= keys[6]);
  const latest = thisWeek[thisWeek.length - 1];
  const start = before || thisWeek[0];
  const weightChange = latest && start && latest !== start ? latest.kg - start.kg : null;

  const copyCount = { read: 0, write: 0, idea: 0 };
  days.forEach(d => ["read", "write", "idea"].forEach(t => { if (d.day.copy[t]) copyCount[t]++; }));

  return { keys, days, kept, floorDays, hardDays, habits, averages, allWeights, start, latest, weightChange, copyCount };
}

// ---------------------------------------------------------------
// Screen
// ---------------------------------------------------------------
function renderWeek() {
  if (!weekViewStart) weekViewStart = mondayOf(todayKey());
  const monday = weekViewStart;
  const st = weekStats(monday);
  const isThisWeek = monday === mondayOf(todayKey());
  const n1 = programDay(data, monday), n7 = programDay(data, st.keys[6]);
  const s = data.settings;
  const pctKept = st.days.length ? Math.round((st.kept.length / st.days.length) * 100) : 0;

  // Weekday labels for the grid header.
  const head = st.keys.map(k => `<div class="gh ${k === todayKey() ? "now" : ""}">${"MTWTFSS"[(keyToDate(k).getDay() + 6) % 7]}</div>`).join("");

  // One grid row per habit. ● = done, ○ = not yet, faint = future.
  const rowIds = [["ritual", "Ritual"], ["training", "Training"], ["protein", "Protein"], ["calories", "Calories"], ["copy", "Copy"], ["evening", "Evening"]];
  const rows = rowIds.map(([id, label]) => {
    const cells = st.keys.map(k => {
      if (k > todayKey()) return `<div class="gc future"></div>`;
      if (id === "training" && planFor(k).type === "rest") return `<div class="gc rest">rest</div>`;
      const done = requirements(data, k).find(r => r.id === id).done;
      return `<div class="gc ${done ? "on" : ""}"></div>`;
    }).join("");
    return `<div class="gl">${label}</div>${cells}`;
  }).join("");
  const keptRow = st.keys.map(k => {
    if (k > todayKey()) return `<div class="gc future"></div>`;
    const floor = isFloorDay(k, readDay(data, k));
    return `<div class="gc kept-cell ${isKept(data, k) ? "on" : ""}">${floor ? "F" : ""}</div>`;
  }).join("");

  const a = st.averages;
  screen.innerHTML = `
    <div class="top">
      <button class="icon-btn" data-wk="prev" aria-label="Previous week">‹</button>
      <h1>${isThisWeek ? "This week" : "Week"}<span class="sub">${shortDate(monday)} – ${shortDate(st.keys[6])}${n7 >= 1 ? ` · Day ${Math.max(1, n1)}–${Math.min(90, n7)}` : " · practice run"}</span></h1>
      <button class="icon-btn" data-wk="next" aria-label="Next week" ${isThisWeek ? "disabled" : ""}>›</button>
    </div>

    <section class="card">
      <div class="score">
        <div class="num">${st.kept.length}/${st.days.length}</div>
        <div><b>days kept · ${pctKept}%</b>
          <div class="muted">${st.floorDays.length} floor day${st.floorDays.length === 1 ? "" : "s"}${st.hardDays.length ? ` (${st.hardDays.length} marked hard)` : ""}</div></div>
      </div>
      <button class="btn primary" data-wk="copy" style="width:100%;margin-top:14px">Copy my week for Claude</button>
    </section>

    <section class="card">
      <h2>7-day grid</h2>
      <div class="grid"><div></div>${head}${rows}<div class="gl"><b>Kept</b></div>${keptRow}</div>
      <div class="muted" style="margin-top:8px">● done · F = floor day</div>
    </section>

    <section class="card">
      <h2>Averages</h2>
      <div class="stats">
        <div><b>${fmt(a.protein)}</b><span>protein g / ${s.proteinTarget}</span></div>
        <div><b>${fmt(a.calories)}</b><span>kcal / ${fmt(avg(st.days.map(d => calorieTargetFor(d.key))))}</span></div>
        <div><b>${fmt(a.sleep, 1)}</b><span>sleep h</span></div>
        <div><b>${fmt(a.energy, 1)}</b><span>energy</span></div>
        <div><b>${fmt(a.mood, 1)}</b><span>mood</span></div>
        <div><b>${fmt(a.learning)}</b><span>learning min/day</span></div>
      </div>
      ${st.habits.map(h => `
        <div class="hrow"><span>${h.name}</span><span>${h.done}/${h.of}</span></div>
        <div class="bar thin"><div style="width:${h.of ? Math.round(h.done / h.of * 100) : 0}%"></div></div>`).join("")}
    </section>

    <section class="card">
      <h2>Weight trend <span class="muted" style="text-transform:none;letter-spacing:0">goal +0.25–0.5 kg/week</span></h2>
      ${weightChart(st.allWeights)}
      <div style="margin-top:8px">${st.latest
        ? `Now <b>${fmt(st.latest.kg, 1)} kg</b>${st.weightChange !== null ? ` · ${st.weightChange >= 0 ? "+" : ""}${fmt(st.weightChange, 1)} kg since ${shortDate(st.start.key)}` : ""}`
        : `<span class="muted">No weigh-in this week yet. Log weight on the Today screen a few mornings a week.</span>`}</div>
    </section>
  `;
}

// Simple SVG line chart of the last 12 weigh-ins.
function weightChart(weights) {
  const pts = weights.slice(-12);
  if (pts.length < 2) return `<div class="muted">The line appears after 2 weigh-ins.</div>`;
  const W = 320, H = 110, pad = 14;
  const kgs = pts.map(p => p.kg);
  const lo = Math.min(...kgs) - 0.3, hi = Math.max(...kgs) + 0.3;
  const x = i => pad + (i * (W - 2 * pad)) / (pts.length - 1);
  const y = kg => H - pad - ((kg - lo) / (hi - lo)) * (H - 2 * pad);
  const line = pts.map((p, i) => `${x(i).toFixed(1)},${y(p.kg).toFixed(1)}`).join(" ");
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Weight trend">
    <polyline points="${line}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
    ${pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.kg)}" r="3.5" fill="var(--accent)"/>`).join("")}
    <text x="${pad}" y="11" class="axis">${fmt(Math.max(...kgs), 1)}</text>
    <text x="${pad}" y="${H - 2}" class="axis">${fmt(Math.min(...kgs), 1)}</text>
  </svg>`;
}

// ---------------------------------------------------------------
// "Copy my week for Claude" — plain text for the Sunday review
// ---------------------------------------------------------------
function weekSummaryText(monday) {
  const st = weekStats(monday);
  const s = data.settings, a = st.averages;
  const n1 = programDay(data, monday), n7 = programDay(data, st.keys[6]);
  const L = [];
  L.push(`MOUNTAIN 1 — WEEK ${shortDate(monday)} to ${shortDate(st.keys[6])}` + (n7 >= 1 ? ` (Day ${Math.max(1, n1)}–${Math.min(90, n7)} of 90)` : " (practice run)"));
  L.push(`Days counted: ${st.days.length}. Days kept: ${st.kept.length}/${st.days.length} (${st.days.length ? Math.round(st.kept.length / st.days.length * 100) : 0}%).`);
  L.push(`Floor days: ${st.floorDays.map(d => shortDate(d.key) + (d.day.hardDay ? " [marked hard]" : "")).join(", ") || "none"}.`);
  L.push("");
  L.push("HABITS");
  st.habits.forEach(h => L.push(`- ${h.name}: ${h.done}/${h.of}`));
  L.push(`- Copywriting by type: read ${st.copyCount.read}, write ${st.copyCount.write}, idea ${st.copyCount.idea}`);
  L.push("");
  L.push("AVERAGES");
  L.push(`- Protein: ${fmt(a.protein)} g/day (target ${s.proteinTarget})`);
  L.push(`- Calories: ${fmt(a.calories)} kcal/day (target ${fmt(avg(st.days.map(d => calorieTargetFor(d.key))))})`);
  L.push(`- Sleep: ${fmt(a.sleep, 1)} h · Energy: ${fmt(a.energy, 1)}/10 · Mood: ${fmt(a.mood, 1)}/10`);
  L.push(`- Learning: ${fmt(a.learning)} min/day`);
  L.push(st.latest
    ? `- Weight: ${st.start && st.start !== st.latest ? `${fmt(st.start.kg, 1)} → ` : ""}${fmt(st.latest.kg, 1)} kg${st.weightChange !== null ? ` (${st.weightChange >= 0 ? "+" : ""}${fmt(st.weightChange, 1)}; goal +0.25–0.5/week)` : ""}`
    : "- Weight: no weigh-in this week");
  L.push("");
  L.push("DAY BY DAY (what was missing on days not kept)");
  st.days.forEach(d => {
    const missing = d.reqs.filter(r => !r.done).map(r => r.label);
    const extra = [];
    if (d.day.protein || d.day.calories) extra.push(`${d.day.protein} g / ${d.day.calories} kcal`);
    if (d.day.training === "floor" && d.plan.type !== "rest") extra.push("short training");
    L.push(`- ${shortDate(d.key)}: ${missing.length ? "missing " + missing.join(", ") : "KEPT"}${extra.length ? " · " + extra.join(" · ") : ""}`);
  });
  const list = (title, f) => {
    const items = st.days.filter(d => (f(d) || "").trim()).map(d => `- ${shortDate(d.key)}: ${f(d).trim()}`);
    if (items.length) { L.push(""); L.push(title); items.forEach(i => L.push(i)); }
  };
  list("WINS", d => d.day.win);
  list("IDEAS", d => d.day.idea);
  list("WHO I CHOSE TO BECOME", d => d.day.journal.becoming || d.day.journal.who);
  list("BIG THREE (✓ = done)", d => {
    const j = d.day.journal;
    const big = (j.big || []).map((t, i) => t.trim() ? `${j.bigDone[i] ? "✓" : "·"} ${t.trim()}` : "").filter(Boolean).join("  ");
    return big || j.priority;
  });
  list("REMINDERS", d => d.day.journal.reminder);
  gymWeekText(monday).forEach(l => L.push(l));
  // Add the Sunday review answers, if written.
  const r = data.reviews.find(x => x.weekStart === monday);
  if (r && (r.wentWell + r.avoided + r.adjustment).trim()) {
    L.push(""); L.push("MY REVIEW");
    if (r.wentWell.trim()) L.push(`- What went well: ${r.wentWell.trim()}`);
    if (r.avoided.trim()) L.push(`- What I avoided: ${r.avoided.trim()}`);
    if (r.adjustment.trim()) L.push(`- Adjustment for next week: ${r.adjustment.trim()}`);
  }
  return L.join("\n");
}

async function copyWeek() {
  const text = weekSummaryText(weekViewStart);
  try {
    await navigator.clipboard.writeText(text);
    toast("Copied. Paste it into Claude.");
  } catch (e) {
    // Fallback for browsers that block the clipboard: show the text to copy by hand.
    const box = document.createElement("section");
    box.className = "card";
    box.innerHTML = `<h2>Select all and copy</h2><textarea rows="12" style="width:100%"></textarea>`;
    box.querySelector("textarea").value = text;
    screen.prepend(box);
    box.querySelector("textarea").select();
    window.scrollTo(0, 0);
  }
}

// Taps on the Week screen
document.getElementById("screen").addEventListener("click", e => {
  const el = e.target.closest("[data-wk]");
  if (!el) return;
  const w = el.dataset.wk;
  if (w === "prev") weekViewStart = addDays(weekViewStart, -7);
  else if (w === "next") weekViewStart = addDays(weekViewStart, 7);
  else if (w === "copy") return copyWeek();
  renderWeek();
});
