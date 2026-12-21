/* Zorqade 4-Step Game Submission Wizard
 * Supports:
 *  - Single .html file, .zip archive extraction (via JSZip), multi-file/folder upload, or external URL
 *  - In-browser asset rewriting via Blob URLs for real multi-file QA Preview
 *  - Console/runtime log capture & automated QA warnings
 *  - JPG/PNG asset validation with dimension readout
 *  - Draft auto-save in localStorage
 */
(function (global) {
  const DRAFT_KEY = "zq_wizard_draft_v1";
  const MAX_BUILD_BYTES = 50 * 1024 * 1024; // 50 MB
  const MAX_IMG_BYTES = 3 * 1024 * 1024; // 3 MB

  const MIME_MAP = {
    html: "text/html",
    htm: "text/html",
    css: "text/css",
    js: "application/javascript",
    mjs: "application/javascript",
    json: "application/json",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    svg: "image/svg+xml",
    ico: "image/x-icon",
    mp3: "audio/mpeg",
    wav: "audio/wav",
    ogg: "audio/ogg",
    m4a: "audio/mp4",
    mp4: "video/mp4",
    webm: "video/webm",
    wasm: "application/wasm",
    data: "application/octet-stream",
    bin: "application/octet-stream",
    ttf: "font/ttf",
    woff: "font/woff",
    woff2: "font/woff2",
  };

  function $(id) {
    return document.getElementById(id);
  }

  function formatBytes(bytes) {
    if (!bytes) return "0 KB";
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + " KB";
    return (bytes / (1024 * 1024)).toFixed(2) + " MB";
  }

  function getExt(name = "") {
    const parts = String(name).toLowerCase().split(".");
    return parts.length > 1 ? parts.pop() : "";
  }

  function getMime(path) {
    return MIME_MAP[getExt(path)] || "application/octet-stream";
  }

  function slugify(name) {
    const base = String(name || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 28);
    return base || "game";
  }

  function safeNormalizePath(raw) {
    const clean = String(raw || "").replace(/\\/g, "/").replace(/^\/+/, "");
    if (!clean || clean.includes("..") || clean.startsWith("__MACOSX/")) return null;
    return clean;
  }

  function stripCommonRoot(entries) {
    if (!entries.length) return entries;
    if (entries.some((e) => e.path.toLowerCase() === "index.html")) return entries;
    const firstParts = entries.map((e) => e.path.split("/")[0]);
    const allSame = firstParts.every((p) => p === firstParts[0] && entries.every((e) => e.path.includes("/")));
    if (allSame) {
      const prefix = firstParts[0] + "/";
      return entries.map((e) => ({ ...e, path: e.path.slice(prefix.length) }));
    }
    return entries;
  }

  const wiz = {
    step: 1,
    source: "file", // file | folder | url
    buildFiles: [], // [{ path, blob, size, type }]
    buildSize: 0,
    indexHtmlText: "",
    slug: "",
    qaLogs: [],
    qaWarnings: [],
    activeBlobUrls: [],
    qaPreviewUrl: "",
    assets: {
      thumb: { dataUrl: "", file: null, w: 0, h: 0 },
      icon: { dataUrl: "", file: null, w: 0, h: 0 },
      portrait: { dataUrl: "", file: null, w: 0, h: 0 },
      screenshots: [
        { dataUrl: "", file: null },
        { dataUrl: "", file: null },
        { dataUrl: "", file: null },
        { dataUrl: "", file: null },
        { dataUrl: "", file: null },
      ],
    },
    editingGame: null,
  };

  function revokeQaBlobs() {
    wiz.activeBlobUrls.forEach((u) => {
      try {
        URL.revokeObjectURL(u);
      } catch {
        // ignore
      }
    });
    wiz.activeBlobUrls = [];
    wiz.qaPreviewUrl = "";
  }

  function makeSlug(name, existingSlug = "") {
    if (existingSlug) return existingSlug;
    const suffix = Math.random().toString(36).slice(2, 6);
    return `${slugify(name)}-${suffix}`;
  }

  function updateCounters() {
    const titleVal = $("game-title-input").value;
    $("title-char-counter").textContent = `${titleVal.length} / 35 chars`;

    const shortVal = $("game-short-desc-input").value;
    $("short-desc-counter").textContent = `${shortVal.length} / 120 chars`;

    const fullVal = $("game-desc-input").value;
    const fc = $("desc-word-counter");
    fc.textContent = `${fullVal.length} / 1000 chars`;
    fc.classList.toggle("limit", fullVal.length > 0 && fullVal.length < 100);

    const ctrlVal = $("game-controls-input").value;
    $("controls-char-counter").textContent = `${ctrlVal.length} / 500 chars`;

    const shotCount = wiz.assets.screenshots.filter((s) => s.dataUrl).length;
    $("ss-count-label").textContent = `${shotCount} / 5 uploaded`;
  }

  function updateBuildSummary() {
    const bar = $("build-summary-bar");
    const status = $("build-summary-status");
    const info = $("build-summary-info");

    if (wiz.source === "url") {
      const url = $("game-url-input").value.trim();
      if (/^https?:\/\/.+/i.test(url)) {
        bar.classList.remove("hidden");
        status.className = "status-badge published";
        status.textContent = "URL Ready";
        info.textContent = url;
      } else {
        bar.classList.add("hidden");
      }
      return;
    }

    if (!wiz.buildFiles.length) {
      if (wiz.editingGame && wiz.editingGame.sourceType !== "url") {
        bar.classList.remove("hidden");
        status.className = "status-badge published";
        status.textContent = "Current Build Kept";
        info.textContent = "Upload a new file/folder/zip to replace it.";
      } else {
        bar.classList.add("hidden");
      }
      return;
    }

    const hasIndex = Boolean(wiz.indexHtmlText);
    bar.classList.remove("hidden");
    status.className = hasIndex ? "status-badge published" : "status-badge error";
    status.textContent = hasIndex ? "index.html Found" : "Missing index.html";
    info.textContent = `${wiz.buildFiles.length} file${wiz.buildFiles.length === 1 ? "" : "s"} • ${formatBytes(wiz.buildSize)}`;
  }

  async function ingestSingleHtml(file) {
    if (file.size > MAX_BUILD_BYTES) {
      throw new Error("Build file exceeds the 50 MB maximum limit.");
    }
    const text = await file.text();
    wiz.buildFiles = [{ path: "index.html", blob: new Blob([text], { type: "text/html" }), size: file.size, type: "text/html" }];
    wiz.buildSize = file.size;
    wiz.indexHtmlText = text;
    $("game-file-label").textContent = `Selected: ${file.name} (${formatBytes(file.size)})`;
    updateBuildSummary();
    saveDraftAuto();
  }

  async function ingestZip(file) {
    if (file.size > MAX_BUILD_BYTES) {
      throw new Error("ZIP archive exceeds the 50 MB maximum limit.");
    }
    if (!global.JSZip) {
      throw new Error("ZIP extractor is still loading. Please try again in a second.");
    }
    const zip = await global.JSZip.loadAsync(file);
    let entries = [];
    let totalBytes = 0;

    const names = Object.keys(zip.files);
    for (const rawName of names) {
      const zEntry = zip.files[rawName];
      if (zEntry.dir) continue;
      const safePath = safeNormalizePath(rawName);
      if (!safePath) continue;
      const blob = await zEntry.async("blob");
      const mime = getMime(safePath);
      const typed = blob.type ? blob : new Blob([blob], { type: mime });
      totalBytes += typed.size;
      if (totalBytes > MAX_BUILD_BYTES) {
        throw new Error("Extracted ZIP exceeds the 50 MB limit.");
      }
      entries.push({ path: safePath, blob: typed, size: typed.size, type: mime });
    }

    entries = stripCommonRoot(entries);
    const indexEntry = entries.find((e) => e.path.toLowerCase() === "index.html") ||
      entries.find((e) => e.path.toLowerCase().endsWith("/index.html"));

    if (!indexEntry) {
      throw new Error("No index.html found in the ZIP archive. Please place index.html at the root.");
    }

    wiz.buildFiles = entries;
    wiz.buildSize = totalBytes;
    wiz.indexHtmlText = await indexEntry.blob.text();
    $("game-file-label").textContent = `ZIP Ready: ${file.name} (${entries.length} files • ${formatBytes(totalBytes)})`;
    updateBuildSummary();
    saveDraftAuto();
  }

  async function ingestFileList(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    let entries = [];
    let totalBytes = 0;

    for (const f of files) {
      const rawPath = f.webkitRelativePath || f.name;
      const safePath = safeNormalizePath(rawPath);
      if (!safePath) continue;
      totalBytes += f.size;
      if (totalBytes > MAX_BUILD_BYTES) {
        throw new Error("Total build size exceeds the 50 MB limit.");
      }
      entries.push({ path: safePath, blob: f, size: f.size, type: f.type || getMime(safePath) });
    }

    entries = stripCommonRoot(entries);
    const indexEntry = entries.find((e) => e.path.toLowerCase() === "index.html");
    if (!indexEntry) {
      throw new Error("Selected folder/files must include an index.html file.");
    }

    wiz.buildFiles = entries;
    wiz.buildSize = totalBytes;
    wiz.indexHtmlText = await indexEntry.blob.text();
    $("folder-file-label").textContent = `Folder Ready: ${entries.length} files • ${formatBytes(totalBytes)}`;
    updateBuildSummary();
    saveDraftAuto();
  }

  // ==================== QA PREVIEW & ASSET REWRITING ====================
  function pushQaLog(level, msg) {
    wiz.qaLogs.push({ level, msg, time: new Date().toLocaleTimeString() });
    if (wiz.qaLogs.length > 100) wiz.qaLogs.shift();
    renderQaLogs();
  }

  function renderQaLogs() {
    $("qa-console-count").textContent = wiz.qaLogs.length;
    $("qa-warn-count").textContent = wiz.qaWarnings.length;

    const cPane = $("qa-console-pane");
    cPane.innerHTML = wiz.qaLogs.length
      ? wiz.qaLogs
          .map((l) => `<div class="qa-log-line ${l.level}">[${l.time}] ${l.level.toUpperCase()}: ${escapeHtml(l.msg)}</div>`)
          .join("")
      : `<div class="qa-log-line ok">No runtime errors reported yet.</div>`;

    const wPane = $("qa-warnings-pane");
    wPane.innerHTML = wiz.qaWarnings.length
      ? wiz.qaWarnings.map((w) => `<div class="qa-log-line warn">⚠ ${escapeHtml(w)}</div>`).join("")
      : `<div class="qa-log-line ok">✓ Zero QA warnings found.</div>`;
  }

  function escapeHtml(s = "") {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function buildQaPreview() {
    revokeQaBlobs();
    wiz.qaLogs = [];
    wiz.qaWarnings = [];

    const iframe = $("qa-iframe");
    const badge = $("qa-load-badge");
    const sizeChip = $("qa-size-chip");
    const filesChip = $("qa-files-chip");

    sizeChip.textContent = formatBytes(wiz.buildSize);
    filesChip.textContent = `${wiz.buildFiles.length} file${wiz.buildFiles.length === 1 ? "" : "s"}`;

    if (wiz.source === "url") {
      const url = $("game-url-input").value.trim();
      if (/^https?:\/\/.+/i.test(url)) {
        iframe.removeAttribute("srcdoc");
        iframe.src = url;
        badge.className = "status-badge published";
        badge.textContent = "External URL Loaded";
        pushQaLog("ok", "Previewing external embed URL: " + url);
      } else {
        iframe.src = "about:blank";
        badge.className = "status-badge error";
        badge.textContent = "Invalid URL";
        wiz.qaWarnings.push("Enter a valid http:// or https:// embed URL in Step 1.");
      }
      renderQaLogs();
      return;
    }

    if (!wiz.indexHtmlText) {
      if (wiz.editingGame && wiz.editingGame.htmlContent) {
        iframe.srcdoc = wiz.editingGame.htmlContent;
        badge.className = "status-badge published";
        badge.textContent = "Existing Build Loaded";
        pushQaLog("ok", "Loaded saved game build for QA preview.");
        renderQaLogs();
        return;
      }
      iframe.src = "about:blank";
      badge.className = "status-badge error";
      badge.textContent = "No Build Uploaded";
      wiz.qaWarnings.push("Upload an HTML file, ZIP archive, or build folder in Step 1 to run QA preview.");
      renderQaLogs();
      return;
    }

    // Automated QA checks
    if (!/viewport/i.test(wiz.indexHtmlText)) {
      wiz.qaWarnings.push("Missing <meta name=\"viewport\"> tag — mobile scaling may be affected.");
    }
    if (wiz.buildSize > 25 * 1024 * 1024) {
      wiz.qaWarnings.push(`Build size is ${formatBytes(wiz.buildSize)} — consider compressing assets for faster load times.`);
    }
    wiz.buildFiles.forEach((f) => {
      if (f.size > 15 * 1024 * 1024) {
        wiz.qaWarnings.push(`Large asset detected: ${f.path} (${formatBytes(f.size)})`);
      }
    });

    // Build Blob URL map for relative asset rewriting
    const urlMap = new Map();
    for (const f of wiz.buildFiles) {
      if (f.path.toLowerCase() === "index.html") continue;
      const bUrl = URL.createObjectURL(f.blob);
      wiz.activeBlobUrls.push(bUrl);
      urlMap.set(f.path.toLowerCase(), bUrl);
      urlMap.set("./" + f.path.toLowerCase(), bUrl);
    }

    let html = wiz.indexHtmlText;
    // Rewrite relative src="..." and href="..." attributes to Blob URLs
    html = html.replace(/(src|href)=["']([^"']+)["']/gi, (full, attr, val) => {
      if (/^(https?:|data:|blob:|mailto:|#|\/\/)/i.test(val)) return full;
      const key = val.replace(/^\.\//, "").split("?")[0].split("#")[0].toLowerCase();
      const mapped = urlMap.get(key) || urlMap.get("./" + key);
      return mapped ? `${attr}="${mapped}"` : full;
    });

    // Inject lightweight QA console/error capture + optional mute test
    const muteFlag = $("qa-toggle-mute")?.checked ? "true" : "false";
    const sdkDebug = $("qa-toggle-sdk")?.checked ? "true" : "false";
    const bridgeScript = `<script>
(function(){
  const send=(level,args)=>{try{window.parent.postMessage({source:"ZORQADE_QA",level,msg:args.map(a=>typeof a==="object"?JSON.stringify(a):String(a)).join(" ")},"*");}catch(e){}};
  ["log","warn","error"].forEach(m=>{const o=console[m];console[m]=function(){send(m,Array.from(arguments));o&&o.apply(console,arguments);};});
  window.addEventListener("error",e=>send("error",[e.message+(e.lineno?" (line "+e.lineno+")":"")]));
  window.addEventListener("unhandledrejection",e=>send("error",["Unhandled promise: "+(e.reason?.message||e.reason)]));
  if(${muteFlag}){document.addEventListener("DOMContentLoaded",()=>{document.querySelectorAll("audio,video").forEach(el=>{el.muted=true;});});}
  if(${sdkDebug}){send("ok",["SDK Debug enabled in QA preview"]);}
  send("ok",["Build loaded successfully"]);
})();
<\/script>`;

    html = /<head[^>]*>/i.test(html)
      ? html.replace(/<head[^>]*>/i, (m) => m + bridgeScript)
      : bridgeScript + html;

    const indexBlob = new Blob([html], { type: "text/html;charset=utf-8" });
    const previewUrl = URL.createObjectURL(indexBlob);
    wiz.activeBlobUrls.push(previewUrl);
    wiz.qaPreviewUrl = previewUrl;

    iframe.removeAttribute("srcdoc");
    iframe.src = previewUrl;
    badge.className = "status-badge published";
    badge.textContent = "Load Check: Passed";
    renderQaLogs();
  }

  // ==================== IMAGE VALIDATION ====================
  function validateAndLoadImage(file, onLoaded, onError) {
    if (!file) return;
    const validType = ["image/png", "image/jpeg"].includes(file.type) || /\.(png|jpe?g)$/i.test(file.name);
    if (!validType) {
      onError("Only JPG and PNG images are allowed.");
      return;
    }
    if (file.size > MAX_IMG_BYTES) {
      onError("Image must be under 3 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const img = new Image();
      img.onload = () => onLoaded({ dataUrl, file, w: img.naturalWidth, h: img.naturalHeight });
      img.onerror = () => onError("Could not read image dimensions.");
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  }

  function renderAssetPreviews() {
    const thumb = $("thumb-preview");
    if (wiz.assets.thumb.dataUrl) {
      thumb.innerHTML = `<img src="${wiz.assets.thumb.dataUrl}" alt="Landscape cover" />`;
      $("clear-thumb-btn").classList.remove("hidden");
      if (wiz.assets.thumb.w) $("thumb-dim-info").textContent = `${wiz.assets.thumb.w}×${wiz.assets.thumb.h} px`;
    } else {
      thumb.innerHTML = `<span>16:9</span>`;
      $("clear-thumb-btn").classList.add("hidden");
      $("thumb-dim-info").textContent = "16:9 (e.g. 1360×850)";
    }

    const icon = $("icon-preview");
    if (wiz.assets.icon.dataUrl) {
      icon.innerHTML = `<img src="${wiz.assets.icon.dataUrl}" alt="Square icon" />`;
      $("clear-icon-btn").classList.remove("hidden");
      if (wiz.assets.icon.w) $("icon-dim-info").textContent = `${wiz.assets.icon.w}×${wiz.assets.icon.h} px`;
    } else {
      icon.innerHTML = `<span>1:1</span>`;
      $("clear-icon-btn").classList.add("hidden");
      $("icon-dim-info").textContent = "256×256 or 512×512";
    }

    const port = $("portrait-preview");
    if (wiz.assets.portrait.dataUrl) {
      port.innerHTML = `<img src="${wiz.assets.portrait.dataUrl}" alt="Portrait cover" />`;
      $("clear-portrait-btn").classList.remove("hidden");
      if (wiz.assets.portrait.w) $("portrait-dim-info").textContent = `${wiz.assets.portrait.w}×${wiz.assets.portrait.h} px`;
    } else {
      port.innerHTML = `<span>2:3</span>`;
      $("clear-portrait-btn").classList.add("hidden");
      $("portrait-dim-info").textContent = "2:3 (e.g. 600×900)";
    }

    wiz.assets.screenshots.forEach((s, i) => {
      const p = $(`ss-preview-${i}`);
      const c = $(`ss-clear-${i}`);
      if (!p || !c) return;
      if (s.dataUrl) {
        p.innerHTML = `<img src="${s.dataUrl}" alt="Screenshot ${i + 1}" />`;
        c.classList.remove("hidden");
      } else {
        p.innerHTML = `<span>#${i + 1}${i < 3 ? " *" : ""}</span>`;
        c.classList.add("hidden");
      }
    });
    updateCounters();
  }

  // ==================== CHECKLIST & STEP NAVIGATION ====================
  function getChecklist() {
    const title = $("game-title-input").value.trim();
    const shortDesc = $("game-short-desc-input").value.trim();
    const fullDesc = $("game-desc-input").value.trim();
    const hasBuild =
      wiz.source === "url"
        ? /^https?:\/\/.+/i.test($("game-url-input").value.trim())
        : Boolean(wiz.indexHtmlText || (wiz.editingGame && wiz.editingGame.sourceType !== "url"));
    const shotCount = wiz.assets.screenshots.filter((s) => s.dataUrl).length;

    return [
      { label: "Game Name (1–35 characters)", pass: title.length >= 1 && title.length <= 35 },
      { label: "Valid Game Build (index.html / ZIP / Folder / URL)", pass: hasBuild },
      { label: "Category selected", pass: Boolean($("game-category-input").value) },
      { label: "Short Description (1–120 characters)", pass: shortDesc.length >= 1 && shortDesc.length <= 120 },
      { label: "Full Description (100–1000 characters)", pass: fullDesc.length >= 100 && fullDesc.length <= 1000 },
      { label: "Landscape Cover Image (16:9 JPG/PNG)", pass: Boolean(wiz.assets.thumb.dataUrl) },
      { label: "Square Icon (1:1 JPG/PNG)", pass: Boolean(wiz.assets.icon.dataUrl) },
      { label: "Portrait Cover Image (2:3 JPG/PNG)", pass: Boolean(wiz.assets.portrait.dataUrl) },
      { label: `Gameplay Screenshots (3–5 required, currently ${shotCount})`, pass: shotCount >= 3 && shotCount <= 5 },
    ];
  }

  function renderChecklist() {
    const list = getChecklist();
    $("wiz-checklist").innerHTML = list
      .map((item) => `<li class="${item.pass ? "pass" : "fail"}"><span>${item.pass ? "✓" : "✕"}</span><span>${escapeHtml(item.label)}</span></li>`)
      .join("");
    return list;
  }

  function goToStep(stepNum) {
    wiz.step = Math.max(1, Math.min(4, stepNum));
    document.querySelectorAll(".wiz-panel").forEach((p) => {
      p.classList.toggle("hidden", Number(p.dataset.wizPanel) !== wiz.step);
    });
    document.querySelectorAll(".wiz-step").forEach((b) => {
      const n = Number(b.dataset.wizStep);
      b.classList.toggle("active", n === wiz.step);
      b.classList.toggle("done", n < wiz.step);
    });
    $("wiz-prev-btn").style.visibility = wiz.step === 1 ? "hidden" : "visible";
    $("wiz-next-btn").classList.toggle("hidden", wiz.step === 4);
    $("upload-submit-btn").classList.toggle("hidden", wiz.step !== 4);
    $("upload-error").classList.add("hidden");

    if (wiz.step === 2) buildQaPreview();
    if (wiz.step === 4) renderChecklist();
  }

  function setSource(src) {
    wiz.source = src;
    document.querySelectorAll("#source-switch .source-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.source === src);
    });
    $("source-file-panel").classList.toggle("hidden", src !== "file");
    $("source-folder-panel").classList.toggle("hidden", src !== "folder");
    $("source-url-panel").classList.toggle("hidden", src !== "url");
    updateBuildSummary();
  }

  // ==================== DRAFT AUTO-SAVE ====================
  function collectFormPayload() {
    const progressSave = document.querySelector("input[name='progress-save']:checked")?.value || "None";
    const visibility = document.querySelector("input[name='game-visibility']:checked")?.value || "Pending Review";
    const tags = $("game-tags-input")
      .value.split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 10);

    return {
      title: $("game-title-input").value.trim(),
      engine: $("game-engine-input").value,
      slug: $("game-slug-input").value.trim() || makeSlug($("game-title-input").value),
      sourceType: wiz.source === "url" ? "url" : "file",
      gameUrl: $("game-url-input").value.trim(),
      progressSave,
      features: {
        mobile: $("feat-mobile").checked,
        multiplayer: $("feat-multiplayer").checked,
        audioMute: $("feat-mute").checked,
        allowDistribution: $("feat-distribute").checked,
      },
      orientation: $("game-orientation-input").value,
      viewportW: Number($("game-width-input").value) || 1280,
      viewportH: Number($("game-height-input").value) || 720,
      category: $("game-category-input").value,
      tags,
      shortDescription: $("game-short-desc-input").value.trim(),
      description: $("game-desc-input").value.trim(),
      controls: $("game-controls-input").value.trim(),
      videoUrl: $("game-video-input").value.trim(),
      releaseNotes: $("game-release-notes-input").value.trim(),
      aiDisclosure: {
        graphics: $("ai-graphics").checked,
        code: $("ai-code").checked,
        sounds: $("ai-sounds").checked,
        text: $("ai-text").checked,
        note: $("ai-note-input").value.trim(),
      },
      status: visibility,
      buildSize: wiz.buildSize,
      indexHtmlText: wiz.indexHtmlText,
      buildFiles: wiz.buildFiles,
      assets: wiz.assets,
    };
  }

  let draftTimer = null;
  function saveDraftAuto() {
    if (wiz.editingGame) return;
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      try {
        const data = {
          title: $("game-title-input").value,
          engine: $("game-engine-input").value,
          slug: $("game-slug-input").value,
          category: $("game-category-input").value,
          tags: $("game-tags-input").value,
          shortDescription: $("game-short-desc-input").value,
          description: $("game-desc-input").value,
          controls: $("game-controls-input").value,
          videoUrl: $("game-video-input").value,
          releaseNotes: $("game-release-notes-input").value,
          gameUrl: $("game-url-input").value,
          orientation: $("game-orientation-input").value,
          viewportW: $("game-width-input").value,
          viewportH: $("game-height-input").value,
        };
        localStorage.setItem(DRAFT_KEY, JSON.stringify(data));
        const st = $("wizard-autosave-status");
        if (st) st.textContent = "Draft auto-saved • " + new Date().toLocaleTimeString();
      } catch {
        // ignore storage errors
      }
    }, 350);
  }

  function restoreDraftIfEmpty() {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const d = JSON.parse(raw);
      if (d.title) $("game-title-input").value = d.title;
      if (d.engine) $("game-engine-input").value = d.engine;
      if (d.slug) $("game-slug-input").value = d.slug;
      if (d.category) $("game-category-input").value = d.category;
      if (d.tags) $("game-tags-input").value = d.tags;
      if (d.shortDescription) $("game-short-desc-input").value = d.shortDescription;
      if (d.description) $("game-desc-input").value = d.description;
      if (d.controls) $("game-controls-input").value = d.controls;
      if (d.videoUrl) $("game-video-input").value = d.videoUrl;
      if (d.releaseNotes) $("game-release-notes-input").value = d.releaseNotes;
      if (d.gameUrl) $("game-url-input").value = d.gameUrl;
      if (d.orientation) $("game-orientation-input").value = d.orientation;
      if (d.viewportW) $("game-width-input").value = d.viewportW;
      if (d.viewportH) $("game-height-input").value = d.viewportH;
    } catch {
      // ignore
    }
  }

  function clearSavedDraft() {
    localStorage.removeItem(DRAFT_KEY);
  }

  function resetWizard(editGame = null) {
    revokeQaBlobs();
    $("upload-form").reset();
    $("upload-error").classList.add("hidden");
    wiz.editingGame = editGame;
    wiz.buildFiles = [];
    wiz.buildSize = 0;
    wiz.indexHtmlText = "";
    wiz.qaLogs = [];
    wiz.qaWarnings = [];
    wiz.assets = {
      thumb: { dataUrl: "", file: null, w: 0, h: 0 },
      icon: { dataUrl: "", file: null, w: 0, h: 0 },
      portrait: { dataUrl: "", file: null, w: 0, h: 0 },
      screenshots: Array.from({ length: 5 }, () => ({ dataUrl: "", file: null })),
    };

    $("game-file-label").textContent = "Click or drag & drop .html or .zip build";
    $("folder-file-label").textContent = "Include index.html, CSS, JS, images, and audio files.";

    if (editGame) {
      $("edit-game-id").value = editGame.id;
      $("upload-modal-title").textContent = "Edit Game Submission";
      $("game-title-input").value = editGame.title || "";
      $("game-engine-input").value = editGame.engine || "HTML5";
      $("game-slug-input").value = editGame.slug || editGame.id;
      $("game-category-input").value = editGame.category || "Arcade";
      $("game-tags-input").value = (editGame.tags || []).join(", ");
      $("game-short-desc-input").value = editGame.shortDescription || "";
      $("game-desc-input").value = editGame.description || "";
      $("game-controls-input").value = editGame.controls || "";
      $("game-video-input").value = editGame.videoUrl || "";
      $("game-release-notes-input").value = editGame.releaseNotes || "";
      $("game-orientation-input").value = editGame.orientation || "Landscape";
      $("game-width-input").value = editGame.viewportW || 1280;
      $("game-height-input").value = editGame.viewportH || 720;
      setSource(editGame.sourceType === "url" ? "url" : "file");
      if (editGame.sourceType === "url") $("game-url-input").value = editGame.gameUrl || "";
      if (editGame.thumbnailDataUrl) wiz.assets.thumb.dataUrl = editGame.thumbnailDataUrl;
      if (editGame.iconUrl) wiz.assets.icon.dataUrl = editGame.iconUrl;
      if (editGame.portraitCoverUrl) wiz.assets.portrait.dataUrl = editGame.portraitCoverUrl;
      const shots = Array.isArray(editGame.screenshots) ? editGame.screenshots : [];
      shots.slice(0, 5).forEach((url, i) => {
        if (url) wiz.assets.screenshots[i].dataUrl = url;
      });
      const st = editGame.status || "Pending Review";
      const radio = document.querySelector(`input[name='game-visibility'][value='${st}']`);
      if (radio) radio.checked = true;
      $("wizard-autosave-status").textContent = "Editing existing game";
    } else {
      $("edit-game-id").value = "";
      $("upload-modal-title").textContent = "Submit a Game";
      setSource("file");
      restoreDraftIfEmpty();
      if (!$("game-slug-input").value) {
        $("game-slug-input").value = makeSlug($("game-title-input").value || "game");
      }
      $("wizard-autosave-status").textContent = "Draft auto-save enabled";
    }

    renderAssetPreviews();
    updateBuildSummary();
    updateCounters();
    goToStep(1);
  }

  function showError(msg) {
    const el = $("upload-error");
    el.textContent = msg;
    el.classList.remove("hidden");
  }

  function initWizardEvents() {
    // Stepper navigation
    document.querySelectorAll(".wiz-step").forEach((btn) =>
      btn.addEventListener("click", () => goToStep(Number(btn.dataset.wizStep)))
    );
    $("wiz-prev-btn").addEventListener("click", () => goToStep(wiz.step - 1));
    $("wiz-next-btn").addEventListener("click", () => goToStep(wiz.step + 1));

    // Title auto-slug & counters
    $("game-title-input").addEventListener("input", () => {
      if (!wiz.editingGame) {
        $("game-slug-input").value = makeSlug($("game-title-input").value);
      }
      updateCounters();
      saveDraftAuto();
    });
    $("copy-slug-btn").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText($("game-slug-input").value);
        if (global.showToast) global.showToast("Game ID copied!", "success");
      } catch {
        // ignore
      }
    });

    [
      "game-engine-input",
      "game-category-input",
      "game-tags-input",
      "game-short-desc-input",
      "game-desc-input",
      "game-controls-input",
      "game-video-input",
      "game-release-notes-input",
      "game-url-input",
      "game-orientation-input",
      "game-width-input",
      "game-height-input",
    ].forEach((id) => {
      const el = $(id);
      if (el) {
        el.addEventListener("input", () => {
          updateCounters();
          updateBuildSummary();
          saveDraftAuto();
        });
      }
    });

    // Source tabs
    document.querySelectorAll("#source-switch .source-tab").forEach((btn) =>
      btn.addEventListener("click", () => setSource(btn.dataset.source))
    );

    // Single HTML / ZIP upload
    const handleSingleOrZip = async (file) => {
      if (!file) return;
      try {
        $("upload-error").classList.add("hidden");
        const ext = getExt(file.name);
        if (ext === "zip") await ingestZip(file);
        else if (ext === "html" || ext === "htm") await ingestSingleHtml(file);
        else throw new Error("Unsupported file type. Upload a .html or .zip file.");
      } catch (err) {
        showError(err.message || "Could not process build file.");
      }
    };
    $("game-file-input").addEventListener("change", (e) => handleSingleOrZip(e.target.files[0]));

    const dz = $("game-dropzone");
    dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("dragover"); });
    dz.addEventListener("dragleave", () => dz.classList.remove("dragover"));
    dz.addEventListener("drop", (e) => {
      e.preventDefault();
      dz.classList.remove("dragover");
      if (e.dataTransfer.files.length) handleSingleOrZip(e.dataTransfer.files[0]);
    });

    // Folder / Multi-file upload
    const handleMulti = async (files) => {
      try {
        $("upload-error").classList.add("hidden");
        await ingestFileList(files);
      } catch (err) {
        showError(err.message || "Could not process folder.");
      }
    };
    $("game-folder-input").addEventListener("change", (e) => handleMulti(e.target.files));
    $("game-multi-input").addEventListener("change", (e) => handleMulti(e.target.files));

    // QA controls
    $("qa-restart-btn").addEventListener("click", buildQaPreview);
    $("qa-fullscreen-btn").addEventListener("click", () => {
      const stage = $("qa-stage-inner");
      if (!document.fullscreenElement) stage.requestFullscreen?.().catch(() => {});
      else document.exitFullscreen?.().catch(() => {});
    });
    $("qa-toggle-mobile").addEventListener("change", (e) => {
      $("qa-stage-inner").classList.toggle("mobile-sim", e.target.checked);
    });
    $("qa-toggle-mute").addEventListener("change", buildQaPreview);
    $("qa-toggle-sdk").addEventListener("change", buildQaPreview);

    document.querySelectorAll(".qa-log-tab").forEach((tab) =>
      tab.addEventListener("click", () => {
        document.querySelectorAll(".qa-log-tab").forEach((t) => t.classList.toggle("active", t === tab));
        const which = tab.dataset.qaTab;
        $("qa-console-pane").classList.toggle("hidden", which !== "console");
        $("qa-warnings-pane").classList.toggle("hidden", which !== "warnings");
      })
    );

    window.addEventListener("message", (event) => {
      const d = event.data;
      if (d && d.source === "ZORQADE_QA") {
        pushQaLog(d.level || "log", d.msg || "");
      }
    });

    // Cover / Icon / Portrait image inputs
    $("game-thumb-input").addEventListener("change", (e) => {
      validateAndLoadImage(
        e.target.files[0],
        (res) => { wiz.assets.thumb = res; renderAssetPreviews(); $("upload-error").classList.add("hidden"); },
        (err) => showError(err)
      );
    });
    $("clear-thumb-btn").addEventListener("click", () => {
      wiz.assets.thumb = { dataUrl: "", file: null, w: 0, h: 0 };
      $("game-thumb-input").value = "";
      renderAssetPreviews();
    });

    $("game-icon-input").addEventListener("change", (e) => {
      validateAndLoadImage(
        e.target.files[0],
        (res) => { wiz.assets.icon = res; renderAssetPreviews(); $("upload-error").classList.add("hidden"); },
        (err) => showError(err)
      );
    });
    $("clear-icon-btn").addEventListener("click", () => {
      wiz.assets.icon = { dataUrl: "", file: null, w: 0, h: 0 };
      $("game-icon-input").value = "";
      renderAssetPreviews();
    });

    $("game-portrait-input").addEventListener("change", (e) => {
      validateAndLoadImage(
        e.target.files[0],
        (res) => { wiz.assets.portrait = res; renderAssetPreviews(); $("upload-error").classList.add("hidden"); },
        (err) => showError(err)
      );
    });
    $("clear-portrait-btn").addEventListener("click", () => {
      wiz.assets.portrait = { dataUrl: "", file: null, w: 0, h: 0 };
      $("game-portrait-input").value = "";
      renderAssetPreviews();
    });

    // 5 Gameplay Screenshots slots
    document.querySelectorAll("[data-ss-index]").forEach((inp) => {
      inp.addEventListener("change", (e) => {
        const idx = Number(inp.dataset.ssIndex);
        validateAndLoadImage(
          e.target.files[0],
          (res) => { wiz.assets.screenshots[idx] = res; renderAssetPreviews(); $("upload-error").classList.add("hidden"); },
          (err) => showError(err)
        );
      });
    });
    document.querySelectorAll("[data-ss-clear]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.ssClear);
        wiz.assets.screenshots[idx] = { dataUrl: "", file: null };
        const inp = $(`ss-input-${idx}`);
        if (inp) inp.value = "";
        renderAssetPreviews();
      });
    });
  }

  global.ZorqadeWizard = {
    init: initWizardEvents,
    reset: resetWizard,
    collectPayload: collectFormPayload,
    getChecklist,
    renderChecklist,
    clearSavedDraft,
    revokeQaBlobs,
    goToStep,
    showError,
  };
})(window);
