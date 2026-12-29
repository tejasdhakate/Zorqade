/* Zorqade App Store — Public Catalog (100% GitHub, Zero Supabase, Zero Login) */
(function () {
  const CFG = window.ZORQADE_CONFIG || {};
  const APPS_FILE = CFG.APPS_FILE || "apps.json";

  const PLATFORM_EMOJI = {
    Android: "🤖",
    Windows: "🪟",
    macOS: "🍎",
    Linux: "🐧",
    Web: "🌐",
  };

  const state = {
    apps: [],
    heroApps: [],
    heroIndex: 0,
    heroTimer: null,
    platform: "All",
    category: "All",
    sort: "newest",
    search: "",
    activeApp: null,
  };

  const $ = (id) => document.getElementById(id);
  const esc = (s = "") =>
    String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  function fmtDate(iso) {
    if (!iso) return "Latest";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "Latest";
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  }

  function iconMarkup(app) {
    if (isSafeUrl(app.icon_url)) {
      return `<img src="${esc(app.icon_url)}" alt="${esc(app.name)} icon" loading="lazy" />`;
    }
    return `<span>${PLATFORM_EMOJI[app.platform] || "📦"}</span>`;
  }

  function toast(msg, type = "info") {
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.textContent = msg;
    $("toast-container").appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transition = "opacity 0.2s ease";
      setTimeout(() => el.remove(), 220);
    }, 3000);
  }

  function getFilteredApps() {
    const q = state.search.trim().toLowerCase();
    const list = state.apps.filter((app) => {
      if (app.is_published === false) return false;
      if (state.platform !== "All" && app.platform !== state.platform) return false;
      if (state.category !== "All" && app.category !== state.category) return false;
      if (q) {
        const hay = `${app.name} ${app.tagline} ${app.description} ${app.category} ${app.platform} ${app.developer_name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (state.sort === "name") {
      list.sort((a, b) => String(a.name).localeCompare(String(b.name)));
    } else {
      list.sort((a, b) => new Date(b.updated_at || b.created_at || 0) - new Date(a.updated_at || a.created_at || 0));
    }
    return list;
  }

  function goToHeroSlide(index) {
    const count = state.heroApps.length;
    if (!count) return;
    state.heroIndex = ((index % count) + count) % count;
    const track = $("hero-track");
    if (track) track.style.transform = `translateX(-${state.heroIndex * 100}%)`;
    document.querySelectorAll("#hero-dots .hero-dot").forEach((dot, i) => {
      dot.classList.toggle("active", i === state.heroIndex);
    });
  }

  function stopHeroAutoScroll() {
    if (state.heroTimer) {
      clearInterval(state.heroTimer);
      state.heroTimer = null;
    }
  }

  function startHeroAutoScroll() {
    stopHeroAutoScroll();
    if (state.heroApps.length <= 1) return;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    state.heroTimer = setInterval(() => {
      if (!document.hidden && $("app-modal").classList.contains("hidden")) {
        goToHeroSlide(state.heroIndex + 1);
      }
    }, 4500);
  }

  function renderHero() {
    const published = state.apps.filter((a) => a.is_published !== false);
    const featuredList = published.filter((a) => a.featured);
    const slides = featuredList.length ? featuredList : published.slice(0, 5);
    state.heroApps = slides;
    state.heroIndex = 0;
    $("stat-total-apps").textContent = published.length;

    if (!slides.length) {
      stopHeroAutoScroll();
      $("hero-section").classList.add("hidden");
      $("store-intro").classList.remove("hidden");
      return;
    }

    $("store-intro").classList.add("hidden");
    $("hero-section").classList.remove("hidden");

    const track = $("hero-track");
    track.innerHTML = slides
      .map(
        (app) => `
      <div class="hero-slide">
        <div class="hero-body">
          <div class="hero-icon-wrap">${iconMarkup(app)}</div>
          <div class="hero-copy">
            <div class="hero-badges">
              <span class="badge badge-amber">${app.featured ? "Featured" : "Latest"}</span>
              <span class="badge badge-jade">${esc(app.platform)}</span>
              <span class="badge badge-muted">v${esc(app.version || "1.0.0")}</span>
            </div>
            <h1>${esc(app.name)}</h1>
            <p>${esc(app.tagline || (app.description || "").slice(0, 140))}</p>
            <div class="hero-meta">
              <span>by ${esc(app.developer_name || "Zorqade")}</span>
              <span>•</span>
              <span class="tabular">${esc(app.file_size || "Direct file")}</span>
              <span>•</span>
              <span>${esc(fmtDate(app.updated_at || app.created_at))}</span>
            </div>
            <div class="hero-actions">
              <button type="button" class="btn btn-primary btn-lg" data-hero-download="${esc(app.id)}">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="18" height="18">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                  <polyline points="7 10 12 15 17 10"></polyline>
                  <line x1="12" y1="15" x2="12" y2="3"></line>
                </svg>
                Download Now
              </button>
              <button type="button" class="btn btn-secondary btn-lg" data-hero-details="${esc(app.id)}">View Details</button>
            </div>
          </div>
        </div>
      </div>`
      )
      .join("");

    const showControls = slides.length > 1;
    $("hero-prev").classList.toggle("hidden", !showControls);
    $("hero-next").classList.toggle("hidden", !showControls);
    $("hero-dots").innerHTML = showControls
      ? slides
          .map(
            (app, i) =>
              `<button type="button" class="hero-dot${i === 0 ? " active" : ""}" data-hero-dot="${i}" aria-label="View ${esc(app.name)}"></button>`
          )
          .join("")
      : "";

    goToHeroSlide(0);
    startHeroAutoScroll();
  }

  function renderGrid() {
    const list = getFilteredApps();
    const heading = state.platform === "All" ? "All Apps" : `${state.platform} Apps`;
    $("grid-heading").textContent = state.search.trim() ? `Results for "${state.search.trim()}"` : heading;
    $("grid-count").textContent = `${list.length} app${list.length === 1 ? "" : "s"}`;

    if (!list.length) {
      $("apps-grid").innerHTML = "";
      $("empty-state").classList.remove("hidden");
      if (state.apps.some((a) => a.is_published !== false)) {
        $("empty-title").textContent = "No matching apps";
        $("empty-desc").textContent = "Try a different search keyword or reset your filters.";
      } else {
        $("empty-title").textContent = "No apps published yet";
        $("empty-desc").textContent = "New apps are coming soon. Check back shortly!";
      }
      return;
    }

    $("empty-state").classList.add("hidden");
    $("apps-grid").innerHTML = list
      .map(
        (app) => `
      <article class="app-card" data-app-id="${esc(app.id)}">
        <div class="app-card-top">
          <div class="app-icon">${iconMarkup(app)}</div>
          <div class="app-card-title-wrap">
            <h3 class="app-card-title">${esc(app.name)}</h3>
            <p class="app-card-dev">${esc(app.developer_name || "Zorqade")}</p>
          </div>
        </div>
        <p class="app-card-tagline">${esc(app.tagline || app.description || "Direct download available.")}</p>
        <div class="app-card-meta">
          <span class="badge badge-jade">${esc(app.platform)}</span>
          <span class="badge badge-muted">v${esc(app.version || "1.0.0")}</span>
          ${app.file_size ? `<span class="badge badge-muted tabular">${esc(app.file_size)}</span>` : ""}
        </div>
        <div class="app-card-footer">
          <span class="app-dl-count">${esc(fmtDate(app.updated_at || app.created_at))}</span>
          <button type="button" class="btn btn-primary btn-sm" data-download-id="${esc(app.id)}">Download</button>
        </div>
      </article>`
      )
      .join("");
  }

  function isSafeUrl(url) {
    return /^https:\/\/.+/i.test(String(url || "").trim());
  }

  function isDirectAssetUrl(url) {
    return /\/releases\/download\/|\.(apk|aab|exe|msi|zip|dmg|pkg|deb|rpm|appimage|tar\.gz)(\?|#|$)/i.test(
      String(url || "").trim()
    );
  }

  function triggerDownload(app) {
    if (!app || !isSafeUrl(app.download_url)) {
      toast("Invalid download link for this app.", "error");
      return;
    }

    const url = app.download_url.trim();
    const a = document.createElement("a");
    a.href = url;
    a.rel = "noopener noreferrer";

    if (isDirectAssetUrl(url)) {
      // Trigger native file download directly without popup blocker interference
      a.setAttribute("download", "");
      toast(`Downloading ${app.name}...`, "success");
    } else {
      // Release web page (e.g. /releases/tag/v1.0.0) opens in a new tab
      a.target = "_blank";
      toast(`Opening ${app.name} release page...`, "info");
    }

    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function openModal(id) {
    const app = state.apps.find((a) => a.id === id);
    if (!app) return;
    state.activeApp = app;

    $("modal-icon").innerHTML = iconMarkup(app);
    $("modal-platform").textContent = app.platform;
    $("modal-platform-box").textContent = app.platform;
    $("modal-category").textContent = app.category || "Tools";
    $("modal-version").textContent = `v${app.version || "1.0.0"}`;
    $("modal-title").textContent = app.name;
    $("modal-dev").textContent = `by ${app.developer_name || "Zorqade"}`;
    $("modal-size").textContent = app.file_size || "—";
    $("modal-ver-box").textContent = app.version || "1.0.0";
    $("modal-updated").textContent = fmtDate(app.updated_at || app.created_at);
    $("modal-desc").textContent = app.description || app.tagline || "No description provided.";

    const isGithub = /github\.com|githubusercontent\.com/i.test(app.download_url || "");
    $("modal-source-note").textContent = isGithub
      ? "Hosted directly on GitHub Releases • No login required"
      : "Direct download link • No login required";

    const shots = Array.isArray(app.screenshots) ? app.screenshots.filter(isSafeUrl) : [];
    if (shots.length) {
      $("modal-shots-wrap").classList.remove("hidden");
      $("modal-shots").innerHTML = shots
        .map((url) => `<img src="${esc(url)}" class="shot-thumb" alt="${esc(app.name)} screenshot" loading="lazy" />`)
        .join("");
    } else {
      $("modal-shots-wrap").classList.add("hidden");
      $("modal-shots").innerHTML = "";
    }

    if (app.changelog && app.changelog.trim()) {
      $("modal-changelog-wrap").classList.remove("hidden");
      $("modal-changelog").textContent = app.changelog.trim();
    } else {
      $("modal-changelog-wrap").classList.add("hidden");
    }

    if (app.sha256 && /^[a-f0-9]{64}$/i.test(String(app.sha256).trim())) {
      $("modal-sha256-wrap").classList.remove("hidden");
      $("modal-sha256").textContent = String(app.sha256).trim().toLowerCase();
    } else {
      $("modal-sha256-wrap").classList.add("hidden");
    }

    $("modal-download-btn").onclick = () => triggerDownload(app);
    $("modal-copy-btn").onclick = async () => {
      try {
        await navigator.clipboard.writeText(app.download_url);
        toast("Download link copied!", "success");
      } catch {
        toast("Could not copy link.", "error");
      }
    };

    $("app-modal").classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function closeModal() {
    state.activeApp = null;
    $("app-modal").classList.add("hidden");
    document.body.style.overflow = "";
  }

  async function loadApps() {
    $("loading-state").classList.remove("hidden");
    $("empty-state").classList.add("hidden");

    try {
      const resp = await fetch(`${APPS_FILE}?t=${Date.now()}`, { cache: "no-store" });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      state.apps = Array.isArray(data) ? data : [];
    } catch (err) {
      console.error("Failed to load apps.json:", err);
      state.apps = [];
    }

    $("loading-state").classList.add("hidden");
    renderHero();
    renderGrid();

    const appParam = new URLSearchParams(window.location.search).get("app");
    if (appParam && state.apps.some((a) => a.id === appParam)) {
      openModal(appParam);
    }
  }

  function bindEvents() {
    $("search-input").addEventListener("input", (e) => {
      state.search = e.target.value;
      renderGrid();
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) {
        e.preventDefault();
        $("search-input").focus();
      }
      if (e.key === "Escape") {
        if (!$("lightbox").classList.contains("hidden")) $("lightbox").classList.add("hidden");
        else if (!$("app-modal").classList.contains("hidden")) closeModal();
      }
    });

    $("platform-pills").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-platform]");
      if (!btn) return;
      document.querySelectorAll("#platform-pills .pill").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      state.platform = btn.dataset.platform;
      renderGrid();
    });

    $("category-select").addEventListener("change", (e) => {
      state.category = e.target.value;
      renderGrid();
    });

    $("sort-select").addEventListener("change", (e) => {
      state.sort = e.target.value;
      renderGrid();
    });

    $("apps-grid").addEventListener("click", (e) => {
      const dlBtn = e.target.closest("[data-download-id]");
      if (dlBtn) {
        e.stopPropagation();
        const app = state.apps.find((a) => a.id === dlBtn.dataset.downloadId);
        if (app) triggerDownload(app);
        return;
      }
      const card = e.target.closest("[data-app-id]");
      if (card) openModal(card.dataset.appId);
    });

    $("modal-close").addEventListener("click", closeModal);
    $("modal-backdrop").addEventListener("click", closeModal);

    $("modal-shots").addEventListener("click", (e) => {
      const img = e.target.closest(".shot-thumb");
      if (!img) return;
      $("lightbox-img").src = img.src;
      $("lightbox").classList.remove("hidden");
    });

    $("lightbox-bg").addEventListener("click", () => $("lightbox").classList.add("hidden"));
    $("lightbox-img").addEventListener("click", () => $("lightbox").classList.add("hidden"));

    // Hero carousel controls
    $("hero-prev").addEventListener("click", () => {
      goToHeroSlide(state.heroIndex - 1);
      startHeroAutoScroll();
    });
    $("hero-next").addEventListener("click", () => {
      goToHeroSlide(state.heroIndex + 1);
      startHeroAutoScroll();
    });
    $("hero-dots").addEventListener("click", (e) => {
      const dot = e.target.closest("[data-hero-dot]");
      if (!dot) return;
      goToHeroSlide(Number(dot.dataset.heroDot));
      startHeroAutoScroll();
    });
    $("hero-track").addEventListener("click", (e) => {
      const dlBtn = e.target.closest("[data-hero-download]");
      if (dlBtn) {
        const app = state.apps.find((a) => a.id === dlBtn.dataset.heroDownload);
        if (app) triggerDownload(app);
        return;
      }
      const detBtn = e.target.closest("[data-hero-details]");
      if (detBtn) openModal(detBtn.dataset.heroDetails);
    });

    const heroSection = $("hero-section");
    heroSection.addEventListener("mouseenter", stopHeroAutoScroll);
    heroSection.addEventListener("mouseleave", startHeroAutoScroll);

    // Touch swipe support on mobile
    let touchStartX = 0;
    heroSection.addEventListener(
      "touchstart",
      (e) => {
        touchStartX = e.changedTouches[0]?.screenX || 0;
      },
      { passive: true }
    );
    heroSection.addEventListener(
      "touchend",
      (e) => {
        const dx = (e.changedTouches[0]?.screenX || 0) - touchStartX;
        if (Math.abs(dx) > 45 && state.heroApps.length > 1) {
          goToHeroSlide(state.heroIndex + (dx < 0 ? 1 : -1));
          startHeroAutoScroll();
        }
      },
      { passive: true }
    );
  }

  bindEvents();
  loadApps();
})();
