/* Zorqade App Store — 100% GitHub API Admin Console (Zero Supabase) */
(function () {
  const CFG = window.ZORQADE_CONFIG || {};
  const OWNER = CFG.GITHUB_OWNER || "tejasdhakate";
  const REPO = CFG.GITHUB_REPO || "Zorqade";
  const BRANCH = CFG.GITHUB_BRANCH || "main";
  const APPS_FILE = CFG.APPS_FILE || "apps.json";
  const ASSETS_DIR = CFG.ASSETS_DIR || "assets";
  const TOKEN_KEY = "zq_gh_token_v1";

  const state = {
    token: sessionStorage.getItem(TOKEN_KEY) || "",
    apps: [],
    appsSha: null,
  };
  // Remove any legacy plaintext token persisted in localStorage
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {}

  const $ = (id) => document.getElementById(id);
  const esc = (s = "") =>
    String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  function toast(msg, type = "info") {
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.textContent = msg;
    $("toast-container").appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transition = "opacity 0.2s";
      setTimeout(() => el.remove(), 220);
    }, 3200);
  }

  function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function base64ToUtf8(b64) {
    const bin = atob(b64.replace(/\s/g, ""));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || "");
        const idx = res.indexOf(",");
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  async function ghFetch(path, options = {}) {
    const resp = await fetch(`https://api.github.com${path}`, {
      ...options,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${state.token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(options.headers || {}),
      },
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.message || `GitHub API error (${resp.status})`);
    }
    return data;
  }

  function showView(which) {
    $("login-view").classList.toggle("hidden", which !== "login");
    $("dashboard-view").classList.toggle("hidden", which !== "dashboard");
    $("logout-btn").classList.toggle("hidden", which !== "dashboard");
    $("admin-repo-badge").classList.toggle("hidden", which !== "dashboard");
  }

  async function loadAppsFromGitHub() {
    try {
      const data = await ghFetch(`/repos/${OWNER}/${REPO}/contents/${APPS_FILE}?ref=${BRANCH}`);
      state.appsSha = data.sha;
      const parsed = JSON.parse(base64ToUtf8(data.content || "W10="));
      state.apps = Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      // File may not exist yet
      if (/Not Found/i.test(err.message)) {
        state.appsSha = null;
        state.apps = [];
      } else {
        throw err;
      }
    }
    renderStats();
    renderTable();
  }

  async function commitAppsToGitHub(message) {
    const json = JSON.stringify(state.apps, null, 2) + "\n";
    const body = {
      message,
      content: utf8ToBase64(json),
      branch: BRANCH,
    };
    if (state.appsSha) body.sha = state.appsSha;
    const res = await ghFetch(`/repos/${OWNER}/${REPO}/contents/${APPS_FILE}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    state.appsSha = res.content?.sha || state.appsSha;
  }

  async function uploadAssetToGitHub(file, folder) {
    const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "");
    const safeName = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
    const filePath = `${ASSETS_DIR}/${folder}/${safeName}`;
    const content = await fileToBase64(file);

    await ghFetch(`/repos/${OWNER}/${REPO}/contents/${filePath}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: `Add ${folder} asset ${safeName}`,
        content,
        branch: BRANCH,
      }),
    });
    return `https://raw.githubusercontent.com/${OWNER}/${REPO}/${BRANCH}/${filePath}`;
  }

  async function connectWithToken(token) {
    state.token = token.trim();
    const repoInfo = await ghFetch(`/repos/${OWNER}/${REPO}`);
    if (repoInfo.permissions && repoInfo.permissions.push === false) {
      throw new Error("This token does not have write access to the repo.");
    }
    sessionStorage.setItem(TOKEN_KEY, state.token);
    $("admin-repo-badge").textContent = `${OWNER}/${REPO}`;
    showView("dashboard");
    await loadAppsFromGitHub();
  }

  function renderStats() {
    const total = state.apps.length;
    const live = state.apps.filter((a) => a.is_published !== false).length;
    const featured = state.apps.filter((a) => a.featured).length;
    $("kpi-total").textContent = total;
    $("kpi-live").textContent = live;
    $("kpi-featured").textContent = featured;
    $("table-count").textContent = `${total} app${total === 1 ? "" : "s"}`;
  }

  function renderTable() {
    const tbody = $("apps-tbody");
    if (!state.apps.length) {
      tbody.innerHTML = `<tr><td colspan="6" class="muted" style="text-align:center;padding:24px">No apps yet. Add your first app above!</td></tr>`;
      return;
    }
    tbody.innerHTML = state.apps
      .map(
        (app) => `
      <tr>
        <td>
          <div class="tbl-app">
            <div class="tbl-icon">${app.icon_url ? `<img src="${esc(app.icon_url)}" alt="" />` : "📦"}</div>
            <div>
              <strong>${esc(app.name)}</strong>${app.featured ? ` <span class="badge badge-amber">Featured</span>` : ""}
              <br><small class="muted">${esc(app.category || "Tools")}</small>
            </div>
          </div>
        </td>
        <td><span class="badge badge-jade">${esc(app.platform)}</span></td>
        <td class="tabular">v${esc(app.version || "1.0.0")}</td>
        <td><span class="badge ${app.is_published !== false ? "badge-jade" : "badge-muted"}">${app.is_published !== false ? "Published" : "Hidden"}</span></td>
        <td class="tabular">${esc(app.file_size || "—")}</td>
        <td>
          <div class="tbl-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-edit="${esc(app.id)}">Edit</button>
            <button type="button" class="btn btn-ghost btn-sm" data-copy="${esc(app.id)}">Share</button>
            <a href="index.html?app=${encodeURIComponent(app.id)}" class="btn btn-ghost btn-sm" target="_blank" rel="noopener noreferrer">View</a>
            <button type="button" class="btn btn-danger btn-sm" data-delete="${esc(app.id)}">Delete</button>
          </div>
        </td>
      </tr>`
      )
      .join("");
  }

  function slugId(name) {
    const base = String(name || "app")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32);
    return `${base || "app"}-${Math.random().toString(36).slice(2, 6)}`;
  }

  function resetForm() {
    $("app-form").reset();
    $("edit-id").value = "";
    $("f-dev").value = "Tejas Dhakate";
    $("f-version").value = "1.0.0";
    $("f-published").checked = true;
    $("f-featured").checked = false;
    $("form-heading").textContent = "Add New App";
    $("save-btn").textContent = "Publish App";
    $("reset-form-btn").classList.add("hidden");
    $("form-error").classList.add("hidden");
    $("upload-status").textContent = "";
  }

  function populateFormForEdit(id) {
    const app = state.apps.find((a) => a.id === id);
    if (!app) return;
    $("edit-id").value = app.id;
    $("f-name").value = app.name || "";
    $("f-dev").value = app.developer_name || "Tejas Dhakate";
    $("f-tagline").value = app.tagline || "";
    $("f-platform").value = app.platform || "Android";
    $("f-category").value = app.category || "Tools";
    $("f-version").value = app.version || "1.0.0";
    $("f-size").value = app.file_size || "";
    $("f-download-url").value = app.download_url || "";
    $("f-sha256").value = app.sha256 || "";
    $("f-icon-url").value = app.icon_url || "";
    $("f-shots").value = Array.isArray(app.screenshots) ? app.screenshots.join("\n") : "";
    $("f-desc").value = app.description || "";
    $("f-changelog").value = app.changelog || "";
    $("f-published").checked = app.is_published !== false;
    $("f-featured").checked = Boolean(app.featured);

    $("form-heading").textContent = `Edit: ${app.name}`;
    $("save-btn").textContent = "Save Changes";
    $("reset-form-btn").classList.remove("hidden");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleSaveApp(e) {
    e.preventDefault();
    $("form-error").classList.add("hidden");

    const id = $("edit-id").value;
    const downloadUrl = $("f-download-url").value.trim();
    if (!/^https:\/\/.+/i.test(downloadUrl)) {
      $("form-error").textContent = "Please enter a valid HTTPS download URL.";
      $("form-error").classList.remove("hidden");
      return;
    }

    const sha256 = $("f-sha256").value.trim().toLowerCase();
    if (sha256 && !/^[a-f0-9]{64}$/.test(sha256)) {
      $("form-error").textContent = "SHA-256 checksum must be exactly 64 hex characters.";
      $("form-error").classList.remove("hidden");
      return;
    }

    const iconUrl = $("f-icon-url").value.trim();
    if (iconUrl && !/^https:\/\/.+/i.test(iconUrl)) {
      $("form-error").textContent = "Icon URL must start with https://";
      $("form-error").classList.remove("hidden");
      return;
    }

    const screenshots = $("f-shots")
      .value.split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => /^https:\/\/.+/i.test(s));

    const now = new Date().toISOString();
    const existing = id ? state.apps.find((a) => a.id === id) : null;
    const record = {
      id: existing ? existing.id : slugId($("f-name").value),
      name: $("f-name").value.trim(),
      developer_name: $("f-dev").value.trim() || "Tejas Dhakate",
      tagline: $("f-tagline").value.trim(),
      platform: $("f-platform").value,
      category: $("f-category").value,
      version: $("f-version").value.trim() || "1.0.0",
      file_size: $("f-size").value.trim(),
      download_url: downloadUrl,
      sha256,
      icon_url: iconUrl,
      screenshots,
      description: $("f-desc").value.trim(),
      changelog: $("f-changelog").value.trim(),
      is_published: $("f-published").checked,
      featured: $("f-featured").checked,
      created_at: existing?.created_at || now,
      updated_at: now,
    };

    const backup = [...state.apps];
    if (existing) {
      state.apps = state.apps.map((a) => (a.id === id ? record : a));
    } else {
      state.apps = [record, ...state.apps];
    }

    const btn = $("save-btn");
    btn.disabled = true;
    try {
      await commitAppsToGitHub(existing ? `Update app: ${record.name}` : `Add app: ${record.name}`);
      toast(existing ? "App updated on GitHub! Vercel is deploying." : "App published on GitHub! Vercel is deploying.", "success");
      resetForm();
      renderStats();
      renderTable();
    } catch (err) {
      state.apps = backup;
      $("form-error").textContent = err.message || "Could not save to GitHub.";
      $("form-error").classList.remove("hidden");
    } finally {
      btn.disabled = false;
    }
  }

  function bindEvents() {
    $("repo-hint").textContent = `${OWNER}/${REPO}`;

    $("token-login-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      $("login-error").classList.add("hidden");
      const btn = $("connect-btn");
      btn.disabled = true;
      btn.textContent = "Connecting...";
      try {
        await connectWithToken($("gh-token").value);
        toast("Connected to GitHub!", "success");
      } catch (err) {
        sessionStorage.removeItem(TOKEN_KEY);
        $("login-error").textContent = err.message || "Invalid token or missing Contents write permission.";
        $("login-error").classList.remove("hidden");
        showView("login");
      } finally {
        btn.disabled = false;
        btn.textContent = "Connect & Open Admin";
      }
    });

    $("logout-btn").addEventListener("click", () => {
      sessionStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(TOKEN_KEY);
      state.token = "";
      $("gh-token").value = "";
      showView("login");
      toast("Disconnected from GitHub.");
    });

    $("app-form").addEventListener("submit", handleSaveApp);
    $("reset-form-btn").addEventListener("click", resetForm);

    // Icon upload to GitHub repo assets/icons/
    $("f-icon-file").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      $("upload-status").textContent = "Uploading icon to GitHub...";
      try {
        const url = await uploadAssetToGitHub(file, "icons");
        $("f-icon-url").value = url;
        $("upload-status").textContent = "Icon uploaded!";
        toast("Icon uploaded to GitHub!", "success");
      } catch (err) {
        $("upload-status").textContent = "";
        toast("Icon upload failed: " + err.message, "error");
      }
    });

    // Screenshot upload to GitHub repo assets/screenshots/
    $("f-shots-file").addEventListener("change", async (e) => {
      const files = Array.from(e.target.files || []).slice(0, 6);
      if (!files.length) return;
      $("upload-status").textContent = `Uploading ${files.length} screenshot(s)...`;
      try {
        const urls = [];
        for (const f of files) {
          urls.push(await uploadAssetToGitHub(f, "screenshots"));
        }
        const existing = $("f-shots").value.trim();
        $("f-shots").value = existing ? existing + "\n" + urls.join("\n") : urls.join("\n");
        $("upload-status").textContent = `${urls.length} screenshot(s) uploaded!`;
        toast("Screenshots uploaded to GitHub!", "success");
      } catch (err) {
        $("upload-status").textContent = "";
        toast("Upload failed: " + err.message, "error");
      }
    });

    // Table actions
    $("apps-tbody").addEventListener("click", async (e) => {
      const editBtn = e.target.closest("[data-edit]");
      if (editBtn) {
        populateFormForEdit(editBtn.dataset.edit);
        return;
      }
      const copyBtn = e.target.closest("[data-copy]");
      if (copyBtn) {
        const url = `${window.location.origin}/index.html?app=${encodeURIComponent(copyBtn.dataset.copy)}`;
        await navigator.clipboard.writeText(url).catch(() => {});
        toast("Share link copied!", "success");
        return;
      }
      const delBtn = e.target.closest("[data-delete]");
      if (delBtn) {
        const app = state.apps.find((a) => a.id === delBtn.dataset.delete);
        if (!app || !confirm(`Delete "${app.name}" permanently from GitHub?`)) return;
        const backup = [...state.apps];
        state.apps = state.apps.filter((a) => a.id !== app.id);
        try {
          await commitAppsToGitHub(`Delete app: ${app.name}`);
          toast("App deleted from GitHub.", "success");
          renderStats();
          renderTable();
        } catch (err) {
          state.apps = backup;
          toast("Delete failed: " + err.message, "error");
        }
      }
    });
  }

  async function init() {
    bindEvents();
    if (state.token) {
      try {
        await connectWithToken(state.token);
      } catch {
        sessionStorage.removeItem(TOKEN_KEY);
        state.token = "";
        showView("login");
      }
    } else {
      showView("login");
    }
  }

  init();
})();
