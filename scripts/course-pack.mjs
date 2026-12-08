#!/usr/bin/env node
/**
 * course-pack.mjs — data/course/a1-units.json → packs/course-a1.json
 * Ünite kelimelerini packs/cefr.json'dan çözer; eksik kelimeleri atar.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (p, d) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : d);
const units = readJson(resolve(ROOT, "data/course/a1-units.json"), {});
const cefr = readJson(resolve(ROOT, "packs/cefr.json"), []);
const by = new Map(cefr.map((o) => [o.w, o]));

const out = [];
for (const n of Object.keys(units).map(Number).sort((a, b) => a - b)) {
  const u = units[n];
  const words = (u.words || []).map((w) => by.get(String(w).toLowerCase())).filter(Boolean)
    .map((o) => ({ w: o.w, ar: o.ar, tr: o.tr, d: o.d, s: o.s, z: o.z, lvl: o.lvl }));
  if (words.length < 6) { console.warn(`atlandı ${n}: ${words.length} kelime`); continue; }
  out.push({
    id: "a1-" + String(n).padStart(2, "0"),
    n,
    title: { en: u.title, ar: u.title_ar, tr: u.title_tr },
    can: { en: u.can, ar: u.can_ar, tr: u.can_tr },
    grammar: { name: u.grammar, note: { ar: u.note_ar, tr: u.note_tr }, examples: u.examples },
    dialogue: { title: { ar: u.dialogue?.title_ar, tr: u.dialogue?.title_tr }, lines: u.dialogue?.lines || [] },
    words,
  });
}

const pack = { id: "course-a1", level: "A1", units: out };
writeFileSync(resolve(ROOT, "packs/course-a1.json"), JSON.stringify(pack));
console.log(`packs/course-a1.json: ${out.length} ünite · ${out.reduce((a, u) => a + u.words.length, 0)} kelime`);
