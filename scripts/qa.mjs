#!/usr/bin/env node
/**
 * qa.mjs — kurs + hikâye içeriğini tarar; data/qa-report.json üretir.
 *   node scripts/qa.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => JSON.parse(readFileSync(resolve(ROOT, p), "utf8"));
const course = read("packs/course.json");
const stories = read("packs/stories.json");
const AR = /[\u0600-\u06FF]/;
const LATIN = /[A-Za-z]/;
const EN_STOP = /\b(the|and|with|something|someone|because|although|however|would|could|should)\b/i;
const issues = [];
const add = (where, type, detail) => issues.push({ where, type, detail });

const seenExamples = new Map();
const seenStoryLines = new Map();

for (const u of course.units) {
  const tag = `${u.level}-${u.n}`;
  if (!u.words || u.words.length < 6) add(tag, "few_words", u.words?.length || 0);
  const ws = new Set();
  for (const w of u.words || []) {
    if (ws.has(w.w)) add(tag, "dup_word", w.w);
    ws.add(w.w);
    if (!w.ar || !AR.test(w.ar)) add(tag, "word_ar", w.w);
    if (!w.tr) add(tag, "word_tr", w.w);
    if (!w.d) add(tag, "word_d", w.w);
    if (!w.s) add(tag, "word_s", w.w);
  }
  const g = u.grammar || {};
  if (!g.note || !AR.test(g.note.ar || "")) add(tag, "grammar_ar", g.name);
  if (!g.note || !g.note.tr) add(tag, "grammar_tr", g.name);
  if (!Array.isArray(g.examples) || g.examples.length < 4) add(tag, "few_examples", g.examples?.length || 0);
  for (const e of g.examples || []) {
    if (!e.en || !e.ar || !e.tr) add(tag, "example_field", JSON.stringify(e).slice(0, 80));
    if (e.ar && LATIN.test(e.ar) && !AR.test(e.ar)) add(tag, "example_ar_latin", e.ar);
    if (e.tr && EN_STOP.test(e.tr) && !/[çğıöşü]/i.test(e.tr)) add(tag, "example_tr_english", e.tr);
    const key = (e.en || "").toLowerCase().trim();
    if (key) {
      if (seenExamples.has(key)) add(tag, "dup_example", `${e.en} (also ${seenExamples.get(key)})`);
      else seenExamples.set(key, tag);
    }
  }
  const d = u.dialogue || {};
  if (!Array.isArray(d.lines) || d.lines.length < 4) add(tag, "few_dialogue", d.lines?.length || 0);
  for (const l of d.lines || []) {
    if (!l.en || !l.ar || !l.tr) add(tag, "dialogue_field", l.en || "");
    if (l.ar && LATIN.test(l.ar) && !AR.test(l.ar)) add(tag, "dialogue_ar_latin", l.ar);
  }
}

for (const s of stories) {
  const tag = s.id;
  if (!s.title || !s.title.ar || !AR.test(s.title.ar)) add(tag, "title_ar", s.title?.en);
  if (!Array.isArray(s.lines) || s.lines.length < 6) add(tag, "few_lines", s.lines?.length || 0);
  for (const l of s.lines || []) {
    if (!l.en || !l.ar || !l.tr) add(tag, "line_field", l.en || "");
    if (l.ar && LATIN.test(l.ar) && !AR.test(l.ar)) add(tag, "line_ar_latin", l.ar);
    const key = (l.en || "").toLowerCase().trim();
    if (key) {
      if (seenStoryLines.has(key)) add(tag, "dup_story_line", `${l.en} (also ${seenStoryLines.get(key)})`);
      else seenStoryLines.set(key, tag);
    }
  }
  if (!Array.isArray(s.questions) || s.questions.length < 3) add(tag, "few_questions", s.questions?.length || 0);
  for (const q of s.questions || []) {
    if (!q.q || !q.q.en || !q.q.ar || !q.q.tr) add(tag, "question_field", q.q?.en || "");
    if (!Array.isArray(q.opts) || q.opts.length !== 4) add(tag, "opts_count", q.opts?.length || 0);
    const seen = new Set();
    for (const o of q.opts || []) {
      if (!o.en || !o.ar || !o.tr) add(tag, "opt_field", o.en || "");
      const k = (o.en || "").toLowerCase().trim();
      if (k && seen.has(k)) add(tag, "dup_opt", o.en);
      seen.add(k);
    }
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3) add(tag, "bad_answer", q.answer);
  }
}

const counts = {};
issues.forEach((i) => (counts[i.type] = (counts[i.type] || 0) + 1));
writeFileSync(resolve(ROOT, "data/qa-report.json"), JSON.stringify({ generated: new Date().toISOString(), units: course.units.length, stories: stories.length, counts, issues }, null, 2));
console.log(`kurs ${course.units.length} ünite · hikâye ${stories.length}`);
console.log("sorun", issues.length, counts);
console.log("rapor: data/qa-report.json");
