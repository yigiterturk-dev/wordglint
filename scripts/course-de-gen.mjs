#!/usr/bin/env node
/**
 * course-de-gen.mjs — A1 Almanca kursu ünite içeriği üretir.
 *
 * Girdi:  data/course-de/a1-blueprint.json (12 ünite iskeleti)
 * Çıktı:  data/course-de/a1-units.json (checkpoint'li)
 *
 * Hedef metin (Almanca) `en` alanında durur (uygulama şeması böyle),
 * Türkçe çeviri `tr`, İngilizce çeviri `mt` alanında.
 *
 *   node scripts/course-de-gen.mjs --limit 2
 *   node scripts/course-de-gen.mjs --unit 7
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIR = resolve(ROOT, "data/course-de");
const MODEL = process.env.DE_MODEL || "glm-5.3-flash:cloud";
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

const readJson = (p, d) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : d);
const blueprint = readJson(resolve(DIR, "a1-blueprint.json"), []);
const units = Object.fromEntries((readJson(resolve(DIR, "a1-units.json"), []) || []).filter((u) => u && u.n).map((u) => [u.n, u]));
const save = () =>
  writeFileSync(resolve(DIR, "a1-units.json"), JSON.stringify(Object.values(units).sort((a, b) => a.n - b.n), null, 1));

const nonEmpty = (s, min = 1, max = 9999) => typeof s === "string" && s.trim().length >= min && s.trim().length <= max;
const lower = (s) => String(s || "").toLowerCase();
function wordForms(word) {
  let base = lower(word).replace(/^(der|die|das)\s+/, "");
  const out = new Set([base]);
  const sep = base.match(/^(auf|ein|an|fern|aus|mit|zu|vor|nach|bei|weg|los|fest|teil)(.+)$/);
  if (sep) out.add(sep[2]);
  for (const x of [...out]) {
    const stems = [x];
    if (/en$/.test(x)) stems.push(x.slice(0, -2));
    if (/ern$/.test(x) || /eln$/.test(x)) stems.push(x.slice(0, -3));
    for (const st of stems) {
      out.add(st);
      if (st.length >= 4) out.add(st.slice(0, 3));
      for (const [a, b] of [["e", "ie"], ["e", "i"], ["e", "a"], ["e", "ä"], ["a", "ä"], ["au", "äu"], ["o", "ö"], ["u", "ü"]]) {
        for (let i = 0; i < st.length; i++) if (st.startsWith(a, i)) out.add(st.slice(0, i) + b + st.slice(i + a.length));
      }
    }
  }
  return [...out].filter((x) => x.length >= 3);
}

function issues(u) {
  const out = [];
  if (!u || typeof u !== "object") return ["obje değil"];
  for (const k of ["title_en", "title_tr", "can_en", "can_tr", "note_en", "note_tr"]) if (!nonEmpty(u[k], 4, 400)) out.push(k);
  if (!Array.isArray(u.examples) || u.examples.length < 6) out.push("examples<6");
  else u.examples.forEach((e, i) => { if (!(nonEmpty(e.en, 6, 160) && nonEmpty(e.tr, 3, 160) && nonEmpty(e.mt, 3, 160))) out.push("example" + i); });
  if (!u.dialogue || !Array.isArray(u.dialogue.lines) || u.dialogue.lines.length < 6) out.push("dialogue<6");
  else u.dialogue.lines.forEach((l, i) => { if (!((l.who === "A" || l.who === "B") && nonEmpty(l.en, 2, 160) && nonEmpty(l.tr, 1, 160) && nonEmpty(l.mt, 1, 160))) out.push("line" + i); });
  if (!nonEmpty(u.dialogue && u.dialogue.title_en, 3, 120) || !nonEmpty(u.dialogue && u.dialogue.title_tr, 3, 120)) out.push("dialogue title");
  if (!Array.isArray(u.words) || u.words.length < 10) out.push("words<10");
  else {
    const seen = new Set();
    u.words.forEach((w, i) => {
      if (!nonEmpty(w.w, 2, 32) || !nonEmpty(w.tr, 1, 80) || !nonEmpty(w.d, 1, 120) || !nonEmpty(w.s, 6, 160)) { out.push("word" + i); return; }
      w.w = String(w.w || "").trim();
      if (!/^[A-Za-zÄÖÜäöüß-]+( (der|die|das|[A-Za-zÄÖÜäöüß-]+))?$/.test(w.w)) out.push("word" + i + ":format");
      if (!/\s/.test(w.s)) out.push("word" + i + ":sentence");
      const sent = lower(w.s);
      if (!wordForms(w.w).some((x) => sent.includes(x))) out.push("word" + i + ":not-in-sentence:" + w.w);
      if (seen.has(lower(w.w))) out.push("word" + i + ":dup");
      seen.add(lower(w.w));
    });
  }
  return out;
}
function valid(u) { return issues(u).length === 0; }

async function ask(u, used, prevIssues) {
  const prompt = `You write one unit of a CEFR A1 German course for learners whose native language is Turkish or English.
Unit ${u.n}: "${u.title}"
Grammar target: ${u.grammar}
Theme: ${u.theme}
Can-do: ${u.can}

Write natural, simple A1 German. Short sentences (4–10 words). Use the grammar target in the examples.
The dialogue must make sense as a real conversation: no repeated introductions, each turn reacts to the previous one.
For separable verbs (aufstehen, einkaufen, anfangen, fernsehen) the example sentence must show the split form ("Ich stehe um 7 Uhr auf.").
CRITICAL: the example sentence of every word MUST contain that word itself (inflected forms are fine: lesen → "Er liest ein Buch.", singen → "Sie singt gern."). Never write a sentence about the concept without the word.
${prevIssues ? "Your previous answer was rejected for: " + prevIssues + ". Fix exactly these fields in the new answer." : ""}
Choose 10 beginner vocabulary words for this theme. Use the dictionary form. Nouns MUST include the definite article ("der Bahnhof", "die Familie"); other words are one word. Do not reuse words already used in this course: ${[...new Set(used)].join(", ") || "none"}.
For every word give:
- tr: the Turkish meaning (short, 1–4 words)
- d: the English meaning (short, 1–5 words)
- s: one simple German example sentence that contains the word
Do NOT write English or Turkish inside the German fields (en in examples/dialogue, s in words).

Return ONLY a JSON object. No markdown, no commentary.
{
  "title_en": "English unit title",
  "title_tr": "Turkish unit title",
  "can_en": "I can … (English)",
  "can_tr": "… -ebilirim (Turkish)",
  "note_en": "2–3 short sentences explaining the grammar in simple English",
  "note_tr": "2–3 short sentences explaining the grammar in Turkish",
  "examples": [
    {"en": "German sentence", "tr": "Turkish translation", "mt": "English translation"}
  ],
  "dialogue": {
    "title_en": "English dialogue title",
    "title_tr": "Turkish dialogue title",
    "lines": [
      {"who": "A", "en": "German line", "tr": "Turkish translation", "mt": "English translation"}
    ]
  },
  "words": [
    {"w": "German word", "tr": "Türkçe anlam", "d": "English meaning", "s": "German example sentence"}
  ]
}
Exactly 6 examples, exactly 6 dialogue lines alternating A/B, exactly 10 words.`;
  const res = await fetch(HOST + "/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      stream: false,
      think: false,
      format: "json",
      options: { temperature: 0.5, num_predict: 6000 },
      messages: [
        { role: "system", content: "You are a careful German teacher and lexicographer. You answer with valid JSON only." },
        { role: "user", content: prompt },
      ],
    }),
  });
  if (!res.ok) throw new Error("ollama " + res.status + ": " + (await res.text()).slice(0, 300));
  const data = await res.json();
  const raw = String((data.message && data.message.content) || "");
  const a = raw.indexOf("{"), b = raw.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("no JSON in reply: " + raw.slice(0, 200));
  return JSON.parse(raw.slice(a, b + 1));
}

const todo = blueprint.filter((u) => { const bad = units[u.n] ? issues(units[u.n]) : ["yok"]; if (bad.length) console.log("· eksik " + u.n + ": " + bad.join(", ")); return bad.length > 0; });
const queue = (ONLY ? todo.filter((u) => u.n === ONLY) : todo).slice(0, LIMIT || undefined);
console.log(`model ${MODEL} · eksik ${todo.length} ünite · bu tur ${queue.length}`);

let done = 0;
for (const u of queue) {
  const used = Object.values(units).flatMap((x) => (x.words || []).map((w) => w.w));
  let lastErr = null;
  let prevIssues = "";
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      const got = await ask(u, used, prevIssues);
      const unit = { n: u.n, level: "A1", ...got };
      const bad = issues(unit);
      if (bad.length) {
        writeFileSync(resolve(DIR, "last-error.json"), JSON.stringify(unit, null, 1));
        throw new Error("şema/kalite kapısı: " + bad.join(", "));
      }
      const globalSeen = new Set(used.map(lower));
      const dup = unit.words.find((w) => globalSeen.has(lower(w.w)));
      if (dup) throw new Error(" kurs genelinde tekrar: " + dup.w);
      for (const w of unit.words) { w.z = 1; w.lvl = "A1"; }
      units[u.n] = unit;
      save();
      done++;
      console.log(`✓ ${u.n} ${u.title} · ${unit.words.length} kelime`);
      lastErr = null;
      break;
    } catch (err) {
      lastErr = err;
      prevIssues = err.message;
      console.warn(`· ${u.n} deneme ${attempt}: ${err.message}`);
    }
  }
  if (lastErr) console.error(`✗ ${u.n} atlandı: ${lastErr.message}`);
}

console.log(`bitti: ${done} ünite yazıldı · toplam ${Object.keys(units).length}/${blueprint.length}`);
