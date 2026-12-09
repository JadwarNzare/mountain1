// settings.js — the Settings card: your daily food targets and the
// day the 90 days start. Lives on the Review screen, above Backup.

function settingsCard() {
  const s = data.settings;
  return `
    <section class="card" id="settings">
      <h2>Settings</h2>
      <div class="row2">
        <label class="field">Protein target (g) <input type="number" inputmode="numeric" min="1" step="1" id="s-proteinTarget" data-setting="proteinTarget" value="${s.proteinTarget}"></label>
        <label class="field">Calorie target (kcal) <input type="number" inputmode="numeric" min="1" step="50" id="s-calorieTarget" data-setting="calorieTarget" value="${s.calorieTarget}"></label>
      </div>
      <p class="note" style="margin-top:6px">From ${niceDate(GYM_PLAN_CHANGE)} the calorie target comes from your program, per day (docs/program.json).</p>
      <label class="field">My why <small>read every morning</small>
        <textarea id="s-why" data-setting="why" rows="9">${esc(s.why || "")}</textarea></label>
      <label class="field">Day 1 of the 90 days <input type="date" id="s-startDate" data-setting="startDate" value="${s.startDate}"></label>
      <p class="note" style="margin-top:8px">${startNote()}</p>
    </section>`;
}

function startNote() {
  const n = programDay(data, todayKey());
  const end = addDays(data.settings.startDate, 89);
  if (n < 1) return `Starts ${startLabel(true)} and ends ${niceDate(end)}.`;
  if (n <= 90) return `Today is day ${n} of 90. Ends ${niceDate(end)}.`;
  return `Finished ${niceDate(end)}.`;
}

// Save when you leave a field (or press Done), so half-typed numbers
// never count. Empty or zero values are ignored and the old value comes back.
document.getElementById("screen").addEventListener("change", e => {
  const f = e.target.dataset.setting;
  if (!f) return;
  const v = e.target.value;
  if (f === "why") {
    data.settings.why = v.trim();
    saveData(data);
    return toast("Your why is saved");
  }
  if (f === "startDate") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) { e.target.value = data.settings.startDate; return toast("Pick a start date"); }
    data.settings.startDate = v;
  } else {
    const num = Math.round(Number(v));
    if (!num || num < 1) { e.target.value = data.settings[f]; return toast("Enter a number above 0"); }
    data.settings[f] = num;
    e.target.value = num;
  }
  saveData(data);
  const note = document.querySelector("#settings .note");
  if (note) note.textContent = startNote();
  toast("Saved");
});
