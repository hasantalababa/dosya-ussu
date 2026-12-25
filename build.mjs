#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = path.dirname(new URL(import.meta.url).pathname);

function minifyCss(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ")
    .replace(/\s*([{}:;,>+~])\s*/g, "$1")
    .replace(/;}/g, "}")
    // Preserve space around `and` in @media rules and calc() operators
    .replace(/@media\s*\(/g, "@media (")
    .replace(/\)and\(/g, ") and (")
    .replace(/\band\(/g, "and (")
    .replace(/calc\(([^)]+)\)/g, (m) =>
      m.replace(/([0-9a-z%)])([+-])([0-9a-z(])/gi, "$1 $2 $3")
    )
    .trim();
}

function minifyJsSafe(code) {
  // Safe comment-stripping & blank-line trimmer without touching strings/regexes
  let out = "";
  let i = 0;
  const n = code.length;
  let state = "code"; // code | sq | dq | tpl | line | block
  while (i < n) {
    const ch = code[i];
    const next = code[i + 1];
    if (state === "code") {
      if (ch === "/" && next === "/") {
        state = "line";
        i += 2;
        continue;
      }
      if (ch === "/" && next === "*") {
        state = "block";
        i += 2;
        continue;
      }
      if (ch === "'") state = "sq";
      else if (ch === '"') state = "dq";
      else if (ch === "`") state = "tpl";
      out += ch;
      i++;
    } else if (state === "line") {
      if (ch === "\n") {
        state = "code";
        out += "\n";
      }
      i++;
    } else if (state === "block") {
      if (ch === "*" && next === "/") {
        state = "code";
        i += 2;
        continue;
      }
      i++;
    } else if (state === "sq") {
      out += ch;
      if (ch === "\\" && i + 1 < n) { out += next; i += 2; continue; }
      if (ch === "'") state = "code";
      i++;
    } else if (state === "dq") {
      out += ch;
      if (ch === "\\" && i + 1 < n) { out += next; i += 2; continue; }
      if (ch === '"') state = "code";
      i++;
    } else if (state === "tpl") {
      out += ch;
      if (ch === "\\" && i + 1 < n) { out += next; i += 2; continue; }
      if (ch === "`") state = "code";
      i++;
    }
  }
  return out
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join("\n");
}

const cssSrc = fs.readFileSync(path.join(ROOT, "src/styles.css"), "utf8");
const cssMin = minifyCss(cssSrc);
fs.writeFileSync(path.join(ROOT, "styles.min.css"), cssMin, "utf8");
console.log(`styles.min.css: ${(cssSrc.length / 1024).toFixed(1)} KB -> ${(cssMin.length / 1024).toFixed(1)} KB`);

const jsFiles = [
  ["src/zip-engine.js", "zip-engine.min.js"],
  ["src/image-engine.js", "image-engine.min.js"],
  ["src/pdf-engine.js", "pdf-engine.min.js"],
  ["src/app.js", "app.min.js"]
];

for (const [srcRel, outRel] of jsFiles) {
  const srcPath = path.join(ROOT, srcRel);
  const outPath = path.join(ROOT, outRel);
  const raw = fs.readFileSync(srcPath, "utf8");
  const min = minifyJsSafe(raw);
  fs.writeFileSync(outPath, min, "utf8");
  execFileSync("node", ["--check", outPath]);
  console.log(`${outRel}: ${(raw.length / 1024).toFixed(1)} KB -> ${(min.length / 1024).toFixed(1)} KB (node --check OK)`);
}

execFileSync("node", ["--check", path.join(ROOT, "sw.js")]);
console.log("sw.js syntax OK");
