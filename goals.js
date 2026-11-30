// goals.js — the Goals screen: three 90-day goals with tasks
// (to do → doing → done) and the money target.

const STATUS_NEXT = { todo: "doing", doing: "done", done: "todo" };
const STATUS_LABEL = { todo: "To do", doing: "Doing", done: "Done" };
const STATUS_ORDER = { doing: 0, todo: 1, done: 2 };

function euro(n) {
  return n === null || n === undefined || isNaN(n) ? "–" : "€" + Math.round(n).toLocaleString("en-GB");
}

// ---------------------------------------------------------------
// Money maths (kept separate so it's easy to check)
// ---------------------------------------------------------------
// Returns what's left to save, months until the goal date, and
// how much to put aside each month to get there.
function moneyPlan(money, today) {
  const goal = Number(money.savingsGoal), saved = Number(money.saved) || 0;
  if (!goal) return null;
  const left = Math.max(0, goal - saved);
  const pct = Math.min(100, Math.round((saved / goal) * 100));
  if (left === 0) return { left, pct, reached: true };
  if (!money.goalDate) return { left, pct };
  const days = daysBetween(today, money.goalDate);
  if (days <= 0) return { left, pct, datePassed: true };
  const months = Math.max(days / 30.44, 1 / 30.44);
  const perMonth = left / Math.max(months, 1);   // under a month away: the rest this month
  return { left, pct, months, perMonth };
}

// ---------------------------------------------------------------
// Live progress line for each goal, taken from your daily logs
// ---------------------------------------------------------------
function goalProgress(id) {
  const start = data.settings.startDate, today = todayKey();
  const loggedKeys = Object.keys(data.days).filter(k => k >= start && k <= today).sort();

  if (id === "body") {
    const w = Object.keys(data.days).sort().filter(k => data.days[k].weight).map(k => ({ k, kg: Number(data.days[k].weight) }));
    if (w.length < 2) return w.length ? `Now ${fmt(w[0].kg, 1)} kg. Log more weigh-ins to see your rate.` : "Log your weight a few mornings a week.";
    const first = w[0], last = w[w.length - 1];
    const weeks = daysBetween(first.k, last.k) / 7;
    const rate = weeks >= 1 ? (last.kg - first.kg) / weeks : null;
    return `${fmt(first.kg, 1)} → ${fmt(last.kg, 1)} kg` + (rate !== null ? ` · ${rate >= 0 ? "+" : ""}${fmt(rate, 2)} kg/week` : "");
  }
  if (id === "craft") {
    const practised = loggedKeys.filter(k => { const c = data.days[k].copy || {}; return c.read || c.write || c.idea; }).length;
    const learn = loggedKeys.reduce((sum, k) => sum + (Number(data.days[k].learningMin) || 0), 0);
    const n = programDay(data, today);
    if (n < 1) return `The 90 days start ${startLabel(true)}.`;
    return `Copywriting practised ${practised} of ${Math.min(n, 90)} days · ${fmt(learn / 60, 1)} h learning`;
  }
  if (id === "stability") {
    const p = moneyPlan(data.money, today);
    if (!p) return "Fill in the money target below.";
    return p.reached ? "Savings goal reached." : `${p.pct}% of savings goal · ${euro(p.left)} to go`;
  }
  return "";
}

// ---------------------------------------------------------------
// Screen
// ---------------------------------------------------------------
function renderGoals() {
  const m = data.money;
  screen.innerHTML = `
    <div class="top"><h1>Goals<span class="sub">90 days · from ${startLabel()}</span></h1></div>

    ${data.goals.map(g => {
      const tasks = [...g.tasks].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);
      const done = g.tasks.filter(t => t.status === "done").length;
      return `
      <section class="card">
        <h2>${g.name} <span class="muted" style="text-transform:none;letter-spacing:0">${done}/${g.tasks.length} done</span></h2>
        <div class="aim">${esc(g.aim)}</div>
        <div class="progress-line" id="progress-${g.id}">${goalProgress(g.id)}</div>
        <div class="tasks">
          ${tasks.map(t => `
            <div class="task ${t.status}">
              <button class="status ${t.status}" data-goal="cycle" data-g="${g.id}" data-t="${t.id}" aria-label="Change status">${STATUS_LABEL[t.status]}</button>
              <span class="task-text">${esc(t.text)}</span>
              <button class="del" data-goal="del" data-g="${g.id}" data-t="${t.id}" aria-label="Delete task">×</button>
            </div>`).join("") || `<div class="muted">No tasks yet.</div>`}
        </div>
        <form class="add-task" data-g="${g.id}">
          <input type="text" id="new-${g.id}" placeholder="Add a task" autocomplete="off">
          <button class="btn" type="submit">Add</button>
        </form>
      </section>`;
    }).join("")}
    <div class="muted" style="margin:-4px 4px 16px">Tap a status to move it: To do → Doing → Done.</div>

    <section class="card">
      <h2>Money target</h2>
      <div class="row2">
        <label class="field">Monthly need (€) <input type="text" inputmode="decimal" autocomplete="off" id="m-monthlyNeed" data-money="monthlyNeed" value="${m.monthlyNeed ?? ""}" placeholder="Rent, food, phone…"></label>
        <label class="field">Savings goal (€) <input type="text" inputmode="decimal" autocomplete="off" id="m-savingsGoal" data-money="savingsGoal" value="${m.savingsGoal ?? ""}"></label>
        <label class="field">Saved now (€) <input type="text" inputmode="decimal" autocomplete="off" id="m-saved" data-money="saved" value="${m.saved ?? ""}"></label>
        <label class="field">Goal date <input type="date" id="m-goalDate" data-money="goalDate" value="${m.goalDate || ""}"></label>
      </div>
      <div id="money-calc"></div>
    </section>
  `;
  renderMoneyCalc();
}

// Redrawn on its own while typing so the keyboard stays open.
function renderMoneyCalc() {
  const box = document.getElementById("money-calc");
  if (!box) return;
  const m = data.money;
  const p = moneyPlan(m, todayKey());
  const need = Number(m.monthlyNeed) || 0;
  let html = "";
  if (!p) {
    html = `<div class="muted">Fill in your savings goal and a date. You'll see exactly what to put aside each month.</div>`;
  } else {
    html = `<div class="bar" style="margin-top:6px"><div style="width:${p.pct}%"></div></div>
            <div class="hrow"><span>${euro(m.saved || 0)} saved</span><span>${p.pct}%</span></div>`;
    if (p.reached) html += `<div class="money-big">Goal reached. Set the next one.</div>`;
    else if (p.datePassed) html += `<div class="money-big">${euro(p.left)} to go</div><div class="muted">The goal date has passed. Pick a new date.</div>`;
    else if (p.perMonth !== undefined) {
      html += `<div class="money-big">Put aside ${euro(p.perMonth)} / month</div>
               <div class="muted">${euro(p.left)} to go · ${fmt(p.months, 1)} months left</div>`;
      if (need) html += `<div class="money-sum">${euro(need)} to live + ${euro(p.perMonth)} to save = <b>${euro(need + p.perMonth)}</b> to earn each month</div>`;
    } else html += `<div class="muted">${euro(p.left)} to go. Add a goal date to see the monthly amount.</div>`;
  }
  box.innerHTML = html;
  const line = document.getElementById("progress-stability");
  if (line) line.textContent = goalProgress("stability");
}

// ---------------------------------------------------------------
// Taps, typing and adding tasks
// ---------------------------------------------------------------
const goalsScreen = document.getElementById("screen");

goalsScreen.addEventListener("click", e => {
  const el = e.target.closest("[data-goal]");
  if (!el) return;
  const g = data.goals.find(x => x.id === el.dataset.g);
  const i = g.tasks.findIndex(t => t.id === el.dataset.t);
  if (el.dataset.goal === "cycle") {
    g.tasks[i].status = STATUS_NEXT[g.tasks[i].status];
    if (g.tasks[i].status === "done") toast("Done. Next one.");
  } else if (el.dataset.goal === "del") {
    const removed = g.tasks.splice(i, 1)[0];
    lastDeleted = { goal: g.id, task: removed, index: i };
    showUndoDelete();
  }
  saveData(data);
  renderGoals();
});

goalsScreen.addEventListener("submit", e => {
  const form = e.target.closest(".add-task");
  if (!form) return;
  e.preventDefault();
  const input = form.querySelector("input");
  const text = input.value.trim();
  if (!text) return;
  data.goals.find(x => x.id === form.dataset.g).tasks.push({ id: Math.random().toString(36).slice(2, 9), text, status: "todo" });
  saveData(data);
  renderGoals();
  document.getElementById("new-" + form.dataset.g).focus();
});

goalsScreen.addEventListener("input", e => {
  const f = e.target.dataset.money;
  if (!f) return;
  data.money[f] = f === "goalDate" ? e.target.value : parseNum(e.target.value);
  saveData(data);
  renderMoneyCalc();
});

// Deleting is one tap, so offer a quick way back instead of an "are you sure?".
let lastDeleted = null;
function showUndoDelete() {
  document.querySelectorAll(".toast").forEach(t => t.remove());
  const t = document.createElement("button");
  t.className = "toast";
  t.textContent = "Task deleted · Undo";
  t.onclick = () => {
    if (!lastDeleted) return;
    data.goals.find(x => x.id === lastDeleted.goal).tasks.splice(lastDeleted.index, 0, lastDeleted.task);
    lastDeleted = null;
    saveData(data);
    t.remove();
    if (tab === "goals") renderGoals();
  };
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 4000);
}
