// rewards.js — the climb. Everything good you do adds altitude.
// Altitude only ever goes UP: a missed day adds nothing, it never takes away.
//
//   Each of the 6 daily requirements ....... +10 m
//   Keeping the whole day .................. +40 m bonus
//   Small extras (weight, sleep, win, idea,
//   learning, energy, mood) ................ +2 to +10 m
//
// A perfect day is about 120 m. The summit (8,848 m) is reachable in
// 90 days with mostly kept days, so it means something when you get there.

const REQ_METERS = 10;
const KEPT_BONUS = 40;

const CAMPS = [
  { name: "Base camp", m: 0 },
  { name: "Camp 1", m: 1500 },
  { name: "Camp 2", m: 3500 },
  { name: "Camp 3", m: 5500 },
  { name: "Camp 4", m: 7500 },
  { name: "Summit", m: 8848 },
];

// ---------------------------------------------------------------
// Altitude
// ---------------------------------------------------------------
function dayMeters(key) {
  if (!data.days[key]) return { total: 0, reqs: 0, bonus: 0, extras: 0 };
  const day = readDay(data, key);
  const reqs = requirements(data, key);
  const reqM = reqs.filter(r => r.done).length * REQ_METERS;
  const bonus = reqs.every(r => r.done) ? KEPT_BONUS : 0;
  let extras = 0;
  if (day.weight) extras += 3;
  if (day.sleep) extras += 2;
  if (day.win.trim()) extras += 5;
  if (day.idea.trim()) extras += 5;
  if (day.energy) extras += 2;
  if (day.mood) extras += 2;
  extras += (day.journal.bigDone || []).filter((d, i) => d && (day.journal.big[i] || "").trim()).length * 5;
  extras += Math.min(10, Math.floor((day.learningMin || 0) / 15) * 5);
  return { total: reqM + bonus + extras, reqs: reqM, bonus, extras };
}

// Total altitude climbed since Day 1 (practice days don't count).
function totalAltitude() {
  const start = data.settings.startDate, today = todayKey();
  return Object.keys(data.days)
    .filter(k => k >= start && k <= today)
    .reduce((sum, k) => sum + dayMeters(k).total, 0);
}

function campFor(m) {
  let i = 0;
  while (i + 1 < CAMPS.length && m >= CAMPS[i + 1].m) i++;
  return { camp: CAMPS[i], next: CAMPS[i + 1] || null, index: i };
}

// ---------------------------------------------------------------
// Chains: kept days in a row
// ---------------------------------------------------------------
// The current chain counts back from today (if today is kept) or from
// yesterday (today is still open, so it can't break the chain yet).
function currentChain() {
  const start = data.settings.startDate;
  let k = todayKey();
  if (!isKept(data, k)) k = addDays(k, -1);
  let n = 0;
  while (k >= start && isKept(data, k)) { n++; k = addDays(k, -1); }
  return n;
}
function bestChain() {
  const start = data.settings.startDate, today = todayKey();
  let best = 0, run = 0;
  for (let k = start; k <= today; k = addDays(k, 1)) {
    run = isKept(data, k) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

// ---------------------------------------------------------------
// Trophies
// ---------------------------------------------------------------
// Every trophy is based on totals, so once earned it stays earned.
function climbStats() {
  const start = data.settings.startDate, today = todayKey();
  const keys = Object.keys(data.days).filter(k => k >= start && k <= today).sort();
  const s = { kept: 0, protein: 0, copy: 0, write: 0, train: 0, wins: 0, ideas: 0, perfectWeek: 0 };
  keys.forEach(k => {
    const d = readDay(data, k), reqs = requirements(data, k);
    const done = id => reqs.find(r => r.id === id).done;
    if (reqs.every(r => r.done)) s.kept++;
    if (done("protein")) s.protein++;
    if (done("copy")) s.copy++;
    if (d.copy.write) s.write++;
    if (d.training === "full") s.train++;
    if (d.win.trim()) s.wins++;
    if (d.idea.trim()) s.ideas++;
  });
  // A perfect week: Monday to Sunday, all 7 kept.
  for (let m = mondayOf(start); addDays(m, 6) <= today; m = addDays(m, 7)) {
    if (m >= start && [0, 1, 2, 3, 4, 5, 6].every(i => isKept(data, addDays(m, i)))) s.perfectWeek++;
  }
  s.bestChain = bestChain();
  s.reviews = data.reviews.filter(r => r.done).length;
  s.altitude = totalAltitude();
  return s;
}

const TROPHIES = [
  { id: "kept-1",   name: "First step",        desc: "Keep your first day",            stat: "kept", goal: 1 },
  { id: "chain-3",  name: "Three in a row",    desc: "Keep 3 days in a row",           stat: "bestChain", goal: 3 },
  { id: "chain-7",  name: "Unbroken week",     desc: "Keep 7 days in a row",           stat: "bestChain", goal: 7 },
  { id: "week-7",   name: "Perfect week",      desc: "Keep Monday to Sunday",          stat: "perfectWeek", goal: 1 },
  { id: "chain-14", name: "Two-week wall",     desc: "Keep 14 days in a row",          stat: "bestChain", goal: 14 },
  { id: "chain-30", name: "Peaceful and dangerous", desc: "Keep 30 days in a row",     stat: "bestChain", goal: 30 },
  { id: "kept-10",  name: "Does what he says", desc: "Keep 10 days in total",          stat: "kept", goal: 10 },
  { id: "kept-30",  name: "Becoming undeniable", desc: "Keep 30 days in total",        stat: "kept", goal: 30 },
  { id: "kept-60",  name: "Undeniable",        desc: "Keep 60 days in total",          stat: "kept", goal: 60 },
  { id: "protein-7",  name: "Fed the machine", desc: "Hit protein on 7 days",          stat: "protein", goal: 7 },
  { id: "protein-30", name: "Built to grow",   desc: "Hit protein on 30 days",         stat: "protein", goal: 30 },
  { id: "train-12", name: "Iron dozen",        desc: "12 full training sessions",      stat: "train", goal: 12 },
  { id: "train-36", name: "Under construction", desc: "36 full training sessions",     stat: "train", goal: 36 },
  { id: "copy-10",  name: "Ten reps",          desc: "Copywriting on 10 days",         stat: "copy", goal: 10 },
  { id: "copy-45",  name: "Halfway sharp",     desc: "Copywriting on 45 days",         stat: "copy", goal: 45 },
  { id: "copy-90",  name: "90% better",        desc: "Copywriting on 90 days",         stat: "copy", goal: 90 },
  { id: "write-10", name: "Ten ads written",   desc: "Write copy on 10 days",          stat: "write", goal: 10 },
  { id: "ideas-20", name: "Idea machine",      desc: "Save 20 ideas",                  stat: "ideas", goal: 20 },
  { id: "wins-10",  name: "Win collector",     desc: "Log 10 wins",                    stat: "wins", goal: 10 },
  { id: "review-1", name: "Honest mirror",     desc: "Finish a Sunday review",         stat: "reviews", goal: 1 },
  { id: "review-4", name: "Steady hand",       desc: "Finish 4 Sunday reviews",        stat: "reviews", goal: 4 },
  { id: "camp-1",   name: "Camp 1",            desc: "Climb to 1,500 m",               stat: "altitude", goal: 1500 },
  { id: "camp-2",   name: "Camp 2",            desc: "Climb to 3,500 m",               stat: "altitude", goal: 3500 },
  { id: "camp-3",   name: "Camp 3",            desc: "Climb to 5,500 m",               stat: "altitude", goal: 5500 },
  { id: "camp-4",   name: "Camp 4",            desc: "Climb to 7,500 m",               stat: "altitude", goal: 7500 },
  { id: "summit",   name: "Summit",            desc: "Climb to 8,848 m",               stat: "altitude", goal: 8848 },
];

function trophyState(stats = climbStats()) {
  return TROPHIES.map(t => ({ ...t, have: Math.min(stats[t.stat], t.goal), earned: stats[t.stat] >= t.goal }));
}

// The trophy you're closest to (by percentage), to keep something in sight.
function nextTrophy(stats) {
  return trophyState(stats).filter(t => !t.earned)
    .sort((a, b) => b.have / b.goal - a.have / a.goal)[0] || null;
}

// Trophies earned since we last showed them. Marks them as seen.
function takeNewTrophies() {
  const seen = new Set(data.trophiesSeen || []);
  const fresh = trophyState().filter(t => t.earned && !seen.has(t.id));
  if (fresh.length) {
    data.trophiesSeen = [...seen, ...fresh.map(t => t.id)];
    saveData(data);
  }
  return fresh;
}

// ---------------------------------------------------------------
// The coach: a different line each time, so finishing never feels the same.
// ---------------------------------------------------------------
const PRAISE = {
  ritual: [
    "Morning won. The day follows.", "Calm start. Dangerous finish.", "You owned the first hour.",
    "Mind clear, priority set.", "That's how a strong day starts.",
  ],
  training: [
    "Session done. You showed up.", "Stronger than yesterday.", "Built, not born.",
    "The body keeps the score. You just scored.", "Iron doesn't lie.",
  ],
  protein: ["Protein hit. Muscles fed.", "170 g. Growth is on.", "You ate like you meant it."],
  calories: ["Calories hit. Eat big, get big.", "Fuel tank full.", "That's how the scale moves."],
  copy: [
    "One rep closer to mastery.", "90 days, 90% better. Today counted.", "Words are a weapon. You sharpened yours.",
    "Craft practised. Quietly getting good.",
  ],
  evening: ["Day closed with intention.", "Reflected, not just lived.", "Clear head for tomorrow."],
  kept: [
    "Day kept. You did what you said.", "Undeniable. One more day of proof.", "Peaceful and dangerous.",
    "Another vote for who you're becoming.", "That's a promise kept to yourself.",
  ],
};
function praise(kind) {
  const list = PRAISE[kind] || PRAISE.kept;
  return list[Math.floor(Math.random() * list.length)];
}

// ---------------------------------------------------------------
// Celebrations
// ---------------------------------------------------------------
const reduceMotion = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function buzz(pattern) {
  // Only after you've touched the screen (phones refuse it before that).
  const touched = !navigator.userActivation || navigator.userActivation.hasBeenActive;
  try { if (touched && navigator.vibrate) navigator.vibrate(pattern); } catch (e) {}
}

// "+10 m" floating up from where you tapped.
function floatGain(text, x, y) {
  const el = document.createElement("div");
  el.className = "gain";
  el.textContent = text;
  el.style.left = (x ?? window.innerWidth / 2) + "px";
  el.style.top = (y ?? window.innerHeight / 2) + "px";
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1100);
}

// A short burst of confetti. `big` for the day kept, a new camp, a trophy.
function confetti(big = false) {
  if (reduceMotion()) return;
  const c = document.createElement("canvas");
  c.className = "confetti";
  const dpr = window.devicePixelRatio || 1;
  c.width = window.innerWidth * dpr; c.height = window.innerHeight * dpr;
  document.body.appendChild(c);
  const ctx = c.getContext("2d");
  ctx.scale(dpr, dpr);
  const css = getComputedStyle(document.documentElement);
  const colors = ["--accent", "--gold", "--hero-2", "--accent-soft"].map(v => css.getPropertyValue(v).trim() || "#45c9a8");
  const n = big ? 140 : 50;
  const W = window.innerWidth, H = window.innerHeight;
  const parts = Array.from({ length: n }, () => ({
    x: big ? Math.random() * W : W / 2 + (Math.random() - 0.5) * 80,
    y: big ? -20 - Math.random() * H * 0.3 : H * 0.45,
    vx: (Math.random() - 0.5) * (big ? 3 : 9),
    vy: big ? 2 + Math.random() * 3 : -6 - Math.random() * 6,
    r: 4 + Math.random() * 5, a: Math.random() * 6, va: (Math.random() - 0.5) * 0.3,
    color: colors[Math.floor(Math.random() * colors.length)],
  }));
  const t0 = performance.now(), life = big ? 2200 : 1300;
  (function frame(t) {
    const p = (t - t0) / life;
    ctx.clearRect(0, 0, W, H);
    ctx.globalAlpha = Math.max(0, 1 - p * p);
    parts.forEach(q => {
      q.vy += 0.22; q.x += q.vx; q.y += q.vy; q.a += q.va;
      ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.a);
      ctx.fillStyle = q.color; ctx.fillRect(-q.r / 2, -q.r / 4, q.r, q.r / 2);
      ctx.restore();
    });
    if (p < 1) requestAnimationFrame(frame); else c.remove();
  })(t0);
}

// A full-screen moment for the big things. Tap anywhere to close.
function bigMoment({ eyebrow, title, sub, meters }) {
  document.querySelectorAll(".moment").forEach(m => m.remove());
  const m = document.createElement("div");
  m.className = "moment";
  m.setAttribute("role", "dialog");
  m.innerHTML = `
    <div class="moment-card">
      ${eyebrow ? `<div class="eyebrow">${eyebrow}</div>` : ""}
      <div class="moment-title">${title}</div>
      ${meters ? `<div class="moment-m">+${meters.toLocaleString("en-GB")} m</div>` : ""}
      ${sub ? `<div class="moment-sub">${sub}</div>` : ""}
      <button class="btn primary">Keep climbing</button>
    </div>`;
  m.addEventListener("click", () => m.remove());
  document.body.appendChild(m);
  confetti(true);
  buzz([30, 60, 30, 60, 60]);
}

// Show any trophies that were just earned (one moment for one or many).
function celebrateTrophies() {
  const fresh = takeNewTrophies();
  if (!fresh.length) return false;
  if (fresh.length === 1) {
    bigMoment({ eyebrow: "Trophy unlocked", title: fresh[0].name, sub: fresh[0].desc + "." });
  } else {
    bigMoment({ eyebrow: `${fresh.length} trophies unlocked`, title: fresh.map(t => t.name).join(" · "),
      sub: "See them all on the Climb tab." });
  }
  return true;
}

// ---------------------------------------------------------------
// The Climb tab: the mountain, your numbers, and the trophy shelf.
// ---------------------------------------------------------------
// Camp positions on the drawing (x, y), base camp bottom-left, summit top-right.
const CAMP_XY = [[18, 172], [86, 136], [146, 104], [202, 76], [254, 50], [300, 20]];

function climberXY(m) {
  const { index, next } = campFor(m);
  if (!next) return CAMP_XY[CAMP_XY.length - 1];
  const t = (m - CAMPS[index].m) / (next.m - CAMPS[index].m);
  const [x1, y1] = CAMP_XY[index], [x2, y2] = CAMP_XY[index + 1];
  return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t];
}

function climbHTML() {
  const stats = climbStats();
  const alt = stats.altitude;
  const { camp, next } = campFor(alt);
  const [cx, cy] = climberXY(alt);
  const route = CAMP_XY.map(p => p.join(",")).join(" ");
  const done = CAMP_XY.slice(0, campFor(alt).index + 1).map(p => p.join(",")).join(" ") + ` ${cx},${cy}`;
  const trophies = trophyState(stats);
  const earned = trophies.filter(t => t.earned).length;
  const n = programDay(data, todayKey());

  return `
    <div class="top"><h1>The climb<span class="sub">${n >= 1 && n <= 90 ? `Day ${n} of 90` : `90 days from ${startLabel()}`}</span></h1></div>

    <section class="card climb-card">
      <svg viewBox="0 0 320 190" class="mountain" role="img" aria-label="You are at ${alt} metres, ${camp.name}">
        <path class="mt-fill" d="M0 190 L18 172 L60 150 L86 136 L120 120 L146 104 L176 96 L202 76 L232 66 L254 50 L282 36 L300 20 L320 44 L320 190 Z"/>
        <polyline class="mt-route" points="${route}"/>
        <polyline class="mt-done" points="${done}"/>
        ${CAMP_XY.map(([x, y], i) => `
          <circle cx="${x}" cy="${y}" r="5" class="mt-camp ${alt >= CAMPS[i].m ? "on" : ""}"/>
          <text x="${i === CAMP_XY.length - 1 ? x - 8 : x + 8}" y="${y + (i === CAMP_XY.length - 1 ? -2 : 16)}" class="mt-label" text-anchor="${i === CAMP_XY.length - 1 ? "end" : "start"}">${CAMPS[i].name}</text>`).join("")}
        <circle cx="${cx}" cy="${cy}" r="9" class="mt-you-halo"/>
        <circle cx="${cx}" cy="${cy}" r="5.5" class="mt-you"/>
      </svg>
      <div class="climb-num">${alt.toLocaleString("en-GB")} m<small>${camp.name}${next ? ` · ${(next.m - alt).toLocaleString("en-GB")} m to ${next.name}` : " · you made it"}</small></div>
      <div class="stats climb-stats">
        <div><b>${currentChain()}</b><span>day chain now</span></div>
        <div><b>${stats.bestChain}</b><span>best chain</span></div>
        <div><b>${stats.kept}</b><span>days kept</span></div>
      </div>
      <p class="note">Every requirement +10 m · whole day kept +40 m · extras +2 to +10 m. Altitude never goes down.</p>
    </section>

    <section class="card">
      <h2>Trophies <span class="muted" style="text-transform:none;letter-spacing:0">${earned} of ${trophies.length}</span></h2>
      <div class="trophy-grid">
        ${trophies.map(t => `
          <div class="trophy ${t.earned ? "earned" : ""}">
            <span class="trophy-badge ${t.earned ? "" : "locked"}">${icon(t.id.startsWith("camp") || t.id === "summit" ? "mountain" : "trophy")}</span>
            <b>${t.name}</b>
            <small>${t.earned ? t.desc : t.stat === "altitude" ? `${t.have.toLocaleString("en-GB")} / ${t.goal.toLocaleString("en-GB")} m` : `${t.have} / ${t.goal}`}</small>
          </div>`).join("")}
      </div>
    </section>

    <h3 class="section-title">90-day goals</h3>`;
}
