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
    submitting: false,
    completedTestIds: new Set(),
    timerStarted: false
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
    if (name === "admin") {
      loadAdminTests();
      loadAdminResults();
    }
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

    // Fetch the current student's completed test IDs.
    const { data: attempts, error: attemptError } = await state.client
      .from("results")
      .select("paragraph_id")
      .eq("user_id", state.user.id);

    if (attemptError) {
      $("test-list").innerHTML = `<div class="empty-state">Attempt status लोड नहीं हुआ: ${esc(attemptError.message)}</div>`;
      return;
    }

    state.completedTestIds = new Set((attempts || []).map(r => String(r.paragraph_id)));

    $("test-list").innerHTML = data.length ? data.map(p => {
      const hindi = isHindi(p.language);
      const preview = String(p.content || "").slice(0, 125);
      const attempted = state.completedTestIds.has(String(p.id));
      return `
        <article class="test-card ${attempted ? "test-completed" : ""}">
          <span class="language-tag">${esc(String(p.language || "").toUpperCase())}</span>
          <h3>${esc(p.title)}</h3>
          <p class="${hindi ? "devlys-card-preview" : ""}">${esc(preview)}${p.content.length > 125 ? "…" : ""}</p>
          <div class="card-meta">
            <span>${Number(p.duration_minutes)} मिनट</span>
            <span>${String(p.content || "").length} characters</span>
          </div>
          ${attempted
            ? '<button class="btn btn-ghost" type="button" disabled>Test Completed – दोबारा नहीं दे सकते</button>'
            : `<button class="btn btn-primary" data-start="${esc(p.id)}" type="button">Start Test</button>`}
        </article>`;
    }).join("") : '<div class="empty-state">अभी कोई नया टेस्ट उपलब्ध नहीं है।</div>';

    document.querySelectorAll("[data-start]").forEach(button => {
      button.addEventListener("click", () => {
        const paragraph = data.find(p => String(p.id) === button.dataset.start);
        if (paragraph) startTest(paragraph);
      });
    });

    if (document.fonts) document.fonts.load('20px "DevLys010"').catch(() => {});
  }

  function startTest(paragraph) {
    if (!paragraph) return;

    if (state.completedTestIds.has(String(paragraph.id))) {
      toast("आप यह Test पहले दे चुके हैं। एक Test केवल एक बार दिया जा सकता है।");
      return;
    }

    const modal = $("typing-modal");
    state.currentTest = paragraph;
    state.secondsLeft = Math.max(1, Number(paragraph.duration_minutes) || 10) * 60;
    state.startedAt = null;
    state.timerStarted = false;
    state.submitting = false;
    clearInterval(state.timer);
    state.timer = null;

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

    if (exists("typing-devlys-notice")) {
      $("typing-devlys-notice").classList.toggle("hidden", !isHindi(paragraph.language));
    }
    if (exists("hindi-layout-info")) {
      $("hindi-layout-info").classList.toggle("hidden", !isHindi(paragraph.language));
    }

    setMessage("test-message", "पहले Full Screen खुलेगा। पहला अक्षर टाइप करते ही Timer शुरू होगा।");
    if (exists("submit-test")) $("submit-test").disabled = true;
    if (exists("fullscreen-test")) $("fullscreen-test").textContent = "Full Screen";

    updateLiveStats();
    updateTimer();

    if (modal) {
      modal.classList.remove("hidden");
      modal.setAttribute("aria-hidden", "false");
      // This function is called directly from the student's Start Test click.
      // Fullscreen must be requested during this user gesture; browsers block
      // automatic fullscreen requests from later keyboard/input events.
      if (!document.fullscreenElement && typeof modal.requestFullscreen === "function") {
        const fullscreenPromise = modal.requestFullscreen({ navigationUI: "hide" });
        fullscreenPromise.then(() => {
          if (exists("typing-input")) $("typing-input").focus();
        }).catch(error => {
          console.warn("Fullscreen request was rejected:", error);
          toast("Browser ने Full Screen रोक दिया। Full Screen बटन दबाएं।");
          if (exists("typing-input")) $("typing-input").focus();
        });
      } else if (document.fullscreenElement) {
        if (exists("typing-input")) $("typing-input").focus();
      } else {
        toast("इस Browser में Full Screen API उपलब्ध नहीं है।");
        if (exists("typing-input")) $("typing-input").focus();
      }
    }
  }

  function beginTimerOnFirstInput() {
    if (state.timerStarted || !state.currentTest || !exists("typing-input")) return;
    if (!$("typing-input").value.length) return;

    state.timerStarted = true;
    state.startedAt = Date.now();
    if (exists("submit-test")) $("submit-test").disabled = false;
    setMessage("test-message", "टेस्ट शुरू हो गया है। समय चल रहा है।", true);

    clearInterval(state.timer);
    state.timer = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - state.startedAt) / 1000);
      state.secondsLeft = Math.max(
        0,
        Number(state.currentTest.duration_minutes || 10) * 60 - elapsed
      );
      updateTimer();
      updateLiveStats();
      if (state.secondsLeft <= 0) finishTest(true);
    }, 250);
  }

  async function toggleTestFullscreen() {
    const modal = $("typing-modal");
    if (!modal) return;
    try {
      if (!document.fullscreenElement) {
        await (modal.requestFullscreen ? modal.requestFullscreen() : Promise.reject(new Error("Fullscreen unsupported")));
      } else if (document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch (error) {
      toast("इस Browser में Full Screen उपलब्ध नहीं हो पाया।");
    }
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
    // DevLys legacy characters are compared as stored; normalize only line endings.
    target = String(target ?? "").replace(/\r\n?/g, "\n");
    typed = String(typed ?? "").replace(/\r\n?/g, "\n");

    let correct = 0;
    const compareLength = Math.min(target.length, typed.length);
    for (let i = 0; i < compareLength; i++) {
      if (typed[i] === target[i]) correct++;
    }

    const mistakes = Math.max(0, typed.length - correct);
    const elapsedSeconds = state.startedAt
      ? Math.max(1, (Date.now() - state.startedAt) / 1000)
      : 0;
    const elapsedMinutes = elapsedSeconds > 0 ? elapsedSeconds / 60 : 0;

    // Standard typing-test convention: 5 characters = 1 word.
    const grossWpm = elapsedMinutes > 0 ? (typed.length / 5) / elapsedMinutes : 0;
    const netWpm = elapsedMinutes > 0 ? (correct / 5) / elapsedMinutes : 0;
    const accuracy = typed.length > 0 ? (correct / typed.length) * 100 : 0;

    // Agreed institute formula: 50 WPM + 95% accuracy = 25 marks.
    const marks = Math.min(25, Math.max(0, (netWpm / 50) * (accuracy / 95) * 25));

    return {
      correct,
      mistakes,
      gross: Number.isFinite(grossWpm) ? grossWpm : 0,
      net: Number.isFinite(netWpm) ? netWpm : 0,
      accuracy: Number.isFinite(accuracy) ? accuracy : 0,
      typed: typed.length,
      marks: Number.isFinite(marks) ? marks : 0,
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
    if (!state.timerStarted || !state.startedAt) {
      setMessage("test-message", "पहले टाइप करना शुरू करें। उसके बाद ही Test Submit होगा।");
      return;
    }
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
      marks: Number(result.marks.toFixed(2)),
      correct_chars: result.correct,
      incorrect_chars: result.mistakes,
      typed_chars: result.typed,
      duration_seconds: elapsed
    };

    const { error } = await state.client.from("results").insert(row);
    if (exists("submit-test")) $("submit-test").disabled = false;

    if (error) {
      state.submitting = false;
      const duplicateAttempt = error.code === "23505";
      setMessage(
        "test-message",
        duplicateAttempt
          ? "आप यह Test पहले दे चुके हैं। इसे दोबारा नहीं दिया जा सकता।"
          : "Result save नहीं हुआ: " + error.message
      );
      if (duplicateAttempt) {
        state.completedTestIds.add(String(paragraph.id));
        if (exists("typing-modal")) $("typing-modal").classList.add("hidden");
        loadTests();
      }
      $("typing-input").disabled = false;
      return;
    }

    setMessage(
      "test-message",
      (auto ? "समय पूरा हुआ। " : "") +
      "Test Submit हो गया! Net Speed: " + result.net.toFixed(2) +
      " WPM | Accuracy: " + result.accuracy.toFixed(1) +
      "% | Marks: " + result.marks.toFixed(2) + "/25",
      true
    );
    state.completedTestIds.add(String(paragraph.id));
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
      .select("id,net_wpm,accuracy,marks,incorrect_chars,created_at,paragraphs(title)")
      .eq("user_id", state.user.id)
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      $("history-body").innerHTML = `<tr><td colspan="6">${esc(error.message)}</td></tr>`;
      return;
    }

    $("history-body").innerHTML = data.length ? data.map(row => `
      <tr>
        <td>${fmtDate(row.created_at)}</td>
        <td>${esc(row.paragraphs?.title || "Typing Test")}</td>
        <td><b>${Number(row.net_wpm || 0).toFixed(2)}</b></td>
        <td>${Number(row.accuracy || 0).toFixed(1)}%</td>
        <td>${Number(row.incorrect_chars || 0)}</td>
        <td class="marks-cell"><b>${Number(row.marks ?? 0).toFixed(2)} / 25</b></td>
      </tr>`).join("") : '<tr><td colspan="6">अभी कोई Result नहीं है।</td></tr>';
  }

  async function loadLeaderboard() {
    if (!state.client || !exists("leaderboard-body")) return;

    const period = exists("leaderboard-period") ? $("leaderboard-period").value : "all";
    let query = state.client
      .from("results")
      .select("id,user_id,net_wpm,accuracy,marks,created_at,profiles(full_name),paragraphs(title)")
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
      $("leaderboard-body").innerHTML = `<tr><td colspan="7">${esc(error.message)}</td></tr>`;
      return;
    }

    $("leaderboard-body").innerHTML = data.length ? data.map((row, index) => `
      <tr>
        <td class="rank">${index + 1}</td>
        <td>${esc(row.profiles?.full_name || "Student")}</td>
        <td>${esc(row.paragraphs?.title || "Typing Test")}</td>
        <td><b>${Number(row.net_wpm || 0).toFixed(2)}</b></td>
        <td>${Number(row.accuracy || 0).toFixed(1)}%</td>
        <td class="marks-cell"><b>${Number(row.marks ?? 0).toFixed(2)} / 25</b></td>
        <td>${fmtDate(row.created_at)}</td>
      </tr>`).join("") : '<tr><td colspan="7">अभी Ranking उपलब्ध नहीं है।</td></tr>';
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
        <div class="admin-actions">
          <button class="btn btn-ghost" data-toggle="${esc(p.id)}" data-active="${p.is_active}" type="button">
            ${p.is_active ? "Unpublish" : "Publish"}
          </button>
          <button class="btn btn-danger" data-delete-test="${esc(p.id)}" data-title="${esc(p.title)}" type="button">
            Delete Test
          </button>
        </div>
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

    document.querySelectorAll("[data-delete-test]").forEach(button => {
      button.addEventListener("click", async () => {
        const testId = button.dataset.deleteTest;
        const title = button.dataset.title || "this test";
        const confirmed = confirm(
          `क्या आप "${title}" को स्थायी रूप से Delete करना चाहते हैं?\\n\\nइस Test के सभी विद्यार्थियों के Results और Marks भी Delete हो जाएंगे। यह वापस नहीं आएगा।`
        );
        if (!confirmed) return;

        button.disabled = true;

        // results.paragraph_id has a foreign key to paragraphs. Delete its
        // dependent results first, then delete the paragraph itself.
        const { error: resultsError } = await state.client
          .from("results")
          .delete()
          .eq("paragraph_id", testId);

        if (resultsError) {
          button.disabled = false;
          toast("Test results delete नहीं हुए: " + resultsError.message);
          return;
        }

        const { error: paragraphError } = await state.client
          .from("paragraphs")
          .delete()
          .eq("id", testId);

        if (paragraphError) {
          button.disabled = false;
          toast("Test delete नहीं हुआ: " + paragraphError.message);
          return;
        }

        toast("Test और उससे जुड़े Results Delete हो गए।");
        loadAdminTests();
        loadAdminResults();
        loadTests();
        loadLeaderboard();
      });
    });
  }

  async function loadAdminResults() {
    if (!isAdmin() || !state.client || !exists("admin-results-body")) return;

    const { data, error } = await state.client
      .from("results")
      .select("id,user_id,net_wpm,accuracy,marks,incorrect_chars,created_at,profiles(full_name),paragraphs(title)")
      .order("created_at", { ascending: false })
      .limit(500);

    if (error) {
      $("admin-results-body").innerHTML =
        `<tr><td colspan="7">${esc(error.message)}</td></tr>`;
      return;
    }

    $("admin-results-body").innerHTML = data.length ? data.map(r => `
      <tr>
        <td>${esc(r.profiles?.full_name || "Student")}</td>
        <td>${esc(r.paragraphs?.title || "Typing Test")}</td>
        <td>${Number(r.net_wpm || 0).toFixed(2)}</td>
        <td>${Number(r.accuracy || 0).toFixed(1)}%</td>
        <td><b>${Number(r.marks || 0).toFixed(2)} / 25</b></td>
        <td>${fmtDate(r.created_at)}</td>
        <td>
          <button class="btn btn-danger btn-small" data-delete-result="${esc(r.id)}" type="button">Delete Result</button>
          <button class="btn btn-ghost btn-small" data-delete-student-results="${esc(r.user_id)}" data-student="${esc(r.profiles?.full_name || "Student")}" type="button">Delete Student Marks</button>
        </td>
      </tr>`).join("") : '<tr><td colspan="7">अभी कोई Student Result उपलब्ध नहीं है।</td></tr>';

    document.querySelectorAll("[data-delete-result]").forEach(button => {
      button.addEventListener("click", async () => {
        if (!confirm("क्या आप यह एक Result और इसके Marks स्थायी रूप से Delete करना चाहते हैं?")) return;
        button.disabled = true;
        const { error: deleteError } = await state.client
          .from("results")
          .delete()
          .eq("id", button.dataset.deleteResult);

        if (deleteError) {
          button.disabled = false;
          toast("Result delete नहीं हुआ: " + deleteError.message);
          return;
        }
        toast("Result Delete हो गया।");
        loadAdminResults();
        loadLeaderboard();
      });
    });

    document.querySelectorAll("[data-delete-student-results]").forEach(button => {
      button.addEventListener("click", async () => {
        const studentId = button.dataset.deleteStudentResults;
        const studentName = button.dataset.student || "Student";
        if (!confirm(`क्या आप ${studentName} के सभी Typing Results और Marks Delete करना चाहते हैं?\\n\\nStudent का Login Account Delete नहीं होगा।`)) return;
        button.disabled = true;

        const { error: deleteError } = await state.client
          .from("results")
          .delete()
          .eq("user_id", studentId);

        if (deleteError) {
          button.disabled = false;
          toast("Student Marks delete नहीं हुए: " + deleteError.message);
          return;
        }
        toast(`${studentName} के सभी Marks Delete हो गए।`);
        loadAdminResults();
        loadLeaderboard();
        if (state.user?.id === studentId) loadHistory();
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
    $("typing-input").addEventListener("input", () => {
      // Timer begins only after a character actually appears in the typing box.
      beginTimerOnFirstInput();
      updateLiveStats();
    });

    // Do not allow pasting or dropping a ready-made paragraph into the test.
    $("typing-input").addEventListener("paste", event => event.preventDefault());
    $("typing-input").addEventListener("drop", event => event.preventDefault());

    // Backspace is enabled: one press deletes one character.
    // Ctrl+Backspace keeps the browser's standard delete-previous-word behavior.
  }

  if (exists("fullscreen-test")) {
    $("fullscreen-test").addEventListener("click", toggleTestFullscreen);
  }

  document.addEventListener("fullscreenchange", () => {
    if (exists("fullscreen-test")) {
      $("fullscreen-test").textContent = document.fullscreenElement ? "Exit Full Screen" : "Full Screen";
    }
  });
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
        if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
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
