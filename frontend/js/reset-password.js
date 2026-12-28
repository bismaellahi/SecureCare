
const resetForm = document.getElementById("reset-form");

if (resetForm) {
  resetForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const password = document.getElementById("new-password").value;
    const confirmPassword = document.getElementById("confirm-password").value;

    const errorBox = document.getElementById("reset-error");
    const successBox = document.getElementById("reset-success");
    const button = document.getElementById("reset-button");

    errorBox.classList.add("hidden");
    successBox.classList.add("hidden");

    if (password.length < 8) {
      errorBox.textContent = "Password must contain at least 8 characters.";
      errorBox.classList.remove("hidden");
      return;
    }

    if (password !== confirmPassword) {
      errorBox.textContent = "Passwords do not match.";
      errorBox.classList.remove("hidden");
      return;
    }

    button.disabled = true;
    button.textContent = "Updating...";

    try {
      const { error } = await supabaseClient.auth.updateUser({
        password: password
      });

      if (error) throw error;

      successBox.textContent =
        "Password updated successfully! You can now sign in with your new password.";

      successBox.classList.remove("hidden");
      resetForm.reset();

    } catch (error) {
      errorBox.textContent = error.message || "Unable to update password.";
      errorBox.classList.remove("hidden");
    } finally {
      button.disabled = false;
      button.textContent = "Update Password →";
    }
  });
}
