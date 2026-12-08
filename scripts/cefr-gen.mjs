#!/usr/bin/env node
/**
 * cefr-gen.mjs — data/cefr.seed.json → Arabic + English content via local Ollama.
 *
 * Her kelime için: ar (kısa MSA karşılık), d (İngilizce tanım), s (örnek cümle).
 * Mevcut paketlerde d/s varsa onlar tercih edilir (cefr-pack.mjs taşır); burada
 * yalnızca eksik alanlar üretilir. Kontrol noktalıdır: kesip yeniden başlatabilirsin.
 *
 *   node scripts/cefr-gen.mjs --level A1 --limit 40
 *   node scripts/cefr-gen.mjs                 # tüm seed
 *   CEFR_MODEL=glm-5.3-flash:cloud node scripts/cefr-gen.mjs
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
  const hit = argv[i];
  if (hit.includes("=")) return hit.slice(hit.indexOf("=") + 1);
  const next = argv[i + 1];
  return next && !next.startsWith("--") ? next : true;
};
const LEVEL = flag("level", null) || null;
const LIMIT = Number(flag("limit", 0)) || 0;
const BATCH = Number(flag("batch", 40)) || 40;
const MAX_ROUNDS = Number(flag("rounds", 3)) || 3;

mkdirSync(GEN, { recursive: true });
const readJson = (p, d) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : d);

const seed = readJson(resolve(ROOT, "data/cefr.seed.json"), []);
const entries = readJson(resolve(GEN, "entries.json"), {});
const rejects = readJson(resolve(GEN, "rejects.json"), []);

const existing = new Map();
for (const pack of ["core", "academic", "exam"]) {
  const p = resolve(ROOT, `packs/${pack}.json`);
  if (!existsSync(p)) continue;
  for (const o of readJson(p, [])) existing.set(o.w.toLowerCase(), o);
}
const existingFor = (s) => {
  for (const key of [s.w, ...(s.v || [])]) {
    const hit = existing.get(String(key).toLowerCase());
    if (hit) return hit;
  }
  return null;
};

const AR = /[\u0600-\u06FF]/;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const STEM = (w) => w.replace(/(ies|ied|ing|ely|es|ed|ly|s|e)$/i, "").slice(0, Math.max(4, w.length - 3));
const words = (s) => String(s || "").trim().split(/\s+/).filter(Boolean);
const arOk = (s) => AR.test(String(s || ""));
// Tanımda kelimenin KENDİSİ geçmesin; türev kelimeler (fishing → fish) serbest.
const dOk = (w, d) => {
  const n = words(d).length;
  return n >= 2 && n <= 20 && !new RegExp(`\\b${esc(w)}`, "i").test(String(d || ""));
};
const sOk = (w, s) => {
  const n = words(s).length;
  return n >= 5 && n <= 24 && new RegExp(`\\b${STEM(w)}`, "i").test(String(s || ""));
};
const complete = (s) => {
  const e = entries[s.w];
  if (!e || !arOk(e.ar)) return false;
  const ex = existingFor(s);
  if (ex && ex.d && ex.s) return true;
  return dOk(s.w, e.d) && sOk(s.w, e.s);
};

let todo = seed.filter((s) => (!LEVEL || s.lvl === LEVEL) && !complete(s));
if (LIMIT) todo = todo.slice(0, LIMIT);

const byLevel = {};
todo.forEach((s) => (byLevel[s.lvl] = [...(byLevel[s.lvl] || []), s]));

function promptFor(lvl, list) {
  return `You are building an English vocabulary deck for Arabic speakers at CEFR level ${lvl}.
Return ONLY a JSON array, no markdown, no commentary.
For each English word emit exactly one object with these fields:
{"w":"<the English word exactly as given>","ar":"<short Modern Standard Arabic meaning, 1-4 words>","d":"<simple English definition, 3-14 words, must NOT contain the word or any form of it>","s":"<one natural English example sentence, 5-16 words, must CONTAIN the word or an inflected form>"}
Definitions and examples must suit ${lvl} learners. No duplicate words.
Words (${lvl}): ${list.join(", ")}`;
}

async function ask(lvl, list) {
  const res = await fetch(`${HOST}/api/generate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      think: false,
      stream: false,
      prompt: promptFor(lvl, list),
      options: { temperature: 0.25 },
    }),
  });
  if (!res.ok) throw new Error(`ollama ${res.status}: ${await res.text()}`);
  const json = await res.json();
  const text = String(json.response || "").replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, "").trim();
  const a = text.indexOf("[");
  const b = text.lastIndexOf("]");
  if (a < 0 || b < a) throw new Error("no JSON array in response");
  const arr = JSON.parse(text.slice(a, b + 1));
  if (!Array.isArray(arr)) throw new Error("response is not an array");
  return arr;
}

const stats = { ok: 0, rejected: 0, failedBatches: 0 };
const rejectKeys = new Set(rejects.map((r) => r.w));

async function generate(lvl, list) {
  let pending = list.slice();
  for (let round = 0; round < MAX_ROUNDS && pending.length; round++) {
    let arr;
    try {
      arr = await ask(lvl, pending.map((s) => s.w));
    } catch (err) {
      if (pending.length > 6) {
        const half = Math.ceil(pending.length / 2);
        await generate(lvl, pending.slice(0, half));
        await generate(lvl, pending.slice(half));
        return;
      }
      stats.failedBatches++;
      console.error(`  ✗ ${lvl} batch (${pending.length}): ${err.message}`);
      return;
    }

    const byW = new Map(arr.map((o) => [String(o.w || "").toLowerCase().trim(), o]));
    const next = [];
    for (const s of pending) {
      const got = byW.get(s.w.toLowerCase());
      if (!got) { next.push(s); continue; }
      const ar = String(got.ar || "").trim();
      const d = String(got.d || "").trim();
      const sen = String(got.s || "").trim();
      const ex = existingFor(s);
      const okAr = arOk(ar);
      const okD = ex && ex.d && ex.s ? true : dOk(s.w, d);
      const okS = ex && ex.d && ex.s ? true : sOk(s.w, sen);
      if (!okAr || !okD || !okS) {
        stats.rejected++;
        rejectKeys.add(s.w);
        rejects.push({ w: s.w, lvl, ar, d, s: sen, why: [!okAr && "ar", !okD && "d", !okS && "s"].filter(Boolean) });
        next.push(s);
        continue;
      }
      const prev = entries[s.w] || {};
      entries[s.w] = {
        ...prev,
        w: s.w,
        lvl,
        ar: prev.ar && arOk(prev.ar) ? prev.ar : ar,
        d: d || prev.d || "",
        s: sen || prev.s || "",
        ...(ex && ex.tr ? { tr: ex.tr } : prev.tr ? { tr: prev.tr } : {}),
      };
      stats.ok++;
    }
    pending = next;
    save();
    if (!pending.length) break;
  }
}

function save() {
  writeFileSync(resolve(GEN, "entries.json"), JSON.stringify(entries));
  writeFileSync(resolve(GEN, "rejects.json"), JSON.stringify(rejects, null, 0));
}

const t0 = Date.now();
console.log(`model ${MODEL} · ${todo.length} kelime · batch ${BATCH}`);
for (const lvl of ["A1", "A2", "B1", "B2", "C1"]) {
  const list = byLevel[lvl] || [];
  if (!list.length) continue;
  console.log(`\n▶ ${lvl}: ${list.length} kelime`);
  for (let i = 0; i < list.length; i += BATCH) {
    const chunk = list.slice(i, i + BATCH);
    await generate(lvl, chunk);
    const done = Object.values(entries).filter((e) => e.lvl === lvl).length;
    const pct = Math.round(((i + chunk.length) / list.length) * 100);
    process.stdout.write(`  ${lvl} ${Math.min(i + chunk.length, list.length)}/${list.length} (%${pct}) · kayıt ${Object.keys(entries).length}\n`);
  }
  save();
}

const dt = ((Date.now() - t0) / 1000).toFixed(0);
const total = Object.keys(entries).length;
console.log(`\nbitti: ${stats.ok} yeni · ${total}/${seed.length} kayıt · ${stats.rejected} red · ${dt}s`);
console.log(`checkpoint: data/cefr-gen/entries.json`);
