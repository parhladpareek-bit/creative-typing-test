(() => {
  "use strict";

  /*
   * Creative Institute of Computer Education, Nohar
   * LDC Typing Test 2026
   *
   * DevLys 010 is a legacy (non-Unicode) font.
   * Paragraph text and typed text must use the SAME legacy character codes.
   * This file loads the supplied TTF and applies it to Hindi cards, prompt,
   * and typing area. The student's Windows keyboard should be set to
   * Hindi - Remington GAIL for correct physical key output.
   */

  const cfg = window.APP_CONFIG || {};
  const configured = Boolean(
    cfg.SUPABASE_URL &&
    cfg.SUPABASE_ANON_KEY &&
    !String(cfg.SUPABASE_URL).includes("YOUR_") &&
    !String(cfg.SUPABASE_ANON_KEY).includes("YOUR_")
  );

  const $ = id => document.getElementById(id);
  const exists = id => Boolean($(id));

  const state = {
    client: null,
    user: null,
    profile: null,
    currentTest: null,
    timer: null,
    secondsLeft: 0,
    startedAt: null,
    submitting: false
  };

  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[ch]);

  const toast = message => {
    if (!exists("toast")) return;
    $("toast").textContent = message;
    $("toast").classList.add("show");
    window.setTimeout(() => $("toast").classList.remove("show"), 3000);
  };

  const setMessage = (id, message, ok = false) => {
    if (!exists(id)) return;
    $(id).textContent = message;
    $(id).style.color = ok ? "#13845b" : "#c23d3d";
  };

  const fmtDate = value => new Date(value).toLocaleDateString("en-IN", {
    day: "2-digit", month: "short", year: "numeric"
  });

  const isHindi = language => String(language || "").toLowerCase().startsWith("hindi");
  const isAdmin = () => state.profile?.role === "admin";

  // Load DevLys font from the repository's /fonts folder.
  // The font remains a separate file; it should not be pasted into app.js.
  function installDevLysFont() {
    if (!document.getElementById("devlys-runtime-style")) {
      const style = document.createElement("style");
      style.id = "devlys-runtime-style";
      style.textContent = `
        @font-face {
          font-family: "DevLys010";
          src: url("./fonts/DevLys010.ttf") format("truetype");
          font-style: normal;
          font-weight: 400;
          font-display: swap;
        }
        .devlys010, .devlys010 textarea, textarea.devlys010,
        input.devlys010 {
          font-family: "DevLys010", "Courier New", monospace !important;
          font-size: 24px !important;
          line-height: 1.8 !important;
          letter-spacing: 0 !important;
        }
        .devlys-card-preview {
          font-family: "DevLys010", "Courier New", monospace !important;
          font-size: 20px !important;
          line-height: 1.6 !important;
          overflow-wrap: anywhere;
        }
      `;
      document.head.appendChild(style);
    }

    // Ask browser to load the font early and report a useful console error.
    if (document.fonts && window.FontFace) {
      const face = new FontFace("DevLys010", 'url("./fonts/DevLys010.ttf")');
      face.load().then(loaded => {
        document.fonts.add(loaded);
        console.info("DevLys 010 font loaded.");
      }).catch(error => {
        console.error("DevLys 010 font could not be loaded. Check /fonts/DevLys010.ttf", error);
        toast("DevLys font नहीं मिला। fonts/DevLys010.ttf की जाँच करें।");
      });
    }
  }

  function applyLanguageFont(element, language) {
    if (!element) return;
    element.classList.toggle("devlys010", isHindi(language));
  }

  function showAuth(tab = "login") {
    if (exists("auth-view")) $("auth-view").classList.remove("hidden");
    if (exists("app-view")) $("app-view").classList.add("hidden");
    if (exists("logout-btn")) $("logout-btn").classList.add("hidden");

    document.querySelectorAll("[data-auth-tab]").forEach(button => {
      button.classList.toggle("active", button.dataset.authTab === tab);
    });
    if (exists("login-form")) $("login-form").classList.toggle("hidden", tab !== "login");
    if (exists("signup-form")) $("signup-form").classList.toggle("hidden", tab !== "signup");
  }

  function showApp() {
    if (exists("auth-view")) $("auth-view").classList.add("hidden");
    if (exists("app-view")) $("app-view").classList.remove("hidden");
    if (exists("logout-btn")) $("logout-btn").classList.remove("hidden");

    if (exists("welcome-name")) {
      $("welcome-name").textContent = state.profile?.full_name || state.user?.email || "Student";
    }
    if (exists("role-chip")) $("role-chip").textContent = isAdmin() ? "Administrator" : "Student";
    if (exists("admin-tab")) $("admin-tab").classList.toggle("hidden", !isAdmin());

    loadTests();
    loadHistory();
    loadLeaderboard();
  }

  function switchView(name) {
    document.querySelectorAll(".view-section").forEach(section => section.classList.add("hidden"));
    if (exists(name + "-view")) $(name + "-view").classList.remove("hidden");

    document.querySelectorAll(".nav-tab").forEach(button => {
      button.classList.toggle("active", button.dataset.view === name);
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
    if (!state.client || !exists("test-list")) return;

    const { data, error } = await state.client
      .from("paragraphs")
      .select("id,title,language,content,duration_minutes,created_at")
      .eq("is_active", true)
      .order("created_at", { ascending: false });

    if (error) {
      $("test-list").innerHTML = `<div class="empty-state">Tests लोड नहीं हुए। ${esc(error.message)}</div>`;
      return;
    }

    $("test-list").innerHTML = data.length ? data.map(p => {
      const hindi = isHindi(p.language);
      const preview = String(p.content || "").slice(0, 125);
      return `
        <article class="test-card">
          <span class="language-tag">${esc(String(p.language || "").toUpperCase())}</span>
          <h3>${esc(p.title)}</h3>
          <p class="${hindi ? "devlys-card-preview" : ""}">${esc(preview)}${p.content.length > 125 ? "…" : ""}</p>
          <div class="card-meta">
            <span>${Number(p.duration_minutes)} मिनट</span>
            <span>${String(p.content || "").length} characters</span>
          </div>
          <button class="btn btn-primary" data-start="${esc(p.id)}" type="button">Start Test</button>
        </article>`;
    }).join("") : '<div class="empty-state">अभी कोई नया टेस्ट उपलब्ध नहीं है।</div>';

    document.querySelectorAll("[data-start]").forEach(button => {
      button.addEventListener("click", () => {
        startTest(data.find(p => String(p.id) === button.dataset.start));
      });
    });

    // Font load may finish after cards render; refresh font availability.
    if (document.fonts) document.fonts.load('20px "DevLys010"').catch(() => {});
  }

  function startTest(paragraph) {
    if (!paragraph) return;

    state.currentTest = paragraph;
    state.secondsLeft = Math.max(1, Number(paragraph.duration_minutes) || 10) * 60;
    state.startedAt = Date.now();
    state.submitting = false;

    if (exists("typing-title")) $("typing-title").textContent = paragraph.title;
    if (exists("typing-language")) $("typing-language").textContent = String(paragraph.language).toUpperCase() + " TYPING TEST";
    if (exists("test-duration-label")) $("test-duration-label").textContent = paragraph.duration_minutes + " min";

    if (exists("prompt-text")) {
      $("prompt-text").textContent = paragraph.content || "";
      applyLanguageFont($("prompt-text"), paragraph.language);
    }

    if (exists("typing-input")) {
      $("typing-input").value = "";
      $("typing-input").disabled = false;
      applyLanguageFont($("typing-input"), paragraph.language);
      $("typing-input").placeholder = isHindi(paragraph.language)
        ? "Remington GAIL keyboard से टाइप करें..."
        : "Start typing the paragraph here...";
    }

    // Optional elements added in newer index.html versions.
    if (exists("typing-devlys-notice")) {
      $("typing-devlys-notice").classList.toggle("hidden", !isHindi(paragraph.language));
    }
    if (exists("hindi-layout-info")) {
      $("hindi-layout-info").classList.toggle("hidden", !isHindi(paragraph.language));
    }

    setMessage("test-message", "");
    if (exists("submit-test")) $("submit-test").disabled = false;

    updateLiveStats();
    updateTimer();
    if (exists("typing-modal")) $("typing-modal").classList.remove("hidden");
    if (exists("typing-input")) $("typing-input").focus();

    clearInterval(state.timer);
    state.timer = window.setInterval(() => {
      state.secondsLeft -= 1;
      updateTimer();
      updateLiveStats();
      if (state.secondsLeft <= 0) finishTest(true);
    }, 1000);
  }

  function updateTimer() {
    if (!exists("timer")) return;
    const seconds = Math.max(0, state.secondsLeft);
    $("timer").textContent =
      String(Math.floor(seconds / 60)).padStart(2, "0") + ":" +
      String(seconds % 60).padStart(2, "0");
  }

  // DevLys legacy text is compared character-for-character with the same
  // encoded paragraph. Do not convert it to Unicode before scoring.
  function scoreText(target, typed) {
    // Preserve DevLys legacy character codes exactly. Only normalize line endings,
    // because browsers commonly convert CRLF paragraph breaks to LF in textareas.
    target = String(target ?? "").replace(/\\r\\n?/g, "\\n");
    typed = String(typed ?? "").replace(/\\r\\n?/g, "\\n");

    let correct = 0;
    const compareLength = Math.min(target.length, typed.length);

    // Strict position-wise comparison: a wrong character is a mistake,
    // and subsequent characters are compared at their actual typed positions.
    for (let i = 0; i < compareLength; i++) {
      if (typed[i] === target[i]) correct++;
    }

    // Count wrong typed characters plus characters typed beyond the paragraph.
    const mistakes = Math.max(0, typed.length - correct);

    // Use actual elapsed time (minimum 1 second), not a minimum of 1 minute.
    // This prevents short tests from incorrectly showing 0.00 WPM.
    const elapsedSeconds = Math.max(
      1,
      (Date.now() - (state.startedAt || Date.now())) / 1000
    );
    const elapsedMinutes = elapsedSeconds / 60;

    const gross = (typed.length / 5) / elapsedMinutes;

    // Net WPM = correct characters / 5 / elapsed minutes.
    // Do not subtract mistakes from correct characters a second time.
    const net = (correct / 5) / elapsedMinutes;

    // An empty submission is not 100% accurate; it is 0%.
    const accuracy = typed.length > 0
      ? (correct / typed.length) * 100
      : 0;

    return {
      correct,
      mistakes,
      gross: Number.isFinite(gross) ? gross : 0,
      net: Number.isFinite(net) ? net : 0,
      accuracy: Number.isFinite(accuracy) ? accuracy : 0,
      typed: typed.length,
      elapsedSeconds
    };
  }

  function updateLiveStats() {
    if (!state.currentTest || !exists("typing-input")) return;
    const result = scoreText(state.currentTest.content, $("typing-input").value);
    if (exists("live-gross")) $("live-gross").textContent = result.gross.toFixed(1);
    if (exists("live-accuracy")) $("live-accuracy").textContent = result.accuracy.toFixed(1) + "%";
    if (exists("live-chars")) $("live-chars").textContent = result.typed;
  }

  async function finishTest(auto = false) {
    if (!state.currentTest || state.submitting) return;
    state.submitting = true;
    clearInterval(state.timer);
    state.timer = null;

    const paragraph = state.currentTest;
    const typed = $("typing-input").value;
    const result = scoreText(paragraph.content, typed);

    $("typing-input").disabled = true;
    if (exists("submit-test")) $("submit-test").disabled = true;

    const elapsed = Math.min(
      Number(paragraph.duration_minutes) * 60,
      Math.max(1, Math.round((Date.now() - state.startedAt) / 1000))
    );

    const row = {
      user_id: state.user.id,
      paragraph_id: paragraph.id,
      gross_wpm: Number(result.gross.toFixed(2)),
      net_wpm: Number(result.net.toFixed(2)),
      accuracy: Number(result.accuracy.toFixed(2)),
      correct_chars: result.correct,
      incorrect_chars: result.mistakes,
      typed_chars: result.typed,
      duration_seconds: elapsed
    };

    const { error } = await state.client.from("results").insert(row);
    if (exists("submit-test")) $("submit-test").disabled = false;

    if (error) {
      state.submitting = false;
      setMessage("test-message", "Result save नहीं हुआ: " + error.message);
      $("typing-input").disabled = false;
      return;
    }

    setMessage(
      "test-message",
      (auto ? "समय पूरा हुआ। " : "") +
      "Test Submit हो गया! Net Speed: " + result.net.toFixed(2) +
      " WPM | Accuracy: " + result.accuracy.toFixed(1) + "%",
      true
    );
    toast("आपका Result Save हो गया।");

    window.setTimeout(() => {
      if (exists("typing-modal")) $("typing-modal").classList.add("hidden");
      state.currentTest = null;
      state.submitting = false;
      loadHistory();
      loadLeaderboard();
      loadTests();
    }, 1800);
  }

  async function loadHistory() {
    if (!state.user || !state.client || !exists("history-body")) return;

    const { data, error } = await state.client
      .from("results")
      .select("id,net_wpm,accuracy,incorrect_chars,created_at,paragraphs(title)")
      .eq("user_id", state.user.id)
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      $("history-body").innerHTML = `<tr><td colspan="5">${esc(error.message)}</td></tr>`;
      return;
    }

    $("history-body").innerHTML = data.length ? data.map(row => `
      <tr>
        <td>${fmtDate(row.created_at)}</td>
        <td>${esc(row.paragraphs?.title || "Typing Test")}</td>
        <td><b>${Number(row.net_wpm).toFixed(2)}</b></td>
        <td>${Number(row.accuracy).toFixed(1)}%</td>
        <td>${Number(row.incorrect_chars)}</td>
      </tr>`).join("") : '<tr><td colspan="5">अभी कोई Result नहीं है।</td></tr>';
  }

  async function loadLeaderboard() {
    if (!state.client || !exists("leaderboard-body")) return;

    const period = exists("leaderboard-period") ? $("leaderboard-period").value : "all";
    let query = state.client
      .from("results")
      .select("id,user_id,net_wpm,accuracy,created_at,profiles(full_name),paragraphs(title)")
      .order("net_wpm", { ascending: false })
      .limit(100);

    if (period === "today") {
      const date = new Date();
      date.setHours(0, 0, 0, 0);
      query = query.gte("created_at", date.toISOString());
    } else if (period === "week") {
      const date = new Date();
      date.setDate(date.getDate() - 7);
      query = query.gte("created_at", date.toISOString());
    } else if (period === "month") {
      const date = new Date();
      date.setDate(date.getDate() - 30);
      query = query.gte("created_at", date.toISOString());
    }

    const { data, error } = await query;
    if (error) {
      $("leaderboard-body").innerHTML = `<tr><td colspan="6">${esc(error.message)}</td></tr>`;
      return;
    }

    $("leaderboard-body").innerHTML = data.length ? data.map((row, index) => `
      <tr>
        <td class="rank">${index + 1}</td>
        <td>${esc(row.profiles?.full_name || "Student")}</td>
        <td>${esc(row.paragraphs?.title || "Typing Test")}</td>
        <td><b>${Number(row.net_wpm).toFixed(2)}</b></td>
        <td>${Number(row.accuracy).toFixed(1)}%</td>
        <td>${fmtDate(row.created_at)}</td>
      </tr>`).join("") : '<tr><td colspan="6">अभी Ranking उपलब्ध नहीं है।</td></tr>';
  }

  async function loadAdminTests() {
    if (!isAdmin() || !state.client || !exists("admin-test-list")) return;

    const { data, error } = await state.client
      .from("paragraphs")
      .select("id,title,language,duration_minutes,is_active,created_at")
      .order("created_at", { ascending: false });

    if (error) {
      $("admin-test-list").textContent = error.message;
      return;
    }

    $("admin-test-list").innerHTML = data.length ? data.map(p => `
      <div class="admin-test-row">
        <div>
          <b>${esc(p.title)}</b>
          <div class="muted tiny">${esc(p.language)} • ${p.duration_minutes} min • ${p.is_active ? "Published" : "Hidden"}</div>
        </div>
        <button class="btn btn-ghost" data-toggle="${esc(p.id)}" data-active="${p.is_active}" type="button">
          ${p.is_active ? "Unpublish" : "Publish"}
        </button>
      </div>`).join("") : "अभी कोई Paragraph नहीं जोड़ा गया।";

    document.querySelectorAll("[data-toggle]").forEach(button => {
      button.addEventListener("click", async () => {
        const { error: updateError } = await state.client
          .from("paragraphs")
          .update({ is_active: button.dataset.active !== "true" })
          .eq("id", button.dataset.toggle);

        if (updateError) toast(updateError.message);
        else {
          toast("Test status updated");
          loadAdminTests();
          loadTests();
        }
      });
    });
  }

  async function init() {
    installDevLysFont();
    if (exists("year")) $("year").textContent = new Date().getFullYear();

    if (!configured || !window.supabase) {
      if (exists("setup-warning")) $("setup-warning").classList.remove("hidden");
      if (exists("connection-status")) $("connection-status").textContent = "Setup required";
      showAuth();
      return;
    }

    state.client = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
    if (exists("connection-status")) $("connection-status").textContent = "Database connected";

    state.client.auth.onAuthStateChange((_event, session) => {
      window.setTimeout(async () => {
        if (session) {
          state.user = session.user;
          try {
            await loadProfile();
            showApp();
          } catch (error) {
            state.profile = null;
            showAuth();
            setMessage("auth-message", "Profile setup error: " + error.message);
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
      } catch (profileError) {
        showAuth();
        setMessage("auth-message", "Profile setup error: " + profileError.message);
      }
    } else {
      showAuth();
    }
  }

  // Login / registration tabs
  document.querySelectorAll("[data-auth-tab]").forEach(button => {
    button.addEventListener("click", () => showAuth(button.dataset.authTab));
  });

  if (exists("login-form")) {
    $("login-form").addEventListener("submit", async event => {
      event.preventDefault();
      if (!state.client) return;
      const { error } = await state.client.auth.signInWithPassword({
        email: $("login-email").value.trim(),
        password: $("login-password").value
      });
      if (error) setMessage("auth-message", error.message);
      else setMessage("auth-message", "Login successful. Dashboard खोल रहा है...", true);
    });
  }

  if (exists("signup-form")) {
    $("signup-form").addEventListener("submit", async event => {
      event.preventDefault();
      if (!state.client) return;
      const { error } = await state.client.auth.signUp({
        email: $("signup-email").value.trim(),
        password: $("signup-password").value,
        options: { data: { full_name: $("signup-name").value.trim() } }
      });
      setMessage(
        "auth-message",
        error?.message || "Registration successful. Email confirmation may be required before login.",
        !error
      );
    });
  }

  if (exists("logout-btn")) {
    $("logout-btn").addEventListener("click", async () => {
      if (!state.client) return;
      const { error } = await state.client.auth.signOut();
      if (error) toast(error.message);
    });
  }

  document.querySelectorAll(".nav-tab").forEach(button => {
    button.addEventListener("click", () => switchView(button.dataset.view));
  });

  if (exists("leaderboard-period")) {
    $("leaderboard-period").addEventListener("change", loadLeaderboard);
  }
  if (exists("typing-input")) {
    $("typing-input").addEventListener("input", updateLiveStats);
  }
  if (exists("submit-test")) {
    $("submit-test").addEventListener("click", () => finishTest(false));
  }
  if (exists("cancel-test")) {
    $("cancel-test").addEventListener("click", () => {
      if (confirm("क्या आप टेस्ट Cancel करना चाहते हैं? Result save नहीं होगा।")) {
        clearInterval(state.timer);
        state.timer = null;
        state.currentTest = null;
        if (exists("typing-modal")) $("typing-modal").classList.add("hidden");
      }
    });
  }

  // Admin: Add paragraph. Hindi content must be pasted in DevLys legacy encoding.
  if (exists("paragraph-form")) {
    $("paragraph-form").addEventListener("submit", async event => {
      event.preventDefault();
      if (!isAdmin() || !state.client) return;

      const language = $("paragraph-language").value;
      const content = $("paragraph-content").value;
      if (isHindi(language) && !content.trim()) {
        setMessage("admin-message", "Hindi paragraph खाली है।");
        return;
      }

      const row = {
        title: $("paragraph-title").value.trim(),
        language,
        content: content.trim(),
        duration_minutes: Number($("paragraph-duration").value),
        is_active: $("paragraph-active").checked,
        created_by: state.user.id
      };

      const { error } = await state.client.from("paragraphs").insert(row);
      if (error) {
        setMessage("admin-message", error.message);
      } else {
        $("paragraph-form").reset();
        if (exists("paragraph-duration")) $("paragraph-duration").value = "10";
        setMessage("admin-message", "Paragraph successfully saved.", true);
        loadAdminTests();
        loadTests();
      }
    });
  }

  init();
})();
