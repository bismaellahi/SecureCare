let records = [];
let staffRole = "";

const $ = id => document.getElementById(id);
const esc = value => String(value ?? "-").replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[c]);
const symptomList = p => Array.isArray(p.symptoms)
  ? p.symptoms : String(p.symptoms || "").split(",").map(s => s.trim()).filter(Boolean);

/* ---------- Triage: weighted score + binary max-heap ---------- */
function triageScore(p, now = Date.now()) {
  const reasons = [`${p.severity || "Unknown"} severity`];
  let score = { High: 50, Medium: 30, Low: 10 }[p.severity] || 0;
  if (symptomList(p).includes("Breathing Difficulty")) { score += 30; reasons.push("breathing difficulty"); }
  if (p.age >= 60 || p.age <= 5) { score += 15; reasons.push("vulnerable age"); }
  const minutes = Math.max(0, Math.floor((now - new Date(p.created_at)) / 60000)) || 0;
  score += Math.min(20, Math.floor(minutes / 10));  // ageing prevents starvation
  return { ...p, score, minutes, reasons: reasons.join(", ") };
}

class MaxHeap {
  constructor(compare) { this.items = []; this.compare = compare; }
  push(item) {
    const a = this.items;
    a.push(item);
    for (let i = a.length - 1; i > 0;) {
      const parent = (i - 1) >> 1;
      if (this.compare(a[i], a[parent]) <= 0) break;
      [a[i], a[parent]] = [a[parent], a[i]];
      i = parent;
    }
  }
  pop() {
    const a = this.items, top = a[0], last = a.pop();
    if (a.length) {
      a[0] = last;
      for (let i = 0;;) {
        let best = i;
        for (const child of [2 * i + 1, 2 * i + 2])
          if (child < a.length && this.compare(a[child], a[best]) > 0) best = child;
        if (best === i) break;
        [a[i], a[best]] = [a[best], a[i]];
        i = best;
      }
    }
    return top;
  }
}

function buildQueue(list) {
  const heap = new MaxHeap((a, b) => a.score - b.score || a.minutes - b.minutes);
  list.filter(p => p.status === "Waiting").forEach(p => heap.push(triageScore(p)));
  const ordered = [];
  while (heap.items.length) ordered.push(heap.pop());
  return ordered;
}

/* ---------- Rendering ---------- */
function drawBars(id, entries) {
  const max = Math.max(1, ...entries.map(e => e[1]));
  $(id).innerHTML = entries.length ? entries.map(([label, count]) => `
    <div class="bar-row"><span>${esc(label)}</span>
      <div class="bar-track"><div class="bar-fill" style="width:${count / max * 100}%"></div></div>
      <strong>${count}</strong></div>`).join("") : `<p class="muted">No data yet.</p>`;
}

const tally = (labels) => labels.reduce((map, l) => map.set(l, (map.get(l) || 0) + 1), new Map());

function render() {
  const queue = buildQueue(records);
  $("queue-body").innerHTML = queue.map((p, i) => `
    <tr><td>${i + 1}</td><td>${esc(p.token)}</td><td>${esc(p.full_name)}</td>
    <td><strong>${p.score}</strong></td><td>${esc(p.reasons)}</td><td>${p.minutes} min</td></tr>`).join("")
    || `<tr><td colspan="6">No patients are waiting.</td></tr>`;
  $("call-next").disabled = !queue.length;

  drawBars("chart-symptoms", [...tally(records.flatMap(symptomList))].sort((a, b) => b[1] - a[1]));
  const ages = tally(records.filter(p => p.age != null).map(p =>
    p.age <= 12 ? "0–12" : p.age <= 25 ? "13–25" : p.age <= 45 ? "26–45" : p.age <= 59 ? "46–59" : "60+"));
  drawBars("chart-ages", ["0–12", "13–25", "26–45", "46–59", "60+"].map(g => [g, ages.get(g) || 0]));
  const severity = tally(records.map(p => p.severity));
  drawBars("chart-severity", ["High", "Medium", "Low"].map(s => [s, severity.get(s) || 0]));

  const perDay = tally(records.map(p => new Date(p.created_at).toDateString()));
  drawBars("chart-days", Array.from({ length: 7 }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() - 6 + i);
    return [d.toLocaleDateString(undefined, { weekday: "short", day: "numeric" }), perDay.get(d.toDateString()) || 0];
  }));

  const phones = new Map();
  records.forEach(p => {
    const key = String(p.phone || "").replace(/\D/g, "").replace(/^92/, "0");
    if (key) phones.set(key, [...(phones.get(key) || []), p]);
  });
  $("repeat-body").innerHTML = [...phones].filter(([, v]) => v.length > 1).map(([phone, visits]) => `
    <tr><td>${esc(phone)}</td><td>${visits.length}</td><td>${visits.map(v =>
      esc(`${v.token} · ${v.full_name} · ${new Date(v.created_at).toLocaleDateString()} · ${v.status}`)).join("<br>")}</td></tr>`).join("")
    || `<tr><td colspan="3">No repeated phone numbers found.</td></tr>`;
}

/* ---------- Data ---------- */
async function audit(action, details) {
  const { data } = await supabaseClient.auth.getSession();
  const user = data.session?.user;
  if (!user) return;
  const { error } = await supabaseClient.from("activity_logs")
    .insert({ actor_id: user.id, actor_email: user.email, action, details });
  if (error) console.error("Audit log error:", error.message);
}

async function loadInsights() {
  const { data, error } = await supabaseClient.from("patient_intakes")
    .select("*").order("created_at", { ascending: false });
  if (error) { $("insights-message").textContent = "Unable to load records: " + error.message; return; }
  records = data || [];
  $("insights-message").textContent = `${records.length} record(s) analysed.`;
  render();
}

async function callNext() {
  $("call-next").disabled = true;
  await loadInsights();
  const next = buildQueue(records)[0];
  if (!next) return;
  // Only succeeds if nobody else has picked this patient meanwhile.
  const { data, error } = await supabaseClient.from("patient_intakes")
    .update({ status: "In Review" }).eq("id", next.id).eq("status", "Waiting").select("id");
  if (error || !data?.length) {
    alert(error ? error.message : "This patient could not be called. Please try again.");
  } else {
    await audit("Status Updated", `Patient ${next.token}: called from triage queue (Waiting to In Review).`);
    alert(`Now calling ${next.token} (${next.full_name}).`);
  }
  await loadInsights();
}

/* ---------- Encrypted backup: PBKDF2 + AES-GCM ---------- */
const toBase64 = bytes => btoa(Array.from(bytes, b => String.fromCharCode(b)).join(""));
const fromBase64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));

async function deriveKey(password, salt) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

async function encryptBackup(list, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await deriveKey(password, salt),
    new TextEncoder().encode(JSON.stringify(list)));
  return { salt: toBase64(salt), iv: toBase64(iv), data: toBase64(new Uint8Array(cipher)) };
}

async function decryptBackup(file, password) {
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(file.iv) },
    await deriveKey(password, fromBase64(file.salt)), fromBase64(file.data));
  return JSON.parse(new TextDecoder().decode(plain));
}

async function downloadBackup() {
  const password = $("backup-password").value;
  if (staffRole !== "admin") return;
  if (password.length < 10) { $("backup-message").textContent = "Use at least 10 characters."; return; }
  const backup = await encryptBackup(records, password);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: "application/json" }));
  link.download = `SecureCare_Backup_${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  $("backup-message").textContent = `Encrypted backup created (${records.length} records).`;
  await audit("Encrypted Backup Exported", `${records.length} patient record(s) exported.`);
}

async function verifyBackup(event) {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const list = await decryptBackup(JSON.parse(await file.text()), $("backup-password").value);
    $("backup-message").textContent = `Verified: file is intact and holds ${list.length} record(s).`;
  } catch {
    $("backup-message").textContent = "Verification failed: wrong password, or the file is damaged or altered.";
  }
  event.target.value = "";
}

document.addEventListener("DOMContentLoaded", async () => {
  const { data } = await supabaseClient.auth.getSession();
  if (!data.session) return;  // common.js redirects to login
  const { data: profile } = await supabaseClient.from("profiles")
    .select("role").eq("id", data.session.user.id).single();
  if (!["admin", "staff"].includes(profile?.role)) return;
  staffRole = profile.role;
  if (staffRole === "admin") $("backup-panel").classList.remove("hidden");

  $("insights-refresh").addEventListener("click", loadInsights);
  $("call-next").addEventListener("click", callNext);
  $("backup-download").addEventListener("click", downloadBackup);
  $("backup-file").addEventListener("change", verifyBackup);
  await loadInsights();
});
