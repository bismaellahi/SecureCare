
let allPatients = [];
let currentProfile = null;

document.addEventListener("DOMContentLoaded", async () => {
  document.getElementById("refresh-patients")
    ?.addEventListener("click", loadPatients);

  document.getElementById("patient-search")
    ?.addEventListener("input", renderPatients);

  document.getElementById("severity-filter")
    ?.addEventListener("change", renderPatients);

  document.getElementById("status-filter")
    ?.addEventListener("change", renderPatients);

  document.getElementById("export-patients")
    ?.addEventListener("click", exportPatientsCSV);

  document.getElementById("patients-table-body")
    ?.addEventListener("change", handleTableChange);

  document.getElementById("patients-table-body")
    ?.addEventListener("click", handleTableClick);

  await loadCurrentProfile();
  await loadPatients();
});

async function loadCurrentProfile() {
  const { data: sessionData, error: sessionError } =
    await supabaseClient.auth.getSession();

  if (sessionError || !sessionData.session) {
    window.location.href = "login.html";
    return;
  }

  const { data, error } = await supabaseClient
    .from("profiles")
    .select("id, username, email, role, job_title")
    .eq("id", sessionData.session.user.id)
    .single();

  if (error || !data || !["admin", "staff"].includes(data.role)) {
    alert("You do not have permission to access patient records.");
    await supabaseClient.auth.signOut();
    window.location.href = "login.html";
    return;
  }

  currentProfile = data;
}

async function loadPatients() {
  const message = document.getElementById("patients-message");
  const tableBody = document.getElementById("patients-table-body");

  message.textContent = "Loading records...";

  const { data, error } = await supabaseClient
    .from("patient_intakes")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    message.textContent = "Unable to load records: " + error.message;
    tableBody.innerHTML = "";
    console.error(error);
    return;
  }

  allPatients = data || [];

  updatePatientCounts();
  renderPatients();

  message.textContent =
    allPatients.length + " patient record(s) found.";
}

function updatePatientCounts() {
  document.getElementById("count-all").textContent =
    allPatients.length;

  document.getElementById("count-high").textContent =
    allPatients.filter(p => p.severity?.toLowerCase() === "high").length;

  document.getElementById("count-medium").textContent =
    allPatients.filter(p => p.severity?.toLowerCase() === "medium").length;

  document.getElementById("count-low").textContent =
    allPatients.filter(p => p.severity?.toLowerCase() === "low").length;
}

function getFilteredPatients() {
  const search =
    document.getElementById("patient-search").value.trim().toLowerCase();

  const severity =
    document.getElementById("severity-filter").value;

  const status =
    document.getElementById("status-filter").value;

  return allPatients.filter(patient => {
    const matchesSearch =
      (patient.full_name || "").toLowerCase().includes(search) ||
      (patient.token || "").toLowerCase().includes(search);

    const matchesSeverity =
      severity === "All" || patient.severity === severity;

    const matchesStatus =
      status === "All" || patient.status === status;

    return matchesSearch && matchesSeverity && matchesStatus;
  });
}

function renderPatients() {
  const tableBody = document.getElementById("patients-table-body");
  const filtered = getFilteredPatients();

  if (filtered.length === 0) {
    tableBody.innerHTML =
      `<tr><td colspan="7">No patient records found.</td></tr>`;
    return;
  }

  tableBody.innerHTML = filtered.map(patient => `
    <tr>
      <td>${escapeHTML(patient.token || "-")}</td>

      <td>${escapeHTML(patient.full_name || "-")}</td>

      <td>
        ${escapeHTML(String(patient.age ?? "-"))}
        /
        ${escapeHTML(patient.gender || "-")}
      </td>

      <td>
        ${escapeHTML(
          Array.isArray(patient.symptoms)
            ? patient.symptoms.join(", ")
            : patient.symptoms || "-"
        )}
      </td>

      <td>${escapeHTML(patient.severity || "-")}</td>

      <td>${escapeHTML(patient.status || "-")}</td>

      <td>
        <select class="status-action"
                data-id="${escapeHTML(patient.id)}">
          <option value="Waiting"
            ${patient.status === "Waiting" ? "selected" : ""}>
            Waiting
          </option>

          <option value="In Review"
            ${patient.status === "In Review" ? "selected" : ""}>
            In Review
          </option>

          <option value="Completed"
            ${patient.status === "Completed" ? "selected" : ""}>
            Completed
          </option>
        </select>

        ${
          currentProfile?.role === "admin"
            ? `<button class="btn btn-outline delete-patient"
                       data-id="${escapeHTML(patient.id)}"
                       type="button">
                 Delete
               </button>`
            : ""
        }
      </td>
    </tr>
  `).join("");
}

async function handleTableChange(event) {
  if (!event.target.classList.contains("status-action")) {
    return;
  }

  const patientId = event.target.dataset.id;
  const newStatus = event.target.value;

  await updatePatientStatus(patientId, newStatus);
}

async function handleTableClick(event) {
  const button = event.target.closest(".delete-patient");

  if (!button) {
    return;
  }

  await deletePatient(button.dataset.id);
}

async function addAuditLog(action, details) {
  const { data: sessionData, error: sessionError } =
    await supabaseClient.auth.getSession();

  if (sessionError || !sessionData.session) {
    throw new Error("Your session has expired. Please sign in again.");
  }

  const user = sessionData.session.user;

  const { error } = await supabaseClient
    .from("activity_logs")
    .insert({
      actor_id: user.id,
      actor_email: user.email,
      action: action,
      details: details
    });

  if (error) {
    console.error("Audit log error:", error);
    throw error;
  }
}

async function updatePatientStatus(patientId, newStatus) {
  const patient = allPatients.find(p => p.id === patientId);

  if (!patient) {
    return;
  }

  const oldStatus = patient.status || "Unknown";

  if (oldStatus === newStatus) {
    return;
  }

  const { error } = await supabaseClient
    .from("patient_intakes")
    .update({ status: newStatus })
    .eq("id", patientId);

  if (error) {
    alert("Status update failed: " + error.message);
    await loadPatients();
    return;
  }

  try {
    await addAuditLog(
      "Status Updated",
      `Patient ${patient.token}: status changed from ${oldStatus} to ${newStatus}.`
    );
  } catch (logError) {
    alert(
      "Status was updated, but its audit log could not be saved: " +
      logError.message
    );
  }

  await loadPatients();
}

async function deletePatient(patientId) {
  if (currentProfile?.role !== "admin") {
    alert("Only an admin can delete patient records.");
    return;
  }

  const patient = allPatients.find(p => p.id === patientId);

  if (!patient) {
    return;
  }

  const confirmed = confirm(
    `Are you sure you want to delete patient ${patient.token}?\n\nThis action cannot be undone.`
  );

  if (!confirmed) {
    return;
  }

  const { error } = await supabaseClient
    .from("patient_intakes")
    .delete()
    .eq("id", patientId);

  if (error) {
    alert("Patient deletion failed: " + error.message);
    return;
  }

  try {
    await addAuditLog(
      "Patient Record Deleted",
      `Deleted patient record ${patient.token}.`
    );
  } catch (logError) {
    alert(
      "Patient was deleted, but the audit log could not be saved: " +
      logError.message
    );
  }

  await loadPatients();
}

function exportPatientsCSV() {
  const patients = getFilteredPatients();

  if (patients.length === 0) {
    alert("There are no patient records to export.");
    return;
  }

  const headers = [
    "Token",
    "Patient Name",
    "Age",
    "Gender",
    "Phone",
    "Symptoms",
    "Duration",
    "Severity",
    "Status",
    "Registered Date"
  ];

  function csvValue(value) {
    let text = String(value ?? "");

    // Prevent spreadsheet formula execution.
    if (/^[=+\-@\t\r]/.test(text)) {
      text = "'" + text;
    }

    return '"' + text.replace(/"/g, '""') + '"';
  }

  const rows = patients.map(patient => [
    patient.token,
    patient.full_name,
    patient.age,
    patient.gender,
    patient.phone,
    Array.isArray(patient.symptoms)
      ? patient.symptoms.join(", ")
      : patient.symptoms,
    patient.duration,
    patient.severity,
    patient.status,
    patient.created_at
      ? new Date(patient.created_at).toLocaleString()
      : ""
  ]);

  const csvContent = [
    headers.map(csvValue).join(","),
    ...rows.map(row => row.map(csvValue).join(","))
  ].join("\n");

  const blob = new Blob(
    ["\uFEFF" + csvContent],
    { type: "text/csv;charset=utf-8;" }
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = "SecureCare_Patient_Records.csv";

  document.body.appendChild(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(url);
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[character]);
}
