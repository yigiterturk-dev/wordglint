#!/usr/bin/env node
/**
 * cefr-pack.mjs — data/cefr.seed.json + data/cefr-gen/entries.json → packs/cefr.json
 *
 * Mevcut core/academic/exam paketlerinde karşılığı olan kelimelerde onların
 * İngilizce tanım/örneği ve varsa Türkçe anlamı korunur; Arapça her zaman üretilir.
 *
 * Ünite sırası: önce elle seçilmiş somut başlangıç kelimeleri (CEFR_STARTER),
 * sonra seed sırası (seviye → frekans).
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (p, d) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : d);

const seed = readJson(resolve(ROOT, "data/cefr.seed.json"), []);
const entries = readJson(resolve(ROOT, "data/cefr-gen/entries.json"), {});
const trGen = readJson(resolve(ROOT, "data/cefr-gen/tr.json"), {});
// Üretici kapısına takılan az sayıda kelime için elle yazılmış düzeltmeler.
for (const m of readJson(resolve(ROOT, "data/cefr-gen/manual.json"), [])) {
  entries[m.w] = { ...entries[m.w], ...m };
}

const existing = new Map();
for (const pack of ["core", "academic", "exam"]) {
  for (const o of readJson(resolve(ROOT, `packs/${pack}.json`), [])) existing.set(o.w.toLowerCase(), o);
}
const existingFor = (s) => {
  for (const key of [s.w, ...(s.v || [])]) {
    const hit = existing.get(String(key).toLowerCase());
    if (hit) return hit;
  }
  return null;
};

// Elle seçilmiş başlangıç: somut, günlük, A1. Üniteler 8'er kelime.
const CEFR_STARTER = [
  "water", "food", "bread", "milk", "apple", "rice", "egg", "meat",
  "eat", "drink", "tea", "coffee", "sugar", "salt", "cook", "fish",
  "family", "mother", "father", "brother", "sister", "friend", "name", "baby",
  "boy", "girl", "man", "woman", "child", "people", "person", "home",
  "house", "room", "door", "window", "bed", "table", "chair", "kitchen",
  "bathroom", "garden", "key", "school", "teacher", "student", "book", "pen",
  "paper", "read", "write", "learn", "lesson", "class", "hand", "head",
  "eye", "ear", "nose", "mouth", "foot", "hair", "face", "arm",
  "leg", "day", "night", "morning", "evening", "today", "tomorrow", "yesterday",
  "week", "month", "year", "time", "hour", "minute", "dog", "cat",
  "bird", "horse", "animal", "cow", "sheep", "big", "small", "hot",
  "cold", "good", "bad", "new", "old", "happy", "sad", "red",
  "blue", "green", "black", "white", "long", "short", "fast", "slow",
  "go", "come", "see", "get", "make", "take", "want", "know",
  "think", "say", "give", "look", "use", "work", "help", "love",
  "like", "live", "play", "sleep", "open", "close", "buy", "sell",
  "walk", "run", "speak", "listen",
];

const out = [];
const missing = { ar: 0, d: 0, s: 0 };
const byLevel = {};
const seen = new Set();

function push(s) {
  if (seen.has(s.w)) return;
  const e = entries[s.w];
  const ex = existingFor(s);
  const ar = e && e.ar ? e.ar : "";
  // A1/A2'de modele ürettirdiğimiz sade tanım/örnek; B1+'ta eski paketlerin zengin içeriği.
  const beginner = s.lvl === "A1" || s.lvl === "A2";
  const d = beginner ? (e && e.d) || (ex && ex.d) || "" : (ex && ex.d) || (e && e.d) || "";
  const sen = beginner ? (e && e.s) || (ex && ex.s) || "" : (ex && ex.s) || (e && e.s) || "";
  const tr = (ex && ex.tr) || trGen[s.w] || (e && e.tr) || "";
  if (!ar) { missing.ar++; return; }
  if (!d) { missing.d++; return; }
  if (!sen) { missing.s++; return; }
  seen.add(s.w);
  out.push({ w: s.w, ar, ...(tr ? { tr } : {}), d, s: sen, z: s.z, lvl: s.lvl });
  byLevel[s.lvl] = (byLevel[s.lvl] || 0) + 1;
}

const seedByWord = new Map(seed.map((s) => [s.w, s]));
CEFR_STARTER.forEach((w) => seedByWord.has(w) && push(seedByWord.get(w)));
seed.forEach(push);

writeFileSync(resolve(ROOT, "packs/cefr.json"), JSON.stringify(out));
writeFileSync(
  resolve(ROOT, "packs/_meta-cefr.json"),
  JSON.stringify({ pack: "cefr", count: out.length, total: seed.length, levels: byLevel, missing, updated: new Date().toISOString() }, null, 2)
);

console.log(`packs/cefr.json: ${out.length}/${seed.length} kelime`, byLevel);
console.log("eksik:", missing);
