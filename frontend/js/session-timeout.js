// Signs staff out after 15 minutes without activity (shared across tabs).
(() => {
  const LIMIT = 15 * 60 * 1000;
  const KEY = "securecare-last-activity";
  let last = Date.now();
  const read = () => { try { return Number(localStorage.getItem(KEY)) || 0; } catch { return 0; } };
  const touch = () => { last = Date.now(); try { localStorage.setItem(KEY, last); } catch {} };
  const check = async () => {
    if (Date.now() - Math.max(last, read()) < LIMIT) return false;
    await supabaseClient.auth.signOut();
    window.location.href = "login.html";
    return true;
  };
  ["click", "keydown", "mousemove", "scroll", "touchstart"].forEach(type =>
    document.addEventListener(type, async () => { if (!(await check())) touch(); }, { passive: true }));
  touch();
  setInterval(check, 30000);
})();
