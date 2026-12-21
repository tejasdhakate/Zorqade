/* Zorqade — Self-hosted Game Upload & Play Portal
 * Dual-mode backend:
 *  - Local Mode (default): localStorage + IndexedDB (zero setup)
 *  - Live Free Cloud Mode: Supabase (when config.js has SUPABASE_URL + SUPABASE_ANON_KEY)
 */

const SUPABASE_CFG = window.ZORQADE_CONFIG || {};
const USE_SUPABASE = Boolean(
  SUPABASE_CFG.SUPABASE_URL &&
  SUPABASE_CFG.SUPABASE_ANON_KEY &&
  window.supabase &&
  typeof window.supabase.createClient === "function"
);
const sb = USE_SUPABASE
  ? window.supabase.createClient(SUPABASE_CFG.SUPABASE_URL, SUPABASE_CFG.SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
const SB_BUCKET = "zorqade-games";

const KEYS = {
  USERS: "zq_users_v1",
  SESSION: "zq_session_v1",
  GAMES_META: "zq_games_meta_v1",
  LIKES: "zq_likes_v1",
  COMMENTS: "zq_comments_v1",
  PLAYS: "zq_plays_v1",
};

const DB_NAME = "zorqade_files_db";
const DB_STORE = "games_files";

const CATEGORY_GRADIENTS = {
  Arcade: "linear-gradient(135deg, #2e1d6b 0%, #0d7490 100%)",
  Action: "linear-gradient(135deg, #6e1435 0%, #b45309 100%)",
  Puzzle: "linear-gradient(135deg, #065f46 0%, #1d4ed8 100%)",
  Racing: "linear-gradient(135deg, #7c2d12 0%, #991b1b 100%)",
  Strategy: "linear-gradient(135deg, #312e81 0%, #0f766e 100%)",
  Sports: "linear-gradient(135deg, #166534 0%, #0369a1 100%)",
  Other: "linear-gradient(135deg, #3730a3 0%, #6d28d9 100%)",
};

const CATEGORY_EMOJIS = {
  Arcade: "🕹️",
  Action: "⚔️",
  Puzzle: "🧩",
  Racing: "🏎️",
  Strategy: "♟️",
  Sports: "⚽",
  Other: "🎮",
};

// ==================== STATE ====================
let state = {
  user: null,
  users: [],
  customGames: [],
  likes: {},     // { [gameId]: [userId, ...] }
  comments: {},  // { [gameId]: [{ id, userId, username, text, createdAt }] }
  plays: {},     // { [gameId]: number }
  activeView: "discover", // discover | favorites | developers
  activeCategory: "All",
  searchQuery: "",
  sortBy: "popular",
  activeGameId: null,
  uploadSource: "file",
  selectedHtmlContent: null,
  selectedFileName: "",
  selectedThumbDataUrl: null,
  selectedThumbFile: null,
  selectedScreenshots: ["", "", ""],       // dataURLs or existing URLs
  selectedScreenshotFiles: [null, null, null], // File objects for Supabase upload
};

const SS_LABELS = ["16:9", "1:1", "9:16"];
const SS_NAMES = ["Landscape (16:9)", "Square (1:1)", "Portrait (9:16)"];
const MAX_DESC_WORDS = 1000;

function countWords(str = "") {
  const trimmed = String(str).trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

function updateWordCounter() {
  const el = $("desc-word-counter");
  const input = $("game-desc-input");
  if (!el || !input) return;
  const words = countWords(input.value);
  el.textContent = `${words} / ${MAX_DESC_WORDS} words`;
  el.classList.toggle("limit", words > MAX_DESC_WORDS);
}

// ==================== HELPERS ====================
function $(id) {
  return document.getElementById(id);
}

function escapeHtml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function uid(prefix = "id") {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

async function hashPassword(pw) {
  if (window.crypto && window.crypto.subtle) {
    const enc = new TextEncoder().encode("zorqade_salt_" + pw);
    const buf = await window.crypto.subtle.digest("SHA-256", enc);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Fallback for insecure contexts
  let h = 0;
  for (let i = 0; i < pw.length; i++) {
    h = (h << 5) - h + pw.charCodeAt(i);
    h |= 0;
  }
  return "fb_" + Math.abs(h).toString(16);
}

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    showToast("Storage limit reached. Try removing large images or games.", "error");
  }
}

function formatDate(ts) {
  if (!ts) return "Recently";
  const d = new Date(ts);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function showToast(message, type = "info") {
  const container = $("toast-container");
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateY(8px)";
    el.style.transition = "all 0.2s ease";
    setTimeout(() => el.remove(), 220);
  }, 3200);
}

// ==================== INDEXED DB (for uploaded game files) ====================
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DB_STORE)) {
        db.createObjectStore(DB_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveGameFile(id, htmlContent) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, "readwrite");
    tx.objectStore(DB_STORE).put({ id, htmlContent });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getGameFile(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, "readonly");
    const req = tx.objectStore(DB_STORE).get(id);
    req.onsuccess = () => resolve(req.result ? req.result.htmlContent : null);
    req.onerror = () => reject(req.error);
  });
}

async function deleteGameFile(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, "readwrite");
    tx.objectStore(DB_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ==================== DATA ACCESS ====================
function getAllGames() {
  const builtins = (window.ZORQADE_BUILTIN_GAMES || []).map((g) => ({ ...g, isBuiltin: true }));
  const customs = state.customGames.map((g) => ({ ...g, isBuiltin: false }));
  return [...customs, ...builtins];
}

function getGameById(id) {
  return getAllGames().find((g) => g.id === id) || null;
}

function getPlayCount(game) {
  return state.plays[game.id] != null ? state.plays[game.id] : game.plays || 0;
}

function getLikesArray(gameId) {
  return Array.isArray(state.likes[gameId]) ? state.likes[gameId] : [];
}

function isLikedByMe(gameId) {
  if (!state.user) return false;
  return getLikesArray(gameId).includes(state.user.id);
}

// ==================== SUPABASE DATA SYNC ====================
function mapSupabaseProfile(row) {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    isDeveloper: Boolean(row.is_developer),
    studioName: row.studio_name || "",
    website: row.website || "",
    bio: row.bio || "",
    developerSince: row.developer_since ? new Date(row.developer_since).getTime() : null,
  };
}

function mapSupabaseGame(row) {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    description: row.description,
    controls: row.controls || "Use keyboard or mouse inside the game window.",
    tags: Array.isArray(row.tags) ? row.tags : [],
    sourceType: row.source_type,
    gameUrl: row.game_url || "",
    gameStoragePath: row.game_storage_path || "",
    thumbnailDataUrl: row.thumbnail_url || "",
    screenshots: Array.isArray(row.screenshots) ? row.screenshots : ["", "", ""],
    gradient: CATEGORY_GRADIENTS[row.category] || CATEGORY_GRADIENTS.Other,
    emoji: CATEGORY_EMOJIS[row.category] || "🎮",
    uploaderId: row.uploader_id,
    uploaderName: row.uploader_name || "Creator",
    plays: row.plays || 0,
    createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
  };
}

async function syncFromSupabase() {
  if (!USE_SUPABASE) return;
  const [gamesRes, likesRes, commentsRes] = await Promise.all([
    sb.from("games").select("*").order("created_at", { ascending: false }),
    sb.from("game_likes").select("game_id, user_id"),
    sb.from("game_comments").select("*").order("created_at", { ascending: false }),
  ]);

  if (!gamesRes.error && Array.isArray(gamesRes.data)) {
    state.customGames = gamesRes.data.map(mapSupabaseGame);
    state.customGames.forEach((g) => {
      state.plays[g.id] = g.plays || 0;
    });
  }
  if (!likesRes.error && Array.isArray(likesRes.data)) {
    const likesMap = {};
    for (const row of likesRes.data) {
      if (!likesMap[row.game_id]) likesMap[row.game_id] = [];
      likesMap[row.game_id].push(row.user_id);
    }
    // Keep built-in local likes too
    for (const [k, v] of Object.entries(state.likes)) {
      if (k.startsWith("builtin-")) likesMap[k] = v;
    }
    state.likes = likesMap;
  }
  if (!commentsRes.error && Array.isArray(commentsRes.data)) {
    const cmtMap = {};
    for (const row of commentsRes.data) {
      if (!cmtMap[row.game_id]) cmtMap[row.game_id] = [];
      cmtMap[row.game_id].push({
        id: row.id,
        userId: row.user_id,
        username: row.username,
        text: row.text,
        createdAt: new Date(row.created_at).getTime(),
      });
    }
    for (const [k, v] of Object.entries(state.comments)) {
      if (k.startsWith("builtin-")) cmtMap[k] = v;
    }
    state.comments = cmtMap;
  }
}

async function fetchOrCreateSupabaseProfile(authUser, fallbackUsername = "") {
  const fallbackName =
    fallbackUsername ||
    authUser.user_metadata?.username ||
    authUser.user_metadata?.full_name ||
    authUser.user_metadata?.name ||
    (authUser.email || "player").split("@")[0];

  try {
    const { data: existing, error: selErr } = await sb
      .from("profiles")
      .select("*")
      .eq("id", authUser.id)
      .maybeSingle();

    if (!selErr && existing) return mapSupabaseProfile(existing);

    const { data: created, error: insErr } = await sb
      .from("profiles")
      .insert({ id: authUser.id, username: fallbackName, email: authUser.email || "" })
      .select("*")
      .single();

    if (!insErr && created) return mapSupabaseProfile(created);

    // Retry with unique suffix if username conflicted
    if (insErr && insErr.code === "23505") {
      const uniqueName = `${fallbackName}_${authUser.id.slice(0, 5)}`;
      const { data: retryData } = await sb
        .from("profiles")
        .upsert({ id: authUser.id, username: uniqueName, email: authUser.email || "" })
        .select("*")
        .single();
      if (retryData) return mapSupabaseProfile(retryData);
    }

    if (selErr) console.warn("Profile select error:", selErr.message);
    if (insErr) console.warn("Profile insert error:", insErr.message);
  } catch (err) {
    console.warn("Profile sync failed, using auth user fallback:", err);
  }

  // Fallback so a valid signed-in Google user is never stuck on the login page
  return {
    id: authUser.id,
    username: fallbackName,
    email: authUser.email || "",
    isDeveloper: false,
    studioName: "",
    website: "",
    bio: "",
    developerSince: null,
  };
}

function subscribeRealtimeStats() {
  if (!USE_SUPABASE || !sb || typeof sb.channel !== "function") return;

  const updateCountsInPlace = () => {
    // Update game cards
    document.querySelectorAll(".game-card[data-id]").forEach((card) => {
      const id = card.dataset.id;
      const g = getGameById(id);
      if (!g) return;
      const plays = getPlayCount(g);
      const likes = getLikesArray(id).length;
      const liked = isLikedByMe(id);
      const likeBtn = card.querySelector("[data-like]");
      if (likeBtn) {
        likeBtn.classList.toggle("liked", liked);
        const spans = likeBtn.querySelectorAll("span");
        if (spans[0]) spans[0].textContent = liked ? "♥" : "♡";
        if (spans[1]) spans[1].textContent = likes;
      }
      const metaSpan = card.querySelector(".card-footer > span");
      if (metaSpan) {
        metaSpan.textContent = `${plays} plays • by ${g.uploaderName || "Creator"}`;
      }
    });

    // Update hero slides without resetting scroll position
    document.querySelectorAll(".hero-slide [data-hero-play]").forEach((btn) => {
      const id = btn.dataset.heroPlay;
      const g = getGameById(id);
      if (!g) return;
      const slide = btn.closest(".hero-slide");
      const metaSpans = slide ? slide.querySelectorAll(".hero-meta span") : [];
      if (metaSpans[0]) metaSpans[0].textContent = `${getPlayCount(g)} plays`;
      if (metaSpans[2]) metaSpans[2].textContent = `${getLikesArray(id).length} likes`;
    });

    // Update active player modal if open
    if (state.activeGameId) {
      const activeGame = getGameById(state.activeGameId);
      if (activeGame) {
        $("player-plays-chip").textContent = `${getPlayCount(activeGame)} plays`;
        updatePlayerLikeUI(state.activeGameId);
      }
    }

    // Update nav counts & developer dashboard if active
    updateCounts();
    if (state.activeView === "developers" && isDeveloper()) {
      renderDeveloperPortal();
    }
  };

  try {
    sb.channel("zorqade-live-stats")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "games" }, (payload) => {
        const row = payload.new;
        if (!row) return;
        state.plays[row.id] = row.plays || 0;
        const g = state.customGames.find((x) => x.id === row.id);
        if (g) g.plays = row.plays || 0;
        updateCountsInPlace();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "game_likes" }, async () => {
        const { data } = await sb.from("game_likes").select("game_id, user_id");
        if (Array.isArray(data)) {
          const likesMap = {};
          for (const row of data) {
            if (!likesMap[row.game_id]) likesMap[row.game_id] = [];
            likesMap[row.game_id].push(row.user_id);
          }
          for (const [k, v] of Object.entries(state.likes)) {
            if (k.startsWith("builtin-")) likesMap[k] = v;
          }
          state.likes = likesMap;
          updateCountsInPlace();
        }
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "game_comments" }, (payload) => {
        const row = payload.new;
        if (!row) return;
        if (!state.comments[row.game_id]) state.comments[row.game_id] = [];
        if (!state.comments[row.game_id].some((c) => c.id === row.id)) {
          state.comments[row.game_id].push({
            id: row.id,
            userId: row.user_id,
            username: row.username,
            text: row.text,
            createdAt: new Date(row.created_at).getTime(),
          });
          if (state.activeGameId === row.game_id) renderComments(row.game_id);
          if (state.activeView === "developers" && isDeveloper()) renderDeveloperPortal();
        }
      })
      .subscribe();
  } catch (err) {
    console.warn("Realtime subscription unavailable:", err);
  }

  // Lightweight polling fallback every 15s when tab is visible
  setInterval(async () => {
    if (document.hidden || !state.user) return;
    await syncFromSupabase();
    updateCountsInPlace();
  }, 15000);
}

// ==================== AUTH ====================
async function ensureDemoUser() {
  state.users = readJson(KEYS.USERS, []);
  const exists = state.users.some((u) => u.email === "demo@zorqade.gg");
  if (!exists) {
    const passwordHash = await hashPassword("demo1234");
    state.users.push({
      id: "user_demo",
      username: "DemoPlayer",
      email: "demo@zorqade.gg",
      passwordHash,
      createdAt: Date.now(),
    });
    writeJson(KEYS.USERS, state.users);
  }
}

function getSavedSessionUser() {
  const sess = readJson(KEYS.SESSION, null) || JSON.parse(sessionStorage.getItem(KEYS.SESSION) || "null");
  if (!sess || !sess.userId) return null;
  return state.users.find((u) => u.id === sess.userId) || null;
}

function saveSession(user, remember) {
  const payload = JSON.stringify({ userId: user.id, loggedInAt: Date.now() });
  if (remember) {
    localStorage.setItem(KEYS.SESSION, payload);
    sessionStorage.removeItem(KEYS.SESSION);
  } else {
    sessionStorage.setItem(KEYS.SESSION, payload);
    localStorage.removeItem(KEYS.SESSION);
  }
}

function clearSession() {
  localStorage.removeItem(KEYS.SESSION);
  sessionStorage.removeItem(KEYS.SESSION);
}

function switchAuthTab(tab) {
  document.querySelectorAll(".auth-tab").forEach((btn) => {
    const active = btn.dataset.authTab === tab;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  $("login-form").classList.toggle("hidden", tab !== "login");
  $("register-form").classList.toggle("hidden", tab !== "register");
  $("login-error").classList.add("hidden");
  $("register-error").classList.add("hidden");
}

function showAuthError(elId, msg) {
  const el = $(elId);
  el.textContent = msg;
  el.classList.remove("hidden");
}

async function handleLogin(e) {
  e.preventDefault();
  const ident = $("login-email").value.trim().toLowerCase();
  const pw = $("login-password").value;
  const remember = $("login-remember").checked;

  if (!ident || !pw) {
    showAuthError("login-error", "Please enter your email/username and password.");
    return;
  }

  if (USE_SUPABASE) {
    const { data, error } = await sb.auth.signInWithPassword({ email: ident, password: pw });
    if (error) {
      showAuthError("login-error", error.message || "Unable to sign in. Please check your email and password.");
      return;
    }
    try {
      state.user = await fetchOrCreateSupabaseProfile(data.user);
      await syncFromSupabase();
      enterApp();
      showToast(`Welcome back, ${state.user.username}!`, "success");
    } catch (err) {
      showAuthError("login-error", err.message || "Could not load your profile.");
    }
    return;
  }

  const user = state.users.find(
    (u) => u.email.toLowerCase() === ident || u.username.toLowerCase() === ident
  );
  if (!user) {
    showAuthError("login-error", "No account found with that email or username.");
    return;
  }

  const hash = await hashPassword(pw);
  if (hash !== user.passwordHash) {
    showAuthError("login-error", "Incorrect password. Please try again.");
    return;
  }

  state.user = user;
  saveSession(user, remember);
  enterApp();
  showToast(`Welcome back, ${user.username}!`, "success");
}

async function handleRegister(e) {
  e.preventDefault();
  const username = $("reg-username").value.trim();
  const email = $("reg-email").value.trim().toLowerCase();
  const pw = $("reg-password").value;
  const confirm = $("reg-confirm").value;

  if (username.length < 3) {
    showAuthError("register-error", "Username must be at least 3 characters.");
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showAuthError("register-error", "Please enter a valid email address.");
    return;
  }
  if (pw.length < 6) {
    showAuthError("register-error", "Password must be at least 6 characters.");
    return;
  }
  if (pw !== confirm) {
    showAuthError("register-error", "Passwords do not match.");
    return;
  }

  if (USE_SUPABASE) {
    const { data, error } = await sb.auth.signUp({
      email,
      password: pw,
      options: { data: { username } },
    });
    if (error) {
      showAuthError("register-error", error.message || "Could not create account.");
      return;
    }
    if (!data.session) {
      showToast("Account created! Please check your email to confirm, then sign in.", "success");
      switchAuthTab("login");
      return;
    }
    try {
      state.user = await fetchOrCreateSupabaseProfile(data.user, username);
      await syncFromSupabase();
      enterApp();
      showToast(`Account created! Welcome to Zorqade, ${state.user.username}.`, "success");
    } catch (err) {
      showAuthError("register-error", err.message || "Profile setup failed.");
    }
    return;
  }

  if (state.users.some((u) => u.email.toLowerCase() === email)) {
    showAuthError("register-error", "An account with this email already exists.");
    return;
  }
  if (state.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
    showAuthError("register-error", "That username is already taken.");
    return;
  }

  const passwordHash = await hashPassword(pw);
  const newUser = {
    id: uid("user"),
    username,
    email,
    passwordHash,
    createdAt: Date.now(),
  };
  state.users.push(newUser);
  writeJson(KEYS.USERS, state.users);

  state.user = newUser;
  saveSession(newUser, true);
  enterApp();
  showToast(`Account created! Welcome to Zorqade, ${username}.`, "success");
}

async function handleGoogleLogin() {
  if (!USE_SUPABASE) {
    showToast("Google sign-in works in live cloud mode once the site is deployed.", "info");
    return;
  }
  if (window.location.protocol === "file:") {
    showToast("Google sign-in does not work on file:// — please open your live Vercel URL.", "error");
    return;
  }
  const redirectTo = window.location.origin + window.location.pathname;
  const { error } = await sb.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo },
  });
  if (error) {
    showToast(error.message || "Google sign-in could not start. Check Google provider settings.", "error");
  }
}

function handleDemoLogin() {
  if (USE_SUPABASE) {
    showToast("Live cloud mode is active — please sign in or create a free account!", "info");
    switchAuthTab("register");
    return;
  }
  const demo = state.users.find((u) => u.email === "demo@zorqade.gg");
  if (!demo) return;
  state.user = demo;
  saveSession(demo, true);
  enterApp();
  showToast("Signed in with Demo Account.", "success");
}

async function handleLogout() {
  closePlayer();
  closeUploadModal();
  if (USE_SUPABASE) {
    await sb.auth.signOut();
  } else {
    clearSession();
  }
  state.user = null;
  $("user-dropdown").classList.add("hidden");
  $("app-view").classList.add("hidden");
  $("auth-view").classList.remove("hidden");
  $("login-form").reset();
  showToast("You have been signed out.");
}

// ==================== APP RENDERING ====================
function isDeveloper() {
  return Boolean(state.user && state.user.isDeveloper);
}

function syncRoleUI() {
  const dev = isDeveloper();
  $("open-upload-btn").classList.toggle("hidden", !dev);
  $("nav-become-dev-btn").classList.toggle("hidden", dev);
  $("dropdown-upload-btn").classList.toggle("hidden", !dev);
  const heroUploadBtn = $("hero-upload-btn");
  if (heroUploadBtn) heroUploadBtn.textContent = dev ? "Publish a Game" : "Become a Developer";

  const roleEl = $("dropdown-role");
  roleEl.textContent = dev ? "Developer" : "Player";
  roleEl.classList.toggle("is-dev", dev);
}

function enterApp() {
  $("auth-view").classList.add("hidden");
  $("app-view").classList.remove("hidden");

  const initial = (state.user.username || "P").charAt(0).toUpperCase();
  $("user-avatar").textContent = initial;
  $("user-name").textContent = state.user.username;
  $("dropdown-username").textContent = state.user.username;
  $("dropdown-email").textContent = state.user.email;

  syncRoleUI();
  state.activeView = "discover";
  render();
}

function setActiveView(view) {
  state.activeView = view;
  document.querySelectorAll(".nav-link[data-view]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === view);
  });
  $("user-dropdown").classList.add("hidden");
  render();
}

function updateCounts() {
  const all = getAllGames();
  const favCount = all.filter((g) => isLikedByMe(g.id)).length;
  const myUploadsCount = state.customGames.filter((g) => g.uploaderId === state.user?.id).length;
  $("nav-fav-count").textContent = favCount;
  $("nav-upload-count").textContent = myUploadsCount;
  $("auth-stat-games").textContent = all.length;
}

let heroAutoTimer = null;
let heroSlideIndex = 0;

function stopHeroAutoScroll() {
  if (heroAutoTimer) {
    clearInterval(heroAutoTimer);
    heroAutoTimer = null;
  }
}

function renderHero() {
  const hero = $("hero-banner");
  const slider = $("hero-slider");
  const dotsWrap = $("hero-dots");
  if (!hero || !slider || !dotsWrap) return;

  if (state.activeView !== "discover" || state.searchQuery.trim() !== "") {
    hero.classList.add("hidden");
    stopHeroAutoScroll();
    return;
  }

  const all = getAllGames();
  if (!all.length) {
    hero.classList.add("hidden");
    stopHeroAutoScroll();
    return;
  }

  hero.classList.remove("hidden");

  slider.innerHTML = all
    .map((game) => {
      const bgStyle = game.thumbnailDataUrl
        ? `background-image:url('${escapeHtml(game.thumbnailDataUrl)}')`
        : `background-image:${escapeHtml(game.gradient || CATEGORY_GRADIENTS[game.category] || CATEGORY_GRADIENTS.Other)}`;
      return `
        <div class="hero-slide">
          <div class="hero-bg" style="${bgStyle}"></div>
          <div class="hero-content">
            <span class="hero-badge">${escapeHtml(game.category)}</span>
            <h1>${escapeHtml(game.title)}</h1>
            <div class="hero-meta">
              <span>${getPlayCount(game)} plays</span>
              <span>•</span>
              <span>${getLikesArray(game.id).length} likes</span>
            </div>
            <div class="hero-actions">
              <button type="button" class="btn btn-primary btn-lg" data-hero-play="${escapeHtml(game.id)}">
                <svg viewBox="0 0 24 24" fill="currentColor" width="18" height="18"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg>
                Play Now
              </button>
            </div>
          </div>
        </div>
      `;
    })
    .join("");

  dotsWrap.innerHTML = all
    .map(
      (game, i) =>
        `<button type="button" class="hero-dot ${i === 0 ? "active" : ""}" data-hero-dot="${i}" aria-label="Show ${escapeHtml(game.title)}"></button>`
    )
    .join("");

  const setActiveDot = (idx) => {
    dotsWrap.querySelectorAll(".hero-dot").forEach((d, i) => d.classList.toggle("active", i === idx));
  };

  const goToSlide = (idx) => {
    heroSlideIndex = idx;
    slider.scrollTo({ top: idx * slider.clientHeight, behavior: "smooth" });
    setActiveDot(idx);
  };

  slider.scrollTop = 0;
  heroSlideIndex = 0;

  slider.onclick = (e) => {
    const playBtn = e.target.closest("[data-hero-play]");
    if (playBtn) openPlayer(playBtn.dataset.heroPlay);
  };

  slider.onscroll = () => {
    const h = slider.clientHeight || 1;
    const idx = Math.round(slider.scrollTop / h);
    if (idx !== heroSlideIndex) {
      heroSlideIndex = idx;
      setActiveDot(idx);
    }
  };

  dotsWrap.onclick = (e) => {
    const dot = e.target.closest("[data-hero-dot]");
    if (dot) goToSlide(Number(dot.dataset.heroDot));
  };

  stopHeroAutoScroll();
  if (all.length > 1) {
    heroAutoTimer = setInterval(() => {
      if (hero.matches(":hover")) return;
      goToSlide((heroSlideIndex + 1) % all.length);
    }, 4000);
  }
}

function renderDeveloperPortal() {
  const portal = $("developer-portal");
  if (!portal) return;
  const show = state.activeView === "developers";
  portal.classList.toggle("hidden", !show);
  if (!show) return;

  const dev = isDeveloper();
  $("dev-onboarding").classList.toggle("hidden", dev);
  $("dev-dashboard").classList.toggle("hidden", !dev);

  if (!dev) {
    $("dev-reg-email").textContent = state.user?.email || "";
    return;
  }

  $("dev-studio-badge").textContent = `${state.user.studioName || state.user.username} • Developer`;
  $("dev-dashboard-title").textContent = `${state.user.studioName || state.user.username} Studio`;
  $("dev-dashboard-bio").textContent =
    state.user.bio ||
    "Publish HTML5 browser games instantly. Upload a single .html game file or paste an embed URL, add a cover image, and share it in the arcade.";

  const myGames = state.customGames.filter((g) => g.uploaderId === state.user?.id);
  const myPlays = myGames.reduce((sum, g) => sum + getPlayCount(g), 0);
  const myLikes = myGames.reduce((sum, g) => sum + getLikesArray(g.id).length, 0);
  const myComments = myGames.reduce((sum, g) => sum + (state.comments[g.id]?.length || 0), 0);
  const engagement = myPlays > 0 ? Math.round(((myLikes + myComments) / myPlays) * 100) : 0;

  $("dev-stat-published").textContent = myGames.length;
  $("dev-stat-plays").textContent = myPlays;
  $("dev-stat-likes").textContent = myLikes;
  $("dev-stat-comments").textContent = myComments;
  $("dev-stat-engagement").textContent = `${engagement}%`;
  $("dev-stat-total").textContent = getAllGames().length;

  renderDeveloperAnalytics(myGames);
}

function renderDeveloperAnalytics(myGames) {
  const chart = $("dev-reach-chart");
  const tbody = $("dev-analytics-tbody");
  const topHint = $("dev-top-game-hint");
  if (!chart || !tbody) return;

  if (!myGames.length) {
    topHint.textContent = "Publish a game to track reach";
    chart.innerHTML = `<p class="muted" style="font-size:0.85rem;margin:4px 0;">No data yet. Once players play your published games, their reach chart will appear here.</p>`;
    tbody.innerHTML = `<tr><td colspan="6" class="muted" style="text-align:center;padding:18px 10px;">No published games yet.</td></tr>`;
    return;
  }

  const sorted = [...myGames].sort((a, b) => getPlayCount(b) - getPlayCount(a));
  const maxPlays = Math.max(1, getPlayCount(sorted[0]));
  topHint.textContent = `Top: ${sorted[0].title} (${getPlayCount(sorted[0])} plays)`;

  chart.innerHTML = sorted
    .slice(0, 6)
    .map((g) => {
      const plays = getPlayCount(g);
      const pct = Math.max(plays > 0 ? 4 : 0, Math.round((plays / maxPlays) * 100));
      return `
        <div class="reach-bar-row">
          <div class="reach-bar-meta">
            <strong>${escapeHtml(g.title)}</strong>
            <span class="muted">${plays} plays</span>
          </div>
          <div class="reach-bar-track">
            <div class="reach-bar-fill" style="width:${pct}%"></div>
          </div>
        </div>
      `;
    })
    .join("");

  tbody.innerHTML = sorted
    .map((g) => {
      const plays = getPlayCount(g);
      const likes = getLikesArray(g.id).length;
      const cmts = state.comments[g.id]?.length || 0;
      const eng = plays > 0 ? Math.round(((likes + cmts) / plays) * 100) : 0;
      return `
        <tr>
          <td>
            <div class="dev-table-game">
              <strong>${escapeHtml(g.title)}</strong>
              <small>${escapeHtml(g.category)} • ${formatDate(g.createdAt)}</small>
            </div>
          </td>
          <td>${plays}</td>
          <td>${likes}</td>
          <td>${cmts}</td>
          <td>${eng}%</td>
          <td>
            <div class="dev-table-actions">
              <button type="button" class="link-btn" data-play="${escapeHtml(g.id)}">Play</button>
              <button type="button" class="link-btn" data-edit="${escapeHtml(g.id)}">Edit</button>
              <button type="button" class="link-btn" style="color:#ff8ea1" data-delete="${escapeHtml(g.id)}">Delete</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join("");
}

async function handleDeveloperRegister(e) {
  e.preventDefault();
  if (!state.user) return;
  const studioName = $("dev-studio-input").value.trim();
  const website = $("dev-website-input").value.trim();
  const bio = $("dev-bio-input").value.trim();
  const agreed = $("dev-agree-check").checked;

  if (studioName.length < 3) {
    showAuthError("dev-register-error", "Studio / Developer name must be at least 3 characters.");
    return;
  }
  if (website && !/^https?:\/\/.+/i.test(website)) {
    showAuthError("dev-register-error", "Portfolio URL must start with http:// or https://");
    return;
  }
  if (!agreed) {
    showAuthError("dev-register-error", "Please agree to the Zorqade developer guidelines.");
    return;
  }

  const devSinceIso = new Date().toISOString();
  if (USE_SUPABASE) {
    const { error } = await sb
      .from("profiles")
      .update({
        is_developer: true,
        studio_name: studioName,
        website,
        bio,
        developer_since: devSinceIso,
      })
      .eq("id", state.user.id);

    if (error) {
      showAuthError("dev-register-error", error.message || "Could not activate developer account.");
      return;
    }
  }

  state.user.isDeveloper = true;
  state.user.studioName = studioName;
  state.user.website = website;
  state.user.bio = bio;
  state.user.developerSince = Date.now();

  if (!USE_SUPABASE) {
    const idx = state.users.findIndex((u) => u.id === state.user.id);
    if (idx >= 0) {
      state.users[idx] = { ...state.users[idx], ...state.user };
      writeJson(KEYS.USERS, state.users);
    }
  }

  $("dev-register-error").classList.add("hidden");
  $("dev-register-form").reset();
  syncRoleUI();
  render();
  showToast(`Developer account created! Welcome, ${studioName}.`, "success");
}

function downloadStarterTemplate() {
  const templateHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>My Zorqade Game</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: #0a0f1e;
      color: #f4f7ff;
      font-family: system-ui, sans-serif;
      height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 14px;
    }
    canvas {
      background: #111830;
      border: 2px solid #7c5cff;
      border-radius: 12px;
      cursor: crosshair;
    }
    button {
      background: #7c5cff;
      color: #fff;
      border: 0;
      border-radius: 8px;
      padding: 8px 18px;
      font-weight: 600;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <h2>Score: <span id="score">0</span></h2>
  <canvas id="game" width="560" height="320"></canvas>
  <button id="reset">Restart</button>
  <script>
    const canvas = document.getElementById("game");
    const ctx = canvas.getContext("2d");
    const scoreEl = document.getElementById("score");
    let score = 0;
    let target = { x: 280, y: 160, r: 22 };

    function moveTarget() {
      target.x = 36 + Math.random() * (canvas.width - 72);
      target.y = 36 + Math.random() * (canvas.height - 72);
    }

    function draw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#00d4ff";
      ctx.beginPath();
      ctx.arc(target.x, target.y, target.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#98a2bd";
      ctx.font = "14px system-ui";
      ctx.fillText("Click the glowing circle! Edit this file to build your game.", 12, 24);
    }

    canvas.addEventListener("click", (e) => {
      const rect = canvas.getBoundingClientRect();
      const x = (e.clientX - rect.left) * (canvas.width / rect.width);
      const y = (e.clientY - rect.top) * (canvas.height / rect.height);
      if (Math.hypot(x - target.x, y - target.y) <= target.r + 4) {
        score++;
        scoreEl.textContent = score;
        moveTarget();
        draw();
      }
    });

    document.getElementById("reset").addEventListener("click", () => {
      score = 0;
      scoreEl.textContent = 0;
      moveTarget();
      draw();
    });

    draw();
  <\/script>
</body>
</html>`;

  const blob = new Blob([templateHtml], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "zorqade-starter-game.html";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast("Starter template downloaded! Edit it and upload it back anytime.", "success");
}

function getFilteredGames() {
  let list = getAllGames();

  if (state.activeView === "favorites") {
    list = list.filter((g) => isLikedByMe(g.id));
  } else if (state.activeView === "developers") {
    list = list.filter((g) => !g.isBuiltin && g.uploaderId === state.user?.id);
  }

  if (state.activeCategory !== "All") {
    list = list.filter((g) => g.category === state.activeCategory);
  }

  const q = state.searchQuery.trim().toLowerCase();
  if (q) {
    list = list.filter((g) => {
      const hay = [g.title, g.description, g.category, g.uploaderName, ...(g.tags || [])]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }

  list.sort((a, b) => {
    if (state.sortBy === "popular") return getPlayCount(b) - getPlayCount(a);
    if (state.sortBy === "liked") return getLikesArray(b.id).length - getLikesArray(a.id).length;
    if (state.sortBy === "newest") return (b.createdAt || 0) - (a.createdAt || 0);
    if (state.sortBy === "title") return a.title.localeCompare(b.title);
    return 0;
  });

  return list;
}

function renderSectionHeader() {
  if (state.activeView === "discover") {
    $("section-title").textContent = state.activeCategory === "All" ? "All Games" : `${state.activeCategory} Games`;
    $("section-subtitle").textContent = "Browse playable HTML5 games and community uploads.";
  } else if (state.activeView === "favorites") {
    $("section-title").textContent = "Your Favorites";
    $("section-subtitle").textContent = "Games you have liked and saved for quick replay.";
  } else {
    $("section-title").textContent = "Your Published Games";
    $("section-subtitle").textContent = "Manage, edit, or delete games you published from the Developer Portal.";
  }
}

function render() {
  syncRoleUI();
  updateCounts();
  renderHero();
  renderAdSlots();
  renderDeveloperPortal();

  const toolbar = document.querySelector(".toolbar");
  const grid = $("games-grid");
  const empty = $("empty-state");

  // If user is on Developers view and hasn't registered as a developer yet,
  // focus exclusively on the Developer Account registration card.
  if (state.activeView === "developers" && !isDeveloper()) {
    toolbar.classList.add("hidden");
    grid.classList.add("hidden");
    empty.classList.add("hidden");
    return;
  }

  toolbar.classList.remove("hidden");
  grid.classList.remove("hidden");

  renderSectionHeader();

  const games = getFilteredGames();

  if (!games.length) {
    grid.innerHTML = "";
    empty.classList.remove("hidden");
    if (state.activeView === "favorites") {
      $("empty-title").textContent = "No favorite games yet";
      $("empty-desc").textContent = "Hit the heart icon on any game to save it here.";
      $("empty-action-btn").textContent = "Browse Games";
      $("empty-action-btn").onclick = () => setActiveView("discover");
    } else if (state.activeView === "developers") {
      $("empty-title").textContent = "No games published yet";
      $("empty-desc").textContent = "Click Publish New Game above or download our starter template to launch your first HTML5 game.";
      $("empty-action-btn").textContent = "Publish Your First Game";
      $("empty-action-btn").onclick = () => openUploadModal();
    } else {
      $("empty-title").textContent = "No matching games found";
      $("empty-desc").textContent = isDeveloper()
        ? "Try a different search term or category, or publish your own game."
        : "Try a different search term or category, or register as a developer to publish games.";
      $("empty-action-btn").textContent = isDeveloper() ? "Publish a Game" : "Become a Developer";
      $("empty-action-btn").onclick = () => (isDeveloper() ? openUploadModal() : setActiveView("developers"));
    }
    return;
  }

  empty.classList.add("hidden");
  grid.innerHTML = games
    .map((game) => {
      const liked = isLikedByMe(game.id);
      const likesCount = getLikesArray(game.id).length;
      const playsCount = getPlayCount(game);
      const isOwner = !game.isBuiltin && game.uploaderId === state.user?.id;
      const gradient = game.gradient || CATEGORY_GRADIENTS[game.category] || CATEGORY_GRADIENTS.Other;
      const emoji = game.emoji || CATEGORY_EMOJIS[game.category] || "🎮";

      const thumbHtml = game.thumbnailDataUrl
        ? `<img src="${escapeHtml(game.thumbnailDataUrl)}" alt="${escapeHtml(game.title)}" loading="lazy" />`
        : `<div class="thumb-generated" style="background:${escapeHtml(gradient)}">
             <span class="thumb-emoji">${emoji}</span>
             <span class="thumb-title-hint">${escapeHtml(game.title)}</span>
           </div>`;

      return `
        <article class="game-card" data-id="${escapeHtml(game.id)}">
          <div class="card-thumb" data-play="${escapeHtml(game.id)}">
            ${thumbHtml}
            <span class="card-cat">${escapeHtml(game.category)}</span>
            ${isOwner ? `<span class="card-badge-own">Uploaded</span>` : ""}
            <div class="card-play-overlay"><span class="play-circle">▶</span></div>
          </div>
          <div class="card-body">
            <div class="card-title-row">
              <h3 class="card-title" data-play="${escapeHtml(game.id)}">${escapeHtml(game.title)}</h3>
              <button type="button" class="card-like-btn ${liked ? "liked" : ""}" data-like="${escapeHtml(game.id)}" aria-label="Like ${escapeHtml(game.title)}">
                <span>${liked ? "♥" : "♡"}</span>
                <span>${likesCount}</span>
              </button>
            </div>
            <p class="card-desc">${escapeHtml(game.description)}</p>
            <div class="card-footer">
              <span>${playsCount} plays • by ${escapeHtml(game.uploaderName || "Creator")}</span>
              ${
                isOwner
                  ? `<div class="card-actions-inline">
                       <button type="button" class="link-btn" data-edit="${escapeHtml(game.id)}">Edit</button>
                       <button type="button" class="link-btn" style="color:#ff8ea1" data-delete="${escapeHtml(game.id)}">Delete</button>
                     </div>`
                  : `<button type="button" class="link-btn" data-play="${escapeHtml(game.id)}">Play →</button>`
              }
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

// ==================== LIKES & COMMENTS ====================
async function toggleLike(gameId) {
  if (!state.user) return;
  const game = getGameById(gameId);
  const list = getLikesArray(gameId);
  const idx = list.indexOf(state.user.id);
  const adding = idx < 0;

  if (USE_SUPABASE && game && !game.isBuiltin) {
    if (adding) {
      const { error } = await sb.from("game_likes").insert({ game_id: gameId, user_id: state.user.id });
      if (error && error.code !== "23505") {
        showToast("Could not save like. Please try again.", "error");
        return;
      }
    } else {
      const { error } = await sb.from("game_likes").delete().eq("game_id", gameId).eq("user_id", state.user.id);
      if (error) {
        showToast("Could not remove like. Please try again.", "error");
        return;
      }
    }
  }

  if (adding) list.push(state.user.id);
  else list.splice(idx, 1);
  state.likes[gameId] = list;
  if (!USE_SUPABASE || (game && game.isBuiltin)) writeJson(KEYS.LIKES, state.likes);
  render();
  if (state.activeGameId === gameId) updatePlayerLikeUI(gameId);
}

function updatePlayerLikeUI(gameId) {
  const liked = isLikedByMe(gameId);
  $("player-like-icon").textContent = liked ? "♥" : "♡";
  $("player-like-label").textContent = liked ? "Liked" : "Like";
  $("player-like-count").textContent = getLikesArray(gameId).length;
  $("player-like-btn").classList.toggle("liked", liked);
}

function renderComments(gameId) {
  const list = state.comments[gameId] || [];
  $("comments-count").textContent = list.length;
  const container = $("comments-list");
  if (!list.length) {
    container.innerHTML = `<p class="muted" style="font-size:0.84rem;margin:4px 0">No comments yet. Be the first to share what you think!</p>`;
    return;
  }
  container.innerHTML = [...list]
    .sort((a, b) => b.createdAt - a.createdAt)
    .map(
      (c) => `
      <div class="comment-item">
        <div class="comment-head">
          <strong>${escapeHtml(c.username)}</strong>
          <span class="muted">${formatDate(c.createdAt)}</span>
        </div>
        <p>${escapeHtml(c.text)}</p>
      </div>`
    )
    .join("");
}

async function handleCommentSubmit(e) {
  e.preventDefault();
  if (!state.activeGameId || !state.user) return;
  const text = $("comment-input").value.trim();
  if (!text) return;
  const game = getGameById(state.activeGameId);

  let newComment = {
    id: uid("cmt"),
    userId: state.user.id,
    username: state.user.username,
    text,
    createdAt: Date.now(),
  };

  if (USE_SUPABASE && game && !game.isBuiltin) {
    const { data, error } = await sb
      .from("game_comments")
      .insert({
        game_id: state.activeGameId,
        user_id: state.user.id,
        username: state.user.username,
        text,
      })
      .select("*")
      .single();

    if (error) {
      showToast(error.message || "Could not post comment.", "error");
      return;
    }
    newComment = {
      id: data.id,
      userId: data.user_id,
      username: data.username,
      text: data.text,
      createdAt: new Date(data.created_at).getTime(),
    };
  }

  if (!state.comments[state.activeGameId]) state.comments[state.activeGameId] = [];
  state.comments[state.activeGameId].push(newComment);
  if (!USE_SUPABASE || (game && game.isBuiltin)) writeJson(KEYS.COMMENTS, state.comments);
  $("comment-input").value = "";
  renderComments(state.activeGameId);
  showToast("Comment posted!", "success");
}

// ==================== PLAYER MODAL ====================
async function loadGameIntoIframe(game) {
  const iframe = $("game-iframe");
  iframe.removeAttribute("src");
  iframe.removeAttribute("srcdoc");

  if (game.sourceType === "url" && game.gameUrl) {
    iframe.src = game.gameUrl;
    return;
  }

  let html = game.htmlContent || null;
  if (!html && !game.isBuiltin) {
    if (USE_SUPABASE && game.gameStoragePath) {
      try {
        const { data } = sb.storage.from(SB_BUCKET).getPublicUrl(game.gameStoragePath);
        if (data?.publicUrl) {
          const resp = await fetch(data.publicUrl);
          if (resp.ok) html = await resp.text();
        }
      } catch {
        html = null;
      }
    } else {
      try {
        html = await getGameFile(game.id);
      } catch {
        html = null;
      }
    }
  }

  if (html) {
    iframe.srcdoc = html;
  } else {
    iframe.srcdoc = `<div style="font-family:system-ui;background:#090b12;color:#fff;height:100vh;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px">
      <div><h2>Game file unavailable</h2><p style="color:#98a2bd">This uploaded game file could not be loaded from browser storage.</p></div>
    </div>`;
  }
}

async function openPlayer(gameId) {
  const game = getGameById(gameId);
  if (!game) return;
  state.activeGameId = game.id;

  // Increment play count
  let nextPlays = getPlayCount(game) + 1;
  if (USE_SUPABASE && !game.isBuiltin) {
    const { data, error } = await sb.rpc("increment_game_plays", { p_game_id: game.id });
    if (!error && typeof data === "number") nextPlays = data;
    state.plays[game.id] = nextPlays;
    game.plays = nextPlays;
  } else {
    state.plays[game.id] = nextPlays;
    writeJson(KEYS.PLAYS, state.plays);
  }

  $("player-category").textContent = game.category;
  $("player-title").textContent = game.title;
  $("player-uploader").textContent = `by ${game.uploaderName || "Creator"}`;
  $("player-plays-chip").textContent = `${nextPlays} plays`;
  $("player-date-chip").textContent = formatDate(game.createdAt);
  $("player-desc").textContent = game.description;
  $("player-controls-text").textContent = game.controls || "Use keyboard or mouse inside the game window.";

  // Screenshots gallery inside player
  const ssSection = $("player-screenshots-section");
  const ssGrid = $("player-screenshots-grid");
  const ssList = (Array.isArray(game.screenshots) ? game.screenshots : []).filter(Boolean);
  if (ssSection && ssGrid) {
    if (ssList.length) {
      ssSection.classList.remove("hidden");
      ssGrid.innerHTML = (game.screenshots || [])
        .map((url, idx) => {
          if (!url) return "";
          return `
            <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" class="player-ss-item">
              <img src="${escapeHtml(url)}" alt="${escapeHtml(game.title)} ${SS_NAMES[idx] || "screenshot"}" loading="lazy" />
              <span class="player-ss-label">${SS_NAMES[idx] || "Screenshot"}</span>
            </a>
          `;
        })
        .join("");
    } else {
      ssSection.classList.add("hidden");
      ssGrid.innerHTML = "";
    }
  }

  const tagsRow = $("player-tags");
  tagsRow.innerHTML = (game.tags || [])
    .map((t) => `<span class="tag-chip">#${escapeHtml(t)}</span>`)
    .join("");

  const isOwner = !game.isBuiltin && game.uploaderId === state.user?.id;
  $("player-owner-actions").classList.toggle("hidden", !isOwner);
  $("player-edit-btn").onclick = () => {
    closePlayer();
    openUploadModal(game.id);
  };
  $("player-delete-btn").onclick = () => deleteGame(game.id);

  updatePlayerLikeUI(game.id);
  renderComments(game.id);

  $("player-modal").classList.remove("hidden");
  document.body.style.overflow = "hidden";
  await loadGameIntoIframe(game);
  render();
}

function closePlayer() {
  clearSdkAdOverlay(false);
  const iframe = $("game-iframe");
  iframe.removeAttribute("src");
  iframe.removeAttribute("srcdoc");
  $("player-modal").classList.add("hidden");
  document.body.style.overflow = "";
  state.activeGameId = null;
}

// ==================== ADS (PORTAL + IN-GAME SDK BRIDGE) ====================
const ADS_CFG = Object.assign(
  {
    ENABLED: true,
    SHOW_PLACEHOLDERS: true,
    DEMO_AD_SECONDS: 5,
    ADSENSE_CLIENT: "",
    BANNER_SLOT_ID: "",
    PLAYER_SLOT_ID: "",
  },
  SUPABASE_CFG.ADS || {}
);

let activeAdSession = null;

function renderAdSlots() {
  const banner = $("portal-banner-ad");
  const playerAd = $("player-banner-ad");
  const shouldShow = ADS_CFG.ENABLED && (Boolean(ADS_CFG.ADSENSE_CLIENT) || ADS_CFG.SHOW_PLACEHOLDERS);

  if (banner) {
    banner.classList.toggle("hidden", !shouldShow || state.activeView !== "discover");
  }
  if (playerAd) {
    playerAd.classList.toggle("hidden", !shouldShow);
  }
}

function clearSdkAdOverlay(completed = false) {
  if (!activeAdSession) return;
  const { timer, requestId, adType, sourceWindow } = activeAdSession;
  clearInterval(timer);
  activeAdSession = null;
  $("sdk-ad-overlay").classList.add("hidden");

  if (sourceWindow) {
    sourceWindow.postMessage(
      {
        source: "ZORQADE_PORTAL",
        action: "AD_RESULT",
        requestId,
        adType,
        completed,
        rewarded: adType === "rewarded" && completed,
      },
      "*"
    );
  }
}

function openSdkAdOverlay(adType, requestId, sourceWindow) {
  if (activeAdSession) clearSdkAdOverlay(false);

  const totalSec = Math.max(2, Number(ADS_CFG.DEMO_AD_SECONDS) || 5);
  let remaining = totalSec;

  const isRewarded = adType === "rewarded";
  $("sdk-ad-type-badge").textContent = isRewarded ? "REWARDED AD" : "INTERSTITIAL AD";
  $("sdk-ad-title").textContent = isRewarded ? "Watch to Unlock Reward" : "Short Ad Break";
  $("sdk-ad-subtitle").textContent = isRewarded
    ? "Finish this short ad to claim your in-game bonus."
    : "Your game will resume right after this ad.";

  const finishBtn = $("sdk-ad-finish-btn");
  const cancelBtn = $("sdk-ad-cancel-btn");
  const bar = $("sdk-ad-progress-bar");

  finishBtn.disabled = true;
  finishBtn.textContent = `Please wait (${remaining}s)`;
  cancelBtn.textContent = isRewarded ? "Cancel (no reward)" : "Skip";
  bar.style.width = "0%";

  $("sdk-ad-overlay").classList.remove("hidden");

  const timer = setInterval(() => {
    remaining -= 1;
    const pct = Math.min(100, Math.round(((totalSec - remaining) / totalSec) * 100));
    bar.style.width = pct + "%";
    if (remaining <= 0) {
      clearInterval(timer);
      finishBtn.disabled = false;
      finishBtn.textContent = isRewarded ? "Claim Reward & Resume" : "Continue Game";
    } else {
      finishBtn.textContent = `Please wait (${remaining}s)`;
    }
  }, 1000);

  activeAdSession = { timer, requestId, adType, sourceWindow };
}

function bindAdBridgeEvents() {
  $("sdk-ad-finish-btn").addEventListener("click", () => clearSdkAdOverlay(true));
  $("sdk-ad-cancel-btn").addEventListener("click", () => clearSdkAdOverlay(false));

  const copyBtn = $("copy-sdk-snippet-btn");
  if (copyBtn) {
    copyBtn.addEventListener("click", async () => {
      const text = $("sdk-code-snippet").innerText;
      try {
        await navigator.clipboard.writeText(text);
        showToast("Ads SDK code snippet copied!", "success");
      } catch {
        showToast("Could not copy automatically — please select and copy the snippet.", "info");
      }
    });
  }

  window.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || data.source !== "ZORQADE_GAME_SDK") return;
    if (data.action === "SHOW_AD") {
      if (!ADS_CFG.ENABLED) {
        event.source?.postMessage(
          {
            source: "ZORQADE_PORTAL",
            action: "AD_RESULT",
            requestId: data.requestId,
            adType: data.adType,
            completed: true,
            rewarded: data.adType === "rewarded",
          },
          "*"
        );
        return;
      }
      openSdkAdOverlay(data.adType === "rewarded" ? "rewarded" : "interstitial", data.requestId, event.source);
    }
  });
}

function restartGame() {
  if (!state.activeGameId) return;
  const game = getGameById(state.activeGameId);
  if (game) loadGameIntoIframe(game);
}

function toggleFullscreen() {
  const stage = $("player-stage-wrap");
  if (!document.fullscreenElement) {
    if (stage.requestFullscreen) stage.requestFullscreen().catch(() => {});
  } else {
    document.exitFullscreen().catch(() => {});
  }
}

// ==================== UPLOAD / EDIT MODAL ====================
function setUploadSource(source) {
  state.uploadSource = source;
  document.querySelectorAll(".source-tab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.source === source);
  });
  $("source-file-panel").classList.toggle("hidden", source !== "file");
  $("source-url-panel").classList.toggle("hidden", source !== "url");
}

function updateThumbPreview(dataUrl) {
  const preview = $("thumb-preview");
  if (dataUrl) {
    preview.innerHTML = `<img src="${escapeHtml(dataUrl)}" alt="Cover preview" />`;
    $("clear-thumb-btn").classList.remove("hidden");
  } else {
    preview.innerHTML = `<span>Required</span>`;
    $("clear-thumb-btn").classList.add("hidden");
  }
}

function updateScreenshotPreview(idx, dataUrl) {
  const preview = $(`ss-preview-${idx}`);
  const clearBtn = $(`ss-clear-${idx}`);
  if (!preview || !clearBtn) return;
  if (dataUrl) {
    preview.innerHTML = `<img src="${escapeHtml(dataUrl)}" alt="${SS_NAMES[idx]} screenshot" />`;
    clearBtn.classList.remove("hidden");
  } else {
    preview.innerHTML = `<span>${SS_LABELS[idx]}</span>`;
    clearBtn.classList.add("hidden");
  }
}

function readScreenshotFile(idx, file) {
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    showAuthError("upload-error", "Screenshots must be PNG, JPG, WebP, or GIF images.");
    return;
  }
  if (file.size > 3 * 1024 * 1024) {
    showAuthError("upload-error", `${SS_NAMES[idx]} screenshot should be under 3 MB.`);
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    state.selectedScreenshots[idx] = String(reader.result || "");
    state.selectedScreenshotFiles[idx] = file;
    updateScreenshotPreview(idx, state.selectedScreenshots[idx]);
    $("upload-error").classList.add("hidden");
  };
  reader.readAsDataURL(file);
}

function openUploadModal(editGameId = null) {
  if (!isDeveloper()) {
    setActiveView("developers");
    showToast("Create your Developer Account first to upload and publish games.", "info");
    return;
  }
  $("upload-form").reset();
  $("upload-error").classList.add("hidden");
  state.selectedHtmlContent = null;
  state.selectedFileName = "";
  state.selectedThumbDataUrl = null;
  state.selectedThumbFile = null;
  state.selectedScreenshots = ["", "", ""];
  state.selectedScreenshotFiles = [null, null, null];
  $("game-file-label").textContent = "Click or drag & drop your .html game file";
  updateThumbPreview(null);
  [0, 1, 2].forEach((i) => updateScreenshotPreview(i, ""));

  if (editGameId) {
    const game = state.customGames.find((g) => g.id === editGameId);
    if (!game) return;
    $("edit-game-id").value = game.id;
    $("upload-modal-title").textContent = "Edit Game";
    $("upload-submit-btn").textContent = "Save Changes";
    $("game-title-input").value = game.title;
    $("game-category-input").value = game.category;
    $("game-desc-input").value = game.description;
    $("game-controls-input").value = game.controls || "";
    $("game-tags-input").value = (game.tags || []).join(", ");
    setUploadSource(game.sourceType === "url" ? "url" : "file");
    if (game.sourceType === "url") {
      $("game-url-input").value = game.gameUrl || "";
    } else {
      $("game-file-label").textContent = "Current game file kept (upload a new .html to replace)";
    }
    if (game.thumbnailDataUrl) {
      state.selectedThumbDataUrl = game.thumbnailDataUrl;
      updateThumbPreview(game.thumbnailDataUrl);
    }
    const existingShots = Array.isArray(game.screenshots) ? game.screenshots : [];
    [0, 1, 2].forEach((i) => {
      if (existingShots[i]) {
        state.selectedScreenshots[i] = existingShots[i];
        updateScreenshotPreview(i, existingShots[i]);
      }
    });
  } else {
    $("edit-game-id").value = "";
    $("upload-modal-title").textContent = "Upload a Game";
    $("upload-submit-btn").textContent = "Publish Game";
    setUploadSource("file");
  }

  updateWordCounter();
  $("upload-modal").classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeUploadModal() {
  $("upload-modal").classList.add("hidden");
  document.body.style.overflow = "";
}

function readGameHtmlFile(file) {
  if (!file) return;
  if (!file.name.toLowerCase().endsWith(".html") && !file.name.toLowerCase().endsWith(".htm") && file.type !== "text/html") {
    showAuthError("upload-error", "Please select a valid .html or .htm game file.");
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    state.selectedHtmlContent = String(reader.result || "");
    state.selectedFileName = file.name;
    $("game-file-label").textContent = `Selected: ${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`;
    $("upload-error").classList.add("hidden");
  };
  reader.readAsText(file);
}

function readThumbFile(file) {
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    showAuthError("upload-error", "Cover image must be a PNG, JPG, WebP, or GIF.");
    return;
  }
  if (file.size > 3 * 1024 * 1024) {
    showAuthError("upload-error", "Cover image should be under 3 MB.");
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    state.selectedThumbDataUrl = String(reader.result || "");
    state.selectedThumbFile = file;
    updateThumbPreview(state.selectedThumbDataUrl);
    $("upload-error").classList.add("hidden");
  };
  reader.readAsDataURL(file);
}

async function uploadImageToSupabase(file, folder = "thumbnails") {
  const safeExt = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "");
  const path = `${folder}/${state.user.id}/${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${safeExt}`;
  const { error } = await sb.storage.from(SB_BUCKET).upload(path, file, {
    contentType: file.type || "image/png",
    upsert: false,
  });
  if (error) throw error;
  const { data } = sb.storage.from(SB_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

async function uploadThumbToSupabase(file) {
  return uploadImageToSupabase(file, "thumbnails");
}

async function uploadGameHtmlToSupabase(htmlContent) {
  const path = `html/${state.user.id}/${Date.now()}_${Math.random().toString(36).slice(2, 7)}.html`;
  const blob = new Blob([htmlContent], { type: "text/html;charset=utf-8" });
  const { error } = await sb.storage.from(SB_BUCKET).upload(path, blob, {
    contentType: "text/html;charset=utf-8",
    upsert: false,
  });
  if (error) throw error;
  return path;
}

async function handleUploadSubmit(e) {
  e.preventDefault();
  if (!isDeveloper()) {
    setActiveView("developers");
    showToast("Create your Developer Account first to publish games.", "info");
    return;
  }
  const editId = $("edit-game-id").value;
  const title = $("game-title-input").value.trim();
  const category = $("game-category-input").value;
  const description = $("game-desc-input").value.trim();
  const controls = $("game-controls-input").value.trim();
  const tags = $("game-tags-input")
    .value.split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 8);
  const gameUrl = $("game-url-input").value.trim();

  if (!title) {
    showAuthError("upload-error", "Please enter a game title.");
    return;
  }
  if (!description) {
    showAuthError("upload-error", "Please write a short description for your game.");
    return;
  }
  if (countWords(description) > MAX_DESC_WORDS) {
    showAuthError("upload-error", `Description must be ${MAX_DESC_WORDS} words or fewer.`);
    return;
  }

  if (state.uploadSource === "url") {
    if (!/^https?:\/\/.+/i.test(gameUrl)) {
      showAuthError("upload-error", "Please enter a valid http:// or https:// game URL.");
      return;
    }
  } else if (!editId && !state.selectedHtmlContent) {
    showAuthError("upload-error", "Please upload a .html game file or switch to External Game URL.");
    return;
  }

  // Cover image is compulsory
  if (!state.selectedThumbDataUrl) {
    showAuthError("upload-error", "Please upload a Cover Image before submitting.");
    return;
  }

  // All 3 screenshots (16:9, 1:1, 9:16) are compulsory
  const missingShots = [0, 1, 2]
    .filter((i) => !state.selectedScreenshots[i])
    .map((i) => SS_NAMES[i]);
  if (missingShots.length > 0) {
    showAuthError(
      "upload-error",
      `Please upload all 3 required screenshots. Missing: ${missingShots.join(", ")}.`
    );
    return;
  }

  if (USE_SUPABASE) {
    try {
      const submitBtn = $("upload-submit-btn");
      submitBtn.disabled = true;
      submitBtn.textContent = editId ? "Saving..." : "Publishing...";

      const existing = editId ? state.customGames.find((g) => g.id === editId) : null;
      let gameStoragePath = existing?.gameStoragePath || "";
      let thumbnailUrl = state.selectedThumbDataUrl || "";

      if (state.selectedThumbFile) {
        thumbnailUrl = await uploadThumbToSupabase(state.selectedThumbFile);
      } else if (!thumbnailUrl) {
        thumbnailUrl = "";
      }

      if (state.uploadSource === "file" && state.selectedHtmlContent) {
        gameStoragePath = await uploadGameHtmlToSupabase(state.selectedHtmlContent);
      }

      const finalScreenshots = ["", "", ""];
      for (let i = 0; i < 3; i++) {
        if (state.selectedScreenshotFiles[i]) {
          finalScreenshots[i] = await uploadImageToSupabase(state.selectedScreenshotFiles[i], "screenshots");
        } else {
          finalScreenshots[i] = state.selectedScreenshots[i] || "";
        }
      }

      const payload = {
        title,
        category,
        description,
        controls: controls || "Use keyboard or mouse inside the game window.",
        tags,
        source_type: state.uploadSource,
        game_url: state.uploadSource === "url" ? gameUrl : null,
        game_storage_path: state.uploadSource === "file" ? gameStoragePath : null,
        thumbnail_url: thumbnailUrl || null,
        screenshots: finalScreenshots,
        uploader_id: state.user.id,
        uploader_name: state.user.studioName || state.user.username,
      };

      let dbRes = editId
        ? await sb.from("games").update(payload).eq("id", editId)
        : await sb.from("games").insert(payload);

      // Graceful fallback if the `screenshots` column hasn't been added in SQL yet
      if (dbRes.error && /screenshots/i.test(dbRes.error.message || "")) {
        const fallbackPayload = { ...payload };
        delete fallbackPayload.screenshots;
        dbRes = editId
          ? await sb.from("games").update(fallbackPayload).eq("id", editId)
          : await sb.from("games").insert(fallbackPayload);
        if (!dbRes.error) {
          showToast("Saved! Run the SQL snippet to add the screenshots column in Supabase.", "info");
        }
      }
      if (dbRes.error) throw dbRes.error;

      await syncFromSupabase();
      closeUploadModal();
      render();
      showToast(editId ? `"${title}" updated!` : `"${title}" published live!`, "success");
    } catch (err) {
      showAuthError("upload-error", err.message || "Could not publish game to cloud storage.");
    } finally {
      const submitBtn = $("upload-submit-btn");
      submitBtn.disabled = false;
      submitBtn.textContent = editId ? "Save Changes" : "Publish Game";
    }
    return;
  }

  if (editId) {
    const idx = state.customGames.findIndex((g) => g.id === editId);
    if (idx < 0) return;
    const existing = state.customGames[idx];
    const updated = {
      ...existing,
      title,
      category,
      description,
      controls: controls || "Use keyboard or mouse inside the game window.",
      tags,
      sourceType: state.uploadSource,
      gameUrl: state.uploadSource === "url" ? gameUrl : "",
      thumbnailDataUrl: state.selectedThumbDataUrl || "",
      screenshots: [...state.selectedScreenshots],
      gradient: CATEGORY_GRADIENTS[category] || CATEGORY_GRADIENTS.Other,
      emoji: CATEGORY_EMOJIS[category] || "🎮",
    };
    if (state.uploadSource === "file" && state.selectedHtmlContent) {
      await saveGameFile(editId, state.selectedHtmlContent);
    }
    state.customGames[idx] = updated;
    writeJson(KEYS.GAMES_META, state.customGames);
    closeUploadModal();
    render();
    showToast(`"${title}" updated!`, "success");
    return;
  }

  const newId = uid("game");
  if (state.uploadSource === "file") {
    await saveGameFile(newId, state.selectedHtmlContent);
  }

  const newGame = {
    id: newId,
    title,
    category,
    description,
    controls: controls || "Use keyboard or mouse inside the game window.",
    tags,
    sourceType: state.uploadSource,
    gameUrl: state.uploadSource === "url" ? gameUrl : "",
    thumbnailDataUrl: state.selectedThumbDataUrl || "",
    screenshots: [...state.selectedScreenshots],
    gradient: CATEGORY_GRADIENTS[category] || CATEGORY_GRADIENTS.Other,
    emoji: CATEGORY_EMOJIS[category] || "🎮",
    uploaderId: state.user.id,
    uploaderName: state.user.studioName || state.user.username,
    plays: 0,
    createdAt: Date.now(),
  };

  state.customGames.unshift(newGame);
  writeJson(KEYS.GAMES_META, state.customGames);
  closeUploadModal();
  render();
  showToast(`"${title}" published! Ready to play.`, "success");
}

async function deleteGame(gameId) {
  const game = state.customGames.find((g) => g.id === gameId);
  if (!game) return;
  if (!confirm(`Delete "${game.title}"? This cannot be undone.`)) return;

  if (USE_SUPABASE) {
    const { error } = await sb.from("games").delete().eq("id", gameId);
    if (error) {
      showToast(error.message || "Could not delete game.", "error");
      return;
    }
    if (game.gameStoragePath) {
      await sb.storage.from(SB_BUCKET).remove([game.gameStoragePath]).catch(() => {});
    }
    state.customGames = state.customGames.filter((g) => g.id !== gameId);
  } else {
    state.customGames = state.customGames.filter((g) => g.id !== gameId);
    writeJson(KEYS.GAMES_META, state.customGames);
    try {
      await deleteGameFile(gameId);
    } catch {
      // ignore if missing
    }
  }
  if (state.activeGameId === gameId) closePlayer();
  render();
  showToast(`"${game.title}" deleted.`);
}

// ==================== EVENT WIRING ====================
function bindEvents() {
  // Auth tabs
  document.querySelectorAll(".auth-tab").forEach((btn) =>
    btn.addEventListener("click", () => switchAuthTab(btn.dataset.authTab))
  );

  // Show/Hide password buttons
  document.querySelectorAll(".toggle-pw").forEach((btn) =>
    btn.addEventListener("click", () => {
      const input = $(btn.dataset.target);
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      btn.textContent = show ? "Hide" : "Show";
    })
  );

  $("login-form").addEventListener("submit", handleLogin);
  $("register-form").addEventListener("submit", handleRegister);
  $("demo-login-btn").addEventListener("click", handleDemoLogin);
  document.querySelectorAll("[data-google-login]").forEach((btn) =>
    btn.addEventListener("click", handleGoogleLogin)
  );
  $("forgot-pw-btn").addEventListener("click", () =>
    showToast("In local mode, create a new account or sign in with Demo Account (demo@zorqade.gg / demo1234).", "info")
  );

  // Navigation
  $("logo-home-btn").addEventListener("click", () => setActiveView("discover"));
  document.querySelectorAll(".nav-link[data-view]").forEach((btn) =>
    btn.addEventListener("click", () => setActiveView(btn.dataset.view))
  );

  // Search & filters
  $("search-input").addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    render();
  });
  $("sort-select").addEventListener("change", (e) => {
    state.sortBy = e.target.value;
    render();
  });
  document.querySelectorAll(".pill[data-cat]").forEach((pill) =>
    pill.addEventListener("click", () => {
      document.querySelectorAll(".pill[data-cat]").forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      state.activeCategory = pill.dataset.cat;
      render();
    })
  );

  // User dropdown
  $("user-menu-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    const dd = $("user-dropdown");
    const open = dd.classList.toggle("hidden");
    $("user-menu-btn").setAttribute("aria-expanded", String(!open));
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".user-menu-wrap")) {
      $("user-dropdown").classList.add("hidden");
    }
  });
  document.querySelectorAll("[data-view-jump]").forEach((btn) =>
    btn.addEventListener("click", () => setActiveView(btn.dataset.viewJump))
  );
  $("dropdown-upload-btn").addEventListener("click", () => {
    $("user-dropdown").classList.add("hidden");
    openUploadModal();
  });
  $("logout-btn").addEventListener("click", handleLogout);

  // Upload & Developer triggers
  $("open-upload-btn").addEventListener("click", () => openUploadModal());
  $("nav-become-dev-btn").addEventListener("click", () => setActiveView("developers"));
  const heroUploadBtn = $("hero-upload-btn");
  if (heroUploadBtn) {
    heroUploadBtn.addEventListener("click", () => (isDeveloper() ? openUploadModal() : setActiveView("developers")));
  }
  $("dev-publish-btn").addEventListener("click", () => openUploadModal());
  $("dev-template-btn").addEventListener("click", downloadStarterTemplate);
  $("dev-onboard-template-btn").addEventListener("click", downloadStarterTemplate);
  $("dev-register-form").addEventListener("submit", handleDeveloperRegister);
  $("upload-close-btn").addEventListener("click", closeUploadModal);
  $("upload-cancel-btn").addEventListener("click", closeUploadModal);
  $("upload-form").addEventListener("submit", handleUploadSubmit);

  document.querySelectorAll(".source-tab").forEach((btn) =>
    btn.addEventListener("click", () => setUploadSource(btn.dataset.source))
  );

  $("game-file-input").addEventListener("change", (e) => readGameHtmlFile(e.target.files[0]));
  const dropzone = $("game-dropzone");
  dropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropzone.classList.add("dragover");
  });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("dragover");
    if (e.dataTransfer.files.length) readGameHtmlFile(e.dataTransfer.files[0]);
  });

  $("game-thumb-input").addEventListener("change", (e) => readThumbFile(e.target.files[0]));
  $("clear-thumb-btn").addEventListener("click", () => {
    state.selectedThumbDataUrl = null;
    state.selectedThumbFile = null;
    $("game-thumb-input").value = "";
    updateThumbPreview(null);
  });

  $("game-desc-input").addEventListener("input", updateWordCounter);

  document.querySelectorAll("[data-ss-index]").forEach((input) => {
    input.addEventListener("change", (e) => {
      const idx = Number(input.dataset.ssIndex);
      readScreenshotFile(idx, e.target.files[0]);
    });
  });

  document.querySelectorAll("[data-ss-clear]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.ssClear);
      state.selectedScreenshots[idx] = "";
      state.selectedScreenshotFiles[idx] = null;
      const fileInput = $(`ss-input-${idx}`);
      if (fileInput) fileInput.value = "";
      updateScreenshotPreview(idx, "");
    });
  });

  // Grid delegation
  $("games-grid").addEventListener("click", (e) => {
    const likeBtn = e.target.closest("[data-like]");
    if (likeBtn) {
      e.stopPropagation();
      toggleLike(likeBtn.dataset.like);
      return;
    }
    const editBtn = e.target.closest("[data-edit]");
    if (editBtn) {
      e.stopPropagation();
      openUploadModal(editBtn.dataset.edit);
      return;
    }
    const delBtn = e.target.closest("[data-delete]");
    if (delBtn) {
      e.stopPropagation();
      deleteGame(delBtn.dataset.delete);
      return;
    }
    const playEl = e.target.closest("[data-play]");
    if (playEl) {
      openPlayer(playEl.dataset.play);
    }
  });

  // Developer analytics table actions
  const devTbody = $("dev-analytics-tbody");
  if (devTbody) {
    devTbody.addEventListener("click", (e) => {
      const playEl = e.target.closest("[data-play]");
      if (playEl) {
        openPlayer(playEl.dataset.play);
        return;
      }
      const editBtn = e.target.closest("[data-edit]");
      if (editBtn) {
        openUploadModal(editBtn.dataset.edit);
        return;
      }
      const delBtn = e.target.closest("[data-delete]");
      if (delBtn) {
        deleteGame(delBtn.dataset.delete);
      }
    });
  }

  // Player controls
  $("player-close-btn").addEventListener("click", closePlayer);
  $("player-restart-btn").addEventListener("click", restartGame);
  $("player-fullscreen-btn").addEventListener("click", toggleFullscreen);
  $("player-like-btn").addEventListener("click", () => {
    if (state.activeGameId) toggleLike(state.activeGameId);
  });
  $("comment-form").addEventListener("submit", handleCommentSubmit);

  // Modal backdrops
  document.querySelectorAll(".modal-backdrop").forEach((bd) =>
    bd.addEventListener("click", () => {
      if (bd.dataset.close === "player-modal") closePlayer();
      if (bd.dataset.close === "upload-modal") closeUploadModal();
    })
  );

  // Escape key
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!$("upload-modal").classList.contains("hidden")) closeUploadModal();
      else if (!$("player-modal").classList.contains("hidden")) closePlayer();
    }
  });
}

// ==================== INIT ====================
async function init() {
  state.likes = readJson(KEYS.LIKES, {});
  state.comments = readJson(KEYS.COMMENTS, {});
  state.plays = readJson(KEYS.PLAYS, {});
  bindEvents();
  bindAdBridgeEvents();

  if (USE_SUPABASE) {
    $("demo-login-btn").classList.add("hidden");
    const hint = document.querySelector(".auth-hint");
    if (hint) hint.classList.add("hidden");

    // Show any OAuth error returned in the URL
    const urlParams = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const oauthErr =
      urlParams.get("error_description") ||
      hashParams.get("error_description") ||
      urlParams.get("error") ||
      hashParams.get("error");
    if (oauthErr) {
      showAuthError("login-error", decodeURIComponent(oauthErr.replace(/\+/g, " ")));
    }

    sb.auth.onAuthStateChange(async (event, session) => {
      if ((event === "SIGNED_IN" || event === "INITIAL_SESSION") && session?.user && !state.user) {
        state.user = await fetchOrCreateSupabaseProfile(session.user);
        await syncFromSupabase();
        // Clean OAuth tokens/code from address bar
        if (window.location.hash.includes("access_token") || window.location.search.includes("code=")) {
          window.history.replaceState({}, document.title, window.location.pathname);
        }
        enterApp();
      }
    });

    const { data: sessionData, error: sessErr } = await sb.auth.getSession();
    if (sessErr) console.warn("Session error:", sessErr.message);
    await syncFromSupabase();
    subscribeRealtimeStats();
    $("auth-stat-games").textContent = getAllGames().length;

    if (sessionData?.session?.user && !state.user) {
      state.user = await fetchOrCreateSupabaseProfile(sessionData.session.user);
      if (window.location.hash.includes("access_token") || window.location.search.includes("code=")) {
        window.history.replaceState({}, document.title, window.location.pathname);
      }
      enterApp();
    }
    return;
  }

  await ensureDemoUser();
  state.customGames = readJson(KEYS.GAMES_META, []);
  $("auth-stat-games").textContent = getAllGames().length;

  const existingUser = getSavedSessionUser();
  if (existingUser) {
    state.user = existingUser;
    enterApp();
  }
}

init();
