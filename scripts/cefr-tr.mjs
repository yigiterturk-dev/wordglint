#!/usr/bin/env node
/**
 * cefr-tr.mjs — CEFR seed'indeki eksik Türkçe anlamları üretir.
 * Çıktı: data/cefr-gen/tr.json  ({ w: "türkçe anlam" })
 * cefr-pack.mjs bu dosyayı mevcut paketlerdeki tr'nin arkasına koyar.
 *
 *   node scripts/cefr-tr.mjs --limit 40
 *   node scripts/cefr-tr.mjs
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const GEN = resolve(ROOT, "data/cefr-gen");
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
const BATCH = Number(flag("batch", 40)) || 40;

mkdirSync(GEN, { recursive: true });
const readJson = (p, d) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : d);
const seed = readJson(resolve(ROOT, "data/cefr.seed.json"), []);
const tr = readJson(resolve(GEN, "tr.json"), {});
const entries = readJson(resolve(GEN, "entries.json"), {});
const manual = readJson(resolve(GEN, "manual.json"), []);
for (const m of manual) if (m.w) entries[m.w] = { ...entries[m.w], ...m };

const existing = new Map();
for (const pack of ["core", "academic", "exam"]) {
  for (const o of readJson(resolve(ROOT, `packs/${pack}.json`), [])) if (o.tr) existing.set(o.w.toLowerCase(), o.tr);
}
const haveTr = (s) => tr[s.w] || existing.has(s.w.toLowerCase()) || (entries[s.w] && entries[s.w].tr);

let todo = seed.filter((s) => !haveTr(s));
if (LIMIT) todo = todo.slice(0, LIMIT);

function promptFor(list) {
  return `You are building an English vocabulary deck for Turkish speakers.
Return ONLY a JSON array, no markdown, no commentary.
For each English word emit exactly: {"w":"<word>","tr":"<short Turkish meaning, 1-5 words, no English>"}
Words: ${list.join(", ")}`;
}

async function ask(list) {
  const res = await fetch(`${HOST}/api/generate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, think: false, stream: false, prompt: promptFor(list), options: { temperature: 0.2 } }),
  });
  if (!res.ok) throw new Error(`ollama ${res.status}`);
  const json = await res.json();
  const text = String(json.response || "").replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, "").trim();
  const a = text.indexOf("[");
  const b = text.lastIndexOf("]");
  if (a < 0 || b < a) throw new Error("no JSON");
  const arr = JSON.parse(text.slice(a, b + 1));
  return Array.isArray(arr) ? arr : [];
}

const okTr = (s) => {
  const t = String(s || "").trim();
  if (!t || t.length > 70) return false;
  if (t.split(/\s+/).length > 8) return false;
  if (/\b(the|and|with|something|someone|person|thing|used|able)\b/i.test(t)) return false; // İngilizce cümle
  return true;
};
function save() { writeFileSync(resolve(GEN, "tr.json"), JSON.stringify(tr)); }

let done = 0;
for (let i = 0; i < todo.length; i += BATCH) {
  const chunk = todo.slice(i, i + BATCH);
  let arr;
  try { arr = await ask(chunk.map((s) => s.w)); }
  catch (e) { console.error("batch fail", e.message); continue; }
  const by = new Map(arr.map((o) => [String(o.w || "").toLowerCase().trim(), o]));
  for (const s of chunk) {
    const got = by.get(s.w.toLowerCase());
    if (!got || !okTr(got.tr)) continue;
    tr[s.w] = String(got.tr).trim();
    done++;
  }
  save();
  process.stdout.write(`tr ${Math.min(i + chunk.length, todo.length)}/${todo.length} · yeni ${done} · toplam ${Object.keys(tr).length}\n`);
}
console.log(`bitti: ${done} yeni tr · toplam ${Object.keys(tr).length}`);
