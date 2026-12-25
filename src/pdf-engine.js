/* ==========================================================================
 * Dosya Üssü — Lazy-Loaded 100% Local Offline PDF Engine
 * Uses local ./vendor/pdf-lib.min.js & ./vendor/pdf.min.js (zero uploads).
 * ========================================================================== */

(function (global) {
  "use strict";

  const loadedScripts = new Map();

  function loadScript(src) {
    if (loadedScripts.has(src)) return loadedScripts.get(src);
    const p = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        loadedScripts.delete(src);
        reject(new Error(`Kütüphane yüklenemedi: ${src}`));
      };
      document.head.appendChild(s);
    });
    loadedScripts.set(src, p);
    return p;
  }

  async function ensurePdfLib() {
    if (!global.PDFLib) {
      await loadScript("./vendor/pdf-lib.min.js");
    }
    if (!global.PDFLib) throw new Error("PDF-Lib yüklenemedi.");
    return global.PDFLib;
  }

  async function ensurePdfJs() {
    if (!global.pdfjsLib) {
      await loadScript("./vendor/pdf.min.js");
    }
    if (!global.pdfjsLib) throw new Error("PDF.js yüklenemedi.");
    global.pdfjsLib.GlobalWorkerOptions.workerSrc = "./vendor/pdf.worker.min.js";
    return global.pdfjsLib;
  }

  function canvasToBlob(canvas, mime, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Sayfa görüntüsü oluşturulamadı."))),
        mime,
        quality
      );
    });
  }

  function applyGrayscaleDoc(canvas) {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      let lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      lum = (lum - 128) * 1.22 + 134;
      if (lum > 238) lum = 255;
      else if (lum < 22) lum = 0;
      const v = Math.max(0, Math.min(255, Math.round(lum)));
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
    }
    ctx.putImageData(img, 0, 0);
  }

  /**
   * Parse "1-3, 5, 8-10" -> sorted unique 0-based page indices
   */
  function parsePageRange(rangeStr, totalPages) {
    const clean = String(rangeStr || "").trim();
    if (!clean) {
      return Array.from({ length: totalPages }, (_, i) => i);
    }
    const set = new Set();
    const parts = clean.split(/[,;]+/);
    for (const raw of parts) {
      const token = raw.trim();
      if (!token) continue;
      const m = token.match(/^(\d+)\s*[-–]\s*(\d+)$/);
      if (m) {
        let a = parseInt(m[1], 10);
        let b = parseInt(m[2], 10);
        if (a > b) { const t = a; a = b; b = t; }
        for (let p = Math.max(1, a); p <= Math.min(totalPages, b); p++) {
          set.add(p - 1);
        }
      } else if (/^\d+$/.test(token)) {
        const p = parseInt(token, 10);
        if (p >= 1 && p <= totalPages) set.add(p - 1);
      }
    }
    return Array.from(set).sort((a, b) => a - b);
  }

  async function getPdfPageCount(file) {
    const PDFLib = await ensurePdfLib();
    const buf = await file.arrayBuffer();
    const doc = await PDFLib.PDFDocument.load(buf, { ignoreEncryption: true });
    return doc.getPageCount();
  }

  /**
   * Compress PDF: renders pages at chosen DPI + JPEG quality, strips metadata,
   * and compares against structural object-stream repack to avoid bloating tiny text PDFs.
   */
  async function compressPdf(file, options, onProgress) {
    const opts = Object.assign(
      {
        level: "balanced", // light | balanced | max
        grayscale: false
      },
      options || {}
    );

    const presets = {
      light: { dpi: 150, quality: 0.78 },
      balanced: { dpi: 118, quality: 0.62 },
      max: { dpi: 86, quality: 0.44 }
    };
    const preset = presets[opts.level] || presets.balanced;
    const scale = preset.dpi / 72;

    if (onProgress) onProgress(0.05, "PDF motoru hazırlanıyor...");
    const [PDFLib, pdfjsLib] = await Promise.all([ensurePdfLib(), ensurePdfJs()]);
    const origBuf = await file.arrayBuffer();

    // 1. Structural lossless repack candidate
    let structuralBytes = null;
    try {
      const origDoc = await PDFLib.PDFDocument.load(origBuf.slice(0), { ignoreEncryption: true });
      origDoc.setTitle("");
      origDoc.setAuthor("");
      origDoc.setSubject("");
      origDoc.setKeywords([]);
      origDoc.setProducer("");
      origDoc.setCreator("");
      structuralBytes = await origDoc.save({ useObjectStreams: true, addDefaultPage: false });
    } catch (_) {
      structuralBytes = null;
    }

    // 2. Raster-recompressed candidate via PDF.js + JPEG
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(origBuf.slice(0)) });
    const pdfDoc = await loadingTask.promise;
    const numPages = pdfDoc.numPages;

    const outDoc = await PDFLib.PDFDocument.create();
    let previewUrl = "";

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: opts.grayscale });

    for (let i = 1; i <= numPages; i++) {
      if (onProgress) {
        onProgress(0.1 + (i / numPages) * 0.82, `Sayfa ${i} / ${numPages} sıkıştırılıyor...`);
      }
      const page = await pdfDoc.getPage(i);
      const baseVp = page.getViewport({ scale: 1 });
      const renderVp = page.getViewport({ scale });

      canvas.width = Math.max(1, Math.round(renderVp.width));
      canvas.height = Math.max(1, Math.round(renderVp.height));
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport: renderVp }).promise;
      if (opts.grayscale) {
        applyGrayscaleDoc(canvas);
      }

      const jpgBlob = await canvasToBlob(canvas, "image/jpeg", preset.quality);
      if (i === 1) {
        previewUrl = URL.createObjectURL(jpgBlob);
      }
      const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());
      const embedded = await outDoc.embedJpg(jpgBytes);
      const pdfPage = outDoc.addPage([baseVp.width, baseVp.height]);
      pdfPage.drawImage(embedded, {
        x: 0,
        y: 0,
        width: baseVp.width,
        height: baseVp.height
      });
      page.cleanup();
    }

    if (onProgress) onProgress(0.95, "PDF paketleniyor...");
    const rasterBytes = await outDoc.save({ useObjectStreams: true });
    pdfDoc.destroy();

    let finalBytes = rasterBytes;
    let methodNote = `${preset.dpi} DPI · %${Math.round(preset.quality * 100)} kalite${opts.grayscale ? " · Siyah-Beyaz" : ""}`;

    // If user didn't force grayscale and structural repack is smaller than raster, keep the smaller lossless one!
    if (!opts.grayscale && structuralBytes && structuralBytes.byteLength < rasterBytes.byteLength) {
      finalBytes = structuralBytes;
      methodNote = "Kayıpsız yapısal sıkıştırma (metinler seçilebilir kaldı)";
    }

    // If even structural isn't smaller than original and grayscale wasn't requested
    let alreadyOptimal = false;
    if (!opts.grayscale && finalBytes.byteLength >= origBuf.byteLength) {
      finalBytes = new Uint8Array(origBuf);
      alreadyOptimal = true;
      methodNote = "Dosya zaten minimum boyutta (orijinal korundu)";
    }

    const blob = new Blob([finalBytes], { type: "application/pdf" });
    const baseName = (file.name || "belge").replace(/\.pdf$/i, "");
    const savedBytes = file.size - blob.size;
    const savedPct = file.size > 0 ? (savedBytes / file.size) * 100 : 0;

    if (onProgress) onProgress(1, "Tamamlandı");

    return {
      outputName: `${baseName}-sikistirilmis.pdf`,
      blob,
      originalSize: file.size,
      outputSize: blob.size,
      savedBytes,
      savedPct,
      pageCount: numPages,
      methodNote,
      alreadyOptimal,
      previewUrl
    };
  }

  /**
   * Merge multiple PDF files in order
   */
  async function mergePdfs(files, onProgress) {
    const PDFLib = await ensurePdfLib();
    const merged = await PDFLib.PDFDocument.create();
    let totalPages = 0;

    for (let i = 0; i < files.length; i++) {
      if (onProgress) onProgress((i / files.length) * 0.9, `Birleştiriliyor (${i + 1}/${files.length})...`);
      const buf = await files[i].arrayBuffer();
      const src = await PDFLib.PDFDocument.load(buf, { ignoreEncryption: true });
      const indices = src.getPageIndices();
      const copied = await merged.copyPages(src, indices);
      for (const p of copied) {
        merged.addPage(p);
        totalPages++;
      }
    }

    if (onProgress) onProgress(0.96, "PDF kaydediliyor...");
    const bytes = await merged.save({ useObjectStreams: true });
    const blob = new Blob([bytes], { type: "application/pdf" });
    if (onProgress) onProgress(1, "Tamamlandı");

    return {
      outputName: `birlesik-${files.length}-dosya.pdf`,
      blob,
      outputSize: blob.size,
      pageCount: totalPages
    };
  }

  /**
   * Split / extract specific page range from a PDF
   */
  async function splitPdf(file, rangeStr, onProgress) {
    const PDFLib = await ensurePdfLib();
    if (onProgress) onProgress(0.15, "PDF okunuyor...");
    const buf = await file.arrayBuffer();
    const src = await PDFLib.PDFDocument.load(buf, { ignoreEncryption: true });
    const total = src.getPageCount();
    const selected = parsePageRange(rangeStr, total);

    if (selected.length === 0) {
      throw new Error(`Geçerli sayfa aralığı girin (toplam ${total} sayfa, örn: 1-3, 5).`);
    }

    if (onProgress) onProgress(0.55, `${selected.length} sayfa ayıklanıyor...`);
    const out = await PDFLib.PDFDocument.create();
    const pages = await out.copyPages(src, selected);
    for (const p of pages) out.addPage(p);

    const bytes = await out.save({ useObjectStreams: true });
    const blob = new Blob([bytes], { type: "application/pdf" });
    const baseName = (file.name || "belge").replace(/\.pdf$/i, "");
    if (onProgress) onProgress(1, "Tamamlandı");

    return {
      outputName: `${baseName}-sayfalar.pdf`,
      blob,
      originalSize: file.size,
      outputSize: blob.size,
      pageCount: selected.length,
      totalSourcePages: total
    };
  }

  /**
   * Convert multiple images into a single clean PDF (A4 or Original size)
   */
  async function imagesToPdf(files, options, onProgress) {
    const opts = Object.assign(
      {
        pageSize: "a4", // a4 | original
        margin: 24,
        quality: 0.84,
        docMode: false
      },
      options || {}
    );

    const PDFLib = await ensurePdfLib();
    const pdf = await PDFLib.PDFDocument.create();

    for (let i = 0; i < files.length; i++) {
      if (onProgress) onProgress((i / files.length) * 0.9, `Görsel ${i + 1}/${files.length} ekleniyor...`);
      const decoded = await global.DosyaImage.decodeImageFile(files[i]);
      try {
        const c = document.createElement("canvas");
        // Cap huge camera images at 2200px max edge for crisp yet lean PDFs
        const maxDim = 2200;
        let w = decoded.width;
        let h = decoded.height;
        if (Math.max(w, h) > maxDim) {
          const r = maxDim / Math.max(w, h);
          w = Math.round(w * r);
          h = Math.round(h * r);
        }
        c.width = w;
        c.height = h;
        const ctx = c.getContext("2d", { willReadFrequently: opts.docMode });
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(decoded.source, 0, 0, w, h);
        if (opts.docMode) applyGrayscaleDoc(c);

        const jpgBlob = await canvasToBlob(c, "image/jpeg", opts.quality);
        const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());
        const img = await pdf.embedJpg(jpgBytes);

        if (opts.pageSize === "a4") {
          const isLandscape = w > h;
          const pw = isLandscape ? 841.89 : 595.28;
          const ph = isLandscape ? 595.28 : 841.89;
          const m = opts.margin || 0;
          const availW = pw - m * 2;
          const availH = ph - m * 2;
          const scale = Math.min(availW / w, availH / h);
          const dw = w * scale;
          const dh = h * scale;
          const page = pdf.addPage([pw, ph]);
          page.drawImage(img, {
            x: (pw - dw) / 2,
            y: (ph - dh) / 2,
            width: dw,
            height: dh
          });
        } else {
          const page = pdf.addPage([w, h]);
          page.drawImage(img, { x: 0, y: 0, width: w, height: h });
        }
      } finally {
        decoded.cleanup();
      }
    }

    if (onProgress) onProgress(0.96, "PDF kaydediliyor...");
    const bytes = await pdf.save({ useObjectStreams: true });
    const blob = new Blob([bytes], { type: "application/pdf" });
    if (onProgress) onProgress(1, "Tamamlandı");

    return {
      outputName: files.length === 1
        ? `${files[0].name.replace(/\.[^.]+$/, "")}.pdf`
        : `gorseller-${files.length}-sayfa.pdf`,
      blob,
      outputSize: blob.size,
      pageCount: files.length
    };
  }

  /**
   * Convert PDF pages to JPG/PNG/WebP images
   */
  async function pdfToImages(file, options, onProgress) {
    const opts = Object.assign(
      {
        format: "jpeg", // jpeg | png | webp
        dpi: 150,
        quality: 0.88,
        range: ""
      },
      options || {}
    );

    const pdfjsLib = await ensurePdfJs();
    const buf = await file.arrayBuffer();
    const pdfDoc = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
    const total = pdfDoc.numPages;
    const indices = parsePageRange(opts.range, total);
    if (indices.length === 0) {
      pdfDoc.destroy();
      throw new Error(`Geçerli sayfa bulunamadı (toplam ${total} sayfa).`);
    }

    const mime = opts.format === "png" ? "image/png" : opts.format === "webp" ? "image/webp" : "image/jpeg";
    const ext = opts.format === "png" ? "png" : opts.format === "webp" ? "webp" : "jpg";
    const baseName = (file.name || "belge").replace(/\.pdf$/i, "");
    const scale = (opts.dpi || 150) / 72;

    const results = [];
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    for (let i = 0; i < indices.length; i++) {
      const pageNum = indices[i] + 1;
      if (onProgress) {
        onProgress((i / indices.length) * 0.95, `Sayfa ${pageNum} / ${total} dışa aktarılıyor...`);
      }
      const page = await pdfDoc.getPage(pageNum);
      const vp = page.getViewport({ scale });
      canvas.width = Math.max(1, Math.round(vp.width));
      canvas.height = Math.max(1, Math.round(vp.height));
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const blob = await canvasToBlob(canvas, mime, opts.quality);
      const pad = String(pageNum).padStart(String(total).length, "0");
      results.push({
        pageNum,
        name: `${baseName}-s${pad}.${ext}`,
        blob,
        size: blob.size,
        width: canvas.width,
        height: canvas.height
      });
      page.cleanup();
    }

    pdfDoc.destroy();
    if (onProgress) onProgress(1, "Tamamlandı");
    return results;
  }

  global.DosyaPdf = {
    getPdfPageCount,
    parsePageRange,
    compressPdf,
    mergePdfs,
    splitPdf,
    imagesToPdf,
    pdfToImages
  };
})(window);
