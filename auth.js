// auth.js
// Login + automatic role routing using the employees table.

function waitForSupabaseReady() {
  return new Promise((resolve) => {
    const getClient = () => {
      if (window.supabaseClient?.auth?.getSession) return window.supabaseClient;
      if (window.supabase?.auth?.getSession) return window.supabase;
      return null;
    };

    const client = getClient();
    if (client) return resolve(client);

    document.addEventListener("supabase-ready", () => resolve(getClient()), { once: true });
  });
}

function isRetryableAuthError(error) {
  const message = String(error?.message || "");
  const status = Number(error?.status || error?.statusCode || 0);
  return status === 504 || /\bHTTP 504\b|timeout|temporar/i.test(message);
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function signInWithRetry(sb, credentials) {
  const first = await sb.auth.signInWithPassword(credentials);
  if (!first.error || !isRetryableAuthError(first.error)) return first;

  await wait(1200);
  return sb.auth.signInWithPassword(credentials);
}

async function getEmployeeRoleByUserId(userId) {
  const sb = await waitForSupabaseReady();

  // Pull role from employees table (source of truth)
  const { data: emp, error } = await sb
    .from("employees")
    .select("role, active")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw error;
  setLoginLoadingState(false);
  return emp; // { role, active } or null
}

function setLoginLoadingState(isLoading) {
  const btn = document.getElementById("login-submit") || document.querySelector(".login-button");
  const email = document.getElementById("email");
  const password = document.getElementById("password");
  const toggle = document.getElementById("toggle-password");

  if (!btn) return;

  if (isLoading) {
    btn.disabled = true;
    btn.setAttribute("aria-busy", "true");
    btn.classList.add("is-loading");
    btn.dataset.originalText = btn.textContent;
    btn.textContent = "Entering…";

    if (email) email.disabled = true;
    if (password) password.disabled = true;
    if (toggle) toggle.disabled = true;
  } else {
    btn.disabled = false;
    btn.removeAttribute("aria-busy");
    btn.classList.remove("is-loading");
    btn.textContent = btn.dataset.originalText || btn.textContent;

    if (email) email.disabled = false;
    if (password) password.disabled = false;
    if (toggle) toggle.disabled = false;
  }
}


// Keep a direct CGL link through sign-in. Only a fixed local page is allowed.
function openRequestedCglSession(role) {
  const params = new URLSearchParams(location.search);
  if (params.get("open") !== "cgl-stacks" || !["admin", "seller", "manager", "employee"].includes(role)) return false;
  const id = params.get("session");
  const validId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id);
  const stack = params.get("stack");
  const selected = /^[1-9]\d{0,8}$/.test(stack) ? "&stack=" + stack : "";
  location.replace("cgl-stacks.html" + (validId ? "?session=" + id + selected : ""));
  return true;
}

async function routeUser(session) {
  const sb = await waitForSupabaseReady();

  if (!session?.user?.id) return;

  let emp = null;
  try {
    emp = await getEmployeeRoleByUserId(session.user.id);
  } catch (err) {
    console.error("❌ Role lookup failed:", err);
    return;
  }

  // If user has no employee row or is inactive, sign out and stay on login
  if (!emp || emp.active === false) {
    await sb.auth.signOut();
    return;
  }

  const role = String(emp.role || "").toLowerCase();

  if (openRequestedCglSession(role)) return;
  if (role === "admin") {
    window.location.href = "dashboard.html";
  } else if (role === "seller") {
    window.location.href = "seller-dashboard.html";
  } else if (role === "employee" || role === "manager") {
    window.location.href = "worker-dashboard.html";
  } else {
    // Unknown role -> safest behavior
    await sb.auth.signOut();
  }
}

/* =========================
   SHOW PASSWORD TOGGLE
========================= */
document.getElementById("toggle-password")?.addEventListener("click", () => {
  const passwordInput = document.getElementById("password");
  if (!passwordInput) return;

  const isPassword = passwordInput.type === "password";
  passwordInput.type = isPassword ? "text" : "password";

  const btn = document.getElementById("toggle-password");
  if (btn) btn.textContent = isPassword ? "🙈" : "👁";
});

/* =========================
   AUTO-ROUTE IF ALREADY LOGGED IN
   (Makes it automatic on refresh too)
========================= */
(async () => {
  const sb = await waitForSupabaseReady();
  const { data: { session }, error } = await sb.auth.getSession();
  if (error && isRetryableAuthError(error)) {
    console.error("Session error:", error);
    await sb.auth.signOut({ scope: "local" });
    return;
  }
  if (error) console.error("❌ Session error:", error);

  if (session) {
    // If already logged in, send them to the correct dashboard automatically
    await routeUser(session);
  }
})();

/* =========================
   LOGIN HANDLER
========================= */
document.getElementById("login-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();

  const sb = await waitForSupabaseReady();

  const email = document.getElementById("email")?.value.trim();
  const password = document.getElementById("password")?.value.trim();
  const feedback = document.getElementById("login-feedback");

  if (!email || !password) return;

setLoginLoadingState(true);

if (feedback) {
  feedback.style.color = "#d6b25e";
  feedback.textContent = "⏳ Entering secure portal…";
}

  const { data, error } = await signInWithRetry(sb, { email, password });

  if (error) {
    if (isRetryableAuthError(error)) {
      if (feedback) {
        feedback.style.color = "crimson";
        feedback.textContent = "Login service timed out. Please try again in a minute.";
      }
      setLoginLoadingState(false);
      return;
    }

    if (feedback) {
      feedback.style.color = "crimson";
      feedback.textContent = `❌ Login failed: ${error.message}`;
    }
    setLoginLoadingState(false);
    return;
  }

  const session = data?.session;
  if (!session) {
    if (feedback) {
      feedback.style.color = "crimson";
      feedback.textContent = "❌ Unexpected error. No session returned.";
    }
    setLoginLoadingState(false);
    return;
  }

  // Route based on employees.role (admin/employee)
  try {
    const emp = await getEmployeeRoleByUserId(session.user.id);

    if (!emp || emp.active === false) {
      if (feedback) {
        feedback.style.color = "crimson";
        feedback.textContent = "⚠️ Your account is not active. Contact an admin.";
      }
      await sb.auth.signOut();
      setLoginLoadingState(false);
      return;
    }

    const role = String(emp.role || "").toLowerCase();

    if (feedback) {
      feedback.style.color = "green";
      feedback.textContent = "✅ Login successful. Redirecting...";
    }

    setTimeout(() => {
      if (openRequestedCglSession(role)) return;
      if (role === "admin") window.location.href = "dashboard.html";
      else if (role === "seller") window.location.href = "seller-dashboard.html";
      else if (role === "employee" || role === "manager") window.location.href = "worker-dashboard.html";
      else window.location.href = "index.html";
    }, 500);

  } catch (err) {
    console.error("❌ Role lookup failed after login:", err);
    if (feedback) {
      feedback.style.color = "crimson";
      feedback.textContent = "❌ Could not verify your role. Please try again.";
    }
    await sb.auth.signOut();
    setLoginLoadingState(false);
  }
});

/* =========================
   RESET PASSWORD LINK
========================= */
document.getElementById("reset-link")?.addEventListener("click", async (e) => {
  e.preventDefault();

  const sb = await waitForSupabaseReady();

  const email = document.getElementById("email")?.value.trim();
  const feedback = document.getElementById("login-feedback");

  if (!email) {
    if (feedback) {
      feedback.style.color = "crimson";
      feedback.textContent = "📧 Please enter your email to reset password.";
    }
    return;
  }

  const { error } = await sb.auth.resetPasswordForEmail(email, {
    redirectTo: window.location.origin + "/reset.html",
  });

  if (error) {
    if (feedback) {
      feedback.style.color = "crimson";
      feedback.textContent = `❌ Reset failed: ${error.message}`;
    }
  } else {
    if (feedback) {
      feedback.style.color = "green";
      feedback.textContent = "✅ Check your inbox for reset instructions.";
    }
  }
});
