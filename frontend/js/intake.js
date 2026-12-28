
const intakeForm = document.getElementById("intake-form");

if (intakeForm) {
  intakeForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const errorBox = document.getElementById("intake-error");
    const successBox = document.getElementById("intake-success");
    const submitButton = document.getElementById("intake-button");

    errorBox.textContent = "";
    errorBox.classList.add("hidden");
    successBox.textContent = "";
    successBox.classList.add("hidden");

    const symptoms = Array.from(
      document.querySelectorAll('input[name="symptoms"]:checked')
    ).map(item => item.value);

    if (symptoms.length === 0) {
      errorBox.textContent = "Please select at least one symptom.";
      errorBox.classList.remove("hidden");
      return;
    }

    const token = "SC-" + Date.now().toString().slice(-8);

    const patientData = {
      token,
      full_name: document.getElementById("full-name").value.trim(),
      age: Number(document.getElementById("age").value),
      gender: document.getElementById("gender").value,
      phone: document.getElementById("phone").value.trim(),
      symptoms,
      duration: document.getElementById("duration").value.trim(),
      severity: document.getElementById("severity").value,
      notes: document.getElementById("notes").value.trim(),
      status: "Waiting"
    };

    submitButton.disabled = true;
    submitButton.textContent = "Submitting...";

    try {
      const { error } = await supabaseClient
        .from("patient_intakes")
        .insert([patientData]);

      if (error) throw error;

      intakeForm.reset();

      successBox.textContent =
        "Registration successful! Your patient token is: " + token +
        ". Please save this token for your visit.";

      successBox.classList.remove("hidden");

    } catch (error) {
      errorBox.textContent =
        error.message || "Submission failed. Please try again.";

      errorBox.classList.remove("hidden");

    } finally {
      submitButton.disabled = false;
      submitButton.textContent = "Submit Health Intake →";
    }
  });
}
