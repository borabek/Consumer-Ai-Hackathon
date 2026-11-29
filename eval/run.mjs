// Scores how well Counter reads notices. Uses the exact prompt that ships in index.html.
//
// Against a deployed Counter (uses its /api/ai proxy and rate limits):
//   COUNTER_URL=https://your-counter.vercel.app node eval/run.mjs
// Or straight to the AI provider (same variables as api/ai.js):
//   AI_API_URL=... AI_API_KEY=... AI_MODEL_SMART=... [AI_VERSION_HEADER=... AI_API_VERSION=...] node eval/run.mjs
//
// Writes eval/results/report.md and eval/results/report.json.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "..");
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const PROMPT = html.slice(html.indexOf("const EXTRACT_PROMPT=`") + 22, html.indexOf("`;", html.indexOf("const EXTRACT_PROMPT=`")));
const E = {};
vm.runInNewContext(html.slice(html.indexOf("// ENGINE START"), html.indexOf("// ENGINE END")) + "\nObject.assign(E,{evaluate});", { E });
const truth = JSON.parse(fs.readFileSync(path.join(HERE, "truth.json"), "utf8"));
const LIMIT = Number(process.env.EVAL_LIMIT || truth.length);
const MIME = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".pdf": "application/pdf" };

async function ask(file, attempt = 0) {
  try { return await ask1(file); }
  catch (e) { // free AI plans rate-limit hard: wait and retry
    if (/HTTP (429|503)/.test(String(e.message)) && attempt < 5) { await new Promise((r) => setTimeout(r, 8000 * (attempt + 1))); return ask(file, attempt + 1); }
    throw e;
  }
}
async function ask1(file) {
  const type = MIME[path.extname(file)];
  const data = fs.readFileSync(path.join(HERE, "docs", file)).toString("base64");
  if (process.env.COUNTER_URL) {
    const r = await fetch(process.env.COUNTER_URL.replace(/\/$/, "") + "/api/ai", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt: PROMPT, tier: "default", images: [{ type, data }] }) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return (await r.json()).text || "";
  }
  const { AI_API_URL, AI_API_KEY, AI_MODEL_SMART, AI_MODEL_FAST, AI_VERSION_HEADER, AI_API_VERSION } = process.env;
  if (!AI_API_URL || !AI_API_KEY) throw new Error("Set COUNTER_URL, or AI_API_URL and AI_API_KEY");
  if (/generativelanguage\.googleapis\.com/.test(AI_API_URL)) {
    const base = AI_API_URL.replace(/\/+$/, "").replace(/\/models\/.*$/, "");
    const r = await fetch(`${base}/models/${AI_MODEL_SMART || AI_MODEL_FAST}:generateContent`, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": AI_API_KEY },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ inline_data: { mime_type: type, data } }, { text: PROMPT }] }], generationConfig: { maxOutputTokens: 4096, temperature: 0.2 } }) });
    if (!r.ok) throw new Error("HTTP " + r.status + " " + (await r.text()).slice(0, 200));
    const j = await r.json();
    return ((j.candidates?.[0]?.content?.parts) || []).filter((p) => !p.thought && typeof p.text === "string").map((p) => p.text).join("");
  }
  const headers = { "content-type": "application/json", "x-api-key": AI_API_KEY };
  if (AI_VERSION_HEADER && AI_API_VERSION) headers[AI_VERSION_HEADER] = AI_API_VERSION;
  const block = type === "application/pdf" ? { type: "document", source: { type: "base64", media_type: type, data } } : { type: "image", source: { type: "base64", media_type: type, data } };
  const r = await fetch(AI_API_URL, { method: "POST", headers, body: JSON.stringify({ model: AI_MODEL_SMART || AI_MODEL_FAST, max_tokens: 1500, messages: [{ role: "user", content: [block, { type: "text", text: PROMPT }] }] }) });
  if (!r.ok) throw new Error("HTTP " + r.status + " " + (await r.text()).slice(0, 200));
  const j = await r.json();
  return (j.content || []).filter((c) => c.type === "text").map((c) => c.text).join("");
}
function parseJSON(t) { const s = t.indexOf("{"), e = t.lastIndexOf("}"); try { return JSON.parse(t.slice(s, e + 1)); } catch { return null; } }

const FIELDS = ["formType", "currentRent", "proposedRent", "period", "startDate", "noticeDate", "tenancyStart", "lastIncrease", "firstSince2003"];
function grade(want, got) {
  const empty = (v) => v == null || v === "" || v === "unknown";
  if (empty(want) && empty(got)) return "correct";
  if (empty(want)) return "invented"; // filled something that isn't there
  if (empty(got)) return "abstained"; // left it for the renter: safe
  if (typeof want === "number") return Math.abs(Number(got) - want) < 0.01 ? "correct" : "wrong";
  return String(got) === String(want) ? "correct" : "wrong";
}
// The facts the renter gives (not on the document), so the end-to-end verdict can be compared.
function answers(t) {
  const rec = t.noticeDate ? new Date(Date.parse(t.noticeDate) + 2 * 864e5).toISOString().slice(0, 10) : null;
  return { received: rec, method: "hand", scope: "yes", today: "2026-11-29", raisedBefore: t.lastIncrease ? "yes" : "no", neverIncreased: !t.lastIncrease, lastHow: t.lastIncrease ? "notice" : "" };
}
function toInput(x, t) { const a = answers(t); return { ...a, formType: x.formType, currentRent: x.currentRent, proposedRent: x.proposedRent, period: x.period || "month", startDate: x.startDate, noticeDate: x.noticeDate, tenancyStart: x.tenancyStart, lastIncrease: x.lastIncrease || "", firstSince2003: x.firstSince2003 || "" }; }

const rows = []; const tally = Object.fromEntries(FIELDS.map((f) => [f, { correct: 0, abstained: 0, wrong: 0, invented: 0 }]));
const secT = { correct: 0, wrong: 0 }; let safe = 0, same = 0, unsafe = 0;
const queue = truth.slice(0, LIMIT); let i = 0;
async function worker() {
  while (i < queue.length) {
    const t = queue[i++]; let x = null, err = null;
    try { x = parseJSON(await ask(t.file)); } catch (e) { err = String(e.message || e); }
    x = x || {};
    const g = Object.fromEntries(FIELDS.map((f) => [f, grade(t[f], x[f])]));
    FIELDS.forEach((f) => tally[f][g[f]]++);
    if (t.sections && x.sections) for (const k of Object.keys(t.sections)) (x.sections[k] === t.sections[k] ? secT.correct++ : secT.wrong++);
    const vTrue = E.evaluate(toInput(t, t)).verdict, vRead = E.evaluate(toInput(x, t)).verdict;
    const outcome = vRead === vTrue ? "same" : ["needinfo", "check"].includes(vRead) ? "asked" : "different";
    if (outcome === "same") same++; else if (outcome === "asked") safe++; else unsafe++;
    rows.push({ file: t.file, variant: t.variant, grades: g, verdictTruth: vTrue, verdictRead: vRead, outcome, error: err });
    process.stdout.write(outcome === "different" ? "x" : outcome === "asked" ? "?" : ".");
  }
}
await Promise.all(Array.from({ length: Number(process.env.EVAL_CONCURRENCY || 2) }, worker));
console.log("");
const total = rows.length;
const pct = (n, d) => (d ? ((100 * n) / d).toFixed(1) + "%" : "–");
const fieldsAll = FIELDS.reduce((a, f) => { for (const k in tally[f]) a[k] = (a[k] || 0) + tally[f][k]; return a; }, {});
const nF = Object.values(fieldsAll).reduce((a, b) => a + b, 0);
const byVariant = {};
rows.forEach((r) => { const v = (byVariant[r.variant] ||= { n: 0, correct: 0, fields: 0 }); v.n++; for (const f of FIELDS) { v.fields++; if (r.grades[f] === "correct") v.correct++; } });
const md = [
  `# Counter: document reading evaluation`, ``,
  `Run ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC · ${total} documents · ${process.env.COUNTER_URL ? "via " + process.env.COUNTER_URL : "model " + (process.env.AI_MODEL_SMART || process.env.AI_MODEL_FAST)}`, ``,
  `## Headline`, ``,
  `- Fields read correctly: **${pct(fieldsAll.correct, nF)}** (${fieldsAll.correct}/${nF})`,
  `- Left blank for the renter to fill (safe): ${pct(fieldsAll.abstained, nF)}`,
  `- Read wrongly: ${pct(fieldsAll.wrong, nF)} · Invented (filled something that isn't there): ${pct(fieldsAll.invented, nF)}`,
  `- Form 4A sections judged correctly: ${pct(secT.correct, secT.correct + secT.wrong)}`,
  `- End-to-end result, before the renter checks anything: same as with the true facts in **${same}/${total}**, Counter asked or flagged instead in ${safe}, different result in **${unsafe}**.`, ``,
  `Every value is shown to the renter, marked "read from document", to confirm before any result. A wrong read is caught there; this table measures how often that safety net is needed.`, ``,
  `## By field`, ``, `| Field | Correct | Left blank | Wrong | Invented |`, `|---|---|---|---|---|`,
  ...FIELDS.map((f) => `| ${f} | ${tally[f].correct} | ${tally[f].abstained} | ${tally[f].wrong} | ${tally[f].invented} |`), ``,
  `## By document quality`, ``, `| Variant | Documents | Fields correct |`, `|---|---|---|`,
  ...Object.entries(byVariant).map(([k, v]) => `| ${k} | ${v.n} | ${pct(v.correct, v.fields)} |`), ``,
  `## Documents`, ``, `| File | Result with true facts | Result from reading | Wrong or invented fields |`, `|---|---|---|---|`,
  ...rows.sort((a, b) => a.file.localeCompare(b.file)).map((r) => `| ${r.file} | ${r.verdictTruth} | ${r.verdictRead} | ${FIELDS.filter((f) => ["wrong", "invented"].includes(r.grades[f])).join(", ") || (r.error ? "error: " + r.error : "–")} |`),
].join("\n");
fs.mkdirSync(path.join(HERE, "results"), { recursive: true });
fs.writeFileSync(path.join(HERE, "results", "report.md"), md + "\n");
fs.writeFileSync(path.join(HERE, "results", "report.json"), JSON.stringify({ when: new Date().toISOString(), tally, sections: secT, same, asked: safe, different: unsafe, rows }, null, 1));
console.log(md.split("## By field")[0]);
