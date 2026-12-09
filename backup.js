// backup.js — save all your data and load it back.
// Two ways, so it works everywhere:
//   1. A backup FILE (shared via the iPhone share sheet: save to Files, AirDrop, mail…)
//   2. Backup TEXT you can copy, and paste back in (handy when moving between apps)

// The date of the last backup lives under its own key, NOT inside `data`,
// so restoring an old backup can't overwrite it and it isn't saved in backups.
const LAST_BACKUP_KEY = "mountain1-last-backup";

function lastBackup() {
  try { return localStorage.getItem(LAST_BACKUP_KEY) || ""; } catch (e) { return ""; }
}
function markBackedUp() {
  try { localStorage.setItem(LAST_BACKUP_KEY, todayKey()); } catch (e) {}
  if (tab === "review") renderReview();   // hide the nudge, update "last backup"
}
function lastBackupText() {
  const last = lastBackup();
  if (!last) return "No backup yet";
  const ago = daysBetween(last, todayKey());
  if (ago <= 0) return "Last backup: today";
  if (ago === 1) return "Last backup: yesterday";
  return `Last backup: ${ago} days ago`;
}
// Sunday, and you haven't backed up yet today.
function needsBackupNudge() {
  const today = todayKey();
  return keyToDate(today).getDay() === 0 && lastBackup() !== today;
}
function backupNudge() {
  if (!needsBackupNudge()) return "";
  return `
    <div class="nudge">
      <div><span class="eyebrow">It's Sunday</span>Save a backup of your week. ${lastBackupText()}.</div>
      <button class="btn primary" data-backup="save">Back up now</button>
    </div>`;
}

// Ask the browser to keep our data even when the phone is low on space
// (otherwise it may clear site data it hasn't seen in a while).
let storageProtected = false;
async function protectStorage() {
  if (!navigator.storage || !navigator.storage.persist) return;
  try {
    storageProtected = await navigator.storage.persisted() || await navigator.storage.persist();
  } catch (e) {}
}
protectStorage();

function backupFileName() {
  return `mountain1-backup-${todayKey()}.json`;
}
function backupText() {
  return JSON.stringify(data, null, 1);
}

// Check a backup before using it, so a wrong file can't break the app.
function readBackup(text) {
  const obj = JSON.parse(text);
  if (!obj || !obj.version || typeof obj.days !== "object") throw new Error("not a Mountain 1 backup");
  return obj;
}
function restoreFrom(text) {
  try {
    const obj = readBackup(text);
    saveData(obj);
    data = loadData();          // reload so missing fields get filled in
    toast(`Restored ${Object.keys(obj.days).length} days`);
    render();
  } catch (e) {
    toast("That isn't a Mountain 1 backup");
  }
}

function backupCard() {
  const days = Object.keys(data.days).length;
  return `
    <section class="card" id="backup">
      <h2>Backup <span class="muted" style="text-transform:none;letter-spacing:0">${days} day${days === 1 ? "" : "s"} saved on this phone</span></h2>
      <p class="note" style="margin:0 0 12px">Your data lives only on this phone. Save a backup every Sunday.<br>
        <b>${lastBackupText()}</b>${storageProtected ? " · storage protected on this phone" : ""}</p>
      <div class="choice">
        <button data-backup="save">Save backup file</button>
        <button data-backup="load">Load backup file</button>
      </div>
      <div class="choice" style="margin-top:8px">
        <button data-backup="copy">Copy as text</button>
        <button data-backup="paste">Paste text</button>
      </div>
      <div class="choice" style="margin-top:8px">
        <button data-backup="csv">Export CSV<small>sets, days, measurements</small></button>
        <button data-backup="ics">Phone reminders<small>add to Calendar</small></button>
      </div>
      <input type="file" id="backup-file" accept=".json,application/json" hidden>
      <div id="paste-box" hidden>
        <textarea id="paste-text" rows="5" style="width:100%;margin-top:10px" placeholder="Paste your backup text here"></textarea>
        <button class="btn primary" data-backup="restore" style="width:100%;margin-top:8px">Restore from this text</button>
        <p class="note" style="margin-top:6px">Restoring replaces what's on this phone now.</p>
      </div>
    </section>`;
}

// Share files with the iPhone share sheet, or download them elsewhere.
async function shareOrDownload(files, title) {
  if (navigator.canShare && navigator.canShare({ files })) {
    try { await navigator.share({ files, title }); return true; }
    catch (e) { if (e.name === "AbortError") return false; }
  }
  files.forEach(file => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
  return true;
}

// ---------------------------------------------------------------
// CSV export: all logs as three spreadsheets
// ---------------------------------------------------------------
function csvLine(cells) {
  return cells.map(c => {
    const t = c === null || c === undefined ? "" : String(c);
    return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  }).join(",");
}
function csvFiles() {
  const d = todayKey();
  const sets = [csvLine(["date", "workout", "exercise", "planned", "set", "kg", "reps", "rir"])];
  data.gym.sessions.forEach(s => s.exercises.forEach(e => {
    const def = PROGRAM && PROGRAM.workouts[s.workout] && PROGRAM.workouts[s.workout].exercises[e.slot];
    e.sets.forEach((x, i) => sets.push(csvLine([s.date, s.workout, e.name, def ? def.name : "", i + 1, x.kg, x.reps, x.rir])));
  }));
  const days = [csvLine(["date", "weight_kg", "sleep_h", "neck_pain", "kcal", "protein_g", "routine_done", "training", "bjj_min", "bjj_intensity", "bjj_notes", "bjj_injury"])];
  Object.keys(data.days).sort().forEach(k => {
    const x = readDay(data, k), b = x.bjj || {};
    days.push(csvLine([k, x.weight, x.sleep, x.pain, x.calories, x.protein, x.routineDone ? 1 : 0, x.training, b.min, b.intensity, b.notes, b.injury]));
  });
  const names = PROGRAM ? ((PROGRAM.tracking || {}).every_2_weeks_cm || []) : [];
  const meas = [csvLine(["date", ...names.map(n => n + " (cm)")])];
  data.gym.measurements.forEach(m => meas.push(csvLine([m.date, ...names.map(n => m.values[n])])));
  const f = (name, lines) => new File([lines.join("\n") + "\n"], `mountain1-${name}-${d}.csv`, { type: "text/csv" });
  return [f("sets", sets), f("days", days), f("measurements", meas)];
}

// ---------------------------------------------------------------
// Phone reminders: a calendar file with alarms, made from the program.
// A web app on iPhone can't send timed notifications without a server,
// so the iPhone Calendar does it: meal times on work days, lights out
// (30 min before), measurement day every 2 weeks, photos every 4 weeks.
// ---------------------------------------------------------------
function icsFile() {
  const BYDAY = { Sunday: "SU", Monday: "MO", Tuesday: "TU", Wednesday: "WE", Thursday: "TH", Friday: "FR", Saturday: "SA" };
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const firstOn = dayName => { let k = todayKey(); while (DAY_NAMES[keyToDate(k).getDay()] !== dayName) k = addDays(k, 1); return k; };
  const dt = (key, time) => key.replace(/-/g, "") + "T" + time.replace(":", "") + "00";
  const clean = t => String(t).replace(/[,;\\]/g, m => "\\" + m).replace(/\n/g, " ");
  const ev = [];
  const add = (uid, key, time, title, rrule, alarm = "PT0M", note = "") => ev.push(
    "BEGIN:VEVENT", `UID:${uid}@mountain1`, `DTSTAMP:${stamp}`, `DTSTART:${dt(key, time)}`, "DURATION:PT10M",
    `SUMMARY:${clean(title)}`, ...(note ? [`DESCRIPTION:${clean(note)}`] : []), `RRULE:${rrule}`,
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${clean(title)}`, `TRIGGER:${alarm}`, "END:VALARM", "END:VEVENT");
  PROGRAM.week.forEach(d => {
    const key = firstOn(d.day), by = BYDAY[d.day];
    const workDay = d.timeline.some(it => it.category === "work");
    d.timeline.forEach((it, i) => {
      if (workDay && it.category === "meal") add(`meal-${by}-${i}`, key, it.time, it.label + (it.kcal ? ` (${it.kcal} kcal)` : ""), `FREQ=WEEKLY;BYDAY=${by}`);
      if (it.category === "sleep" && /lights out/i.test(it.label)) add(`lights-${by}`, key, it.time, "Lights out", `FREQ=WEEKLY;BYDAY=${by}`, "-PT30M", "Wind down: lights out in 30 minutes.");
    });
  });
  const last = data.gym.measurements.length ? data.gym.measurements[data.gym.measurements.length - 1].date : null;
  const mDay = last && addDays(last, 14) > todayKey() ? addDays(last, 14) : todayKey();
  add("measure", mDay, "07:30", "Measurement day", "FREQ=WEEKLY;INTERVAL=2", "PT0M", "Neck, shoulders, chest, arm, forearm, waist, calf. Log them in Mountain 1, Gym tab.");
  const lp = typeof lastPhotoDate === "function" ? lastPhotoDate() : "";
  const pDay = lp && addDays(lp, 28) > todayKey() ? addDays(lp, 28) : todayKey();
  add("photos", pDay, "07:35", "Progress photos", "FREQ=WEEKLY;INTERVAL=4", "PT0M", "Front, side and back. Same light and time.");
  const text = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Mountain 1//EN", "CALSCALE:GREGORIAN", "X-WR-CALNAME:Mountain 1", ...ev, "END:VCALENDAR"].join("\r\n");
  return new File([text], "mountain1-reminders.ics", { type: "text/calendar" });
}

async function saveBackupFile() {
  const file = new File([backupText()], backupFileName(), { type: "application/json" });
  // iPhone: open the share sheet ("Save to Files", AirDrop, Mail…)
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: "Mountain 1 backup" }); markBackedUp(); return; }
    catch (e) { if (e.name === "AbortError") return; }
  }
  // Other browsers: a normal download.
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = backupFileName();
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  markBackedUp();
}

document.getElementById("screen").addEventListener("click", async e => {
  const el = e.target.closest("[data-backup]");
  if (!el) return;
  const what = el.dataset.backup;
  if (what === "save") saveBackupFile();
  else if (what === "load") document.getElementById("backup-file").click();
  else if (what === "copy") {
    try { await navigator.clipboard.writeText(backupText()); toast("Backup copied"); markBackedUp(); }
    catch (err) {
      const box = document.getElementById("paste-box");
      box.hidden = false;
      const t = document.getElementById("paste-text");
      t.value = backupText(); t.select();
      toast("Select all and copy");
    }
  }
  else if (what === "paste") {
    document.getElementById("paste-box").hidden = false;
    document.getElementById("paste-text").focus();
  }
  else if (what === "restore") restoreFrom(document.getElementById("paste-text").value);
  else if (what === "csv") shareOrDownload(csvFiles(), "Mountain 1 export");
  else if (what === "ics") {
    if (!PROGRAM) return toast("Open the app with signal once first");
    shareOrDownload([icsFile()], "Mountain 1 reminders");
    toast("Open the file and tap Add All");
  }
});

document.getElementById("screen").addEventListener("change", e => {
  if (e.target.id !== "backup-file" || !e.target.files[0]) return;
  const reader = new FileReader();
  reader.onload = () => restoreFrom(reader.result);
  reader.readAsText(e.target.files[0]);
});
