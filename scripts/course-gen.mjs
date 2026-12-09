#!/usr/bin/env node
/**
 * course-gen.mjs — A1 müfredatı için ünite içeriği üretir.
 *
 * Girdi:  data/course/a1-blueprint.json (30 ünite iskeleti)
 *         packs/cefr.json (A1 kelime havuzu)
 * Çıktı:  data/course/a1-units.json (checkpoint'li)
 *
 * Her ünite: başlık (ar/tr), can-do (ar/tr), gramer notu (ar/tr),
 * 6 örnek cümle (en/ar/tr), 6 satırlık diyalog (en/ar/tr), 10 A1 kelimesi.
 *
 *   node scripts/course-gen.mjs --limit 3
 *   node scripts/course-gen.mjs
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIR = resolve(ROOT, "data/course");
const MODEL = process.env.CEFR_MODEL || "glm-5.3-flash:cloud";
const HOST = process.env.OLLAMA_HOST || "http://localhost:11434";
const argv = process.argv.slice(2);
const flag = (name, def) => {
  const i = argv.findIndex((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (i < 0) return def;
  const h = argv[i];
  if (h.includes("=")) return h.slice(h.indexOf("=") + 1);
  const n = argv[i + 1];
  return n && !n.startsWith("--") ? n : true;
};
const LIMIT = Number(flag("limit", 0)) || 0;
const ONLY = Number(flag("unit", 0)) || 0;
const LEVEL = String(flag("level", "A1")).toUpperCase();

mkdirSync(DIR, { recursive: true });
const readJson = (p, d) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : d);
const blueprint = readJson(resolve(DIR, `${LEVEL.toLowerCase()}-blueprint.json`), []);
const units = readJson(resolve(DIR, `${LEVEL.toLowerCase()}-units.json`), {});
const cefr = readJson(resolve(ROOT, "packs/cefr.json"), []);
const pool = cefr.filter((o) => o.lvl === LEVEL);
const poolSet = new Set(pool.map((o) => o.w));
const poolList = pool.map((o) => o.w).join(", ");

const AR = /[\u0600-\u06FF]/;
const words = (s) => String(s || "").trim().split(/\s+/).filter(Boolean);
const ok = (u) => {
  if (!u || typeof u !== "object") return false;
  for (const k of ["title_ar", "title_tr", "can_ar", "can_tr", "note_ar", "note_tr"]) if (!String(u[k] || "").trim()) return false;
  if (!AR.test(u.note_ar || "")) return false;
  if (!Array.isArray(u.examples) || u.examples.length < 5) return false;
  if (!u.examples.every((e) => e && e.en && AR.test(e.ar || "") && e.tr)) return false;
  if (!u.dialogue || !Array.isArray(u.dialogue.lines) || u.dialogue.lines.length < 5) return false;
  if (!u.dialogue.lines.every((l) => l && l.en && AR.test(l.ar || "") && l.tr)) return false;
  if (!Array.isArray(u.words) || u.words.length < 8) return false;
  return true;
};

async function ask(u) {
  const used = Object.values(units).flatMap((x) => x.words || []);
  const prompt = `You are writing one unit of a CEFR ${LEVEL} English course for Arabic and Turkish speakers.
Unit ${u.n}: "${u.title}"
Grammar target: ${u.grammar}
Can-do: ${u.can}
Theme: ${u.theme}

Choose 10 CONTENT words (nouns, verbs, adjectives, adverbs — not grammar words like the/is/not/there) for this unit from this ${LEVEL} list. Use exact spellings. Prefer words not already used in this course. Already used: ${[...new Set(used)].slice(0, 200).join(", ") || "none"}.
${LEVEL} words: ${poolList}

Return ONLY a JSON object, no markdown, no commentary:
{
  "title_ar": "Arabic title",
  "title_tr": "Turkish title",
  "can_ar": "Arabic can-do sentence",
  "can_tr": "Turkish can-do sentence",
  "note_ar": "2-3 simple sentences explaining the grammar in Modern Standard Arabic",
  "note_tr": "2-3 simple sentences explaining the grammar in Turkish",
  "examples": [{"en":"...","ar":"...","tr":"..."} exactly 6 short sentences that use the grammar target],
  "dialogue": {"title_ar":"...","title_tr":"...","lines":[{"who":"A","en":"...","ar":"...","tr":"..."} exactly 6 turns]},
  "words": ["...", ... exactly 10 words from the ${LEVEL} list]
}
Rules: CEFR ${LEVEL}, short and natural sentences; Arabic in MSA; Turkish natural; do not put English inside ar/tr fields. Keep each note to at most 2 sentences and do not use double quotes inside string values.`;
  const res = await fetch(`${HOST}/api/generate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, think: false, stream: false, prompt, options: { temperature: 0.35 } }),
  });
  if (!res.ok) throw new Error(`ollama ${res.status}`);
  const json = await res.json();
  const text = String(json.response || "").replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, "").trim();
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("no JSON object");
  const raw = text.slice(a, b + 1);
  try { return JSON.parse(raw); }
  catch (e) {
    const fixed = execFileSync("python3", ["-c", "import sys;from json_repair import repair_json;print(repair_json(sys.stdin.read()))"], { input: raw, encoding: "utf8" });
    return JSON.parse(fixed);
  }
}

function save() { writeFileSync(resolve(DIR, `${LEVEL.toLowerCase()}-units.json`), JSON.stringify(units, null, 0)); }

let todo = blueprint.filter((u) => (!ONLY || u.n === ONLY) && !ok(units[u.n]));
if (LIMIT) todo = todo.slice(0, LIMIT);
console.log(`model ${MODEL} · ${LEVEL} · ${todo.length} ünite · havuz ${pool.length}`);

for (const bp of todo) {
  let lastErr = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const u = await ask(bp);
      if (!ok(u)) throw new Error("validation");
      u.words = [...new Set(u.words.map((w) => String(w).toLowerCase().trim()))].filter((w) => poolSet.has(w)).slice(0, 12);
      const usedAll = new Set(Object.values(units).flatMap((x) => x.words || []));
      for (const w of pool) {
        if (u.words.length >= 10) break;
        if (!u.words.includes(w.w) && !usedAll.has(w.w)) u.words.push(w.w);
      }
      if (u.words.length < 8) throw new Error("few valid words");
      units[bp.n] = { ...bp, ...u, words: u.words };
      save();
      console.log(`✓ ${bp.n}. ${bp.title} · ${u.words.length} kelime`);
      lastErr = "";
      break;
    } catch (e) {
      lastErr = e.message;
      process.stdout.write(`  ↩ ${bp.n} tekrar (${e.message})\n`);
    }
  }
  if (lastErr) console.error(`✗ ${bp.n}. ${bp.title}: ${lastErr}`);
}
save();
console.log(`bitti: ${Object.keys(units).length}/${blueprint.length} ünite · data/course/${LEVEL.toLowerCase()}-units.json`);
