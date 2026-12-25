/* ==========================================================================
 * Dosya Üssü — Zero-Dependency Archive, ZIP, GZIP, SVG & Inspector Engine
 * Runs 100% locally in-browser using CompressionStream / Web Crypto API.
 * ========================================================================== */

(function (global) {
  "use strict";

  const textEncoder = new TextEncoder();
  const textDecoder = new TextDecoder("utf-8", { fatal: false });

  // Precomputed IEEE 802.3 CRC-32 table
  const CRC_TABLE = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    CRC_TABLE[i] = c >>> 0;
  }

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  async function streamTransform(uint8, StreamCtor, format) {
    const cs = new StreamCtor(format);
    const writer = cs.writable.getWriter();
    const writePromise = writer.write(uint8).then(() => writer.close());
    const reader = cs.readable.getReader();
    const chunks = [];
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.byteLength;
    }
    await writePromise;
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.byteLength;
    }
    return out;
  }

  function supportsStreamFormat(isCompress, format) {
    try {
      const Ctor = isCompress ? global.CompressionStream : global.DecompressionStream;
      if (typeof Ctor !== "function") return false;
      new Ctor(format);
      return true;
    } catch (_) {
      return false;
    }
  }

  const HAS_DEFLATE_RAW = supportsStreamFormat(true, "deflate-raw");
  const HAS_INFLATE_RAW = supportsStreamFormat(false, "deflate-raw");
  const HAS_GZIP_COMP = supportsStreamFormat(true, "gzip");
  const HAS_GZIP_DECOMP = supportsStreamFormat(false, "gzip");
  const HAS_DEFLATE_ZLIB = supportsStreamFormat(true, "deflate");

  async function deflateRaw(bytes) {
    if (!HAS_DEFLATE_RAW) return null;
    try {
      return await streamTransform(bytes, global.CompressionStream, "deflate-raw");
    } catch (_) {
      return null;
    }
  }

  async function inflateRaw(bytes) {
    if (!HAS_INFLATE_RAW) {
      throw new Error("Bu tarayıcı ham DEFLATE açmayı desteklemiyor.");
    }
    return streamTransform(bytes, global.DecompressionStream, "deflate-raw");
  }

  async function deflateZlib(bytes) {
    if (!HAS_DEFLATE_ZLIB) {
      // Minimal valid uncompressed zlib fallback (stored blocks)
      const blocks = [];
      let pos = 0;
      while (pos < bytes.length || blocks.length === 0) {
        const len = Math.min(65535, bytes.length - pos);
        const isLast = (pos + len) >= bytes.length ? 1 : 0;
        const blk = new Uint8Array(5 + len);
        blk[0] = isLast;
        blk[1] = len & 0xff;
        blk[2] = (len >>> 8) & 0xff;
        const nlen = (~len) & 0xffff;
        blk[3] = nlen & 0xff;
        blk[4] = (nlen >>> 8) & 0xff;
        blk.set(bytes.subarray(pos, pos + len), 5);
        blocks.push(blk);
        pos += len;
        if (bytes.length === 0) break;
      }
      // Adler-32
      let a = 1, b = 0;
      for (let i = 0; i < bytes.length; i++) {
        a = (a + bytes[i]) % 65521;
        b = (b + a) % 65521;
      }
      const adler = ((b << 16) | a) >>> 0;
      let total = 2 + 4;
      for (const blk of blocks) total += blk.length;
      const out = new Uint8Array(total);
      out[0] = 0x78;
      out[1] = 0x01;
      let off = 2;
      for (const blk of blocks) {
        out.set(blk, off);
        off += blk.length;
      }
      out[off] = (adler >>> 24) & 0xff;
      out[off + 1] = (adler >>> 16) & 0xff;
      out[off + 2] = (adler >>> 8) & 0xff;
      out[off + 3] = adler & 0xff;
      return out;
    }
    return streamTransform(bytes, global.CompressionStream, "deflate");
  }

  async function gzipCompress(bytes) {
    if (!HAS_GZIP_COMP) {
      throw new Error("Bu tarayıcı GZIP sıkıştırmasını desteklemiyor.");
    }
    return streamTransform(bytes, global.CompressionStream, "gzip");
  }

  async function gzipDecompress(bytes) {
    if (!HAS_GZIP_DECOMP) {
      throw new Error("Bu tarayıcı GZIP açmayı desteklemiyor.");
    }
    return streamTransform(bytes, global.DecompressionStream, "gzip");
  }

  function dosDateTime(date) {
    const d = date instanceof Date ? date : new Date();
    const year = Math.max(1980, Math.min(2107, d.getFullYear()));
    const dosTime =
      ((d.getHours() & 0x1f) << 11) |
      ((d.getMinutes() & 0x3f) << 5) |
      ((Math.floor(d.getSeconds() / 2)) & 0x1f);
    const dosDate =
      (((year - 1980) & 0x7f) << 9) |
      (((d.getMonth() + 1) & 0x0f) << 5) |
      (d.getDate() & 0x1f);
    return { dosTime, dosDate };
  }

  function uniqueEntryName(name, used) {
    const clean = String(name || "dosya").replace(/^\/+/, "").replace(/\.\.+/g, ".");
    if (!used.has(clean.toLowerCase())) {
      used.add(clean.toLowerCase());
      return clean;
    }
    const dot = clean.lastIndexOf(".");
    const base = dot > 0 ? clean.slice(0, dot) : clean;
    const ext = dot > 0 ? clean.slice(dot) : "";
    let idx = 2;
    while (used.has(`${base}-${idx}${ext}`.toLowerCase())) idx++;
    const candidate = `${base}-${idx}${ext}`;
    used.add(candidate.toLowerCase());
    return candidate;
  }

  // Already-compressed binary extensions don't benefit from deflate
  const ALREADY_COMPRESSED_RE = /\.(jpg|jpeg|webp|avif|png|gif|zip|gz|7z|rar|mp4|mkv|mov|mp3|aac|ogg|woff2)$/i;

  /**
   * Create a standard ZIP Blob from [{ name, data: Uint8Array|Blob, lastModified?, forceCompress? }]
   */
  async function createZip(entries, options) {
    const opts = options || {};
    const compress = opts.compress !== false;
    const onProgress = typeof opts.onProgress === "function" ? opts.onProgress : null;
    const usedNames = new Set();
    const localParts = [];
    const centralParts = [];
    let offset = 0;
    let totalRaw = 0;

    for (let i = 0; i < entries.length; i++) {
      const item = entries[i];
      const name = uniqueEntryName(item.name, usedNames);
      const nameBytes = textEncoder.encode(name);
      const rawBytes = item.data instanceof Uint8Array
        ? item.data
        : new Uint8Array(await item.data.arrayBuffer());
      totalRaw += rawBytes.byteLength;

      const crc = crc32(rawBytes);
      let method = 0; // STORED
      let payload = rawBytes;

      const shouldTryDeflate =
        compress &&
        HAS_DEFLATE_RAW &&
        rawBytes.byteLength > 64 &&
        (item.forceCompress || !ALREADY_COMPRESSED_RE.test(name));

      if (shouldTryDeflate) {
        const deflated = await deflateRaw(rawBytes);
        if (deflated && deflated.byteLength < rawBytes.byteLength) {
          method = 8; // DEFLATE
          payload = deflated;
        }
      }

      const { dosTime, dosDate } = dosDateTime(
        item.lastModified ? new Date(item.lastModified) : new Date()
      );

      // Local File Header (30 bytes + filename)
      const localHeader = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(localHeader.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);          // version needed
      lv.setUint16(6, 0x0800, true);      // UTF-8 filename flag
      lv.setUint16(8, method, true);      // compression method
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, payload.byteLength, true);
      lv.setUint32(22, rawBytes.byteLength, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      localHeader.set(nameBytes, 30);

      localParts.push(localHeader, payload);

      // Central Directory File Header (46 bytes + filename)
      const centralHeader = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(centralHeader.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);          // version made by
      cv.setUint16(6, 20, true);          // version needed
      cv.setUint16(8, 0x0800, true);      // UTF-8 flag
      cv.setUint16(10, method, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, payload.byteLength, true);
      cv.setUint32(24, rawBytes.byteLength, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);          // extra len
      cv.setUint16(32, 0, true);          // comment len
      cv.setUint16(34, 0, true);          // disk start
      cv.setUint16(36, 0, true);          // internal attr
      cv.setUint32(38, 0, true);          // external attr
      cv.setUint32(42, offset, true);     // local header offset
      centralHeader.set(nameBytes, 46);

      centralParts.push(centralHeader);
      offset += localHeader.byteLength + payload.byteLength;

      if (onProgress) onProgress((i + 1) / entries.length, name);
    }

    let centralSize = 0;
    for (const part of centralParts) centralSize += part.byteLength;

    // End of Central Directory Record (22 bytes)
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const blob = new Blob([...localParts, ...centralParts, eocd], {
      type: "application/zip"
    });

    return {
      blob,
      rawSize: totalRaw,
      zipSize: blob.size,
      fileCount: entries.length
    };
  }

  /**
   * Read & inspect entries from a ZIP ArrayBuffer without eagerly inflating all files.
   */
  async function readZip(buffer) {
    const bytes = new Uint8Array(buffer);
    const view = new DataView(buffer);

    // Locate EOCD signature 0x06054b50 from end
    const minOff = Math.max(0, bytes.length - 65557);
    let eocdOff = -1;
    for (let i = bytes.length - 22; i >= minOff; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocdOff = i;
        break;
      }
    }
    if (eocdOff < 0) {
      throw new Error("Geçerli bir ZIP arşivi bulunamadı.");
    }

    const totalEntries = view.getUint16(eocdOff + 10, true);
    const cdSize = view.getUint32(eocdOff + 12, true);
    const cdOffset = view.getUint32(eocdOff + 16, true);

    const files = [];
    let ptr = cdOffset;
    const cdEnd = Math.min(bytes.length, cdOffset + cdSize);

    for (let i = 0; i < totalEntries && ptr + 46 <= cdEnd; i++) {
      if (view.getUint32(ptr, true) !== 0x02014b50) break;
      const flags = view.getUint16(ptr + 8, true);
      const method = view.getUint16(ptr + 10, true);
      const compSize = view.getUint32(ptr + 20, true);
      const uncompSize = view.getUint32(ptr + 24, true);
      const nameLen = view.getUint16(ptr + 28, true);
      const extraLen = view.getUint16(ptr + 30, true);
      const commentLen = view.getUint16(ptr + 32, true);
      const localOff = view.getUint32(ptr + 42, true);

      const nameSlice = bytes.subarray(ptr + 46, ptr + 46 + nameLen);
      const name = textDecoder.decode(nameSlice);
      ptr += 46 + nameLen + extraLen + commentLen;

      // Skip directories and macOS resource forks
      if (name.endsWith("/") || name.startsWith("__MACOSX/") || name.includes("/._")) {
        continue;
      }

      const encrypted = (flags & 0x01) !== 0;

      files.push({
        name,
        baseName: name.split("/").pop() || name,
        method,
        compressedSize: compSize,
        size: uncompSize,
        encrypted,
        async extract() {
          if (encrypted) {
            throw new Error("Parola korumalı ZIP dosyaları tarayıcıda açılamaz.");
          }
          if (view.getUint32(localOff, true) !== 0x04034b50) {
            throw new Error("ZIP iç başlığı bozuk.");
          }
          const lNameLen = view.getUint16(localOff + 26, true);
          const lExtraLen = view.getUint16(localOff + 28, true);
          const dataStart = localOff + 30 + lNameLen + lExtraLen;
          const compData = bytes.subarray(dataStart, dataStart + compSize);
          if (method === 0) {
            return new Uint8Array(compData);
          }
          if (method === 8) {
            return inflateRaw(compData);
          }
          throw new Error(`Desteklenmeyen ZIP sıkıştırma yöntemi (${method}).`);
        }
      });
    }

    return files;
  }

  /**
   * Optimize an SVG text safely in-browser (strips comments, metadata, editor bloat, precision)
   */
  function optimizeSvg(svgText, precision) {
    const decimals = typeof precision === "number" ? precision : 2;
    let out = String(svgText || "");
    // Remove XML comments
    out = out.replace(/<!--[\s\S]*?-->/g, "");
    // Remove <?xml ... ?> and <!DOCTYPE ...>
    out = out.replace(/<\?xml[\s\S]*?\?>/gi, "");
    out = out.replace(/<!DOCTYPE[\s\S]*?>/gi, "");
    // Remove <metadata> and <title>/<desc> bloat from editors
    out = out.replace(/<metadata[\s\S]*?<\/metadata>/gi, "");
    // Remove Inkscape / Sodipodi / Illustrator / Sketch namespaces & attributes
    out = out.replace(/\s+(?:xmlns:)?(?:inkscape|sodipodi|sketch|dc|cc|rdf|i)(?::[a-z0-9_-]+)?="[^"]*"/gi, "");
    out = out.replace(/<(?:sodipodi|inkscape):[^>]*?\/>/gi, "");
    out = out.replace(/<(?:sodipodi|inkscape):[^>]*?>[\s\S]*?<\/(?:sodipodi|inkscape):[^>]*?>/gi, "");
    // Remove data-name and empty defs
    out = out.replace(/\s+data-name="[^"]*"/gi, "");
    out = out.replace(/<defs>\s*<\/defs>/gi, "");
    // Trim long decimal numbers inside attributes
    if (decimals >= 0 && decimals <= 4) {
      const factor = Math.pow(10, decimals);
      out = out.replace(/(\d+\.\d{3,})/g, (m) => {
        const n = Number(m);
        if (!Number.isFinite(n)) return m;
        return String(Math.round(n * factor) / factor);
      });
    }
    // Collapse whitespace between tags
    out = out.replace(/>\s+</g, "><");
    out = out.replace(/\s{2,}/g, " ");
    return out.trim();
  }

  /**
   * Inspect any file's real magic-byte type + SHA-256 checksum
   */
  function detectMagicType(bytes, fileName) {
    const hex = (n) =>
      Array.from(bytes.subarray(0, n))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("")
        .toUpperCase();

    const h12 = hex(12);
    if (h12.startsWith("FFD8FF")) return { label: "JPEG Görsel", mime: "image/jpeg" };
    if (h12.startsWith("89504E470D0A1A0A")) return { label: "PNG Görsel", mime: "image/png" };
    if (h12.startsWith("47494638")) return { label: "GIF Görsel", mime: "image/gif" };
    if (h12.startsWith("52494646") && bytes.length >= 12) {
      const tag = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
      if (tag === "WEBP") return { label: "WebP Görsel", mime: "image/webp" };
      if (tag === "WAVE") return { label: "WAV Ses", mime: "audio/wav" };
      if (tag === "AVI ") return { label: "AVI Video", mime: "video/x-msvideo" };
    }
    if (h12.startsWith("255044462D")) return { label: "PDF Belgesi", mime: "application/pdf" };
    if (h12.startsWith("504B0304") || h12.startsWith("504B0506")) {
      const lower = (fileName || "").toLowerCase();
      if (lower.endsWith(".docx")) return { label: "Word Belgesi (DOCX / ZIP)", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
      if (lower.endsWith(".xlsx")) return { label: "Excel Tablosu (XLSX / ZIP)", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };
      if (lower.endsWith(".pptx")) return { label: "Sunum (PPTX / ZIP)", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation" };
      if (lower.endsWith(".epub")) return { label: "EPUB E-Kitap (ZIP)", mime: "application/epub+zip" };
      return { label: "ZIP Arşivi", mime: "application/zip" };
    }
    if (h12.startsWith("1F8B")) return { label: "GZIP Sıkıştırılmış Dosya", mime: "application/gzip" };
    if (h12.startsWith("377ABCAF271C")) return { label: "7-Zip Arşivi", mime: "application/x-7z-compressed" };
    if (h12.startsWith("526172211A07")) return { label: "RAR Arşivi", mime: "application/vnd.rar" };
    if (h12.startsWith("424D")) return { label: "BMP Görsel", mime: "image/bmp" };
    if (h12.startsWith("00000100")) return { label: "ICO İkon Dosyası", mime: "image/x-icon" };
    if (h12.startsWith("49492A00") || h12.startsWith("4D4D002A")) return { label: "TIFF Görsel", mime: "image/tiff" };
    if (bytes.length >= 12) {
      const ftyp = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
      if (ftyp === "ftyp") {
        const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
        if (/^(heic|heix|hevc|mif1|msf1)$/i.test(brand)) return { label: "HEIC / HEIF Fotoğraf", mime: "image/heic" };
        if (/^(avif|avis)$/i.test(brand)) return { label: "AVIF Görsel", mime: "image/avif" };
        return { label: `ISO Medya (${brand.trim()})`, mime: "video/mp4" };
      }
    }
    const sample = textDecoder.decode(bytes.subarray(0, 256)).trim();
    if (sample.startsWith("<svg") || (sample.startsWith("<?xml") && sample.includes("<svg"))) {
      return { label: "SVG Vektör Görsel", mime: "image/svg+xml" };
    }
    if (sample.startsWith("{") || sample.startsWith("[")) {
      return { label: "JSON Veri Dosyası", mime: "application/json" };
    }
    return { label: "Genel / Metin Dosyası", mime: "application/octet-stream" };
  }

  async function sha256Hex(buffer) {
    if (!global.crypto || !global.crypto.subtle) {
      return "Web Crypto desteklenmiyor";
    }
    const hash = await global.crypto.subtle.digest("SHA-256", buffer);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  function slugifyTurkish(str) {
    const map = {
      "ç": "c", "Ç": "c", "ğ": "g", "Ğ": "g", "ı": "i", "İ": "i",
      "ö": "o", "Ö": "o", "ş": "s", "Ş": "s", "ü": "u", "Ü": "u"
    };
    return String(str || "")
      .replace(/[çÇğĞıİöÖşŞüÜ]/g, (ch) => map[ch] || ch)
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/-{2,}/g, "-")
      .replace(/^-|-$/g, "");
  }

  global.DosyaZip = {
    crc32,
    deflateRaw,
    inflateRaw,
    deflateZlib,
    gzipCompress,
    gzipDecompress,
    createZip,
    readZip,
    optimizeSvg,
    detectMagicType,
    sha256Hex,
    slugifyTurkish,
    capabilities: {
      deflateRaw: HAS_DEFLATE_RAW,
      inflateRaw: HAS_INFLATE_RAW,
      gzip: HAS_GZIP_COMP && HAS_GZIP_DECOMP,
      deflateZlib: HAS_DEFLATE_ZLIB
    }
  };
})(window);
