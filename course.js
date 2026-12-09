// course.js — on the Today screen: today's Evolve course block and the
// prep checklists. Both come from docs/program.json (course, prep_lists).
//
// Listen days (in the van): a quick "one action" note to fill at a stop.
// "Do" blocks in the evening: this week's open actions as a to-do list.

function courseBlocks(key) {
  const c = PROGRAM && PROGRAM.course;
  if (!c) return [];
  const name = DAY_NAMES[keyToDate(key).getDay()];
  return (c.blocks || []).filter(b => b.day === name);
}
function isListenDay(key) {
  const c = PROGRAM && PROGRAM.course;
  return Boolean(c && (c.listen_days || []).includes(DAY_NAMES[keyToDate(key).getDay()]));
}
function weekActions(key) {
  const mon = mondayOf(key), sun = addDays(mon, 6);
  return data.gym.courseActions.filter(a => a.date >= mon && a.date <= sun);
}

function courseCardHTML(key) {
  if (!PROGRAM || !PROGRAM.course || key !== todayKey() || key < TIMELINE_START) return "";
  const blocks = courseBlocks(key);
  const listen = isListenDay(key);
  if (!blocks.length && !listen) return "";
  const acts = weekActions(key);
  const open = acts.filter(a => !a.done), done = acts.filter(a => a.done);
  return `
    <section class="card course" id="course">
      <h2>${esc(PROGRAM.course.name)} <span class="muted" style="text-transform:none;letter-spacing:0">${done.length} of ${acts.length} actions done this week</span></h2>
      ${blocks.map(b => `<div class="hrow"><span><b>${esc(b.time)}</b></span><span>${esc(b.mode)}</span></div>`).join("")}
      ${listen ? `
        <div class="field">One action from today's lessons <small>write it at a stop</small></div>
        <div class="add-task">
          <input type="text" id="c-action" data-c-field="action" placeholder="I will…" enterkeyhint="done" aria-label="One action">
          <button class="btn primary" data-c="add">Add</button>
        </div>` : ""}
      ${acts.length ? `<div class="course-list">${open.concat(done).map(a => `
        <button class="check ${a.done ? "on" : ""}" data-c="done" data-id="${esc(a.id)}">
          <span class="box">${a.done ? icon("check") : ""}</span>
          <span class="check-label">${esc(a.text)}<small>${esc(shortDate(a.date))}</small></span>
        </button>`).join("")}</div>`
      : blocks.length ? `<p class="note" style="margin-top:6px">No actions written this week yet. Add them on listen days.</p>` : ""}
    </section>`;
}

// Prep checklists, e.g. "Pack the bag" on Monday and Tuesday evening.
function prepLists(key) {
  const name = DAY_NAMES[keyToDate(key).getDay()];
  return ((PROGRAM && PROGRAM.prep_lists) || []).filter(l => (l.days || []).includes(name));
}
function prepCardHTML(key) {
  if (!PROGRAM || key < TIMELINE_START) return "";
  const lists = prepLists(key);
  if (!lists.length) return "";
  const day = readDay(data, key);
  return lists.map(l => {
    const id = it => `prep:${l.id}:${it}`;
    const n = l.items.filter(it => day.ticks[id(it)]).length;
    return `
    <section class="card prep">
      <h2>${esc(l.name)} <span class="muted" style="text-transform:none;letter-spacing:0">${n === l.items.length ? "All packed" : `${n} of ${l.items.length}`}${l.when ? ` · ${esc(l.when)}` : ""}</span></h2>
      <div class="prep-grid">${l.items.map(it => {
        const on = Boolean(day.ticks[id(it)]);
        return `<button class="check ${on ? "on" : ""}" data-c="prep" data-id="${esc(id(it))}"><span class="box">${on ? icon("check") : ""}</span><span class="check-label">${esc(it)}</span></button>`;
      }).join("")}</div>
    </section>`;
  }).join("");
}

function addCourseAction() {
  const input = document.getElementById("c-action");
  const text = (input && input.value || "").trim();
  if (!text) return toast("Write one action first");
  data.gym.courseActions.push({ id: newId(), date: todayKey(), text, done: false });
  saveData(data);
  toast("Action saved");
  const y = window.scrollY; renderToday(); window.scrollTo(0, y);
}

document.getElementById("screen").addEventListener("click", e => {
  const el = e.target.closest("[data-c]");
  if (!el || tab !== "today") return;
  const what = el.dataset.c;
  if (what === "add") return addCourseAction();
  if (what === "done") {
    const a = data.gym.courseActions.find(x => x.id === el.dataset.id);
    if (a) { a.done = !a.done; if (a.done) { buzz(15); toast("Action done"); } }
  } else if (what === "prep") {
    const day = getDay(data, viewKey);
    if (day.ticks[el.dataset.id]) delete day.ticks[el.dataset.id]; else day.ticks[el.dataset.id] = true;
  }
  saveData(data);
  const y = window.scrollY; renderToday(); window.scrollTo(0, y);
});
document.getElementById("screen").addEventListener("keydown", e => {
  if (e.key === "Enter" && e.target.dataset && e.target.dataset.cField === "action") { e.preventDefault(); addCourseAction(); }
});
