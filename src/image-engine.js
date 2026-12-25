/* ==========================================================================
 * Dosya Üssü — Pro Client-Side Image Engine
 * Features:
 *  - Multi-format decode (JPG, PNG, WebP, AVIF, GIF, BMP, SVG, HEIC native + lazy fallback)
 *  - Output: Auto-Race, JPEG, WebP, Lossy Quantized PNG (TinyPNG-grade!), Lossless PNG, AVIF, ICO
 *  - Binary-search Target File Size engine (exact KB/MB cap with smart auto-downscale)
 *  - Pure JS EXIF + GPS Metadata parser & privacy stripper
 *  - Resize (Max Edge, Percent, Custom W×H), Rotate, Flip, Document B&W High-Contrast Filter
 * ========================================================================== */

(function (global) {
  "use strict";

  const FORMAT_EXT = {
    jpeg: "jpg",
    webp: "webp",
    png: "png",
    avif: "avif",
    ico: "ico"
  };

  const FORMAT_MIME = {
    jpeg: "image/jpeg",
    webp: "image/webp",
    png: "image/png",
    avif: "image/avif",
    ico: "image/x-icon"
  };

  // Detect browser canvas encode capabilities once
  const capCache = { checked: false, webp: true, avif: false };

  function detectEncodeSupport() {
    if (capCache.checked) return Promise.resolve(capCache);
    return new Promise((resolve) => {
      const c = document.createElement("canvas");
      c.width = 4;
      c.height = 4;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#1D63DC";
      ctx.fillRect(0, 0, 4, 4);

      const testMime = (mime) =>
        new Promise((res) => {
          try {
            c.toBlob((blob) => res(!!(blob && blob.type === mime && blob.size > 0)), mime, 0.8);
          } catch (_) {
            res(false);
          }
        });

      Promise.all([testMime("image/webp"), testMime("image/avif")]).then(([webp, avif]) => {
        capCache.webp = webp;
        capCache.avif = avif;
        capCache.checked = true;
        resolve(capCache);
      });
    });
  }

  /* ------------------------------------------------------------------------
   * Pure JS EXIF & GPS Parser (JPEG APP1 / TIFF IFD)
   * ------------------------------------------------------------------------ */
  function readAscii(view, start, len) {
    let out = "";
    const end = Math.min(view.byteLength, start + len);
    for (let i = start; i < end; i++) {
      const ch = view.getUint8(i);
      if (ch === 0) break;
      out += String.fromCharCode(ch);
    }
    return out.trim();
  }

  function readRational(view, offset, little) {
    if (offset + 8 > view.byteLength) return 0;
    const num = view.getUint32(offset, little);
    const den = view.getUint32(offset + 4, little);
    return den ? num / den : 0;
  }

  function parseExif(arrayBuffer) {
    const info = {
      hasExif: false,
      hasGps: false,
      gpsText: "",
      make: "",
      model: "",
      software: "",
      date: "",
      orientation: 1,
      fieldCount: 0
    };
    try {
      const view = new DataView(arrayBuffer);
      if (view.byteLength < 12 || view.getUint16(0, false) !== 0xffd8) {
        return info;
      }

      let offset = 2;
      while (offset + 4 < view.byteLength) {
        const marker = view.getUint16(offset, false);
        offset += 2;
        if (marker === 0xffda || marker === 0xffd9) break;
        const size = view.getUint16(offset, false);
        if (size < 2 || offset + size > view.byteLength) break;

        if (marker === 0xffe1 && size > 10) {
          const header = readAscii(view, offset + 2, 4);
          if (header === "Exif") {
            info.hasExif = true;
            const tiffStart = offset + 8;
            if (tiffStart + 8 > view.byteLength) break;
            const endianTag = view.getUint16(tiffStart, false);
            const little = endianTag === 0x4949;
            if (!little && endianTag !== 0x4d4d) break;
            const firstIfd = view.getUint32(tiffStart + 4, little);
            let exifIfdOff = 0;
            let gpsIfdOff = 0;

            const readIfd = (ifdRel, onTag) => {
              const dirStart = tiffStart + ifdRel;
              if (dirStart + 2 > view.byteLength) return;
              const entries = view.getUint16(dirStart, little);
              info.fieldCount += entries;
              for (let i = 0; i < entries; i++) {
                const eOff = dirStart + 2 + i * 12;
                if (eOff + 12 > view.byteLength) break;
                const tag = view.getUint16(eOff, little);
                const type = view.getUint16(eOff + 2, little);
                const count = view.getUint32(eOff + 4, little);
                const valOff = eOff + 8;
                onTag(tag, type, count, valOff);
              }
            };

            const getStrVal = (count, valOff) => {
              if (count <= 4) return readAscii(view, valOff, count);
              const ptr = tiffStart + view.getUint32(valOff, little);
              return readAscii(view, ptr, count);
            };

            readIfd(firstIfd, (tag, type, count, valOff) => {
              if (tag === 0x010f && type === 2) info.make = getStrVal(count, valOff);
              else if (tag === 0x0110 && type === 2) info.model = getStrVal(count, valOff);
              else if (tag === 0x0131 && type === 2) info.software = getStrVal(count, valOff);
              else if (tag === 0x0132 && type === 2) info.date = getStrVal(count, valOff);
              else if (tag === 0x0112 && type === 3) info.orientation = view.getUint16(valOff, little);
              else if (tag === 0x8769) exifIfdOff = view.getUint32(valOff, little);
              else if (tag === 0x8825) gpsIfdOff = view.getUint32(valOff, little);
            });

            if (exifIfdOff) {
              readIfd(exifIfdOff, (tag, type, count, valOff) => {
                if (tag === 0x9003 && type === 2 && !info.date) {
                  info.date = getStrVal(count, valOff);
                }
              });
            }

            if (gpsIfdOff) {
              let latRef = "N", lonRef = "E", lat = null, lon = null;
              readIfd(gpsIfdOff, (tag, type, count, valOff) => {
                if (tag === 0x0001 && type === 2) latRef = getStrVal(count, valOff) || "N";
                else if (tag === 0x0003 && type === 2) lonRef = getStrVal(count, valOff) || "E";
                else if (tag === 0x0002 && type === 5 && count >= 3) {
                  const p = tiffStart + view.getUint32(valOff, little);
                  const d = readRational(view, p, little);
                  const m = readRational(view, p + 8, little);
                  const s = readRational(view, p + 16, little);
                  lat = d + m / 60 + s / 3600;
                } else if (tag === 0x0004 && type === 5 && count >= 3) {
                  const p = tiffStart + view.getUint32(valOff, little);
                  const d = readRational(view, p, little);
                  const m = readRational(view, p + 8, little);
                  const s = readRational(view, p + 16, little);
                  lon = d + m / 60 + s / 3600;
                }
              });
              if (lat !== null && lon !== null && Number.isFinite(lat) && Number.isFinite(lon)) {
                info.hasGps = true;
                const signedLat = (latRef === "S" ? -lat : lat).toFixed(4);
                const signedLon = (lonRef === "W" ? -lon : lon).toFixed(4);
                info.gpsText = `${signedLat}, ${signedLon}`;
              } else {
                info.hasGps = true;
                info.gpsText = "Konum etiketi mevcut";
              }
            }
            break;
          }
        }
        offset += size;
      }
    } catch (_) {
      // Ignore malformed EXIF gracefully
    }
    return info;
  }

  /* ------------------------------------------------------------------------
   * HEIC Lazy Decoder Fallback (iPadOS Safari decodes HEIC natively; Chrome needs JS fallback)
   * ------------------------------------------------------------------------ */
  let heicLibPromise = null;
  function loadHeicFallback() {
    if (global.heic2any) return Promise.resolve(global.heic2any);
    if (heicLibPromise) return heicLibPromise;
    heicLibPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js";
      s.async = true;
      s.onload = () => (global.heic2any ? resolve(global.heic2any) : reject(new Error("HEIC kütüphanesi yüklenemedi.")));
      s.onerror = () => reject(new Error("HEIC çevrimdışı açılamadı; internet bağlantısı gerekir veya iPad/Safari kullanın."));
      document.head.appendChild(s);
    });
    return heicLibPromise;
  }

  function loadImageElement(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Görsel çözümlenemedi."));
      };
      img.src = url;
    });
  }

  async function decodeImageFile(file) {
    const lower = (file.name || "").toLowerCase();
    const isSvg = file.type === "image/svg+xml" || lower.endsWith(".svg");
    const isHeic =
      file.type === "image/heic" ||
      file.type === "image/heif" ||
      lower.endsWith(".heic") ||
      lower.endsWith(".heif");

    if (isSvg) {
      const text = await file.text();
      const blob = new Blob([text], { type: "image/svg+xml;charset=utf-8" });
      const img = await loadImageElement(blob);
      const w = img.naturalWidth || 1024;
      const h = img.naturalHeight || 1024;
      return { source: img, width: w, height: h, cleanup: () => {} };
    }

    // Try fast native decode first (works for JPG/PNG/WebP/AVIF/GIF/BMP + Safari HEIC)
    try {
      if (typeof global.createImageBitmap === "function") {
        const bitmap = await global.createImageBitmap(file);
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          cleanup: () => { try { bitmap.close(); } catch (_) {} }
        };
      }
      const img = await loadImageElement(file);
      return { source: img, width: img.naturalWidth, height: img.naturalHeight, cleanup: () => {} };
    } catch (nativeErr) {
      if (isHeic) {
        const heic2any = await loadHeicFallback();
        const converted = await heic2any({ blob: file, toType: "image/png" });
        const outBlob = Array.isArray(converted) ? converted[0] : converted;
        const img = await loadImageElement(outBlob);
        return { source: img, width: img.naturalWidth, height: img.naturalHeight, cleanup: () => {} };
      }
      throw nativeErr;
    }
  }

  /* ------------------------------------------------------------------------
   * TinyPNG-Grade Lossy Quantized PNG Encoder (Median-Cut 256-Color Indexed PNG)
   * Pure JS + native CompressionStream('deflate') -> shrinks PNGs 55-80%
   * ------------------------------------------------------------------------ */
  function buildPngChunk(typeStr, data) {
    const len = data.byteLength;
    const out = new Uint8Array(12 + len);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, len, false);
    out[4] = typeStr.charCodeAt(0);
    out[5] = typeStr.charCodeAt(1);
    out[6] = typeStr.charCodeAt(2);
    out[7] = typeStr.charCodeAt(3);
    out.set(data, 8);
    const crc = global.DosyaZip.crc32(out.subarray(4, 8 + len));
    dv.setUint32(8 + len, crc, false);
    return out;
  }

  function quantizeMedianCut(pixels, maxColors) {
    // 5-bit per channel RGBA histogram (quantized into 15-bit RGB + 3-bit A keys -> super fast)
    const map = new Map();
    const n = pixels.length;
    for (let i = 0; i < n; i += 4) {
      const a = pixels[i + 3];
      const r = a < 8 ? 0 : pixels[i];
      const g = a < 8 ? 0 : pixels[i + 1];
      const b = a < 8 ? 0 : pixels[i + 2];
      const key =
        ((r >> 3) << 13) |
        ((g >> 3) << 8) |
        ((b >> 3) << 3) |
        (a >> 5);
      let entry = map.get(key);
      if (!entry) {
        entry = [0, 0, 0, 0, 0]; // sumR, sumG, sumB, sumA, count
        map.set(key, entry);
      }
      entry[0] += r;
      entry[1] += g;
      entry[2] += b;
      entry[3] += a;
      entry[4] += 1;
    }

    const items = [];
    for (const entry of map.values()) {
      const cnt = entry[4];
      items.push({
        r: Math.round(entry[0] / cnt),
        g: Math.round(entry[1] / cnt),
        b: Math.round(entry[2] / cnt),
        a: Math.round(entry[3] / cnt),
        count: cnt
      });
    }

    if (items.length <= maxColors) {
      return items.map((c) => [c.r, c.g, c.b, c.a]);
    }

    function makeBox(list) {
      let rMin = 255, rMax = 0, gMin = 255, gMax = 0, bMin = 255, bMax = 0, aMin = 255, aMax = 0;
      let total = 0;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (c.r < rMin) rMin = c.r;
        if (c.r > rMax) rMax = c.r;
        if (c.g < gMin) gMin = c.g;
        if (c.g > gMax) gMax = c.g;
        if (c.b < bMin) bMin = c.b;
        if (c.b > bMax) bMax = c.b;
        if (c.a < aMin) aMin = c.a;
        if (c.a > aMax) aMax = c.a;
        total += c.count;
      }
      const rSpan = rMax - rMin;
      const gSpan = gMax - gMin;
      const bSpan = bMax - bMin;
      const aSpan = (aMax - aMin) * 1.2;
      const maxSpan = Math.max(rSpan, gSpan, bSpan, aSpan);
      return { list, total, rSpan, gSpan, bSpan, aSpan, priority: maxSpan * Math.sqrt(total) };
    }

    const boxes = [makeBox(items)];
    while (boxes.length < maxColors) {
      let bestIdx = -1;
      let bestScore = -1;
      for (let i = 0; i < boxes.length; i++) {
        if (boxes[i].list.length > 1 && boxes[i].priority > bestScore) {
          bestScore = boxes[i].priority;
          bestIdx = i;
        }
      }
      if (bestIdx < 0 || bestScore <= 0) break;

      const box = boxes.splice(bestIdx, 1)[0];
      const ch =
        box.aSpan >= box.rSpan && box.aSpan >= box.gSpan && box.aSpan >= box.bSpan
          ? "a"
          : box.gSpan >= box.rSpan && box.gSpan >= box.bSpan
            ? "g"
            : box.rSpan >= box.bSpan
              ? "r"
              : "b";

      box.list.sort((x, y) => x[ch] - y[ch]);
      let acc = 0;
      const half = box.total / 2;
      let split = 1;
      for (let i = 0; i < box.list.length - 1; i++) {
        acc += box.list[i].count;
        if (acc >= half) {
          split = i + 1;
          break;
        }
      }
      boxes.push(makeBox(box.list.slice(0, split)));
      boxes.push(makeBox(box.list.slice(split)));
    }

    const palette = boxes.map((box) => {
      let sr = 0, sg = 0, sb = 0, sa = 0, cnt = 0;
      for (const c of box.list) {
        sr += c.r * c.count;
        sg += c.g * c.count;
        sb += c.b * c.count;
        sa += c.a * c.count;
        cnt += c.count;
      }
      return [
        Math.round(sr / cnt),
        Math.round(sg / cnt),
        Math.round(sb / cnt),
        Math.round(sa / cnt)
      ];
    });

    // Sort transparent entries first so tRNS chunk can be compact
    palette.sort((x, y) => x[3] - y[3]);
    return palette;
  }

  async function encodeQuantizedPng(canvas, quality) {
    const w = canvas.width;
    const h = canvas.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;

    // Map quality [0.1..1.0] to color count [32..256]
    const maxColors = Math.max(24, Math.min(256, Math.round(32 + quality * 224)));
    const palette = quantizeMedianCut(data, maxColors);
    const pLen = palette.length;

    // Fast nearest-palette cache keyed on 18-bit quantized RGBA
    const cache = new Map();
    function nearestIdx(r, g, b, a) {
      const k = ((r >> 3) << 13) | ((g >> 3) << 8) | ((b >> 3) << 3) | (a >> 5);
      const hit = cache.get(k);
      if (hit !== undefined) return hit;
      let best = 0;
      let bestDist = Infinity;
      for (let i = 0; i < pLen; i++) {
        const p = palette[i];
        const dr = r - p[0];
        const dg = g - p[1];
        const db = b - p[2];
        const da = (a - p[3]) * 1.6;
        const d = dr * dr + dg * dg + db * db + da * da;
        if (d < bestDist) {
          bestDist = d;
          best = i;
          if (d === 0) break;
        }
      }
      cache.set(k, best);
      return best;
    }

    // Build filtered scanlines (filter type 0 = None, each row = 1 + w bytes)
    const raw = new Uint8Array(h * (1 + w));
    let ptr = 0;
    for (let y = 0; y < h; y++) {
      raw[ptr++] = 0; // filter byte
      let rowOff = y * w * 4;
      for (let x = 0; x < w; x++) {
        raw[ptr++] = nearestIdx(
          data[rowOff],
          data[rowOff + 1],
          data[rowOff + 2],
          data[rowOff + 3]
        );
        rowOff += 4;
      }
    }

    const compressed = await global.DosyaZip.deflateZlib(raw);

    // PNG Signature
    const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

    // IHDR (13 bytes)
    const ihdrData = new Uint8Array(13);
    const iv = new DataView(ihdrData.buffer);
    iv.setUint32(0, w, false);
    iv.setUint32(4, h, false);
    ihdrData[8] = 8; // bit depth
    ihdrData[9] = 3; // indexed color
    ihdrData[10] = 0;
    ihdrData[11] = 0;
    ihdrData[12] = 0;

    // PLTE
    const plteData = new Uint8Array(pLen * 3);
    let lastAlphaIdx = -1;
    for (let i = 0; i < pLen; i++) {
      plteData[i * 3] = palette[i][0];
      plteData[i * 3 + 1] = palette[i][1];
      plteData[i * 3 + 2] = palette[i][2];
      if (palette[i][3] < 255) lastAlphaIdx = i;
    }

    const chunks = [
      sig,
      buildPngChunk("IHDR", ihdrData),
      buildPngChunk("PLTE", plteData)
    ];

    if (lastAlphaIdx >= 0) {
      const trnsData = new Uint8Array(lastAlphaIdx + 1);
      for (let i = 0; i <= lastAlphaIdx; i++) trnsData[i] = palette[i][3];
      chunks.push(buildPngChunk("tRNS", trnsData));
    }

    chunks.push(buildPngChunk("IDAT", compressed));
    chunks.push(buildPngChunk("IEND", new Uint8Array(0)));

    return new Blob(chunks, { type: "image/png" });
  }

  /* ------------------------------------------------------------------------
   * ICO Encoder (PNG-inside-ICO container)
   * ------------------------------------------------------------------------ */
  async function encodeIco(sourceCanvas, size) {
    const dim = Math.max(16, Math.min(256, size || 256));
    const c = document.createElement("canvas");
    c.width = dim;
    c.height = dim;
    const ctx = c.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    // Fit aspect ratio centered
    const scale = Math.min(dim / sourceCanvas.width, dim / sourceCanvas.height);
    const dw = Math.round(sourceCanvas.width * scale);
    const dh = Math.round(sourceCanvas.height * scale);
    ctx.drawImage(sourceCanvas, Math.round((dim - dw) / 2), Math.round((dim - dh) / 2), dw, dh);

    const pngBlob = await canvasToBlob(c, "image/png", 1);
    const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());

    const ico = new Uint8Array(22 + pngBytes.length);
    const dv = new DataView(ico.buffer);
    dv.setUint16(0, 0, true); // reserved
    dv.setUint16(2, 1, true); // type = icon
    dv.setUint16(4, 1, true); // image count
    ico[6] = dim >= 256 ? 0 : dim;
    ico[7] = dim >= 256 ? 0 : dim;
    ico[8] = 0; // palette
    ico[9] = 0; // reserved
    dv.setUint16(10, 1, true);  // color planes
    dv.setUint16(12, 32, true); // bpp
    dv.setUint32(14, pngBytes.length, true);
    dv.setUint32(18, 22, true); // offset
    ico.set(pngBytes, 22);

    return new Blob([ico], { type: "image/x-icon" });
  }

  /* ------------------------------------------------------------------------
   * Canvas Helpers
   * ------------------------------------------------------------------------ */
  function canvasToBlob(canvas, mime, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error(`${mime} kodlanamadı.`))),
        mime,
        quality
      );
    });
  }

  function hasTransparency(canvas) {
    const w = canvas.width;
    const h = canvas.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    // Sample down to max 256px for instant alpha detection
    const sw = Math.min(w, 256);
    const sh = Math.min(h, 256);
    const probe = document.createElement("canvas");
    probe.width = sw;
    probe.height = sh;
    probe.getContext("2d").drawImage(canvas, 0, 0, sw, sh);
    const d = probe.getContext("2d").getImageData(0, 0, sw, sh).data;
    for (let i = 3; i < d.length; i += 4) {
      if (d[i] < 250) return true;
    }
    return false;
  }

  function applyDocFilter(canvas) {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = imgData.data;
    // Crisp high-contrast grayscale suitable for study notes / documents
    for (let i = 0; i < d.length; i += 4) {
      let lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      lum = (lum - 128) * 1.28 + 136;
      if (lum > 235) lum = 255;
      else if (lum < 25) lum = 0;
      const v = Math.max(0, Math.min(255, Math.round(lum)));
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
    }
    ctx.putImageData(imgData, 0, 0);
  }

  function renderToCanvas(decoded, targetW, targetH, opts, fillOpaqueBg) {
    const rot = ((opts.rotate || 0) % 360 + 360) % 360;
    const swapped = rot === 90 || rot === 270;
    const outW = Math.max(1, Math.round(swapped ? targetH : targetW));
    const outH = Math.max(1, Math.round(swapped ? targetW : targetH));

    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    if (fillOpaqueBg) {
      ctx.fillStyle = opts.bgColor || "#FFFFFF";
      ctx.fillRect(0, 0, outW, outH);
    }

    ctx.save();
    ctx.translate(outW / 2, outH / 2);
    if (rot) ctx.rotate((rot * Math.PI) / 180);
    if (opts.flipH) ctx.scale(-1, 1);
    ctx.drawImage(decoded.source, -targetW / 2, -targetH / 2, targetW, targetH);
    ctx.restore();

    if (opts.docMode) {
      applyDocFilter(canvas);
    }
    return canvas;
  }

  function computeTargetDimensions(origW, origH, opts) {
    let w = origW;
    let h = origH;
    const mode = opts.resizeMode || "none";

    if (mode === "maxEdge" && opts.maxEdge > 0) {
      const longest = Math.max(origW, origH);
      if (longest > opts.maxEdge) {
        const ratio = opts.maxEdge / longest;
        w = Math.max(1, Math.round(origW * ratio));
        h = Math.max(1, Math.round(origH * ratio));
      }
    } else if (mode === "percent" && opts.percent > 0 && opts.percent < 100) {
      const ratio = opts.percent / 100;
      w = Math.max(1, Math.round(origW * ratio));
      h = Math.max(1, Math.round(origH * ratio));
    } else if (mode === "exact") {
      const reqW = Number(opts.width) || 0;
      const reqH = Number(opts.height) || 0;
      if (reqW > 0 && reqH > 0) {
        w = reqW;
        h = reqH;
      } else if (reqW > 0) {
        w = reqW;
        h = Math.max(1, Math.round(origH * (reqW / origW)));
      } else if (reqH > 0) {
        h = reqH;
        w = Math.max(1, Math.round(origW * (reqH / origH)));
      }
    }
    return { w, h };
  }

  async function encodeFormat(canvas, format, quality, pngLossy) {
    if (format === "ico") {
      return encodeIco(canvas, Math.min(256, Math.max(canvas.width, canvas.height)));
    }
    if (format === "png") {
      const lossless = await canvasToBlob(canvas, "image/png", 1);
      if (pngLossy !== false && quality < 0.99) {
        try {
          const quant = await encodeQuantizedPng(canvas, quality);
          return quant.size < lossless.size ? quant : lossless;
        } catch (_) {
          return lossless;
        }
      }
      return lossless;
    }
    const mime = FORMAT_MIME[format] || "image/jpeg";
    return canvasToBlob(canvas, mime, quality);
  }

  /**
   * Main Image Compression & Conversion Entry Point
   */
  async function processImage(file, options) {
    const opts = Object.assign(
      {
        format: "auto",       // auto | jpeg | webp | png | avif | ico
        mode: "quality",      // quality | target
        quality: 0.80,
        targetKB: 200,
        resizeMode: "none",   // none | maxEdge | percent | exact
        maxEdge: 1920,
        percent: 75,
        width: null,
        height: null,
        bgColor: "#FFFFFF",
        rotate: 0,
        flipH: false,
        docMode: false,
        pngLossy: true,
        icoSize: 128
      },
      options || {}
    );

    const caps = await detectEncodeSupport();
    const origBuffer = await file.arrayBuffer();
    const exif = parseExif(origBuffer);
    const decoded = await decodeImageFile(file);

    try {
      const { w: baseW, h: baseH } = computeTargetDimensions(decoded.width, decoded.height, opts);
      let chosenFormat = opts.format;

      if (chosenFormat === "avif" && !caps.avif) chosenFormat = "webp";
      if (chosenFormat === "webp" && !caps.webp) chosenFormat = "jpeg";

      // Check transparency on initial canvas
      const probeCanvas = renderToCanvas(decoded, baseW, baseH, opts, false);
      const isAlpha = hasTransparency(probeCanvas);

      // Helper to produce canvas for a format & scale
      const makeCanvas = (fmt, scale) => {
        const sw = Math.max(1, Math.round(baseW * scale));
        const sh = Math.max(1, Math.round(baseH * scale));
        const needsOpaqueBg = fmt === "jpeg";
        if (scale === 1 && !needsOpaqueBg) return probeCanvas;
        return renderToCanvas(decoded, sw, sh, opts, needsOpaqueBg);
      };

      // Handle ICO directly
      if (chosenFormat === "ico") {
        const icoBlob = await encodeIco(probeCanvas, opts.icoSize || 128);
        return buildResult(file, decoded, exif, icoBlob, "ico", opts.icoSize || 128, opts.icoSize || 128, 1, false);
      }

      // Auto-race format picker
      if (chosenFormat === "auto") {
        const candidates = isAlpha
          ? (caps.webp ? ["webp", "png"] : ["png"])
          : (caps.webp ? ["webp", "jpeg"] : ["jpeg"]);
        if (caps.avif && !isAlpha && opts.mode === "quality") {
          // Keep webp/jpeg fastest unless user picks AVIF explicitly
        }
        let bestBlob = null;
        let bestFmt = candidates[0];
        let bestW = probeCanvas.width;
        let bestH = probeCanvas.height;

        for (const cand of candidates) {
          const c = makeCanvas(cand, 1);
          const b = await encodeFormat(c, cand, opts.quality, opts.pngLossy);
          if (!bestBlob || b.size < bestBlob.size) {
            bestBlob = b;
            bestFmt = cand;
            bestW = c.width;
            bestH = c.height;
          }
        }

        if (opts.mode === "quality") {
          return buildResult(file, decoded, exif, bestBlob, bestFmt, bestW, bestH, opts.quality, false);
        }
        chosenFormat = bestFmt;
      }

      // Target File Size Binary Search Mode
      if (opts.mode === "target" && opts.targetKB > 0) {
        const targetBytes = Math.max(5 * 1024, Math.round(opts.targetKB * 1024));
        const scales = [1, 0.85, 0.72, 0.58, 0.45, 0.34, 0.24, 0.16];
        let bestBlob = null;
        let bestQ = opts.quality;
        let bestW = baseW;
        let bestH = baseH;
        let wasDownscaled = false;

        for (let sIdx = 0; sIdx < scales.length; sIdx++) {
          const scale = scales[sIdx];
          const canvas = makeCanvas(chosenFormat, scale);
          // Test high quality first
          const hiBlob = await encodeFormat(canvas, chosenFormat, 0.94, opts.pngLossy);
          if (hiBlob.size <= targetBytes) {
            bestBlob = hiBlob;
            bestQ = 0.94;
            bestW = canvas.width;
            bestH = canvas.height;
            wasDownscaled = scale < 1;
            break;
          }

          // Test low floor
          const loBlob = await encodeFormat(canvas, chosenFormat, 0.10, opts.pngLossy);
          if (loBlob.size > targetBytes) {
            // Even at low quality this resolution is too big -> remember smallest so far and downscale
            bestBlob = loBlob;
            bestQ = 0.10;
            bestW = canvas.width;
            bestH = canvas.height;
            wasDownscaled = scale < 1;
            continue;
          }

          // Binary search between 0.10 and 0.94 (6 iterations -> ~1.3% precision)
          let lo = 0.10;
          let hi = 0.94;
          let winner = loBlob;
          let winnerQ = lo;
          for (let iter = 0; iter < 6; iter++) {
            const mid = (lo + hi) / 2;
            const probe = await encodeFormat(canvas, chosenFormat, mid, opts.pngLossy);
            if (probe.size <= targetBytes) {
              winner = probe;
              winnerQ = mid;
              lo = mid;
            } else {
              hi = mid;
            }
          }
          bestBlob = winner;
          bestQ = winnerQ;
          bestW = canvas.width;
          bestH = canvas.height;
          wasDownscaled = scale < 1;
          break;
        }

        return buildResult(file, decoded, exif, bestBlob, chosenFormat, bestW, bestH, bestQ, wasDownscaled);
      }

      // Standard Quality Mode
      const finalCanvas = makeCanvas(chosenFormat, 1);
      const outBlob = await encodeFormat(finalCanvas, chosenFormat, opts.quality, opts.pngLossy);
      return buildResult(
        file,
        decoded,
        exif,
        outBlob,
        chosenFormat,
        finalCanvas.width,
        finalCanvas.height,
        opts.quality,
        false
      );
    } finally {
      decoded.cleanup();
    }
  }

  function buildResult(file, decoded, exif, blob, format, outW, outH, usedQuality, autoDownscaled) {
    const ext = FORMAT_EXT[format] || "jpg";
    const baseName = (file.name || "gorsel").replace(/\.[^.]+$/, "");
    const outName = `${baseName}.${ext}`;
    const savedBytes = file.size - blob.size;
    const savedPct = file.size > 0 ? (savedBytes / file.size) * 100 : 0;

    return {
      originalName: file.name,
      outputName: outName,
      format,
      mime: blob.type || FORMAT_MIME[format] || "application/octet-stream",
      blob,
      originalSize: file.size,
      outputSize: blob.size,
      savedBytes,
      savedPct,
      originalWidth: decoded.width,
      originalHeight: decoded.height,
      outputWidth: outW,
      outputHeight: outH,
      usedQuality: Math.round(usedQuality * 100),
      autoDownscaled,
      exif
    };
  }

  global.DosyaImage = {
    detectEncodeSupport,
    parseExif,
    decodeImageFile,
    processImage,
    encodeQuantizedPng,
    FORMAT_EXT,
    FORMAT_MIME
  };
})(window);
