#!/usr/bin/env node
/**
 * cefr-seed.mjs — CEFR-J + Octanove (A1–C1) → data/cefr.seed.json
 *
 * Kaynaklar (data/source/, Open Language Profiles):
 *   cefrj-vocabulary-profile-1.5.csv      A1–B2 (Tono Lab, ticari kullanıma açık, atıf şart)
 *   octanove-vocabulary-profile-c1c2.csv  C1–C2 (Octanove Labs, CC BY-SA 4.0)
 *   word-frequency.csv                    frekans sırası (Google n-gram, Maxime Deschamps)
 *
 * Çıktı: [{ w, lvl, z, pos, v? }] — seviye sonra frekans sırasına göre.
 *   w   = kanonik tek kelime (çok varyantlı girişlerde ilk yazım)
 *   v   = diğer yazımlar (colour / color gibi); içerik eşleşmesinde kullanılır
 *   z   = uygulamadaki zorluk (A1/A2 → 1, B1/B2 → 2, C1 → 3)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = resolve(ROOT, "data/source");

function loadCsv(file, sep = ",") {
  const lines = readFileSync(resolve(SRC, file), "utf8").split(/\r?\n/).filter(Boolean);
  const head = lines[0].split(sep).map((s) => s.trim());
  return lines.slice(1).map((line) => {
    const cells = line.split(sep);
    const row = {};
    head.forEach((k, i) => (row[k] = (cells[i] || "").trim()));
    return row;
  });
}

const ORDER = { A1: 1, A2: 2, B1: 3, B2: 4, C1: 5 };
const Z = { A1: 1, A2: 1, B1: 2, B2: 2, C1: 3 };
const FUNC = new Set([
  "determiner", "preposition", "conjunction", "pronoun", "modal auxiliary",
  "number", "interjection", "infinitive-to", "be-verb", "do-verb", "have-verb",
]);
// Öğrenme uygulamasına girmeyecek sözler (hakaret / cinsel şiddet).
const BLOCK = new Set([
  "gook", "nigger", "nigga", "faggot", "retard", "chink", "spic", "kike",
  "wetback", "tranny", "slut", "whore", "rape", "nazi",
]);

const clean = (s) => s.replace(/[.,;:]+$/, "").trim();
const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();

const cefrj = loadCsv("cefrj-vocabulary-profile-1.5.csv").map((o) => ({ ...o, src: "cefrj" }));
const oct = loadCsv("octanove-vocabulary-profile-c1c2-1.0.csv").map((o) => ({ ...o, src: "oct" }));

const byWord = new Map();
const skipped = { level: 0, func: 0, phrase: 0, weird: 0, dup: 0 };

for (const row of [...cefrj, ...oct]) {
  if (!ORDER[row.CEFR]) { skipped.level++; continue; }
  if (FUNC.has(norm(row.pos))) { skipped.func++; continue; }

  const variants = norm(row.headword).split("/").map(clean).filter(Boolean);
  const canon = variants[0];
  if (!canon) { skipped.weird++; continue; }
  if (BLOCK.has(canon)) { skipped.weird++; continue; }
  // tek token: harf + (iç tire / kesme işareti)
  if (!/^[a-z][a-z'’-]*$/.test(canon)) { /\s/.test(canon) ? skipped.phrase++ : skipped.weird++; continue; }

  const seen = byWord.get(canon);
  if (seen) {
    skipped.dup++;
    if (ORDER[row.CEFR] < ORDER[seen.lvl]) { seen.lvl = row.CEFR; seen.pos = row.pos; }
    row.headword.split("/").map(clean).filter(Boolean).slice(1).forEach((v) => {
      if (!seen.v.includes(v)) seen.v.push(v);
    });
    continue;
  }
  byWord.set(canon, { w: canon, lvl: row.CEFR, pos: row.pos, v: variants.slice(1) });
}

const freq = new Map();
for (const line of readFileSync(resolve(SRC, "word-frequency.csv"), "utf8").split("\n").slice(1)) {
  const cells = line.split(",");
  if (cells.length < 2) continue;
  const w = cells[1].trim().toLowerCase();
  const rank = Number(cells[0]);
  if (w && !freq.has(w)) freq.set(w, rank);
}

const out = [...byWord.values()]
  .map((o) => ({ w: o.w, lvl: o.lvl, z: Z[o.lvl], pos: o.pos, ...(o.v.length ? { v: o.v } : {}) }))
  .sort((a, b) =>
    ORDER[a.lvl] - ORDER[b.lvl] ||
    (freq.get(a.w) || 1e9) - (freq.get(b.w) || 1e9) ||
    a.w.localeCompare(b.w)
  );

writeFileSync(resolve(ROOT, "data/cefr.seed.json"), JSON.stringify(out, null, 0));

const counts = {};
out.forEach((o) => (counts[o.lvl] = (counts[o.lvl] || 0) + 1));
console.log(`cefr.seed.json: ${out.length} kelime`, counts);
console.log("atlanan:", skipped);
