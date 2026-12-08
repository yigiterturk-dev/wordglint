#!/usr/bin/env node
/**
 * course-pack.mjs — data/course/<level>-units.json → packs/course.json
 * Tüm seviyeleri (A1–C1) sırayla birleştirir; kelimeleri packs/cefr.json'dan çözer.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (p, d) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : d);
const cefr = readJson(resolve(ROOT, "packs/cefr.json"), []);
const by = new Map(cefr.map((o) => [o.w, o]));
const LEVELS = ["A1", "A2", "B1", "B2", "C1"];
const out = [];

for (const level of LEVELS) {
  const units = readJson(resolve(ROOT, `data/course/${level.toLowerCase()}-units.json`), {});
  for (const n of Object.keys(units).map(Number).sort((a, b) => a - b)) {
    const u = units[n];
    const words = (u.words || []).map((w) => by.get(String(w).toLowerCase())).filter(Boolean)
      .map((o) => ({ w: o.w, ar: o.ar, tr: o.tr, d: o.d, s: o.s, z: o.z, lvl: o.lvl }));
    if (words.length < 6) { console.warn(`atlandı ${level}-${n}: ${words.length} kelime`); continue; }
    out.push({
      id: level.toLowerCase() + "-" + String(n).padStart(2, "0"),
      n, level,
      title: { en: u.title, ar: u.title_ar, tr: u.title_tr },
      can: { en: u.can, ar: u.can_ar, tr: u.can_tr },
      grammar: { name: u.grammar, note: { ar: u.note_ar, tr: u.note_tr }, examples: u.examples },
      dialogue: { title: { ar: u.dialogue?.title_ar, tr: u.dialogue?.title_tr }, lines: u.dialogue?.lines || [] },
      words,
    });
  }
}

writeFileSync(resolve(ROOT, "packs/course.json"), JSON.stringify({ id: "course", levels: LEVELS.filter(l => out.some(u => u.level === l)), units: out }));
console.log(`packs/course.json: ${out.length} ünite · ${out.reduce((a, u) => a + u.words.length, 0)} kelime`);
