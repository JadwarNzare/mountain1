// data.js — everything about storing data and the rules of the day.
// No screens here. app.js uses these functions to draw the screens.

// ---------------------------------------------------------------
// 1. Saving and loading
// ---------------------------------------------------------------
// All data lives in ONE object, saved in the phone's localStorage
// under this key. Backup export/import saves and loads this object.
const STORAGE_KEY = "mountain1-tracker";

function defaultData() {
  return {
    version: 1,
    settings: {
      startDate: "2026-11-09",   // Day 1 of the 90 days (Monday)
      proteinTarget: 170,        // grams
      calorieTarget: 3500,       // kcal
      why: "",                   // your why: lives only on your phone (set in the app)
    },
    days: {},       // one entry per date, e.g. days["2026-11-09"] = {...}
    goals: starterGoals(),
    money: { monthlyNeed: null, savingsGoal: null, saved: null, goalDate: "" },
    reviews: [],    // one Sunday review per week (review.js)
    gym: defaultGym(),  // workout logs, measurements, course actions (gym.js)
  };
}

// The three 90-day goals, with a few starter tasks you can edit or delete.
function starterGoals() {
  const t = (text, status = "todo") => ({ id: Math.random().toString(36).slice(2, 9), text, status });
  return [
    { id: "body", name: "Body", aim: "Eat big, get big. Gain 0.25–0.5 kg per week.",
      tasks: [t("Weigh in 3 mornings a week"), t("Find 3 easy 40 g protein meals"), t("Buy a shaker + mass-gainer for the car")] },
    { id: "craft", name: "Craft", aim: "90 days of copywriting practice + the Evolve course.",
      tasks: [t("Start the Evolve course"), t("Save 10 ads that stopped my scroll"), t("Write my first full ad")] },
    { id: "stability", name: "Stability", aim: "Job, money target, savings.",
      tasks: [t("Get my chauffeur job hours"), t("Fill in my money target"), t("Set up an automatic savings transfer")] },
  ];
}

// Logs for the gym section. They are kept apart from the program
// (docs/program.json), so editing the program never touches history.
function defaultGym() {
  return {
    sessions: [],       // one per workout: { id, date, workout, started, finished, exercises: [{ slot, name, sets: [{ kg, reps, rir, t }] }] }
    active: null,       // id of the workout in progress
    measurements: [],   // phase 2: { date, neck, shoulders, ... } in cm
    courseActions: [],  // phase 3: { id, date, text, done }
    deloads: [],        // phase 3: Monday of each deload week
  };
}

function loadData() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && saved.version) {
      // Fill in anything new that older saved data doesn't have yet.
      const base = defaultData();
      const merged = { ...base, ...saved, settings: { ...base.settings, ...saved.settings }, money: { ...base.money, ...saved.money } };
      if (!merged.goals || !merged.goals.length) merged.goals = base.goals;
      merged.gym = { ...base.gym, ...(saved.gym || {}) };
      tidyData(merged);
      return merged;
    }
  } catch (e) { /* storage blocked or broken: start fresh */ }
  return defaultData();
}

// Clean up old saved data: drop the retired cold-shower field and any
// blank days or reviews that were created just by looking at a screen.
function tidyData(data) {
  for (const key in data.days) {
    const day = data.days[key];
    if (day && day.ritual) delete day.ritual.cold;
    if (!day || isBlankDay(day)) delete data.days[key];
  }
  data.reviews = (data.reviews || []).filter(r => r.done || (r.wentWell + r.avoided + r.adjustment).trim());
}

function saveData(data) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch (e) {}
}

// ---------------------------------------------------------------
// 2. Dates
// ---------------------------------------------------------------
// We use "YYYY-MM-DD" strings in local time as the key for each day.
function dateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
function keyToDate(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function addDays(key, n) {
  const d = keyToDate(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}
function daysBetween(fromKey, toKey) {
  return Math.round((keyToDate(toKey) - keyToDate(fromKey)) / 86400000);
}
function todayKey() { return dateKey(new Date()); }

// ---------------------------------------------------------------
// 3. The weekly plan (from CLAUDE.md)
// ---------------------------------------------------------------
// Index = JavaScript day number: 0 = Sunday ... 6 = Saturday.
// type: "gym" | "bjj" | "rest".  floor: true = floor day by default.
// restNote: what a rest day is for. blocks: fixed times for the paper planner.
//
// The plan changed on 1 December 2026 (3 gym days + BJJ, built around the
// job). Days before that keep the old plan, so your history stays honest.
const PLAN_CHANGE = "2026-12-01";
const JOB = "Job 08:30–17:00";
const WEEK_PLAN = [
  { day: "Sunday",    type: "rest", workout: "Rest day", other: "Weekly review · plan the week · meal prep",
    restNote: "Rest and recharge. Do your Sunday review, plan the week and prep food for the car." },
  { day: "Monday",    type: "bjj",  workout: "BJJ 18:00–19:00", other: JOB },
  { day: "Tuesday",   type: "gym",  workout: "Gym A · Upper + calves/forearms", other: JOB + " · gym after work" },
  { day: "Wednesday", type: "rest", workout: "Rest day", other: JOB,
    restNote: "Recovery day. An easy 20-minute walk is a bonus, not a must." },
  { day: "Thursday",  type: "gym",  workout: "Gym B · Lower + calves/forearms", other: JOB + " · gym after work" },
  { day: "Friday",    type: "gym",  workout: "Gym C · Pull + arms + calves/forearms (morning)", other: "Restaurant 16:00–22:00" },
  { day: "Saturday",  type: "rest", workout: "Rest day", other: "Restaurant 12:00–22:00", floor: true,
    restNote: "Restaurant from 12:00 to 22:00. Resting is the plan. Eat well and stretch tonight." },
];
const OLD_WEEK_PLAN = [
  { day: "Sunday",    type: "gym",  workout: "Legs + calves/forearms", other: "Weekly review, plan the week" },
  { day: "Monday",    type: "bjj",  workout: "BJJ 18:00–19:00",        other: "Job" },
  { day: "Tuesday",   type: "gym",  workout: "Upper + calves/forearms", other: "Job" },
  { day: "Wednesday", type: "gym",  workout: "Lower",                  other: "Job" },
  { day: "Thursday",  type: "gym",  workout: "Push + calves/forearms",  other: "Job" },
  { day: "Friday",    type: "gym",  workout: "Pull (morning)",          other: "Restaurant 16:00–22:00" },
  { day: "Saturday",  type: "rest", workout: "Rest — 10h on your feet", other: "Restaurant 12:00–22:00", floor: true,
    restNote: "Restaurant from 12:00 to 22:00. Resting is the plan. Eat well and stretch tonight." },
];
function planFor(key) {
  if (key >= GYM_PLAN_CHANGE && PROGRAM) return programPlan(key);
  return (key < PLAN_CHANGE ? OLD_WEEK_PLAN : WEEK_PLAN)[keyToDate(key).getDay()];
}

// ---------------------------------------------------------------
// 3b. The training program (docs/program.json)
// ---------------------------------------------------------------
// Everything about workouts, the daily timeline, kcal per day and the
// routine comes from docs/program.json. Edit that file, not the code.
// A copy is kept on the phone, so the app works with no signal.
// From GYM_PLAN_CHANGE the program's week replaces WEEK_PLAN above.
const GYM_PLAN_CHANGE = "2026-12-14";
const PROGRAM_KEY = "mountain1-program";
let PROGRAM = null;
try { PROGRAM = JSON.parse(localStorage.getItem(PROGRAM_KEY)); } catch (e) {}

// Fetch the latest program. Calls `onChange` when it differs from the saved copy.
function refreshProgram(onChange) {
  fetch("docs/program.json", { cache: "no-cache" })
    .then(r => r.ok ? r.text() : Promise.reject())
    .then(text => {
      const fresh = JSON.parse(text);
      if (JSON.stringify(fresh) === JSON.stringify(PROGRAM)) return;
      PROGRAM = fresh;
      try { localStorage.setItem(PROGRAM_KEY, text); } catch (e) {}
      onChange && onChange();
    })
    .catch(() => {});   // offline: keep the saved copy
}

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
// The program's entry for that weekday: { day, type, kcal_target, workout, timeline }
function programWeekDay(key) {
  if (!PROGRAM) return null;
  const name = DAY_NAMES[keyToDate(key).getDay()];
  return PROGRAM.week.find(d => d.day === name) || null;
}
function workoutFor(key) {
  const pd = programWeekDay(key);
  return pd && pd.workout ? { id: pd.workout, ...PROGRAM.workouts[pd.workout] } : null;
}
function shortWorkoutName(w) {
  return (w.name || "").split(" - ")[0];
}
// The app's day plan, built from the program.
function programPlan(key) {
  const pd = programWeekDay(key);
  const w = workoutFor(key);
  const bjj = /jiu-jitsu/i.test(pd.type);
  return {
    day: pd.day,
    type: w ? "gym" : bjj ? "bjj" : "rest",
    workout: w ? shortWorkoutName(w) : bjj ? "Jiu-jitsu" : "Rest day",
    other: pd.type.charAt(0).toUpperCase() + pd.type.slice(1) + ` · ${pd.kcal_target.toLocaleString("en-GB")} kcal`,
    restNote: "No gym today. Recover, eat your meals and do the daily routine.",
  };
}
// Today's calorie target: per day from the program, or the Settings value.
function calorieTargetFor(key) {
  const pd = key >= GYM_PLAN_CHANGE ? programWeekDay(key) : null;
  return pd ? pd.kcal_target : data.settings.calorieTarget;
}

// ---------------------------------------------------------------
// 4. One day's record
// ---------------------------------------------------------------
function emptyDay() {
  return {
    hardDay: false,          // switch a weekday to floor mode (long job day)
    ritual: { why: false, phone: false, breath: false, breakfast: false },
    // Morning journal (from 1 Dec): who I'm becoming, 3 thanks, big three, reminder.
    // grateful/who/priority are the old 3-line journal, kept for older days.
    journal: { grateful: "", who: "", priority: "",
               becoming: "", thanks: ["", "", ""], big: ["", "", ""], bigDone: [false, false, false],
               reminder: "", onPaper: false },
    protein: 0, calories: 0,
    weight: null, sleep: null,
    training: "",            // "" | "full" | "floor"
    copy: { read: false, write: false, idea: false },
    learningMin: 0,
    eveningJournal: false,
    energy: null, mood: null,
    win: "", idea: "",
    // Gym section (from the program in docs/program.json)
    ticks: {},               // timeline items ticked off, by item id
    routineDone: false,      // the daily posture routine
    routine: {},             // daily routine items ticked, by name
    pain: null,              // neck/levator pain 0-10
    bjj: { min: null, intensity: null, notes: "", injury: "" },   // jiu-jitsu log
  };
}

// Returns the day's record, creating it if needed. Missing fields are
// filled in on the SAME object (never replaced), so code that holds
// on to a day keeps working on the saved record.
function getDay(data, key) {
  const base = emptyDay();
  const day = data.days[key] || (data.days[key] = {});
  for (const k in base) {
    if (!(k in day)) day[k] = base[k];
    else if (base[k] && typeof base[k] === "object") day[k] = Object.assign(base[k], day[k]);
  }
  return day;
}

// Same as getDay, but only for READING: a day with no record gets a
// blank stand-in that is NOT saved. Screens that only look at days
// (Week, Review, browsing back on Today) use this so they don't fill
// storage with empty records. Use getDay when you change a day.
function readDay(data, key) {
  return data.days[key] ? getDay(data, key) : emptyDay();
}

// True when a saved day holds nothing beyond the defaults.
function isBlankDay(day) {
  const base = emptyDay();
  return Object.keys(base).every(k => {
    const v = day[k] ?? base[k];
    if (base[k] && typeof base[k] === "object" && !Array.isArray(base[k]) && !Object.keys(base[k]).length) return !v || !Object.keys(v).length;
    if (base[k] && typeof base[k] === "object") return Object.keys(base[k]).every(s => JSON.stringify(v[s] ?? base[k][s]) === JSON.stringify(base[k][s]));
    return v === base[k];
  });
}

// Is this a floor day? Saturday always, or any day you flag as hard.
function isFloorDay(key, day) {
  return Boolean(planFor(key).floor || day.hardDay);
}

// ---------------------------------------------------------------
// 5. The "kept day" rule — strict on purpose
// ---------------------------------------------------------------
// A day is KEPT only when EVERYTHING required that day is done.
// Normal day: full ritual, planned training, protein + calorie
// targets, copywriting practice, evening journal.
// Floor day: the floor ritual and short training count, but
// food targets, copywriting and evening journal stay required.
function journalLines(day) {
  return ["grateful", "who", "priority"].filter(k => day.journal[k].trim()).length;
}

// The new morning journal. Written in the app, or ticked "written in my notebook".
function journalParts(day) {
  const j = day.journal, has = t => Boolean((t || "").trim());
  return {
    becoming: has(j.becoming),
    thanks: (j.thanks || []).filter(has).length,
    big: (j.big || []).filter(has).length,
    reminder: has(j.reminder),
  };
}
function journalFull(day) {
  if (day.journal.onPaper) return true;
  const p = journalParts(day);
  return p.becoming && p.thanks === 3 && p.big >= 1 && p.reminder;
}
function journalAny(day) {
  if (day.journal.onPaper) return true;
  const p = journalParts(day);
  return p.becoming || p.thanks > 0 || p.big > 0 || p.reminder;
}
// The morning ritual items for a day (new rules from PLAN_CHANGE, old before).
function ritualItems(key, day) {
  const r = day.ritual, floor = isFloorDay(key, day);
  if (key < PLAN_CHANGE) {
    const lines = journalLines(day);
    return floor ? [r.phone, r.breath, lines >= 1] : [r.phone, r.breath, lines === 3, r.breakfast];
  }
  return floor ? [r.why, r.phone, r.breath, journalAny(day)]
               : [r.why, r.phone, r.breath, journalFull(day), r.breakfast];
}

function requirements(data, key) {
  const day = readDay(data, key);
  const plan = planFor(key);
  const floor = isFloorDay(key, day);
  const s = data.settings;
  const r = day.ritual;

  const ritualDone = ritualItems(key, day).every(Boolean);

  let trainingDone;
  if (plan.type === "rest") trainingDone = true;            // resting IS the plan
  else if (floor) trainingDone = day.training !== "";       // short version counts
  else trainingDone = day.training === "full";

  return [
    { id: "ritual",   label: floor ? "Morning ritual (floor)" : "Morning ritual", done: ritualDone },
    { id: "training", label: plan.type === "rest" ? "Rest day" : (floor ? "Training (short counts)" : "Training"), done: trainingDone },
    { id: "protein",  label: `Protein ${s.proteinTarget} g`,  done: day.protein >= s.proteinTarget },
    { id: "calories", label: `Calories ${calorieTargetFor(key)}`, done: day.calories >= calorieTargetFor(key) },
    { id: "copy",     label: "Copywriting practice",          done: day.copy.read || day.copy.write || day.copy.idea },
    { id: "evening",  label: "Evening journal",               done: day.eveningJournal },
  ];
}

function isKept(data, key) {
  return requirements(data, key).every(x => x.done);
}

// ---------------------------------------------------------------
// 6. The 90-day counter
// ---------------------------------------------------------------
// Returns 0 (or less) before the start, 1..90 during, >90 after.
function programDay(data, key) {
  return daysBetween(data.settings.startDate, key) + 1;
}

// The start date as words: "Mon 9 Nov", or "Monday 9 November" when long.
function startLabel(long = false) {
  return keyToDate(data.settings.startDate).toLocaleDateString("en-GB",
    long ? { weekday: "long", day: "numeric", month: "long" } : { weekday: "short", day: "numeric", month: "short" });
}
