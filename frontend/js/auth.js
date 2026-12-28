
const loginForm = document.getElementById("login-form");
const loginError = document.getElementById("login-error");
const loginButton = document.getElementById("login-button");

if (loginForm) {
  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;

    loginError.textContent = "";
    loginError.classList.add("hidden");

    loginButton.disabled = true;
    loginButton.textContent = "Signing in...";

    try {
      const { data, error } = await supabaseClient.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;

      const { data: profile, error: profileError } = await supabaseClient
        .from("profiles")
        .select("role, username, job_title")
        .eq("id", data.user.id)
        .single();

      if (profileError) throw profileError;

      if (!["admin", "staff"].includes(profile.role)) {
        await supabaseClient.auth.signOut();
        throw new Error("You are not authorized to access the staff portal.");
      }

      // Record successful login
      const { error: logError } = await supabaseClient
        .from("activity_logs")
        .insert({
          actor_id: data.user.id,
          actor_email: data.user.email,
          action: "Sign In",
          details: "Staff successfully signed in."
        });

      if (logError) {
        console.error("Login audit error:", logError.message);
      }

      window.location.href = "dashboard.html";

    } catch (error) {

      // Record failed login attempt
      if (
        error.code === "invalid_credentials" ||
        error.message?.toLowerCase().includes("invalid login credentials")
      ) {
        const { error: failedLogError } =
          await supabaseClient.functions.invoke(
            "log-failed-login",
            {
              body: { email }
            }
          );

        if (failedLogError) {
          console.error(
            "Failed login logging error:",
            failedLogError.message
          );
        }
      }

      loginError.textContent =
        error.message || "Login failed. Please try again.";

      loginError.classList.remove("hidden");

    } finally {
      loginButton.disabled = false;
      loginButton.textContent = "Sign In →";
    }
  });
}

// Forgot password
const forgotPasswordButton = document.getElementById("forgot-password");

if (forgotPasswordButton) {
  forgotPasswordButton.addEventListener("click", async () => {
    const email = document.getElementById("email").value.trim();

    if (!email) {
      alert("Please enter your email address first.");
      return;
    }

    const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin + "/reset-password.html"
    });

    if (error) {
      alert(error.message);
    } else {
      alert("Password reset link has been sent to your email.");
    }
  });
}

// Logout
async function logoutUser() {
  const { data } = await supabaseClient.auth.getUser();

  if (data.user) {
    const { error } = await supabaseClient
      .from("activity_logs")
      .insert({
        actor_id: data.user.id,
        actor_email: data.user.email,
        action: "Sign Out",
        details: "Staff signed out."
      });

    if (error) {
      console.error("Logout audit error:", error.message);
    }
  }

  await supabaseClient.auth.signOut();
  window.location.href = "login.html";
}
