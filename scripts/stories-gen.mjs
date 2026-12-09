#!/usr/bin/env node
/**
 * stories-gen.mjs — data/stories/blueprint.json → data/stories/stories.json + packs/stories.json
 * Her hikâye: başlık/özet (en/ar/tr), 8-12 satır (en/ar/tr), 3 anlama sorusu (4 seçenek).
 *
 *   node scripts/stories-gen.mjs --limit 2
 *   node scripts/stories-gen.mjs
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIR = resolve(ROOT, "data/stories");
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
const ONLY = flag("id", null);

mkdirSync(DIR, { recursive: true });
const readJson = (p, d) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : d);
const blueprint = readJson(resolve(DIR, "blueprint.json"), []);
const stories = readJson(resolve(DIR, "stories.json"), {});
const AR = /[\u0600-\u06FF]/;

const ok = (s) => {
  if (!s || typeof s !== "object") return false;
  for (const k of ["en", "ar", "tr"]) if (!s[k] || typeof s[k] !== "string") return false;
  return true;
};
const valid = (st) => {
  if (!ok(st.title) || !ok(st.summary)) return false;
  if (!Array.isArray(st.lines) || st.lines.length < 6 || st.lines.length > 14) return false;
  if (!st.lines.every((l) => ok(l) && AR.test(l.ar))) return false;
  if (!Array.isArray(st.questions) || st.questions.length < 3) return false;
  return st.questions.every((q) => ok(q.q) && AR.test(q.q.ar) && Array.isArray(q.opts) && q.opts.length === 4 && q.opts.every((o) => ok(o) && AR.test(o.ar)) && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4);
};

async function ask(bp) {
  const prompt = `Write a short English story for CEFR ${bp.level} learners. Idea: ${bp.idea}
Return ONLY a JSON object, no markdown:
{
 "title":{"en":"...","ar":"...","tr":"..."},
 "summary":{"en":"...","ar":"...","tr":"..."},
 "lines":[{"who":"N","en":"...","ar":"...","tr":"..."} exactly 8-12 lines],
 "questions":[{"q":{"en":"...","ar":"...","tr":"..."},"opts":[{"en":"...","ar":"...","tr":"..."} exactly 4],"answer":0} exactly 3 questions]
}
Rules: simple natural English at ${bp.level}; narrator "who":"N", speakers "A"/"B"; Arabic in MSA; natural Turkish; answer is the index (0-3) of the correct option; do not put English inside ar/tr fields; keep it clean and short.`;
  const res = await fetch(`${HOST}/api/generate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, think: false, stream: false, prompt, options: { temperature: 0.4 } }),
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

function save() {
  writeFileSync(resolve(DIR, "stories.json"), JSON.stringify(stories, null, 0));
  writeFileSync(resolve(ROOT, "packs/stories.json"), JSON.stringify(Object.values(stories)));
}

let todo = blueprint.filter((b) => (!ONLY || b.id === ONLY) && !(stories[b.id] && stories[b.id].lines));
if (LIMIT) todo = todo.slice(0, LIMIT);
console.log(`model ${MODEL} · ${todo.length} hikâye`);

for (const bp of todo) {
  let lastErr = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const st = await ask(bp);
      if (!valid(st)) throw new Error("validation");
      stories[bp.id] = { ...bp, ...st };
      save();
      console.log(`✓ ${bp.id} · ${st.lines.length} satır · ${st.questions.length} soru`);
      lastErr = "";
      break;
    } catch (e) {
      lastErr = e.message;
      process.stdout.write(`  ↩ ${bp.id} tekrar (${e.message})\n`);
    }
  }
  if (lastErr) console.error(`✗ ${bp.id}: ${lastErr}`);
}
save();
console.log(`bitti: ${Object.keys(stories).length}/${blueprint.length} hikâye`);
