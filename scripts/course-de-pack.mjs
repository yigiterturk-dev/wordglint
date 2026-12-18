#!/usr/bin/env node
/**
 * course-de-pack.mjs — data/course-de/a1-units.json → packs/course-de.json
 *
 * Hedef dil Almanca. Her kelimede tr (Türkçe) ve d (İngilizce) anlam var;
 * ders örnek/diyalog çevirileri tr + mt (İngilizce) olarak taşınır.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (p, d) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : d);

const units = readJson(resolve(ROOT, "data/course-de/a1-units.json"), []);
const blueprint = readJson(resolve(ROOT, "data/course-de/a1-blueprint.json"), []);
const byN = new Map(units.map((u) => [u.n, u]));
const out = [];

for (const bp of blueprint) {
  const u = byN.get(bp.n);
  if (!u) { console.warn(`atlandı de-a1-${bp.n}: ünite yok`); continue; }
  const words = (u.words || [])
    .filter((w) => w && w.w && w.tr && w.d && w.s)
    .map((w) => ({ w: w.w, tr: w.tr, d: w.d, s: w.s, z: 1, lvl: "A1" }));
  const examples = (u.examples || [])
    .filter((e) => e && e.en && e.tr && e.mt)
    .map((e) => ({ en: e.en, tr: e.tr, mt: e.mt }));
  const lines = ((u.dialogue && u.dialogue.lines) || [])
    .filter((l) => l && l.en && l.tr && l.mt)
    .map((l) => ({ who: l.who === "B" ? "B" : "A", en: l.en, tr: l.tr, mt: l.mt }));
  if (words.length < 8 || examples.length < 5 || lines.length < 5) {
    console.warn(`atlandı de-a1-${bp.n}: eksik içerik`);
    continue;
  }
  out.push({
    id: "de-a1-" + String(bp.n).padStart(2, "0"),
    n: bp.n,
    level: "A1",
    title: { en: u.title_en || bp.title, tr: u.title_tr || bp.title },
    can: { en: u.can_en, tr: u.can_tr },
    grammar: {
      name: bp.grammar,
      nameTr: bp.grammar_tr || bp.grammar,
      note: { en: u.note_en, tr: u.note_tr },
      examples,
    },
    dialogue: {
      title: { en: (u.dialogue && u.dialogue.title_en) || "", tr: (u.dialogue && u.dialogue.title_tr) || "" },
      lines,
    },
    words,
  });
}

writeFileSync(
  resolve(ROOT, "packs/course-de.json"),
  JSON.stringify({ id: "course-de", levels: ["A1"], units: out })
);
console.log(`packs/course-de.json: ${out.length} ünite · ${out.reduce((a, u) => a + u.words.length, 0)} kelime`);
