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
      <input type="file" id="backup-file" accept=".json,application/json" hidden>
      <div id="paste-box" hidden>
        <textarea id="paste-text" rows="5" style="width:100%;margin-top:10px" placeholder="Paste your backup text here"></textarea>
        <button class="btn primary" data-backup="restore" style="width:100%;margin-top:8px">Restore from this text</button>
        <p class="note" style="margin-top:6px">Restoring replaces what's on this phone now.</p>
      </div>
    </section>`;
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
});

document.getElementById("screen").addEventListener("change", e => {
  if (e.target.id !== "backup-file" || !e.target.files[0]) return;
  const reader = new FileReader();
  reader.onload = () => restoreFrom(reader.result);
  reader.readAsText(e.target.files[0]);
});
