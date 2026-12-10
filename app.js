
(() => {
  const cfg = window.APP_CONFIG || {};

  const configured = cfg.SUPABASE_URL &&
    cfg.SUPABASE_ANON_KEY &&
    !cfg.SUPABASE_URL.includes("YOUR_") &&
    !cfg.SUPABASE_ANON_KEY.includes("YOUR_");

  const $ = (id) => document.getElementById(id);

  const state = {
    client: null,
    user: null,
    profile: null,
    currentTest: null,
    timer: null,
    secondsLeft: 0,
    startedAt: null
  };

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));

  const toast = (msg) => {
    $("toast").textContent = msg;
    $("toast").classList.add("show");
    setTimeout(() => $("toast").classList.remove("show"), 3000);
  };

  const setMessage = (id, msg, ok = false) => {
    $(id).textContent = msg;
    $(id).style.color = ok ? "#13845b" : "#c23d3d";
  };

  const fmtDate = (v) => new Date(v).toLocaleDateString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });

  const isAdmin = () => state.profile?.role === "admin";

  function showAuth(tab = "login") {
    $("auth-view").classList.remove("hidden");
    $("app-view").classList.add("hidden");
    $("logout-btn").classList.add("hidden");

    document.querySelectorAll("[data-auth-tab]").forEach(b => {
      b.classList.toggle("active", b.dataset.authTab === tab);
    });

    $("login-form").classList.toggle("hidden", tab !== "login");
    $("signup-form").classList.toggle("hidden", tab !== "signup");
  }

  function showApp() {
    $("auth-view").classList.add("hidden");
    $("app-view").classList.remove("hidden");
    $("logout-btn").classList.remove("hidden");

    $("welcome-name").textContent =
      state.profile?.full_name || state.user?.email || "Student";

    $("role-chip").textContent =
      isAdmin() ? "Administrator" : "Student";

    $("admin-tab").classList.toggle("hidden", !isAdmin());

    loadTests();
    loadHistory();
    loadLeaderboard();
  }

  function switchView(name) {
    document.querySelectorAll(".view-section").forEach(v => {
      v.classList.add("hidden");
    });

    $(name + "-view").classList.remove("hidden");

    document.querySelectorAll(".nav-tab").forEach(b => {
      b.classList.toggle("active", b.dataset.view === name);
    });

    if (name === "leaderboard") loadLeaderboard();
    if (name === "history") loadHistory();
    if (name === "admin") loadAdminTests();
  }

  async function loadProfile() {
    const { data, error } = await state.client
      .from("profiles")
      .select("id,full_name,role")
      .eq("id", state.user.id)
      .single();

    if (error) throw error;

    state.profile = data;
  }

  async function loadTests() {
    const { data, error } = await state.client
      .from("paragraphs")
      .select("id,title,language,content,duration_minutes,created_at")
      .eq("is_active", true)
      .order("created_at", { ascending: false });

    if (error) {
      $("test-list").innerHTML =
        '<div class="empty-state">Tests लोड नहीं हुए। ' +
        esc(error.message) + '</div>';
      return;
    }

    $("test-list").innerHTML = data.length
      ? data.map(p => `
        <article class="test-card">
          <span class="language-tag">${esc(p.language.toUpperCase())}</span>
          <h3>${esc(p.title)}</h3>
          <p>${esc(p.content.slice(0, 125))}${p.content.length > 125 ? "…" : ""}</p>
          <div class="card-meta">
            <span>${p.duration_minutes} मिनट</span>
            <span>${p.content.length} characters</span>
          </div>
          <button class="btn btn-primary" data-start="${p.id}">
            Start Test
          </button>
        </article>
      `).join("")
      : '<div class="empty-state">अभी कोई नया टेस्ट उपलब्ध नहीं है।</div>';

    document.querySelectorAll("[data-start]").forEach(b => {
      b.addEventListener("click", () => {
        startTest(data.find(p => p.id === b.dataset.start));
      });
    });
  }

  function startTest(p) {
    if (!p) return;

    state.currentTest = p;
    state.secondsLeft = p.duration_minutes * 60;
    state.startedAt = Date.now();

    $("typing-title").textContent = p.title;
    $("typing-language").textContent = p.language.toUpperCase() + " TYPING TEST";
    $("test-duration-label").textContent = p.duration_minutes + " min";
    $("prompt-text").textContent = p.content;
    $("typing-input").value = "";
    $("typing-input").disabled = false;
    $("test-message").textContent = "";

    $("submit-test").disabled = false;

    updateLiveStats();
    updateTimer();

    $("typing-modal").classList.remove("hidden");
    $("typing-input").focus();

    clearInterval(state.timer);

    state.timer = setInterval(() => {
      state.secondsLeft--;
      updateTimer();
      updateLiveStats();

      if (state.secondsLeft <= 0) finishTest(true);
    }, 1000);
  }

  function updateTimer() {
    const m = Math.floor(Math.max(0, state.secondsLeft) / 60);
    const s = Math.max(0, state.secondsLeft) % 60;

    $("timer").textContent =
      String(m).padStart(2, "0") + ":" +
      String(s).padStart(2, "0");
  }

  function scoreText(target, typed) {
    let correct = 0;

    for (let i = 0; i < typed.length; i++) {
      if (typed[i] === target[i]) correct++;
    }

    const mistakes = Math.max(0, typed.length - correct);
    const elapsed = Math.max(1, (Date.now() - state.startedAt) / 60000);

    const gross = (typed.length / 5) / elapsed;
    const net = (Math.max(0, correct - mistakes) / 5) / elapsed;
    const accuracy = typed.length
      ? Math.max(0, correct / typed.length * 100)
      : 100;

    return {
      correct,
      mistakes,
      gross,
      net,
      accuracy,
      typed: typed.length
    };
  }

  function updateLiveStats() {
    if (!state.currentTest) return;

    const s = scoreText(
      state.currentTest.content,
      $("typing-input").value
    );

    $("live-gross").textContent = s.gross.toFixed(1);
    $("live-accuracy").textContent = s.accuracy.toFixed(1) + "%";
    $("live-chars").textContent = s.typed;
  }

  async function finishTest(auto = false) {
    if (!state.currentTest) return;

    clearInterval(state.timer);
    state.timer = null;

    const p = state.currentTest;
    const typed = $("typing-input").value;
    const s = scoreText(p.content, typed);

    $("typing-input").disabled = true;
    $("submit-test").disabled = true;

    const elapsed = Math.min(
      p.duration_minutes * 60,
      Math.max(1, Math.round((Date.now() - state.startedAt) / 1000))
    );

    const row = {
      user_id: state.user.id,
      paragraph_id: p.id,
      gross_wpm: Number(s.gross.toFixed(2)),
      net_wpm: Number(s.net.toFixed(2)),
      accuracy: Number(s.accuracy.toFixed(2)),
      correct_chars: s.correct,
      incorrect_chars: s.mistakes,
      typed_chars: s.typed,
      duration_seconds: elapsed
    };

    const { error } = await state.client.from("results").insert(row);

    $("submit-test").disabled = false;

    if (error) {
      setMessage("test-message", "Result save नहीं हुआ: " + error.message);
      $("typing-input").disabled = false;
      return;
    }

    $("test-message").style.color = "#13845b";
    $("test-message").textContent =
      (auto ? "समय पूरा हुआ। " : "") +
      "Test Submit हो गया! Net Speed: " +
      s.net.toFixed(2) + " WPM | Accuracy: " +
      s.accuracy.toFixed(1) + "%";

    toast("आपका Result Save हो गया।");

    setTimeout(() => {
      $("typing-modal").classList.add("hidden");
      state.currentTest = null;
      loadHistory();
      loadLeaderboard();
      loadTests();
    }, 1800);
  }

  async function loadHistory() {
    if (!state.user) return;

    const { data, error } = await state.client
      .from("results")
      .select("id,net_wpm,accuracy,incorrect_chars,created_at,paragraphs(title)")
      .eq("user_id", state.user.id)
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      $("history-body").innerHTML =
        `<tr><td colspan="5">${esc(error.message)}</td></tr>`;
      return;
    }

    $("history-body").innerHTML = data.length
      ? data.map(r => `
        <tr>
          <td>${fmtDate(r.created_at)}</td>
          <td>${esc(r.paragraphs?.title || "Typing Test")}</td>
          <td><b>${Number(r.net_wpm).toFixed(2)}</b></td>
          <td>${Number(r.accuracy).toFixed(1)}%</td>
          <td>${r.incorrect_chars}</td>
        </tr>
      `).join("")
      : '<tr><td colspan="5">अभी कोई Result नहीं है।</td></tr>';
  }

  async function loadLeaderboard() {
    if (!state.client) return;

    const period = $("leaderboard-period").value;

    let q = state.client
      .from("results")
      .select("id,user_id,net_wpm,accuracy,created_at,profiles(full_name),paragraphs(title)")
      .order("net_wpm", { ascending: false })
      .limit(100);

    if (period === "today") {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      q = q.gte("created_at", d.toISOString());
    }

    if (period === "week") {
      const d = new Date();
      d.setDate(d.getDate() - 7);
      q = q.gte("created_at", d.toISOString());
    }

    if (period === "month") {
      const d = new Date();
      d.setDate(d.getDate() - 30);
      q = q.gte("created_at", d.toISOString());
    }

    const { data, error } = await q;

    if (error) {
      $("leaderboard-body").innerHTML =
        `<tr><td colspan="6">${esc(error.message)}</td></tr>`;
      return;
    }

    $("leaderboard-body").innerHTML = data.length
      ? data.map((r, i) => `
        <tr>
          <td class="rank">${i + 1}</td>
          <td>${esc(r.profiles?.full_name || "Student")}</td>
          <td>${esc(r.paragraphs?.title || "Typing Test")}</td>
          <td><b>${Number(r.net_wpm).toFixed(2)}</b></td>
          <td>${Number(r.accuracy).toFixed(1)}%</td>
          <td>${fmtDate(r.created_at)}</td>
        </tr>
      `).join("")
      : '<tr><td colspan="6">अभी Ranking उपलब्ध नहीं है।</td></tr>';
  }

  async function loadAdminTests() {
    if (!isAdmin()) return;

    const { data, error } = await state.client
      .from("paragraphs")
      .select("id,title,language,duration_minutes,is_active,created_at")
      .order("created_at", { ascending: false });

    if (error) {
      $("admin-test-list").textContent = error.message;
      return;
    }

    $("admin-test-list").innerHTML = data.length
      ? data.map(p => `
        <div class="admin-test-row">
          <div>
            <b>${esc(p.title)}</b>
            <div class="muted tiny">
              ${esc(p.language)} • ${p.duration_minutes} min •
              ${p.is_active ? "Published" : "Hidden"}
            </div>
          </div>
          <button class="btn btn-ghost"
            data-toggle="${p.id}"
            data-active="${p.is_active}">
            ${p.is_active ? "Unpublish" : "Publish"}
          </button>
        </div>
      `).join("")
      : "अभी कोई Paragraph नहीं जोड़ा गया।";

    document.querySelectorAll("[data-toggle]").forEach(b => {
      b.addEventListener("click", async () => {
        const { error } = await state.client
          .from("paragraphs")
          .update({ is_active: b.dataset.active !== "true" })
          .eq("id", b.dataset.toggle);

        if (error) {
          toast(error.message);
        } else {
          toast("Test status updated");
          loadAdminTests();
          loadTests();
        }
      });
    });
  }

  async function init() {
    $("year").textContent = new Date().getFullYear();

    if (!configured || !window.supabase) {
      $("setup-warning").classList.remove("hidden");
      $("connection-status").textContent = "Setup required";
      showAuth();
      return;
    }

    state.client = window.supabase.createClient(
      cfg.SUPABASE_URL,
      cfg.SUPABASE_ANON_KEY
    );

    $("connection-status").textContent = "Database connected";

    // Auth callback के अंदर सीधे database request नहीं करेंगे।
    // इससे Supabase Auth lock की समस्या से बचेंगे।
    state.client.auth.onAuthStateChange((_event, session) => {
      setTimeout(async () => {
        if (session) {
          state.user = session.user;

          try {
            await loadProfile();
            showApp();
          } catch (e) {
            state.profile = null;
            showAuth();
            setMessage(
              "auth-message",
              "Profile setup error: " + e.message
            );
          }
        } else {
          state.user = null;
          state.profile = null;
          showAuth();
        }
      }, 0);
    });

    const { data, error } = await state.client.auth.getSession();

    if (error) {
      showAuth();
      setMessage("auth-message", error.message);
      return;
    }

    if (data.session) {
      state.user = data.session.user;

      try {
        await loadProfile();
        showApp();
      } catch (e) {
        showAuth();
        setMessage(
          "auth-message",
          "Profile setup error: " + e.message
        );
      }
    } else {
      showAuth();
    }
  }

  // Login
  document.querySelectorAll("[data-auth-tab]").forEach(b => {
    b.addEventListener("click", () => showAuth(b.dataset.authTab));
  });

  $("login-form").addEventListener("submit", async e => {
    e.preventDefault();

    if (!state.client) return;

    const { error } = await state.client.auth.signInWithPassword({
      email: $("login-email").value.trim(),
      password: $("login-password").value
    });

    if (error) {
      setMessage("auth-message", error.message);
    } else {
      setMessage(
        "auth-message",
        "Login successful. Dashboard खोल रहा है...",
        true
      );
    }
  });

  // Student Registration
  $("signup-form").addEventListener("submit", async e => {
    e.preventDefault();

    if (!state.client) return;

    const { error } = await state.client.auth.signUp({
      email: $("signup-email").value.trim(),
      password: $("signup-password").value,
      options: {
        data: {
          full_name: $("signup-name").value.trim()
        }
      }
    });

    setMessage(
      "auth-message",
      error?.message ||
      "Registration successful. Email confirmation may be required before login.",
      !error
    );
  });

  // Logout
  $("logout-btn").addEventListener("click", async () => {
    const { error } = await state.client.auth.signOut();

    if (error) toast(error.message);
  });

  // Navigation
  document.querySelectorAll(".nav-tab").forEach(b => {
    b.addEventListener("click", () => switchView(b.dataset.view));
  });

  $("leaderboard-period").addEventListener("change", loadLeaderboard);

  // Typing
  $("typing-input").addEventListener("input", updateLiveStats);

  $("submit-test").addEventListener("click", () => finishTest(false));

  $("cancel-test").addEventListener("click", () => {
    if (confirm("क्या आप टेस्ट Cancel करना चाहते हैं? Result save नहीं होगा।")) {
      clearInterval(state.timer);
      state.timer = null;
      state.currentTest = null;
      $("typing-modal").classList.add("hidden");
    }
  });

  // Admin: Add Paragraph
  $("paragraph-form").addEventListener("submit", async e => {
    e.preventDefault();

    if (!isAdmin()) return;

    const row = {
      title: $("paragraph-title").value.trim(),
      language: $("paragraph-language").value,
      content: $("paragraph-content").value.trim(),
      duration_minutes: Number($("paragraph-duration").value),
      is_active: $("paragraph-active").checked,
      created_by: state.user.id
    };

    const { error } = await state.client
      .from("paragraphs")
      .insert(row);

    if (error) {
      setMessage("admin-message", error.message);
    } else {
      $("paragraph-form").reset();
      $("paragraph-duration").value = "10";

      setMessage(
        "admin-message",
        "Paragraph successfully saved.",
        true
      );

      loadAdminTests();
      loadTests();
    }
  });

  init();
})();
