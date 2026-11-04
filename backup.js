// backup.js — save all your data and load it back.
// Two ways, so it works everywhere:
//   1. A backup FILE (shared via the iPhone share sheet: save to Files, AirDrop, mail…)
//   2. Backup TEXT you can copy, and paste back in (handy when moving between apps)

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
      <p class="note" style="margin:0 0 12px">Your data lives only on this phone. Save a backup every Sunday.</p>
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
    try { await navigator.share({ files: [file], title: "Mountain 1 backup" }); return; }
    catch (e) { if (e.name === "AbortError") return; }
  }
  // Other browsers: a normal download.
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = backupFileName();
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

document.getElementById("screen").addEventListener("click", async e => {
  const el = e.target.closest("[data-backup]");
  if (!el) return;
  const what = el.dataset.backup;
  if (what === "save") saveBackupFile();
  else if (what === "load") document.getElementById("backup-file").click();
  else if (what === "copy") {
    try { await navigator.clipboard.writeText(backupText()); toast("Backup copied"); }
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
