
async function checkStaffAccess() {
  const { data, error } = await supabaseClient.auth.getSession();

  if (error || !data.session) {
    window.location.href = "login.html";
    return;
  }

  const { data: profile, error: profileError } = await supabaseClient
    .from("profiles")
    .select("role, username, job_title")
    .eq("id", data.session.user.id)
    .single();

  if (profileError || !profile || !["admin", "staff"].includes(profile.role)) {
    await supabaseClient.auth.signOut();
    window.location.href = "login.html";
    return;
  }

  window.currentUser = data.session.user;
  window.currentProfile = profile;
}

async function logoutUser() {
  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    alert(error.message);
    return;
  }

  window.location.href = "login.html";
}

// Monitor session changes
supabaseClient.auth.onAuthStateChange((event, session) => {
  if (event === "SIGNED_OUT" || !session) {
    if (!window.location.pathname.endsWith("login.html")) {
      window.location.href = "login.html";
    }
  }
});

document.addEventListener("DOMContentLoaded", () => {
  checkStaffAccess();
});
