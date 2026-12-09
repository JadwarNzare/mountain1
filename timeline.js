// timeline.js — today's plan from docs/program.json on the Today screen:
// every timed item of the day (meals, gym, work, course, routine, sleep),
// with "now" and "next" highlighted. Meals, routine and prep can be ticked.
// Ticking a meal adds its kcal to the Fuel meter, so there is one count.

const TIMELINE_START = "2026-12-09";   // the day this section was added
let timelineOpen = false;              // show the whole day, or only now + next

function timelineItems(key) {
  const pd = programWeekDay(key);
  if (!pd) return [];
  return pd.timeline.map((it, i) => ({ ...it, i, id: `${it.time} ${it.label}` }));
}
function toMin(t) {
  const [h, m] = String(t).split(":").map(Number);
  return h * 60 + m;
}
// Index of the item happening now, and of the next one (only for today).
function nowAndNext(items) {
  const d = new Date(), now = d.getHours() * 60 + d.getMinutes();
  let cur = -1;
  items.forEach((it, i) => { if (toMin(it.time) <= now) cur = i; });
  // A timed block that's over (e.g. work until 17:00) only stays "now"
  // until the next item starts, which the loop above already handles.
  const next = items.findIndex(it => toMin(it.time) > now);
  return { cur, next };
}
const TICKABLE = ["meal", "routine", "prep", "course"];
function itemDone(day, it) {
  if (it.category === "routine") return Boolean(day.routineDone);
  return Boolean(day.ticks && day.ticks[it.id]);
}
function tickedKcal(day, items) {
  return items.filter(it => it.category === "meal" && itemDone(day, it)).reduce((s, it) => s + (it.kcal || 0), 0);
}

function timelineCardHTML(key) {
  if (!PROGRAM || key < TIMELINE_START) return "";
  const items = timelineItems(key);
  if (!items.length) return "";
  const day = readDay(data, key);
  const isToday = key === todayKey();
  const { cur, next } = isToday ? nowAndNext(items) : { cur: -1, next: -1 };
  const target = PROGRAM && programWeekDay(key).kcal_target;
  const ticked = tickedKcal(day, items);

  // Collapsed: now + next (or the first two on another day).
  let shown = items;
  if (!timelineOpen) {
    const pick = isToday ? [cur, next].filter(i => i >= 0) : [0, 1];
    shown = items.filter(it => pick.includes(it.i));
    if (!shown.length) shown = items.slice(-1);
  }
  const row = it => {
    const done = itemDone(day, it);
    const cls = [it.i === cur ? "now" : "", it.i === next ? "next" : "", done ? "done" : "", it.i < cur && !done ? "past" : ""].join(" ");
    const tag = it.i === cur ? `<span class="tl-tag">Now</span>` : it.i === next ? `<span class="tl-tag soft">Next</span>` : "";
    let action = "";
    if (TICKABLE.includes(it.category)) {
      action = `<button class="tl-box ${done ? "on" : ""}" data-action="tick.${it.i}" aria-pressed="${done}" aria-label="Tick off ${esc(it.label)}">${done ? icon("check") : ""}</button>`;
    } else if (it.category === "training" && /gym/i.test(it.label) && workoutFor(key)) {
      action = `<button class="tl-go" data-action="gym" aria-label="Open workout">${icon("dumbbell")}</button>`;
    }
    return `
      <div class="tl-row ${cls} cat-${it.category}">
        <span class="tl-time">${esc(it.time)}${it.end ? `<small>${esc(it.end)}</small>` : ""}</span>
        <span class="tl-label">${tag}${esc(it.label)}${it.kcal ? `<small>${it.kcal.toLocaleString("en-GB")} kcal</small>` : ""}${it.duration_min ? `<small>${it.duration_min} min</small>` : ""}</span>
        ${action}
      </div>`;
  };
  return `
    <section class="card timeline" id="timeline">
      <h2>${isToday ? "Today's plan" : "Day plan"} <span class="muted" style="text-transform:none;letter-spacing:0">${ticked.toLocaleString("en-GB")} / ${target.toLocaleString("en-GB")} kcal ticked</span></h2>
      <div class="tl-list">${shown.map(row).join("")}</div>
      <button class="tl-more" data-action="timeline">${timelineOpen ? "Show less" : `Show the whole day · ${items.length} items`}</button>
    </section>`;
}

// Tick a timeline item on/off. Called from the Today tap handler.
function toggleTimelineItem(day, key, i) {
  const it = timelineItems(key)[i];
  if (!it) return;
  if (it.category === "routine") { day.routineDone = !day.routineDone; return; }
  const on = !day.ticks[it.id];
  if (on) day.ticks[it.id] = true; else delete day.ticks[it.id];
  if (it.category === "meal" && it.kcal) day.calories = Math.max(0, day.calories + (on ? it.kcal : -it.kcal));
}
