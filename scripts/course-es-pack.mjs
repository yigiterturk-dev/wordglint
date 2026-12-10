#!/usr/bin/env node
/**
 * course-es-pack.mjs — data/course-es/a1-units.json → packs/course-es.json
 * İspanyolca kursu (A1, Türkçe anlamlar). İngilizce course-pack.mjs'ten farkı:
 * kelimeler cefr.json'dan çözülmez, ünite dosyasında gömülüdür.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (p, d) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : d);

const units = readJson(resolve(ROOT, "data/course-es/a1-units.json"), []);
const LEVELS = ["A1"];
const out = [];

for (const u of units) {
  const words = (u.words || [])
    .filter((w) => w && w.w && w.tr && w.s)
    .map((w) => ({ w: w.w, tr: w.tr, d: w.d || "", s: w.s, z: w.z || 1, lvl: u.level || "A1" }));
  if (words.length < 6) {
    console.warn(`atlandı es-${u.n}: ${words.length} kelime`);
    continue;
  }
  out.push({
    id: "es-a1-" + String(u.n).padStart(2, "0"),
    n: u.n,
    level: u.level || "A1",
    title: { en: u.title.en, tr: u.title.tr },
    can: { en: u.can.en, tr: u.can.tr },
    grammar: { name: u.grammar.name, note: { tr: u.grammar.note.tr }, examples: u.grammar.examples || [] },
    dialogue: { title: { tr: (u.dialogue && u.dialogue.title && u.dialogue.title.tr) || "" }, lines: (u.dialogue && u.dialogue.lines) || [] },
    words,
  });
}

writeFileSync(
  resolve(ROOT, "packs/course-es.json"),
  JSON.stringify({ id: "course-es", levels: LEVELS.filter((l) => out.some((u) => u.level === l)), units: out })
);
console.log(`packs/course-es.json: ${out.length} ünite · ${out.reduce((a, u) => a + u.words.length, 0)} kelime`);
