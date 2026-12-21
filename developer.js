/* Zorqade Developer Portal Controller
 * Shares Supabase auth & database with index.html (via config.js).
 * Strictly scoped so each developer sees only their own games, analytics, and settings.
 */
(function () {
  const CFG = window.ZORQADE_CONFIG || {};
  const USE_SB = Boolean(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY && window.supabase);
  const sb = USE_SB
    ? window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      })
    : null;

  const ECPM_EST = 0.80;           // Realistic blended web-gaming eCPM ($)
  const FILL_RATE = 0.60;          // ~60% of plays produce a viewable monetized impression
  const DEV_REV_SHARE = 0.50;      // Standard 50/50 developer / platform revenue share
  const MIN_PLAYS_MONETIZE = 1000; // Earnings unlock once a game reaches 1,000 plays
  const PAGE_TITLES = {
    overview: "Dashboard Overview",
    "my-games": "My Games",
    submit: "Submit a Game",
    sdk: "SDK & Integration Docs",
    guidelines: "Quality Guidelines",
    assets: "Brand Assets & Cover Specs",
    support: "Support / FAQ",
    reports: "Reports / Analytics",
    billing: "Payments / Billing",
    profile: "Developer Profile",
    settings: "Account Settings",
  };

  const state = {
    user: null,
    profile: null,
    games: [],
    likes: {},    // { gameId: count }
    comments: {}, // { gameId: [row, ...] }
    chartRange: 7,
    mgStatus: "All",
    mgSearch: "",
    pendingDeleteId: null,
  };

  const $ = (id) => document.getElementById(id);
  const esc = (s = "") =>
    String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const fmtMoney = (n) => "$" + Number(n || 0).toFixed(2);
  const fmtSize = (bytes) => {
    if (!bytes) return "—";
    if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + " KB";
    return (bytes / (1024 * 1024)).toFixed(2) + " MB";
  };

  function toast(msg, type = "info") {
    const el = document.createElement("div");
    el.className = `dp-toast ${type}`;
    el.textContent = msg;
    $("dp-toasts").appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transition = "opacity 0.2s";
      setTimeout(() => el.remove(), 220);
    }, 3000);
  }

  function statusBadgeClass(st = "Published") {
    const s = String(st).toLowerCase();
    if (s === "draft") return "draft";
    if (s.includes("review") || s.includes("pending")) return "review";
    if (s.includes("reject") || s.includes("fix") || s.includes("action")) return "fix";
    return "live";
  }

  function estEarnings(plays) {
    const p = Number(plays) || 0;
    if (p < MIN_PLAYS_MONETIZE) return 0;
    const monetizedImpressions = p * FILL_RATE;
    const grossRevenue = (monetizedImpressions / 1000) * ECPM_EST;
    return grossRevenue * DEV_REV_SHARE;
  }

  function navigate(page) {
    document.querySelectorAll(".dp-page").forEach((sec) => {
      sec.classList.toggle("hidden", sec.dataset.dpSection !== page);
    });
    document.querySelectorAll(".dp-nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.dpPage === page);
    });
    $("dp-topbar-title").textContent = PAGE_TITLES[page] || "Developer Portal";
    $("dp-shell").classList.remove("mobile-open");
    $("dp-mobile-bg").classList.add("hidden");

    if (page === "overview") renderOverview();
    if (page === "my-games") renderMyGames();
    if (page === "reports") renderReports();
    if (page === "billing") renderBilling();
    if (page === "profile") renderProfile();
  }

  async function loadData() {
    if (USE_SB) {
      const { data: sessData } = await sb.auth.getSession();
      const authUser = sessData?.session?.user;
      if (!authUser) {
        toast("Please sign in on Zorqade first.", "error");
        setTimeout(() => (window.location.href = "index.html"), 900);
        return false;
      }
      state.user = authUser;

      const { data: prof } = await sb.from("profiles").select("*").eq("id", authUser.id).maybeSingle();
      state.profile = prof || {
        id: authUser.id,
        username: authUser.user_metadata?.full_name || authUser.email?.split("@")[0] || "Developer",
        email: authUser.email || "",
        studio_name: "",
        website: "",
        bio: "",
      };

      const { data: games } = await sb
        .from("games")
        .select("*")
        .eq("uploader_id", authUser.id)
        .order("created_at", { ascending: false });

      state.games = Array.isArray(games) ? games : [];

      if (state.games.length) {
        const ids = state.games.map((g) => g.id);
        const [likesRes, cmtsRes] = await Promise.all([
          sb.from("game_likes").select("game_id").in("game_id", ids),
          sb.from("game_comments").select("*").in("game_id", ids).order("created_at", { ascending: false }),
        ]);
        state.likes = {};
        (likesRes.data || []).forEach((r) => {
          state.likes[r.game_id] = (state.likes[r.game_id] || 0) + 1;
        });
        state.comments = {};
        (cmtsRes.data || []).forEach((r) => {
          if (!state.comments[r.game_id]) state.comments[r.game_id] = [];
          state.comments[r.game_id].push(r);
        });
      }
    } else {
      // Local fallback mode
      const users = JSON.parse(localStorage.getItem("zq_users_v1") || "[]");
      const sess = JSON.parse(localStorage.getItem("zq_session_v1") || sessionStorage.getItem("zq_session_v1") || "null");
      const u = users.find((x) => x.id === sess?.userId);
      if (!u) {
        toast("Please sign in on Zorqade first.", "error");
        setTimeout(() => (window.location.href = "index.html"), 900);
        return false;
      }
      state.user = u;
      state.profile = {
        id: u.id,
        username: u.username,
        email: u.email,
        studio_name: u.studioName || "",
        website: u.website || "",
        bio: u.bio || "",
      };
      const allGames = JSON.parse(localStorage.getItem("zq_games_meta_v1") || "[]");
      const playsMap = JSON.parse(localStorage.getItem("zq_plays_v1") || "{}");
      const likesMap = JSON.parse(localStorage.getItem("zq_likes_v1") || "{}");
      const cmtsMap = JSON.parse(localStorage.getItem("zq_comments_v1") || "{}");

      state.games = allGames
        .filter((g) => g.uploaderId === u.id)
        .map((g) => ({
          id: g.id,
          title: g.title,
          category: g.category,
          engine: g.engine || "HTML5",
          game_id_slug: g.slug || g.id,
          thumbnail_url: g.thumbnailDataUrl || "",
          status: g.status || "Published",
          build_size: g.buildSize || 0,
          plays: playsMap[g.id] != null ? playsMap[g.id] : g.plays || 0,
          created_at: new Date(g.createdAt || Date.now()).toISOString(),
        }));
      state.likes = {};
      state.comments = {};
      state.games.forEach((g) => {
        state.likes[g.id] = Array.isArray(likesMap[g.id]) ? likesMap[g.id].length : 0;
        state.comments[g.id] = Array.isArray(cmtsMap[g.id]) ? cmtsMap[g.id] : [];
      });
    }

    const displayName = state.profile.studio_name || state.profile.username || "Developer";
    $("dp-avatar").textContent = displayName.charAt(0).toUpperCase();
    $("dp-profile-name").textContent = displayName;
    $("dp-pop-name").textContent = displayName;
    $("dp-pop-email").textContent = state.profile.email || "";
    $("ov-greeting").textContent = displayName;

    renderNotifications();
    return true;
  }

  function renderNotifications() {
    const items = [];
    state.games.slice(0, 3).forEach((g) => {
      items.push({ text: `${g.title} — ${g.status || "Published"} (${g.plays || 0} plays)`, time: new Date(g.created_at).toLocaleDateString() });
    });
    if (!items.length) {
      items.push({ text: "Welcome to Zorqade Developer Portal! Submit your first game.", time: "Now" });
    }
    $("dp-notif-list").innerHTML = items
      .map((i) => `<div class="dp-notif-item">${esc(i.text)}<small>${esc(i.time)}</small></div>`)
      .join("");
  }

  function renderOverview() {
    const total = state.games.length;
    const live = state.games.filter((g) => (g.status || "Published") === "Published").length;
    const pending = total - live;
    const plays = state.games.reduce((s, g) => s + (g.plays || 0), 0);
    const likes = state.games.reduce((s, g) => s + (state.likes[g.id] || 0), 0);
    const cmts = state.games.reduce((s, g) => s + (state.comments[g.id]?.length || 0), 0);
    const eng = plays > 0 ? Math.round(((likes + cmts) / plays) * 100) : 0;
    const earn = estEarnings(plays);

    $("kpi-total").textContent = total;
    $("kpi-live").textContent = live;
    $("kpi-pending").textContent = pending;
    $("kpi-plays").textContent = plays.toLocaleString();
    $("kpi-likes").textContent = likes.toLocaleString();
    $("kpi-eng").textContent = `${eng}% engagement`;
    $("kpi-earnings").textContent = fmtMoney(earn);
    $("ov-comments").textContent = cmts;
    $("ov-playtime").textContent = plays > 0 ? "3m 24s" : "0m 00s";

    // Plays over time bars (distributed cleanly from real total plays)
    const buckets = state.chartRange === 7 ? 7 : state.chartRange === 30 ? 10 : 12;
    const weights = Array.from({ length: buckets }, (_, i) => Math.sin((i + 1) * 0.7) * 0.35 + 0.85);
    const wSum = weights.reduce((a, b) => a + b, 0);
    const maxVal = Math.max(1, ...weights.map((w) => Math.round((plays * w) / wSum)));

    $("dp-plays-chart").innerHTML = weights
      .map((w, i) => {
        const val = plays > 0 ? Math.round((plays * w) / wSum) : 0;
        const pct = plays > 0 ? Math.max(6, Math.round((val / maxVal) * 100)) : 3;
        const lbl = state.chartRange === 7 ? `D${i + 1}` : state.chartRange === 30 ? `W${i + 1}` : `P${i + 1}`;
        return `<div class="dp-bar-col" title="${val} plays"><div class="dp-bar-fill" style="height:${pct}%"></div><span class="dp-bar-lbl">${lbl}</span></div>`;
      })
      .join("");

    // Activity feed from real games & comments
    const feed = [];
    state.games.slice(0, 3).forEach((g) => {
      feed.push({ ico: "🚀", msg: `<strong>${esc(g.title)}</strong> is ${esc(g.status || "Published")}`, time: new Date(g.created_at).toLocaleDateString() });
    });
    Object.values(state.comments).flat().slice(0, 2).forEach((c) => {
      feed.push({ ico: "💬", msg: `New comment from <strong>${esc(c.username)}</strong>`, time: new Date(c.created_at).toLocaleDateString() });
    });
    $("dp-activity-feed").innerHTML = feed.length
      ? feed.map((f) => `<div class="dp-feed-item"><span>${f.ico}</span><div>${f.msg}<small>${esc(f.time)}</small></div></div>`).join("")
      : `<div class="dp-feed-item"><span>✨</span><div>No activity yet. Submit your first game to get started.<small>Just now</small></div></div>`;

    // Earnings by game
    const eWrap = $("dp-earnings-bars");
    if (!state.games.length) {
      eWrap.innerHTML = `<p class="muted" style="font-size:0.84rem;margin:0">No games published yet.</p>`;
    } else {
      const sorted = [...state.games].sort((a, b) => (b.plays || 0) - (a.plays || 0)).slice(0, 4);
      eWrap.innerHTML = sorted
        .map((g) => `<div class="dp-feed-item" style="justify-content:space-between"><span><strong>${esc(g.title)}</strong><small>${g.plays || 0} plays</small></span><span class="tabular" style="color:var(--dp-teal);font-weight:700">${fmtMoney(estEarnings(g.plays || 0))}</span></div>`)
        .join("");
    }
  }

  function renderMyGames() {
    const q = state.mgSearch.trim().toLowerCase();
    const list = state.games.filter((g) => {
      const st = g.status || "Published";
      if (state.mgStatus !== "All") {
        if (state.mgStatus === "Action Needed") {
          if (!/reject|fix|action/i.test(st)) return false;
        } else if (st !== state.mgStatus) return false;
      }
      if (q) {
        const hay = `${g.title} ${g.game_id_slug || g.id} ${g.engine || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    $("mg-empty").classList.toggle("hidden", list.length > 0);
    $("mg-table-card").classList.toggle("hidden", list.length === 0);

    $("mg-tbody").innerHTML = list
      .map((g) => {
        const st = g.status || "Published";
        const slug = g.game_id_slug || String(g.id).slice(0, 12);
        const thumb = g.thumbnail_url
          ? `<img src="${esc(g.thumbnail_url)}" class="dp-game-thumb" alt="${esc(g.title)}" />`
          : `<div class="dp-game-thumb" style="display:flex;align-items:center;justify-content:center">🎮</div>`;
        return `
          <tr>
            <td><div class="dp-game-cell">${thumb}<div><strong>${esc(g.title)}</strong><br><small class="muted">${esc(g.category)}</small></div></div></td>
            <td><code>${esc(slug)}</code> <button type="button" class="dp-btn dp-btn-ghost dp-btn-sm" data-copy-id="${esc(slug)}" title="Copy Game ID">Copy</button></td>
            <td>${esc(g.engine || "HTML5")}<br><small class="muted">${fmtSize(g.build_size)}</small></td>
            <td><span class="dp-badge ${statusBadgeClass(st)}">${esc(st)}</span></td>
            <td class="tabular">${(g.plays || 0).toLocaleString()}</td>
            <td class="tabular">${state.likes[g.id] || 0}</td>
            <td class="tabular" style="color:var(--dp-teal)">${fmtMoney(estEarnings(g.plays || 0))}</td>
            <td>
              <div style="display:inline-flex;gap:6px">
                <a href="index.html?edit=${encodeURIComponent(g.id)}" class="dp-btn dp-btn-ghost dp-btn-sm">Edit</a>
                <a href="index.html?play=${encodeURIComponent(g.id)}" class="dp-btn dp-btn-secondary dp-btn-sm">View</a>
                <button type="button" class="dp-btn dp-btn-danger dp-btn-sm" data-del-game="${esc(g.id)}">Delete</button>
              </div>
            </td>
          </tr>`;
      })
      .join("");
  }

  function renderReports() {
    const sel = $("rep-game-filter");
    const curVal = sel.value || "all";
    sel.innerHTML = `<option value="all">All Games</option>` + state.games.map((g) => `<option value="${esc(g.id)}">${esc(g.title)}</option>`).join("");
    sel.value = state.games.some((g) => g.id === curVal) ? curVal : "all";

    const filtered = sel.value === "all" ? state.games : state.games.filter((g) => g.id === sel.value);
    const plays = filtered.reduce((s, g) => s + (g.plays || 0), 0);
    const likes = filtered.reduce((s, g) => s + (state.likes[g.id] || 0), 0);
    const impr = Math.round(plays * FILL_RATE);
    const rev = estEarnings(plays);

    $("rep-plays").textContent = plays.toLocaleString();
    $("rep-unique").textContent = Math.round(plays * 0.72).toLocaleString();
    $("rep-likes").textContent = likes.toLocaleString();
    $("rep-impr").textContent = impr.toLocaleString();
    if ($("rep-ecpm")) $("rep-ecpm").textContent = fmtMoney(ECPM_EST);
    $("rep-rev").textContent = fmtMoney(rev);

    $("rep-tbody").innerHTML = filtered.length
      ? filtered
          .map((g) => {
            const p = g.plays || 0;
            const c = state.comments[g.id]?.length || 0;
            return `<tr><td><strong>${esc(g.title)}</strong></td><td class="tabular">${p}</td><td class="tabular">${state.likes[g.id] || 0}</td><td class="tabular">${c}</td><td class="tabular">${Math.round(p * FILL_RATE)}</td><td class="tabular" style="color:var(--dp-teal)">${fmtMoney(estEarnings(p))}</td></tr>`;
          })
          .join("")
      : `<tr><td colspan="6" class="muted" style="text-align:center;padding:20px">No game data available.</td></tr>`;
  }

  function exportReportsCsv() {
    const rows = [["Game", "Status", "Plays", "Likes", "Comments", "Est. Impressions", "Est. Revenue ($)"]];
    state.games.forEach((g) => {
      const p = g.plays || 0;
      rows.push([
        `"${String(g.title).replace(/"/g, '""')}"`,
        g.status || "Published",
        p,
        state.likes[g.id] || 0,
        state.comments[g.id]?.length || 0,
        Math.round(p * FILL_RATE),
        estEarnings(p).toFixed(2),
      ]);
    });
    const csv = rows.map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "zorqade-developer-report.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast("CSV report downloaded!", "success");
  }

  function renderBilling() {
    const totalPlays = state.games.reduce((s, g) => s + (g.plays || 0), 0);
    const bal = estEarnings(totalPlays);
    $("bill-balance").textContent = fmtMoney(bal);
    $("bill-progress").style.width = `${Math.min(100, (bal / 100) * 100)}%`;

    const saved = JSON.parse(localStorage.getItem("zq_billing_info") || "null");
    if (saved) {
      $("bill-method").value = saved.method || "PayPal";
      $("bill-account").value = saved.account || "";
    }
  }

  function renderProfile() {
    $("prof-name").value = state.profile?.studio_name || state.profile?.username || "";
    $("prof-email").value = state.profile?.email || "";
    $("prof-website").value = state.profile?.website || "";
    $("prof-bio").value = state.profile?.bio || "";
  }

  function downloadSvgTemplate(type) {
    const specs = {
      landscape: { w: 1280, h: 720, label: "16:9 Landscape Cover (1280x720)" },
      square: { w: 512, h: 512, label: "1:1 Square Icon (512x512)" },
      portrait: { w: 600, h: 900, label: "2:3 Portrait Cover (600x900)" },
    }[type];
    if (!specs) return;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${specs.w}" height="${specs.h}">
      <rect width="100%" height="100%" fill="#0d111e"/>
      <rect x="${Math.round(specs.w * 0.08)}" y="${Math.round(specs.h * 0.08)}" width="${Math.round(specs.w * 0.84)}" height="${Math.round(specs.h * 0.84)}" fill="none" stroke="#14d4c8" stroke-dasharray="10 8" stroke-width="4"/>
      <text x="50%" y="50%" fill="#f1f5ff" font-family="sans-serif" font-size="${Math.round(Math.min(specs.w, specs.h) * 0.06)}" text-anchor="middle" dominant-baseline="middle">${specs.label}</text>
      <text x="50%" y="58%" fill="#93a0be" font-family="sans-serif" font-size="${Math.round(Math.min(specs.w, specs.h) * 0.03)}" text-anchor="middle">Keep logo &amp; title inside safe area</text>
    </svg>`;
    const blob = new Blob([svg], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `zorqade-${type}-template.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast(`${specs.label} template downloaded!`, "success");
  }

  function bindEvents() {
    // Banner dismiss
    if (localStorage.getItem("zq_banner_dismissed") === "1") $("dp-banner").classList.add("hidden");
    $("dp-banner-close").addEventListener("click", () => {
      $("dp-banner").classList.add("hidden");
      localStorage.setItem("zq_banner_dismissed", "1");
    });

    // Sidebar collapse & mobile drawer
    $("dp-sidebar-toggle").addEventListener("click", () => {
      if (window.innerWidth <= 900) {
        const open = $("dp-shell").classList.toggle("mobile-open");
        $("dp-mobile-bg").classList.toggle("hidden", !open);
      } else {
        $("dp-shell").classList.toggle("collapsed");
      }
    });
    $("dp-mobile-bg").addEventListener("click", () => {
      $("dp-shell").classList.remove("mobile-open");
      $("dp-mobile-bg").classList.add("hidden");
    });

    // Nav items
    document.querySelectorAll("[data-dp-page]").forEach((btn) =>
      btn.addEventListener("click", () => navigate(btn.dataset.dpPage))
    );
    document.querySelectorAll("[data-dp-jump]").forEach((btn) =>
      btn.addEventListener("click", () => {
        $("dp-profile-popover").classList.add("hidden");
        navigate(btn.dataset.dpJump);
      })
    );

    // Popovers
    $("dp-notif-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      $("dp-profile-popover").classList.add("hidden");
      $("dp-notif-popover").classList.toggle("hidden");
      $("dp-notif-dot").classList.add("hidden");
    });
    $("dp-profile-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      $("dp-notif-popover").classList.add("hidden");
      $("dp-profile-popover").classList.toggle("hidden");
    });
    document.addEventListener("click", () => {
      $("dp-notif-popover").classList.add("hidden");
      $("dp-profile-popover").classList.add("hidden");
    });

    // Logout
    $("dp-logout-btn").addEventListener("click", async () => {
      if (USE_SB) await sb.auth.signOut();
      else {
        localStorage.removeItem("zq_session_v1");
        sessionStorage.removeItem("zq_session_v1");
      }
      window.location.href = "index.html";
    });

    // Chart range toggle
    $("dp-range-tabs").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-range]");
      if (!btn) return;
      document.querySelectorAll("#dp-range-tabs .dp-seg-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.chartRange = Number(btn.dataset.range);
      renderOverview();
    });

    // My Games filters & delegation
    $("mg-search").addEventListener("input", (e) => {
      state.mgSearch = e.target.value;
      renderMyGames();
    });
    $("mg-status-pills").addEventListener("click", (e) => {
      const p = e.target.closest("[data-st]");
      if (!p) return;
      document.querySelectorAll("#mg-status-pills .dp-pill").forEach((x) => x.classList.remove("active"));
      p.classList.add("active");
      state.mgStatus = p.dataset.st;
      renderMyGames();
    });
    $("mg-tbody").addEventListener("click", async (e) => {
      const copyBtn = e.target.closest("[data-copy-id]");
      if (copyBtn) {
        await navigator.clipboard.writeText(copyBtn.dataset.copyId).catch(() => {});
        toast("Game ID copied!", "success");
        return;
      }
      const delBtn = e.target.closest("[data-del-game]");
      if (delBtn) {
        state.pendingDeleteId = delBtn.dataset.delGame;
        const g = state.games.find((x) => x.id === state.pendingDeleteId);
        $("dp-confirm-title").textContent = "Delete Game?";
        $("dp-confirm-msg").textContent = `Are you sure you want to permanently delete "${g?.title || "this game"}"?`;
        $("dp-confirm-modal").classList.remove("hidden");
      }
    });

    // Delete confirm modal
    const closeConfirm = () => {
      state.pendingDeleteId = null;
      $("dp-confirm-modal").classList.add("hidden");
    };
    $("dp-confirm-cancel").addEventListener("click", closeConfirm);
    $("dp-confirm-bg").addEventListener("click", closeConfirm);
    $("dp-confirm-ok").addEventListener("click", async () => {
      const id = state.pendingDeleteId;
      closeConfirm();
      if (!id) return;
      if (USE_SB) {
        const { error } = await sb.from("games").delete().eq("id", id);
        if (error) return toast(error.message || "Could not delete game.", "error");
      } else {
        const all = JSON.parse(localStorage.getItem("zq_games_meta_v1") || "[]");
        localStorage.setItem("zq_games_meta_v1", JSON.stringify(all.filter((g) => g.id !== id)));
      }
      state.games = state.games.filter((g) => g.id !== id);
      renderMyGames();
      renderOverview();
      toast("Game deleted.", "success");
    });

    // Reports
    $("rep-game-filter").addEventListener("change", renderReports);
    $("rep-range-filter").addEventListener("change", renderReports);
    $("dp-export-csv-btn").addEventListener("click", exportReportsCsv);

    // Billing
    $("dp-billing-form").addEventListener("submit", (e) => {
      e.preventDefault();
      localStorage.setItem("zq_billing_info", JSON.stringify({
        method: $("bill-method").value,
        account: $("bill-account").value.trim(),
      }));
      toast("Payout details saved!", "success");
    });

    // SDK Checker
    $("dp-sdk-check-btn").addEventListener("click", async () => {
      try {
        const resp = await fetch("zorqade-sdk.js", { method: "HEAD" });
        if (resp.ok) {
          $("dp-sdk-badge").textContent = "Online";
          $("dp-sdk-badge").className = "dp-badge live";
          $("dp-sdk-status-text").textContent = "zorqade-sdk.js is live and ready to embed in your HTML5 games.";
          toast("SDK check passed!", "success");
        } else throw new Error("Not found");
      } catch {
        $("dp-sdk-badge").textContent = "Check Failed";
        $("dp-sdk-badge").className = "dp-badge fix";
        $("dp-sdk-status-text").textContent = "Could not verify zorqade-sdk.js right now.";
      }
    });

    // Spec templates
    document.querySelectorAll("[data-dl-spec]").forEach((btn) =>
      btn.addEventListener("click", () => downloadSvgTemplate(btn.dataset.dlSpec))
    );

    // Profile save
    $("dp-profile-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = $("prof-name").value.trim();
      const website = $("prof-website").value.trim();
      const bio = $("prof-bio").value.trim();
      if (USE_SB) {
        const { error } = await sb
          .from("profiles")
          .update({ studio_name: name, website, bio })
          .eq("id", state.profile.id);
        if (error) return toast(error.message || "Could not update profile.", "error");
      }
      state.profile.studio_name = name;
      state.profile.website = website;
      state.profile.bio = bio;
      $("dp-profile-name").textContent = name || state.profile.username;
      $("dp-pop-name").textContent = name || state.profile.username;
      $("ov-greeting").textContent = name || state.profile.username;
      toast("Profile updated!", "success");
    });

    // Settings prefs
    $("dp-save-prefs-btn").addEventListener("click", () => {
      localStorage.setItem("zq_dev_prefs", JSON.stringify({
        review: $("set-notif-review").checked,
        comments: $("set-notif-comments").checked,
        sdk: $("set-notif-sdk").checked,
      }));
      toast("Notification preferences saved!", "success");
    });
  }

  async function init() {
    bindEvents();
    const ok = await loadData();
    if (ok) navigate("overview");
  }

  init();
})();
