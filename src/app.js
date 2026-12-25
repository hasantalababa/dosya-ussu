/* ==========================================================================
 * Dosya Üssü — Main UI Controller
 * Zero Unicode/Emoji UI icons (crisp inline SVGs only)
 * Lazy-loads pdf-engine.min.js only when PDF tab / Image→PDF is invoked.
 * ========================================================================== */

(function () {
  "use strict";

  const $ = (sel, ctx) => (ctx || document).querySelector(sel);
  const $$ = (sel, ctx) => Array.from((ctx || document).querySelectorAll(sel));

  /* ------------------------------------------------------------------------
   * Inline SVG Icon Library (Zero Unicode/Emoji!)
   * ------------------------------------------------------------------------ */
  const ICONS = {
    download: '<svg class="ui-ico ui-ico--sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>',
    share: '<svg class="ui-ico ui-ico--sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" x2="15.42" y1="13.51" y2="17.49"/><line x1="15.41" x2="8.59" y1="6.51" y2="10.49"/></svg>',
    compare: '<svg class="ui-ico ui-ico--sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18"/><path d="m8 8-4 4 4 4"/><path d="m16 16 4-4-4-4"/></svg>',
    trash: '<svg class="ui-ico ui-ico--sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>',
    up: '<svg class="ui-ico ui-ico--sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>',
    down: '<svg class="ui-ico ui-ico--sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
    file: '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/></svg>',
    shield: '<svg class="ui-ico ui-ico--sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/></svg>',
    copy: '<svg class="ui-ico ui-ico--sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>'
  };

  /* ------------------------------------------------------------------------
   * Utilities
   * ------------------------------------------------------------------------ */
  function fmtBytes(bytes) {
    const b = Math.max(0, Number(bytes) || 0);
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(b < 10240 ? 1 : 0)} KB`;
    return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  }

  function escHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function haptic(ms) {
    try {
      if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) {
        navigator.vibrate(ms || 8);
      }
    } catch (_) {}
  }

  let toastTimer = null;
  function showToast(msg, actionLabel, onAction) {
    const el = $("#toast");
    if (!el) return;
    clearTimeout(toastTimer);
    el.innerHTML = "";
    const span = document.createElement("span");
    span.textContent = msg;
    el.appendChild(span);
    if (actionLabel && typeof onAction === "function") {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn-primary btn-sm";
      btn.style.padding = "4px 10px";
      btn.textContent = actionLabel;
      btn.addEventListener("click", () => {
        el.classList.remove("is-open");
        onAction();
      });
      el.appendChild(btn);
    }
    el.classList.add("is-open");
    toastTimer = setTimeout(() => el.classList.remove("is-open"), actionLabel ? 8000 : 2800);
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function shareBlob(blob, filename) {
    try {
      const file = new File([blob], filename, { type: blob.type || "application/octet-stream" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: filename });
        return;
      }
    } catch (err) {
      if (err && err.name === "AbortError") return;
    }
    downloadBlob(blob, filename);
    showToast("Paylaşım desteklenmiyor; dosya indirildi.");
  }

  // Lifetime savings counter in localStorage
  function recordSavings(savedBytes, fileCount) {
    try {
      const raw = localStorage.getItem("du_stats_v1");
      const data = raw ? JSON.parse(raw) : { saved: 0, count: 0 };
      if (savedBytes > 0) data.saved += savedBytes;
      data.count += fileCount || 1;
      localStorage.setItem("du_stats_v1", JSON.stringify(data));
      renderLifetimeStats();
    } catch (_) {}
  }

  function renderLifetimeStats() {
    const el = $("#stat-lifetime-saved");
    if (!el) return;
    try {
      const raw = localStorage.getItem("du_stats_v1");
      const data = raw ? JSON.parse(raw) : { saved: 0, count: 0 };
      el.textContent = `${fmtBytes(data.saved)} (${data.count} dosya)`;
    } catch (_) {}
  }

  /* ------------------------------------------------------------------------
   * Lazy-Load PDF Engine
   * ------------------------------------------------------------------------ */
  let pdfEnginePromise = null;
  function ensurePdfEngine() {
    if (window.DosyaPdf) return Promise.resolve(window.DosyaPdf);
    if (pdfEnginePromise) return pdfEnginePromise;
    pdfEnginePromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "./pdf-engine.min.js?v=1";
      s.async = true;
      s.onload = () => (window.DosyaPdf ? resolve(window.DosyaPdf) : reject(new Error("PDF motoru yüklenemedi.")));
      s.onerror = () => {
        pdfEnginePromise = null;
        reject(new Error("PDF motoru dosyası alınamadı."));
      };
      document.head.appendChild(s);
    });
    return pdfEnginePromise;
  }

  /* ------------------------------------------------------------------------
   * Theme & Palette Controller
   * ------------------------------------------------------------------------ */
  const THEME_COLORS = {
    ikon: { light: "#F5F7FC", dark: "#0D1118" },
    editorial: { light: "#EFE8DB", dark: "#171412" },
    orman: { light: "#F1F6F3", dark: "#0D1511" },
    okyanus: { light: "#F0F6FA", dark: "#0B131B" }
  };

  function applyTheme(palette, theme) {
    const r = document.documentElement;
    if (palette) {
      r.dataset.palette = palette;
      try { localStorage.setItem("du_palette_v1", palette); } catch (_) {}
    }
    if (theme) {
      r.dataset.theme = theme;
      try { localStorage.setItem("du_theme_v1", theme); } catch (_) {}
    }
    const curP = r.dataset.palette || "ikon";
    const curT = r.dataset.theme || "light";
    const meta = $("#meta-theme-color");
    if (meta && THEME_COLORS[curP]) meta.content = THEME_COLORS[curP][curT];

    $("#ico-theme-sun").classList.toggle("hidden", curT === "dark");
    $("#ico-theme-moon").classList.toggle("hidden", curT !== "dark");

    $$("[data-set-theme]").forEach((b) => {
      b.dataset.active = String(b.dataset.setTheme === curT);
    });
    $$("[data-set-palette]").forEach((b) => {
      b.dataset.active = String(b.dataset.setPalette === curP);
    });
  }

  /* ------------------------------------------------------------------------
   * 3-Tab Navigation + Draggable Glass Capsule (Spring + Haptic)
   * ------------------------------------------------------------------------ */
  const TABS = ["pdf", "image", "archive"];
  let activeTabIdx = 1; // Center = Görsel

  function setActiveTab(tabName, silent) {
    const idx = TABS.indexOf(tabName);
    if (idx === -1) return;
    activeTabIdx = idx;

    $$(".view-panel").forEach((p) => {
      p.dataset.active = String(p.id === `view-${tabName}`);
    });
    $$(".desktop-nav-btn").forEach((b) => {
      b.dataset.active = String(b.dataset.tab === tabName);
    });
    $$(".capsule-btn").forEach((b) => {
      b.dataset.active = String(b.dataset.tab === tabName);
    });
    const pill = $("#capsule-pill");
    if (pill) pill.style.transform = `translateX(${idx * 100}%)`;

    if (tabName === "pdf") {
      ensurePdfEngine().catch(() => {});
    }
    if (!silent) haptic(8);
  }

  function initGlassCapsuleDrag() {
    const capsule = $("#glass-capsule");
    const pill = $("#capsule-pill");
    if (!capsule || !pill) return;

    let dragging = false;
    let moved = false;
    let pointerId = null;
    let startX = 0;
    let startTab = null;
    let suppressClickUntil = 0;

    function tabAtClientX(clientX) {
      const rect = capsule.getBoundingClientRect();
      const segW = (rect.width - 10) / 3;
      const idx = Math.max(0, Math.min(2, Math.floor((clientX - rect.left - 5) / segW)));
      return TABS[idx];
    }

    capsule.addEventListener("pointerdown", (e) => {
      dragging = true;
      moved = false;
      pointerId = e.pointerId;
      startX = e.clientX;
      const btn = e.target.closest(".capsule-btn");
      startTab = (btn && btn.dataset.tab) || tabAtClientX(e.clientX);
    });

    capsule.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      if (!moved && Math.abs(e.clientX - startX) > 8) {
        moved = true;
        capsule.classList.add("is-dragging");
        try { capsule.setPointerCapture(pointerId); } catch (_) {}
      }
      if (!moved) return;
      const rect = capsule.getBoundingClientRect();
      const innerW = rect.width - 10;
      const segW = innerW / 3;
      const rel = Math.max(0, Math.min(innerW - segW, e.clientX - rect.left - 5 - segW / 2));
      const pct = (rel / segW) * 100;
      pill.style.transform = `translateX(${pct}%)`;
      const hovered = Math.max(0, Math.min(2, Math.round(rel / segW)));
      if (hovered !== activeTabIdx) {
        activeTabIdx = hovered;
        haptic(6);
        $$(".capsule-btn").forEach((b, i) => {
          b.dataset.active = String(i === hovered);
        });
      }
    });

    const finishDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      capsule.classList.remove("is-dragging");
      try {
        if (pointerId !== null && capsule.hasPointerCapture(pointerId)) {
          capsule.releasePointerCapture(pointerId);
        }
      } catch (_) {}
      pointerId = null;

      if (moved) {
        suppressClickUntil = Date.now() + 300;
        setActiveTab(TABS[activeTabIdx], true);
      } else {
        suppressClickUntil = Date.now() + 300;
        const tappedTab = startTab || tabAtClientX(e.clientX);
        if (tappedTab) setActiveTab(tappedTab);
      }
      startTab = null;
    };

    capsule.addEventListener("pointerup", finishDrag);
    capsule.addEventListener("pointercancel", () => {
      dragging = false;
      moved = false;
      startTab = null;
      capsule.classList.remove("is-dragging");
      setActiveTab(TABS[activeTabIdx], true);
    });
    capsule.addEventListener("click", (e) => {
      if (Date.now() < suppressClickUntil) return;
      const btn = e.target.closest(".capsule-btn");
      if (btn && btn.dataset.tab) setActiveTab(btn.dataset.tab);
    });
  }

  /* ------------------------------------------------------------------------
   * Reusable Dropzone Binder
   * ------------------------------------------------------------------------ */
  function bindDropzone(zoneEl, inputEl, onFiles) {
    if (!zoneEl || !inputEl) return;
    zoneEl.addEventListener("click", (e) => {
      if (e.target.closest("#btn-img-paste")) return;
      inputEl.click();
    });
    zoneEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        inputEl.click();
      }
    });
    inputEl.addEventListener("change", () => {
      if (inputEl.files && inputEl.files.length) {
        onFiles(Array.from(inputEl.files));
        inputEl.value = "";
      }
    });
    zoneEl.addEventListener("dragover", (e) => {
      e.preventDefault();
      zoneEl.classList.add("is-dragover");
    });
    zoneEl.addEventListener("dragleave", () => {
      zoneEl.classList.remove("is-dragover");
    });
    zoneEl.addEventListener("drop", (e) => {
      e.preventDefault();
      zoneEl.classList.remove("is-dragover");
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        onFiles(Array.from(e.dataTransfer.files));
      }
    });
  }

  /* ========================================================================
   * TAB 1: IMAGE STUDIO CONTROLLER
   * ======================================================================== */
  const imgState = {
    items: [], // [{ id, file, origUrl, outUrl, result, error }]
    opts: {
      format: "auto",
      mode: "quality",
      quality: 0.80,
      targetVal: 200,
      targetUnit: "kb",
      resizeMode: "none",
      maxEdge: 1920,
      percent: 75,
      width: null,
      height: null,
      rotate: 0,
      flipH: false,
      bgColor: "#FFFFFF",
      pngLossy: true,
      docMode: false
    },
    processing: false
  };

  const FORMAT_LABELS = {
    auto: "Akıllı En Küçük",
    jpeg: "JPG (Evrensel)",
    webp: "WebP (Modern & Hafif)",
    png: "PNG (Şeffaf / Keskin)",
    avif: "AVIF (Yeni Nesil)",
    ico: "ICO (Simge 128px)"
  };

  function getImageOptions() {
    const o = imgState.opts;
    const targetKB = o.targetUnit === "mb" ? Math.round(o.targetVal * 1024) : Math.round(o.targetVal);
    return {
      format: o.format,
      mode: o.mode,
      quality: o.quality,
      targetKB,
      resizeMode: o.resizeMode,
      maxEdge: Number($("#img-maxedge-input").value) || o.maxEdge,
      percent: Number($("#img-pct-input").value) || o.percent,
      width: Number($("#img-w-input").value) || null,
      height: Number($("#img-h-input").value) || null,
      rotate: o.rotate,
      flipH: o.flipH,
      bgColor: $("#img-bg-color").value || "#FFFFFF",
      pngLossy: $("#chk-png-lossy").checked,
      docMode: $("#chk-doc-mode").checked,
      icoSize: 128
    };
  }

  function updateTargetPreview() {
    const o = imgState.opts;
    const label = o.targetUnit === "mb" ? `${o.targetVal} MB` : `${o.targetVal} KB`;
    $("#img-target-preview").textContent = `En fazla ${label}`;
  }

  async function processImageItems(targetItems) {
    if (!targetItems.length || imgState.processing) return;
    imgState.processing = true;
    const prog = $("#img-progress");
    const progText = $("#img-progress-text");
    const progPct = $("#img-progress-pct");
    const progFill = $("#img-progress-fill");
    prog.classList.remove("hidden");

    const opts = getImageOptions();
    let totalSavedThisRun = 0;

    for (let i = 0; i < targetItems.length; i++) {
      const item = targetItems[i];
      const pct = Math.round(((i) / targetItems.length) * 100);
      progText.textContent = `İşleniyor (${i + 1}/${targetItems.length}): ${item.file.name}`;
      progPct.textContent = `%${pct}`;
      progFill.style.width = `${pct}%`;

      try {
        const res = await window.DosyaImage.processImage(item.file, opts);
        if (item.outUrl) URL.revokeObjectURL(item.outUrl);
        item.result = res;
        item.outUrl = URL.createObjectURL(res.blob);
        item.error = null;
        if (res.savedBytes > 0) totalSavedThisRun += res.savedBytes;
      } catch (err) {
        item.error = (err && err.message) || "İşlenemedi";
      }
      renderImageResults();
    }

    progPct.textContent = "%100";
    progFill.style.width = "100%";
    setTimeout(() => prog.classList.add("hidden"), 320);
    imgState.processing = false;

    if (totalSavedThisRun > 0) {
      recordSavings(totalSavedThisRun, targetItems.length);
    }
    haptic(12);
  }

  function addImageFiles(fileList) {
    const valid = fileList.filter(
      (f) => f.type.startsWith("image/") || /\.(heic|heif|avif|webp|svg|png|jpe?g|gif|bmp)$/i.test(f.name)
    );
    if (!valid.length) {
      showToast("Geçerli bir görsel dosyası bulunamadı.");
      return;
    }
    const newItems = valid.map((file) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      file,
      origUrl: URL.createObjectURL(file),
      outUrl: "",
      result: null,
      error: null
    }));
    imgState.items.push(...newItems);
    renderImageResults();
    processImageItems(newItems);
  }

  function renderImageResults() {
    const listEl = $("#img-results");
    const sumEl = $("#img-summary");
    const done = imgState.items.filter((x) => x.result);

    if (imgState.items.length === 0) {
      sumEl.classList.add("hidden");
      listEl.innerHTML = "";
      return;
    }

    sumEl.classList.remove("hidden");
    const totalOrig = done.reduce((acc, x) => acc + x.result.originalSize, 0);
    const totalOut = done.reduce((acc, x) => acc + x.result.outputSize, 0);
    const diff = totalOrig - totalOut;
    const pct = totalOrig > 0 ? (diff / totalOrig) * 100 : 0;

    $("#sum-count").textContent = String(imgState.items.length);
    $("#sum-sizes").textContent = `${fmtBytes(totalOrig)} → ${fmtBytes(totalOut)}`;
    const savedEl = $("#sum-saved");
    savedEl.textContent = diff >= 0 ? `-%${pct.toFixed(1)} (${fmtBytes(diff)})` : `+%${Math.abs(pct).toFixed(1)}`;
    savedEl.classList.toggle("metric-val--good", diff >= 0);

    listEl.innerHTML = imgState.items
      .map((item) => {
        if (item.error) {
          return `
            <div class="file-card" data-id="${item.id}">
              <div class="file-thumb">${ICONS.file}</div>
              <div class="file-info">
                <div class="file-name">${escHtml(item.file.name)}</div>
                <div class="file-meta"><span class="badge badge--warn">${escHtml(item.error)}</span></div>
              </div>
              <div class="file-actions">
                <button type="button" class="icon-btn icon-btn--sm" data-act="remove" data-id="${item.id}" title="Kaldır">${ICONS.trash}</button>
              </div>
            </div>`;
        }
        if (!item.result) {
          return `
            <div class="file-card" data-id="${item.id}">
              <div class="file-thumb"><img src="${item.origUrl}" alt="" /></div>
              <div class="file-info">
                <div class="file-name">${escHtml(item.file.name)}</div>
                <div class="file-meta"><span class="badge badge--neutral">Sıkıştırılıyor...</span></div>
              </div>
            </div>`;
        }
        const r = item.result;
        const pctStr = r.savedBytes >= 0 ? `-%${r.savedPct.toFixed(1)}` : `+%${Math.abs(r.savedPct).toFixed(1)}`;
        const badgeCls = r.savedBytes >= 0 ? "badge--good" : "badge--warn";
        const exifBadge = r.exif && r.exif.hasGps
          ? `<span class="badge badge--accent">${ICONS.shield}<span>GPS Silindi</span></span>`
          : r.exif && r.exif.hasExif
            ? `<span class="badge badge--neutral">${ICONS.shield}<span>EXIF Temiz</span></span>`
            : "";
        return `
          <div class="file-card" data-id="${item.id}">
            <div class="file-thumb" data-act="compare" data-id="${item.id}" title="Önce / Sonra karşılaştır">
              <img src="${item.outUrl}" alt="${escHtml(r.outputName)}" loading="lazy" />
            </div>
            <div class="file-info">
              <div class="file-name" title="${escHtml(r.outputName)}">${escHtml(r.outputName)}</div>
              <div class="file-meta num">
                <span>${fmtBytes(r.originalSize)} → <strong>${fmtBytes(r.outputSize)}</strong></span>
                <span class="badge ${badgeCls}">${pctStr}</span>
                <span class="badge badge--neutral">${r.format.toUpperCase()}</span>
                <span>${r.outputWidth}×${r.outputHeight}</span>
                ${exifBadge}
              </div>
            </div>
            <div class="file-actions">
              <button type="button" class="icon-btn icon-btn--sm" data-act="compare" data-id="${item.id}" title="Karşılaştır">${ICONS.compare}</button>
              <button type="button" class="icon-btn icon-btn--sm" data-act="share" data-id="${item.id}" title="Paylaş">${ICONS.share}</button>
              <button type="button" class="icon-btn icon-btn--sm" data-act="download" data-id="${item.id}" title="İndir">${ICONS.download}</button>
              <button type="button" class="icon-btn icon-btn--sm" data-act="remove" data-id="${item.id}" title="Sil">${ICONS.trash}</button>
            </div>
          </div>`;
      })
      .join("");
  }

  /* Before / After Compare Modal */
  let compareItem = null;
  function openCompareModal(item) {
    if (!item || !item.result) return;
    compareItem = item;
    const r = item.result;
    $("#compare-title").textContent = r.outputName;
    $("#compare-sub").textContent = `${fmtBytes(r.originalSize)} → ${fmtBytes(r.outputSize)} (${r.savedBytes >= 0 ? "-" : "+"}%${Math.abs(r.savedPct).toFixed(1)}) · ${r.outputWidth}×${r.outputHeight}`;
    $("#compare-img-before").src = item.origUrl;
    $("#compare-img-after").src = item.outUrl;
    $("#compare-tag-before").textContent = `Orijinal · ${fmtBytes(r.originalSize)}`;
    $("#compare-tag-after").textContent = `${r.format.toUpperCase()} · ${fmtBytes(r.outputSize)}`;
    setCompareSplit(50);
    setCompareZoom(1);
    $("#modal-compare").classList.remove("hidden");
  }

  function setCompareSplit(pct) {
    const p = Math.max(2, Math.min(98, pct));
    $("#compare-after-clip").style.clipPath = `inset(0 0 0 ${p}%)`;
    $("#compare-divider").style.left = `${p}%`;
    $("#compare-handle").style.left = `${p}%`;
  }

  function setCompareZoom(z) {
    $("#compare-img-before").style.transform = `scale(${z})`;
    $("#compare-img-after").style.transform = `scale(${z})`;
    $$("[data-zoom]").forEach((b) => {
      b.dataset.active = String(Number(b.dataset.zoom) === z);
    });
  }

  function initCompareSlider() {
    const stage = $("#compare-stage");
    let active = false;
    const updateFromClientX = (clientX) => {
      const rect = stage.getBoundingClientRect();
      const pct = ((clientX - rect.left) / rect.width) * 100;
      setCompareSplit(pct);
    };
    stage.addEventListener("pointerdown", (e) => {
      active = true;
      stage.setPointerCapture(e.pointerId);
      updateFromClientX(e.clientX);
    });
    stage.addEventListener("pointermove", (e) => {
      if (!active) return;
      updateFromClientX(e.clientX);
    });
    stage.addEventListener("pointerup", () => { active = false; });
    stage.addEventListener("pointercancel", () => { active = false; });
  }

  function initImageStudio() {
    window.DosyaImage.detectEncodeSupport().then((caps) => {
      const avifChip = $("#chip-avif");
      if (avifChip && !caps.avif) {
        avifChip.disabled = true;
        avifChip.title = "Bu tarayıcı AVIF kodlamasını desteklemiyor";
      }
      const statCaps = $("#stat-caps");
      if (statCaps) {
        const list = ["JPEG", "PNG (256-Renk)"];
        if (caps.webp) list.push("WebP");
        if (caps.avif) list.push("AVIF");
        if (window.DosyaZip.capabilities.deflateRaw) list.push("ZIP DEFLATE");
        if (window.DosyaZip.capabilities.gzip) list.push("GZIP");
        statCaps.textContent = list.join(" · ");
      }
    });

    bindDropzone($("#img-dropzone"), $("#img-file-input"), addImageFiles);
    $("#btn-img-pick").addEventListener("click", (e) => {
      e.stopPropagation();
      $("#img-file-input").click();
    });

    // Paste from clipboard (button + global Ctrl+V)
    $("#btn-img-paste").addEventListener("click", async (e) => {
      e.stopPropagation();
      try {
        if (!navigator.clipboard || !navigator.clipboard.read) {
          showToast("Doğrudan yapıştırmak için Ctrl+V kullanabilirsin.");
          return;
        }
        const items = await navigator.clipboard.read();
        const files = [];
        for (const ci of items) {
          const imgType = ci.types.find((t) => t.startsWith("image/"));
          if (imgType) {
            const blob = await ci.getType(imgType);
            const ext = imgType.split("/")[1] || "png";
            files.push(new File([blob], `pano-${Date.now()}.${ext}`, { type: imgType }));
          }
        }
        if (files.length) addImageFiles(files);
        else showToast("Panoda görsel bulunamadı.");
      } catch (_) {
        showToast("Pano izni verilmedi; Ctrl+V ile yapıştırabilirsin.");
      }
    });

    window.addEventListener("paste", (e) => {
      if (TABS[activeTabIdx] !== "image") return;
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      const files = [];
      for (const it of items) {
        if (it.kind === "file" && it.type.startsWith("image/")) {
          const f = it.getAsFile();
          if (f) files.push(f);
        }
      }
      if (files.length) addImageFiles(files);
    });

    // Format chips
    $("#img-format-chips").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-fmt]");
      if (!btn || btn.disabled) return;
      imgState.opts.format = btn.dataset.fmt;
      $$("[data-fmt]").forEach((b) => { b.dataset.active = String(b === btn); });
      $("#img-format-hint").textContent = FORMAT_LABELS[btn.dataset.fmt] || btn.dataset.fmt;
      haptic(6);
    });

    // Compression mode toggle
    $$("[data-img-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        imgState.opts.mode = btn.dataset.imgMode;
        $$("[data-img-mode]").forEach((b) => { b.dataset.active = String(b === btn); });
        $("#img-quality-box").classList.toggle("hidden", imgState.opts.mode !== "quality");
        $("#img-target-box").classList.toggle("hidden", imgState.opts.mode !== "target");
        haptic(6);
      });
    });

    // Quality slider & presets
    const qSlider = $("#img-quality-slider");
    qSlider.addEventListener("input", () => {
      const v = Number(qSlider.value);
      imgState.opts.quality = v / 100;
      $("#img-quality-val").textContent = `%${v}`;
      $$("[data-qpreset]").forEach((b) => { b.dataset.active = String(Number(b.dataset.qpreset) === v); });
    });

    $$("[data-qpreset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const v = Number(btn.dataset.qpreset);
        qSlider.value = String(v);
        imgState.opts.quality = v / 100;
        $("#img-quality-val").textContent = `%${v}`;
        $$("[data-qpreset]").forEach((b) => { b.dataset.active = String(b === btn); });
        haptic(6);
      });
    });

    // Target size presets & unit toggle
    $$("[data-tpreset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const kb = Number(btn.dataset.tpreset);
        if (kb >= 1024 && kb % 1024 === 0) {
          imgState.opts.targetUnit = "mb";
          imgState.opts.targetVal = kb / 1024;
        } else {
          imgState.opts.targetUnit = "kb";
          imgState.opts.targetVal = kb;
        }
        $("#img-target-num").value = String(imgState.opts.targetVal);
        $$("[data-tunit]").forEach((u) => { u.dataset.active = String(u.dataset.tunit === imgState.opts.targetUnit); });
        $$("[data-tpreset]").forEach((b) => { b.dataset.active = String(b === btn); });
        updateTargetPreview();
        haptic(6);
      });
    });

    $("#img-target-num").addEventListener("input", (e) => {
      imgState.opts.targetVal = Math.max(1, Number(e.target.value) || 200);
      $$("[data-tpreset]").forEach((b) => { b.dataset.active = "false"; });
      updateTargetPreview();
    });

    $$("[data-tunit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        imgState.opts.targetUnit = btn.dataset.tunit;
        $$("[data-tunit]").forEach((b) => { b.dataset.active = String(b === btn); });
        updateTargetPreview();
      });
    });

    // Resize options
    $("#img-resize-chips").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-rmode]");
      if (!btn) return;
      imgState.opts.resizeMode = btn.dataset.rmode;
      $$("[data-rmode]").forEach((b) => { b.dataset.active = String(b === btn); });
      $("#resize-maxedge-box").classList.toggle("hidden", btn.dataset.rmode !== "maxEdge");
      $("#resize-percent-box").classList.toggle("hidden", btn.dataset.rmode !== "percent");
      $("#resize-exact-box").classList.toggle("hidden", btn.dataset.rmode !== "exact");
    });

    $$("[data-edge]").forEach((btn) => {
      btn.addEventListener("click", () => {
        $("#img-maxedge-input").value = btn.dataset.edge;
        $$("[data-edge]").forEach((b) => { b.dataset.active = String(b === btn); });
      });
    });

    $$("[data-pct]").forEach((btn) => {
      btn.addEventListener("click", () => {
        $("#img-pct-input").value = btn.dataset.pct;
        $$("[data-pct]").forEach((b) => { b.dataset.active = String(b === btn); });
      });
    });

    // Rotate & flip
    $("#btn-img-rot").addEventListener("click", () => {
      imgState.opts.rotate = (imgState.opts.rotate + 90) % 360;
      $("#img-rot-label").textContent = `${imgState.opts.rotate}°${imgState.opts.flipH ? " · Çevrili" : ""}`;
      haptic(6);
    });
    $("#btn-img-flip").addEventListener("click", () => {
      imgState.opts.flipH = !imgState.opts.flipH;
      $("#img-rot-label").textContent = `${imgState.opts.rotate}°${imgState.opts.flipH ? " · Çevrili" : ""}`;
      haptic(6);
    });

    // Batch Actions
    $("#btn-img-reprocess").addEventListener("click", () => {
      if (!imgState.items.length) return;
      processImageItems(imgState.items);
    });

    $("#btn-img-zip").addEventListener("click", async () => {
      const done = imgState.items.filter((x) => x.result);
      if (!done.length) return;
      const entries = done.map((x) => ({ name: x.result.outputName, data: x.result.blob }));
      const zip = await window.DosyaZip.createZip(entries, { compress: false });
      downloadBlob(zip.blob, `dosya-ussu-${done.length}-gorsel.zip`);
      showToast(`${done.length} görsel ZIP olarak indirildi.`);
    });

    $("#btn-img-topdf").addEventListener("click", async () => {
      const done = imgState.items.filter((x) => x.result);
      if (!done.length) return;
      try {
        showToast("PDF hazırlanıyor...");
        const pdfEng = await ensurePdfEngine();
        const files = done.map((x) => new File([x.result.blob], x.result.outputName, { type: x.result.mime }));
        const out = await pdfEng.imagesToPdf(files, { pageSize: "a4", margin: 20, quality: 0.86 });
        downloadBlob(out.blob, out.outputName);
        showToast(`PDF indirildi (${fmtBytes(out.outputSize)}).`);
      } catch (err) {
        showToast(err.message || "PDF oluşturulamadı.");
      }
    });

    $("#btn-img-clear").addEventListener("click", () => {
      imgState.items.forEach((x) => {
        if (x.origUrl) URL.revokeObjectURL(x.origUrl);
        if (x.outUrl) URL.revokeObjectURL(x.outUrl);
      });
      imgState.items = [];
      renderImageResults();
      haptic(6);
    });

    // Delegated per-card actions
    $("#img-results").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-act]");
      if (!btn) return;
      const item = imgState.items.find((x) => x.id === btn.dataset.id);
      if (!item) return;
      const act = btn.dataset.act;
      if (act === "compare" && item.result) openCompareModal(item);
      else if (act === "download" && item.result) {
        downloadBlob(item.result.blob, item.result.outputName);
        showToast(`İndirildi: ${item.result.outputName}`);
      } else if (act === "share" && item.result) {
        shareBlob(item.result.blob, item.result.outputName);
      } else if (act === "remove") {
        if (item.origUrl) URL.revokeObjectURL(item.origUrl);
        if (item.outUrl) URL.revokeObjectURL(item.outUrl);
        imgState.items = imgState.items.filter((x) => x.id !== item.id);
        renderImageResults();
      }
    });

    // Compare Modal buttons
    initCompareSlider();
    $$("[data-zoom]").forEach((b) => b.addEventListener("click", () => setCompareZoom(Number(b.dataset.zoom))));
    $("#btn-compare-dl").addEventListener("click", () => {
      if (compareItem && compareItem.result) downloadBlob(compareItem.result.blob, compareItem.result.outputName);
    });
    $("#btn-compare-share").addEventListener("click", () => {
      if (compareItem && compareItem.result) shareBlob(compareItem.result.blob, compareItem.result.outputName);
    });
    $("#btn-close-compare").addEventListener("click", () => $("#modal-compare").classList.add("hidden"));
    $("#modal-compare").addEventListener("click", (e) => {
      if (e.target.id === "modal-compare") $("#modal-compare").classList.add("hidden");
    });
  }

  /* ========================================================================
   * TAB 2: PDF WORKSHOP CONTROLLER
   * ======================================================================== */
  function setPdfProgress(show, pct, text) {
    const box = $("#pdf-progress");
    if (!show) {
      box.classList.add("hidden");
      return;
    }
    box.classList.remove("hidden");
    $("#pdf-progress-text").textContent = text || "İşleniyor...";
    const p = Math.round((pct || 0) * 100);
    $("#pdf-progress-pct").textContent = `%${p}`;
    $("#pdf-progress-fill").style.width = `${p}%`;
  }

  function renderSingleOutputCard(container, opts) {
    const pctHtml = typeof opts.savedPct === "number"
      ? `<span class="badge ${opts.savedBytes >= 0 ? "badge--good" : "badge--warn"}">${opts.savedBytes >= 0 ? "-" : "+"}%${Math.abs(opts.savedPct).toFixed(1)}</span>`
      : "";
    const thumbHtml = opts.previewUrl
      ? `<div class="file-thumb"><img src="${opts.previewUrl}" alt="" /></div>`
      : `<div class="file-thumb">${ICONS.file}</div>`;
    container.innerHTML = `
      <div class="file-card">
        ${thumbHtml}
        <div class="file-info">
          <div class="file-name">${escHtml(opts.name)}</div>
          <div class="file-meta num">
            <span>${opts.sizeText}</span>
            ${pctHtml}
            ${opts.note ? `<span class="badge badge--neutral">${escHtml(opts.note)}</span>` : ""}
          </div>
        </div>
        <div class="file-actions">
          <button type="button" class="btn-secondary btn-sm js-out-share">${ICONS.share}<span>Paylaş</span></button>
          <button type="button" class="btn-primary btn-sm js-out-dl">${ICONS.download}<span>İndir</span></button>
        </div>
      </div>`;
    $(".js-out-dl", container).addEventListener("click", () => downloadBlob(opts.blob, opts.name));
    $(".js-out-share", container).addEventListener("click", () => shareBlob(opts.blob, opts.name));
  }

  function initPdfWorkshop() {
    // Subtool tabs
    $("#pdf-subtool-chips").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-pdftool]");
      if (!btn) return;
      const tool = btn.dataset.pdftool;
      $$("[data-pdftool]").forEach((b) => { b.dataset.active = String(b === btn); });
      $$("[data-pdftool-panel]").forEach((p) => { p.dataset.active = String(p.dataset.pdftoolPanel === tool); });
      haptic(6);
    });

    // 1. Compress PDF
    let pdfLevel = "balanced";
    $$("[data-pdf-level]").forEach((b) => {
      b.addEventListener("click", () => {
        pdfLevel = b.dataset.pdfLevel;
        $$("[data-pdf-level]").forEach((x) => { x.dataset.active = String(x === b); });
      });
    });

    bindDropzone($("#pdf-comp-drop"), $("#pdf-comp-input"), async (files) => {
      const file = files[0];
      if (!file) return;
      try {
        setPdfProgress(true, 0.05, "PDF motoru yükleniyor...");
        const pdfEng = await ensurePdfEngine();
        const res = await pdfEng.compressPdf(
          file,
          { level: pdfLevel, grayscale: $("#chk-pdf-gray").checked },
          (p, msg) => setPdfProgress(true, p, msg)
        );
        renderSingleOutputCard($("#pdf-comp-result"), {
          name: res.outputName,
          blob: res.blob,
          previewUrl: res.previewUrl,
          sizeText: `${fmtBytes(res.originalSize)} → ${fmtBytes(res.outputSize)} (${res.pageCount} sayfa)`,
          savedBytes: res.savedBytes,
          savedPct: res.savedPct,
          note: res.methodNote
        });
        if (res.savedBytes > 0) recordSavings(res.savedBytes, 1);
        showToast("PDF sıkıştırma tamamlandı.");
      } catch (err) {
        showToast(err.message || "PDF sıkıştırılamadı.");
      } finally {
        setTimeout(() => setPdfProgress(false), 350);
      }
    });

    // 2. Images -> PDF
    let i2pFiles = [];
    let i2pPageSize = "a4";
    $$("[data-i2p-size]").forEach((b) => {
      b.addEventListener("click", () => {
        i2pPageSize = b.dataset.i2pSize;
        $$("[data-i2p-size]").forEach((x) => { x.dataset.active = String(x === b); });
      });
    });

    function renderI2pQueue() {
      const q = $("#i2p-queue");
      $("#i2p-actions").classList.toggle("hidden", i2pFiles.length === 0);
      q.innerHTML = i2pFiles
        .map((f, idx) => `
          <div class="queue-item">
            <span class="queue-num num">${idx + 1}</span>
            <span class="queue-name">${escHtml(f.name)}</span>
            <span class="queue-size num">${fmtBytes(f.size)}</span>
            <button type="button" class="icon-btn icon-btn--sm" data-i2p-mv="-1" data-idx="${idx}" ${idx === 0 ? "disabled" : ""} title="Yukarı">${ICONS.up}</button>
            <button type="button" class="icon-btn icon-btn--sm" data-i2p-mv="1" data-idx="${idx}" ${idx === i2pFiles.length - 1 ? "disabled" : ""} title="Aşağı">${ICONS.down}</button>
            <button type="button" class="icon-btn icon-btn--sm" data-i2p-del="${idx}" title="Sil">${ICONS.trash}</button>
          </div>`)
        .join("");
    }

    $("#i2p-queue").addEventListener("click", (e) => {
      const mv = e.target.closest("[data-i2p-mv]");
      if (mv) {
        const idx = Number(mv.dataset.idx);
        const dir = Number(mv.dataset.i2pMv);
        const target = idx + dir;
        if (target >= 0 && target < i2pFiles.length) {
          const tmp = i2pFiles[idx];
          i2pFiles[idx] = i2pFiles[target];
          i2pFiles[target] = tmp;
          renderI2pQueue();
        }
        return;
      }
      const del = e.target.closest("[data-i2p-del]");
      if (del) {
        i2pFiles.splice(Number(del.dataset.i2pDel), 1);
        renderI2pQueue();
      }
    });

    bindDropzone($("#i2p-drop"), $("#i2p-input"), (files) => {
      i2pFiles.push(...files);
      renderI2pQueue();
    });

    $("#btn-i2p-clear").addEventListener("click", () => {
      i2pFiles = [];
      renderI2pQueue();
      $("#i2p-result").innerHTML = "";
    });

    $("#btn-i2p-run").addEventListener("click", async () => {
      if (!i2pFiles.length) return;
      try {
        setPdfProgress(true, 0.05, "PDF oluşturuluyor...");
        const pdfEng = await ensurePdfEngine();
        const res = await pdfEng.imagesToPdf(
          i2pFiles,
          { pageSize: i2pPageSize, margin: i2pPageSize === "a4" ? 22 : 0, quality: 0.84, docMode: $("#chk-i2p-doc").checked },
          (p, msg) => setPdfProgress(true, p, msg)
        );
        renderSingleOutputCard($("#i2p-result"), {
          name: res.outputName,
          blob: res.blob,
          sizeText: `${fmtBytes(res.outputSize)} · ${res.pageCount} sayfa`,
          note: i2pPageSize === "a4" ? "A4 Sayfa Düzeni" : "Orijinal Boyut"
        });
        showToast("PDF hazır.");
      } catch (err) {
        showToast(err.message || "PDF oluşturulamadı.");
      } finally {
        setTimeout(() => setPdfProgress(false), 350);
      }
    });

    // 3. PDF -> Images
    let p2iFmt = "jpeg";
    let p2iDpi = 150;
    let p2iOutputs = [];

    $$("[data-p2i-fmt]").forEach((b) => {
      b.addEventListener("click", () => {
        p2iFmt = b.dataset.p2iFmt;
        $$("[data-p2i-fmt]").forEach((x) => { x.dataset.active = String(x === b); });
      });
    });
    $$("[data-p2i-dpi]").forEach((b) => {
      b.addEventListener("click", () => {
        p2iDpi = Number(b.dataset.p2iDpi);
        $$("[data-p2i-dpi]").forEach((x) => { x.dataset.active = String(x === b); });
      });
    });

    bindDropzone($("#p2i-drop"), $("#p2i-input"), async (files) => {
      const file = files[0];
      if (!file) return;
      try {
        setPdfProgress(true, 0.05, "PDF sayfaları okunuyor...");
        const pdfEng = await ensurePdfEngine();
        const results = await pdfEng.pdfToImages(
          file,
          { format: p2iFmt, dpi: p2iDpi, quality: 0.88, range: $("#p2i-range").value },
          (p, msg) => setPdfProgress(true, p, msg)
        );
        p2iOutputs.forEach((x) => URL.revokeObjectURL(x.url));
        p2iOutputs = results.map((r) => ({ ...r, url: URL.createObjectURL(r.blob) }));

        const sum = $("#p2i-summary");
        sum.classList.remove("hidden");
        const totalSize = p2iOutputs.reduce((a, b) => a + b.size, 0);
        sum.innerHTML = `
          <div class="summary-metrics">
            <div class="metric-item"><span class="metric-label">Çıkarılan Sayfa</span><span class="metric-val num">${p2iOutputs.length}</span></div>
            <div class="metric-item"><span class="metric-label">Toplam Boyut</span><span class="metric-val num">${fmtBytes(totalSize)}</span></div>
          </div>
          <button type="button" id="btn-p2i-zip" class="btn-primary btn-sm">${ICONS.download}<span>Tümünü ZIP İndir</span></button>`;

        $("#btn-p2i-zip").addEventListener("click", async () => {
          const zip = await window.DosyaZip.createZip(
            p2iOutputs.map((x) => ({ name: x.name, data: x.blob })),
            { compress: false }
          );
          downloadBlob(zip.blob, `${file.name.replace(/\.pdf$/i, "")}-sayfalar.zip`);
        });

        $("#p2i-results").innerHTML = p2iOutputs
          .map((item, idx) => `
            <div class="file-card">
              <div class="file-thumb"><img src="${item.url}" alt="" loading="lazy" /></div>
              <div class="file-info">
                <div class="file-name">${escHtml(item.name)}</div>
                <div class="file-meta num"><span>${fmtBytes(item.size)}</span><span>${item.width}×${item.height}</span></div>
              </div>
              <div class="file-actions">
                <button type="button" class="icon-btn icon-btn--sm" data-p2i-share="${idx}" title="Paylaş">${ICONS.share}</button>
                <button type="button" class="icon-btn icon-btn--sm" data-p2i-dl="${idx}" title="İndir">${ICONS.download}</button>
              </div>
            </div>`)
          .join("");
        showToast(`${p2iOutputs.length} sayfa görsele çevrildi.`);
      } catch (err) {
        showToast(err.message || "PDF sayfalara ayrıştırılamadı.");
      } finally {
        setTimeout(() => setPdfProgress(false), 350);
      }
    });

    $("#p2i-results").addEventListener("click", (e) => {
      const dl = e.target.closest("[data-p2i-dl]");
      if (dl) {
        const it = p2iOutputs[Number(dl.dataset.p2iDl)];
        if (it) downloadBlob(it.blob, it.name);
        return;
      }
      const sh = e.target.closest("[data-p2i-share]");
      if (sh) {
        const it = p2iOutputs[Number(sh.dataset.p2iShare)];
        if (it) shareBlob(it.blob, it.name);
      }
    });

    // 4. Merge PDFs
    let mergeFiles = [];
    function renderMergeQueue() {
      const q = $("#merge-queue");
      $("#merge-actions").classList.toggle("hidden", mergeFiles.length < 2);
      q.innerHTML = mergeFiles
        .map((f, idx) => `
          <div class="queue-item">
            <span class="queue-num num">${idx + 1}</span>
            <span class="queue-name">${escHtml(f.name)}</span>
            <span class="queue-size num">${fmtBytes(f.size)}</span>
            <button type="button" class="icon-btn icon-btn--sm" data-m-mv="-1" data-idx="${idx}" ${idx === 0 ? "disabled" : ""}>${ICONS.up}</button>
            <button type="button" class="icon-btn icon-btn--sm" data-m-mv="1" data-idx="${idx}" ${idx === mergeFiles.length - 1 ? "disabled" : ""}>${ICONS.down}</button>
            <button type="button" class="icon-btn icon-btn--sm" data-m-del="${idx}">${ICONS.trash}</button>
          </div>`)
        .join("");
    }

    $("#merge-queue").addEventListener("click", (e) => {
      const mv = e.target.closest("[data-m-mv]");
      if (mv) {
        const idx = Number(mv.dataset.idx);
        const target = idx + Number(mv.dataset.mMv);
        if (target >= 0 && target < mergeFiles.length) {
          const t = mergeFiles[idx];
          mergeFiles[idx] = mergeFiles[target];
          mergeFiles[target] = t;
          renderMergeQueue();
        }
        return;
      }
      const del = e.target.closest("[data-m-del]");
      if (del) {
        mergeFiles.splice(Number(del.dataset.mDel), 1);
        renderMergeQueue();
      }
    });

    bindDropzone($("#merge-drop"), $("#merge-input"), (files) => {
      mergeFiles.push(...files);
      renderMergeQueue();
    });

    $("#btn-merge-clear").addEventListener("click", () => {
      mergeFiles = [];
      renderMergeQueue();
      $("#merge-result").innerHTML = "";
    });

    $("#btn-merge-run").addEventListener("click", async () => {
      if (mergeFiles.length < 2) return;
      try {
        setPdfProgress(true, 0.05, "PDF'ler birleştiriliyor...");
        const pdfEng = await ensurePdfEngine();
        const res = await pdfEng.mergePdfs(mergeFiles, (p, msg) => setPdfProgress(true, p, msg));
        renderSingleOutputCard($("#merge-result"), {
          name: res.outputName,
          blob: res.blob,
          sizeText: `${fmtBytes(res.outputSize)} · Toplam ${res.pageCount} sayfa`,
          note: `${mergeFiles.length} PDF birleşti`
        });
        showToast("PDF birleştirme tamamlandı.");
      } catch (err) {
        showToast(err.message || "PDF birleştirilemedi.");
      } finally {
        setTimeout(() => setPdfProgress(false), 350);
      }
    });

    // 5. Split PDF
    let splitFile = null;
    bindDropzone($("#split-drop"), $("#split-input"), async (files) => {
      splitFile = files[0];
      if (!splitFile) return;
      try {
        const pdfEng = await ensurePdfEngine();
        const count = await pdfEng.getPdfPageCount(splitFile);
        $("#split-controls").classList.remove("hidden");
        $("#split-file-meta").textContent = `${splitFile.name} · ${count} sayfa`;
        $("#split-range-input").value = count > 1 ? `1-${Math.min(3, count)}` : "1";
        $("#split-result").innerHTML = "";
      } catch (err) {
        showToast(err.message || "PDF okunamadı.");
      }
    });

    $("#btn-split-run").addEventListener("click", async () => {
      if (!splitFile) return;
      try {
        setPdfProgress(true, 0.1, "Sayfalar ayıklanıyor...");
        const pdfEng = await ensurePdfEngine();
        const res = await pdfEng.splitPdf(splitFile, $("#split-range-input").value, (p, msg) => setPdfProgress(true, p, msg));
        renderSingleOutputCard($("#split-result"), {
          name: res.outputName,
          blob: res.blob,
          sizeText: `${fmtBytes(res.originalSize)} → ${fmtBytes(res.outputSize)}`,
          note: `${res.pageCount} / ${res.totalSourcePages} sayfa`
        });
        showToast("Seçilen sayfalar çıkarıldı.");
      } catch (err) {
        showToast(err.message || "Sayfa çıkarılamadı.");
      } finally {
        setTimeout(() => setPdfProgress(false), 350);
      }
    });
  }

  /* ========================================================================
   * TAB 3: ARCHIVE, SVG, GZIP & FILE INSPECTOR
   * ======================================================================== */
  function initArchiveTools() {
    $("#arc-subtool-chips").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-arctool]");
      if (!btn) return;
      const tool = btn.dataset.arctool;
      $$("[data-arctool]").forEach((b) => { b.dataset.active = String(b === btn); });
      $$("[data-arctool-panel]").forEach((p) => { p.dataset.active = String(p.dataset.arctoolPanel === tool); });
      haptic(6);
    });

    // 1. Create ZIP
    let zipQueue = [];
    function renderZipQueue() {
      const q = $("#zip-create-queue");
      $("#zip-create-actions").classList.toggle("hidden", zipQueue.length === 0);
      q.innerHTML = zipQueue
        .map((f, idx) => `
          <div class="queue-item">
            <span class="queue-num num">${idx + 1}</span>
            <span class="queue-name">${escHtml(f.name)}</span>
            <span class="queue-size num">${fmtBytes(f.size)}</span>
            <button type="button" class="icon-btn icon-btn--sm" data-z-del="${idx}">${ICONS.trash}</button>
          </div>`)
        .join("");
    }

    $("#zip-create-queue").addEventListener("click", (e) => {
      const del = e.target.closest("[data-z-del]");
      if (del) {
        zipQueue.splice(Number(del.dataset.zDel), 1);
        renderZipQueue();
      }
    });

    bindDropzone($("#zip-create-drop"), $("#zip-create-input"), (files) => {
      zipQueue.push(...files);
      renderZipQueue();
    });

    $("#btn-zip-clear").addEventListener("click", () => {
      zipQueue = [];
      renderZipQueue();
      $("#zip-create-result").innerHTML = "";
    });

    $("#btn-zip-build").addEventListener("click", async () => {
      if (!zipQueue.length) return;
      try {
        const slug = $("#chk-zip-slug").checked;
        const entries = zipQueue.map((f) => ({
          name: slug ? window.DosyaZip.slugifyTurkish(f.name) : f.name,
          data: f,
          lastModified: f.lastModified
        }));
        const out = await window.DosyaZip.createZip(entries, { compress: true });
        let outName = ($("#zip-out-name").value || "dosyalar.zip").trim();
        if (!outName.toLowerCase().endsWith(".zip")) outName += ".zip";
        const saved = out.rawSize - out.zipSize;
        const pct = out.rawSize > 0 ? (saved / out.rawSize) * 100 : 0;
        renderSingleOutputCard($("#zip-create-result"), {
          name: outName,
          blob: out.blob,
          sizeText: `${fmtBytes(out.rawSize)} → ${fmtBytes(out.zipSize)} (${out.fileCount} dosya)`,
          savedBytes: saved,
          savedPct: pct,
          note: "DEFLATE ZIP"
        });
        if (saved > 0) recordSavings(saved, out.fileCount);
        downloadBlob(out.blob, outName);
        showToast("ZIP arşivi oluşturuldu.");
      } catch (err) {
        showToast(err.message || "ZIP oluşturulamadı.");
      }
    });

    // 2. Extract ZIP
    let extractedEntries = [];
    bindDropzone($("#zip-ext-drop"), $("#zip-ext-input"), async (files) => {
      const file = files[0];
      if (!file) return;
      try {
        const buf = await file.arrayBuffer();
        extractedEntries = await window.DosyaZip.readZip(buf);
        const totalUncomp = extractedEntries.reduce((a, b) => a + b.size, 0);
        $("#zip-ext-summary").innerHTML = `
          <div class="badge badge--accent num">${escHtml(file.name)} · ${extractedEntries.length} dosya · Açılmış boyut: ${fmtBytes(totalUncomp)}</div>`;
        $("#zip-ext-list").innerHTML = extractedEntries
          .map((e, idx) => `
            <div class="queue-item">
              <span class="queue-num num">${idx + 1}</span>
              <span class="queue-name" title="${escHtml(e.name)}">${escHtml(e.name)}</span>
              <span class="queue-size num">${fmtBytes(e.size)}</span>
              <button type="button" class="btn-secondary btn-sm" data-zext-dl="${idx}" ${e.encrypted ? "disabled" : ""}>${ICONS.download}<span>İndir</span></button>
            </div>`)
          .join("");
        showToast(`${extractedEntries.length} dosya listelendi.`);
      } catch (err) {
        showToast(err.message || "ZIP dosyası okunamadı.");
      }
    });

    $("#zip-ext-list").addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-zext-dl]");
      if (!btn) return;
      const entry = extractedEntries[Number(btn.dataset.zextDl)];
      if (!entry) return;
      try {
        const bytes = await entry.extract();
        const blob = new Blob([bytes], { type: "application/octet-stream" });
        downloadBlob(blob, entry.baseName);
      } catch (err) {
        showToast(err.message || "Dosya çıkarılamadı.");
      }
    });

    // 3a. SVG Optimizer
    bindDropzone($("#svg-opt-drop"), $("#svg-opt-input"), async (files) => {
      const container = $("#svg-opt-results");
      container.innerHTML = "";
      for (const f of files) {
        const rawText = await f.text();
        const optText = window.DosyaZip.optimizeSvg(rawText, 2);
        const blob = new Blob([optText], { type: "image/svg+xml;charset=utf-8" });
        const saved = f.size - blob.size;
        const pct = f.size > 0 ? (saved / f.size) * 100 : 0;
        const outName = f.name.replace(/\.svg$/i, "") + "-temiz.svg";
        const previewUrl = URL.createObjectURL(blob);
        const wrap = document.createElement("div");
        renderSingleOutputCard(wrap, {
          name: outName,
          blob,
          previewUrl,
          sizeText: `${fmtBytes(f.size)} → ${fmtBytes(blob.size)}`,
          savedBytes: saved,
          savedPct: pct,
          note: "SVG Optimize"
        });
        container.appendChild(wrap.firstElementChild);
        if (saved > 0) recordSavings(saved, 1);
      }
    });

    // 3b. GZIP Compress / Decompress
    bindDropzone($("#gz-drop"), $("#gz-input"), async (files) => {
      const f = files[0];
      if (!f) return;
      try {
        const raw = new Uint8Array(await f.arrayBuffer());
        const isGz = f.name.toLowerCase().endsWith(".gz") || (raw[0] === 0x1f && raw[1] === 0x8b);
        if (isGz) {
          const outBytes = await window.DosyaZip.gzipDecompress(raw);
          const outName = f.name.replace(/\.gz$/i, "") || "acilan-dosya";
          const blob = new Blob([outBytes], { type: "application/octet-stream" });
          renderSingleOutputCard($("#gz-result"), {
            name: outName,
            blob,
            sizeText: `${fmtBytes(f.size)} → ${fmtBytes(blob.size)}`,
            note: "GZIP Açıldı"
          });
          showToast("GZIP dosyası açıldı.");
        } else {
          const outBytes = await window.DosyaZip.gzipCompress(raw);
          const outName = `${f.name}.gz`;
          const blob = new Blob([outBytes], { type: "application/gzip" });
          const saved = f.size - blob.size;
          const pct = f.size > 0 ? (saved / f.size) * 100 : 0;
          renderSingleOutputCard($("#gz-result"), {
            name: outName,
            blob,
            sizeText: `${fmtBytes(f.size)} → ${fmtBytes(blob.size)}`,
            savedBytes: saved,
            savedPct: pct,
            note: "GZIP Sıkıştırıldı"
          });
          if (saved > 0) recordSavings(saved, 1);
          showToast("GZIP sıkıştırma tamamlandı.");
        }
      } catch (err) {
        showToast(err.message || "GZIP işlemi başarısız.");
      }
    });

    // 4. File Inspector
    bindDropzone($("#inspect-drop"), $("#inspect-input"), async (files) => {
      const f = files[0];
      if (!f) return;
      const buf = await f.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const magic = window.DosyaZip.detectMagicType(bytes, f.name);
      const sha = await window.DosyaZip.sha256Hex(buf);
      const exif = window.DosyaImage.parseExif(buf);

      const rows = [
        { k: "Dosya Adı", v: f.name },
        { k: "Gerçek Dosya Türü (Magic Bytes)", v: `${magic.label} (${magic.mime})` },
        { k: "Tam Boyut", v: `${fmtBytes(f.size)} (${f.size.toLocaleString("tr-TR")} bayt)` },
        { k: "Son Değişiklik", v: f.lastModified ? new Date(f.lastModified).toLocaleString("tr-TR") : "-" }
      ];

      if (exif.hasExif) {
        const cam = [exif.make, exif.model].filter(Boolean).join(" ") || "Bilinmiyor";
        rows.push({ k: "Kamera / Cihaz (EXIF)", v: cam });
        if (exif.date) rows.push({ k: "Çekim Tarihi (EXIF)", v: exif.date });
        rows.push({
          k: "GPS Konum Verisi",
          v: exif.hasGps ? `TESPİT EDİLDİ (${exif.gpsText}) — Görsel sekmesinde otomatik temizlenir` : "Konum verisi yok"
        });
      }

      const el = $("#inspect-result");
      el.innerHTML = `
        <div class="kv-grid">
          ${rows.map((r) => `<div class="kv-row"><span class="kv-key">${escHtml(r.k)}</span><span class="kv-val">${escHtml(r.v)}</span></div>`).join("")}
          <div class="kv-row" style="grid-column:1 / -1;">
            <span class="kv-key">SHA-256 Parmak İzi</span>
            <div class="inline-row" style="justify-content:space-between;">
              <span class="kv-val num" style="font-size:12.5px;">${escHtml(sha)}</span>
              <button type="button" id="btn-copy-sha" class="btn-secondary btn-sm">${ICONS.copy}<span>Kopyala</span></button>
            </div>
          </div>
        </div>`;

      $("#btn-copy-sha").addEventListener("click", () => {
        navigator.clipboard.writeText(sha).then(() => showToast("SHA-256 panoya kopyalandı."));
      });
    });
  }

  /* ------------------------------------------------------------------------
   * Settings Modal & Service Worker Registration
   * ------------------------------------------------------------------------ */
  function initSettingsAndSw() {
    applyTheme(document.documentElement.dataset.palette || "ikon", document.documentElement.dataset.theme || "light");
    renderLifetimeStats();

    $("#btn-quick-theme").addEventListener("click", () => {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      applyTheme(null, next);
      haptic(6);
    });

    $("#btn-open-settings").addEventListener("click", () => {
      renderLifetimeStats();
      $("#modal-settings").classList.remove("hidden");
    });

    $("#btn-close-settings").addEventListener("click", () => $("#modal-settings").classList.add("hidden"));
    $("#modal-settings").addEventListener("click", (e) => {
      if (e.target.id === "modal-settings") $("#modal-settings").classList.add("hidden");
    });

    $$("[data-set-theme]").forEach((b) => {
      b.addEventListener("click", () => applyTheme(null, b.dataset.setTheme));
    });
    $$("[data-set-palette]").forEach((b) => {
      b.addEventListener("click", () => applyTheme(b.dataset.setPalette, null));
    });

    $("#btn-reset-cache").addEventListener("click", async () => {
      try {
        if ("serviceWorker" in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          for (const r of regs) await r.unregister();
        }
        if ("caches" in window) {
          const keys = await caches.keys();
          for (const k of keys) await caches.delete(k);
        }
        showToast("Önbellek temizlendi, yenileniyor...");
        setTimeout(() => location.reload(), 500);
      } catch (_) {
        location.reload();
      }
    });

    // Register Service Worker with update notification
    if ("serviceWorker" in navigator && location.protocol !== "file:") {
      navigator.serviceWorker.register("./sw.js").then((reg) => {
        const promptUpdate = (worker) => {
          showToast("Yeni sürüm hazır", "Yenile", () => {
            worker.postMessage({ type: "SKIP_WAITING" });
          });
        };
        if (reg.waiting) promptUpdate(reg.waiting);
        reg.addEventListener("updatefound", () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener("statechange", () => {
            if (nw.state === "installed" && navigator.serviceWorker.controller) {
              promptUpdate(nw);
            }
          });
        });
      }).catch(() => {});

      let refreshing = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (refreshing) return;
        refreshing = true;
        location.reload();
      });
    }
  }

  /* ------------------------------------------------------------------------
   * Boot
   * ------------------------------------------------------------------------ */
  function boot() {
    $$(".desktop-nav-btn").forEach((b) => {
      b.addEventListener("click", () => setActiveTab(b.dataset.tab));
    });
    initGlassCapsuleDrag();
    setActiveTab("image", true);
    initImageStudio();
    initPdfWorkshop();
    initArchiveTools();
    initSettingsAndSw();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
