
document.addEventListener("DOMContentLoaded", async () => {
  document.getElementById("refresh-audit")
    ?.addEventListener("click", loadAuditLogs);

  document.getElementById("refresh-failed-logins")
    ?.addEventListener("click", loadFailedLogins);

  document.getElementById("refresh-alerts")
    ?.addEventListener("click", loadSecurityAlerts);

  await loadDashboard();
});

let currentUserRole = "";


// Main Dashboard
async function loadDashboard() {
  const { data: sessionData, error: sessionError } =
    await supabaseClient.auth.getSession();

  if (sessionError || !sessionData.session) {
    window.location.href = "login.html";
    return;
  }

  const user = sessionData.session.user;

  // Load Patient Records
  const { data: patients, error } = await supabaseClient
    .from("patient_intakes")
    .select("token, full_name, severity, status, created_at")
    .order("created_at", { ascending: false });

  if (error) {
    document.getElementById("recent-patients").innerHTML =
      `<tr><td colspan="5">Unable to load patient records.</td></tr>`;

    console.error(error.message);
  } else {
    const records = patients || [];

    document.getElementById("total-patients").textContent =
      records.length;

    document.getElementById("pending-patients").textContent =
      records.filter(patient =>
        ["Waiting", "Pending", "In Review"].includes(patient.status)
      ).length;

    document.getElementById("high-patients").textContent =
      records.filter(patient =>
        patient.severity?.toLowerCase() === "high"
      ).length;

    document.getElementById("completed-patients").textContent =
      records.filter(patient =>
        patient.status?.toLowerCase() === "completed"
      ).length;

    const recentPatients =
      document.getElementById("recent-patients");

    if (records.length === 0) {
      recentPatients.innerHTML =
        `<tr><td colspan="5">No patient records found.</td></tr>`;
    } else {
      recentPatients.innerHTML = records.slice(0, 5).map(patient => `
        <tr>
          <td>${escapeHTML(patient.token || "-")}</td>
          <td>${escapeHTML(patient.full_name || "-")}</td>
          <td>${escapeHTML(patient.severity || "-")}</td>
          <td>${escapeHTML(patient.status || "-")}</td>
          <td>${patient.created_at
            ? new Date(patient.created_at).toLocaleDateString()
            : "-"}</td>
        </tr>
      `).join("");
    }
  }

  // Check Admin Role
  const { data: profile, error: profileError } =
    await supabaseClient
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();

  if (profileError) {
    console.error("Profile error:", profileError.message);
    return;
  }

  currentUserRole = profile.role;

  // Admin-only Security Monitoring
  if (currentUserRole === "admin") {
    document.getElementById("security-audit")
      ?.classList.remove("hidden");

    document.getElementById("failed-login-section")
      ?.classList.remove("hidden");

    document.getElementById("security-alerts")
      ?.classList.remove("hidden");

    await loadAuditLogs();
    await loadFailedLogins();
    await loadSecurityAlerts();
  }
}


// Security Audit Logs
async function loadAuditLogs() {
  if (currentUserRole !== "admin") return;

  const tbody = document.getElementById("audit-logs-body");
  const message = document.getElementById("audit-message");

  message.textContent = "Loading security logs...";

  const { data: logs, error } = await supabaseClient
    .from("activity_logs")
    .select("actor_email, action, details, created_at")
    .order("created_at", { ascending: false })
    .limit(25);

  if (error) {
    message.textContent = "Unable to load security logs.";
    console.error(error.message);
    return;
  }

  if (!logs || logs.length === 0) {
    tbody.innerHTML =
      `<tr><td colspan="4">No security logs found.</td></tr>`;

    message.textContent = "No activity recorded yet.";
    return;
  }

  tbody.innerHTML = logs.map(log => `
    <tr>
      <td>${escapeHTML(log.actor_email || "-")}</td>
      <td>${escapeHTML(log.action || "-")}</td>
      <td>${escapeHTML(log.details || "-")}</td>
      <td>${log.created_at
        ? new Date(log.created_at).toLocaleString()
        : "-"}</td>
    </tr>
  `).join("");

  message.textContent =
    `Showing latest ${logs.length} security activities.`;
}


// Failed Login Attempts
async function loadFailedLogins() {
  if (currentUserRole !== "admin") return;

  const tbody = document.getElementById("failed-login-body");
  const message = document.getElementById("failed-login-message");

  message.textContent = "Loading failed login attempts...";

  const { data: attempts, error } = await supabaseClient
    .from("failed_login_attempts")
    .select("email, reason, attempted_at")
    .order("attempted_at", { ascending: false })
    .limit(25);

  if (error) {
    message.textContent =
      "Unable to load failed login attempts.";

    console.error(error.message);
    return;
  }

  if (!attempts || attempts.length === 0) {
    tbody.innerHTML =
      `<tr><td colspan="3">No failed login attempts found.</td></tr>`;

    message.textContent =
      "No failed login attempts recorded yet.";

    return;
  }

  tbody.innerHTML = attempts.map(attempt => `
    <tr>
      <td>${escapeHTML(attempt.email || "-")}</td>
      <td>${escapeHTML(attempt.reason || "-")}</td>
      <td>${attempt.attempted_at
        ? new Date(attempt.attempted_at).toLocaleString()
        : "-"}</td>
    </tr>
  `).join("");

  message.textContent =
    `Showing latest ${attempts.length} failed login attempts.`;
}


// Security Alerts
async function loadSecurityAlerts() {
  if (currentUserRole !== "admin") return;

  const tbody = document.getElementById("security-alert-body");
  const message =
    document.getElementById("security-alert-message");

  message.textContent = "Checking suspicious activity...";

  const { data: attempts, error } = await supabaseClient
    .from("failed_login_attempts")
    .select("email, attempted_at")
    .order("attempted_at", { ascending: false })
    .limit(100);

  if (error) {
    message.textContent =
      "Unable to check security alerts.";

    console.error(error.message);
    return;
  }

  const fifteenMinutesAgo =
    Date.now() - (15 * 60 * 1000);

  const counts = {};

  (attempts || []).forEach(attempt => {
    const time = new Date(attempt.attempted_at).getTime();

    if (
      attempt.email &&
      Number.isFinite(time) &&
      time >= fifteenMinutesAgo
    ) {
      const email = attempt.email.toLowerCase();

      counts[email] = (counts[email] || 0) + 1;
    }
  });

  const suspicious = Object.entries(counts)
    .filter(([email, count]) => count >= 3)
    .sort((a, b) => b[1] - a[1]);

  if (suspicious.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="3">
          No suspicious login activity detected.
        </td>
      </tr>
    `;

    message.textContent =
      "No email has reached 3 failed attempts in the last 15 minutes.";

    return;
  }

  tbody.innerHTML = suspicious.map(([email, count]) => `
    <tr>
      <td>${escapeHTML(email)}</td>
      <td>${count}</td>
      <td>
        <strong>⚠ Suspicious Activity</strong>
      </td>
    </tr>
  `).join("");

  message.textContent =
    `${suspicious.length} suspicious login pattern(s) detected.`;
}


// Safe HTML Output
function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[character]);
}
