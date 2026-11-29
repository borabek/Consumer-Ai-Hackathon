// Server-side AI proxy. The API key never reaches the browser.
// Works with two providers, picked from AI_API_URL:
//   Anthropic: AI_API_URL=https://api.anthropic.com/v1/messages (+ AI_VERSION_HEADER/AI_API_VERSION)
//   Gemini:    AI_API_URL=https://generativelanguage.googleapis.com/v1beta
// Configure in Vercel → Settings → Environment Variables:
//   AI_API_KEY      secret key
//   AI_API_URL      provider endpoint (see above)
//   AI_MODEL_FAST   model id for quick tasks (translation, Q&A)
//   AI_MODEL_SMART  model id for reading photos
//   AI_VERSION_HEADER  name of the provider's version header (optional)
//   AI_API_VERSION     value of that header (optional)
//   AI_MODEL_FALLBACK  optional: a different model for the retry when the first call hangs or is refused
//   AI_THINKING_LEVEL  optional, Gemini 3: minimal | low | medium | high (lower = faster)
//   AI_MODEL_CHOICES  optional, comma list: models a request may ask for by name (for side-by-side tests)
//   AI_HEDGE_MS     optional: start a parallel call when the first hasn't answered after this long (default 6000)
//   AI_TIMEOUT_MS   optional: give up after this long (default 25000)
//   AI_HOURLY_LIMIT per-visitor calls per hour (default 40)
//   AI_DAILY_LIMIT  total calls per day across everyone (default 3000)
const { clientIp, overLimit } = require("./_store");

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const DOC_TYPES = new Set(["application/pdf"]);
// Vercel functions accept request bodies up to about 4.5 MB, so one file is capped below that.
const MAX_B64 = 3_000_000;

module.exports = async (req, res) => {
  res.setHeader("cache-control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "method" });

  const key = process.env.AI_API_KEY;
  const url = process.env.AI_API_URL;
  if (!key || !url) return res.status(503).json({ error: "ai_off" });

  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
  const prompt = typeof body.prompt === "string" ? body.prompt.slice(0, 12000) : "";
  if (!prompt) return res.status(400).json({ error: "prompt" });

  // "images" holds photos and PDFs. Nothing is stored: files are passed to the provider and dropped.
  const images = Array.isArray(body.images) ? body.images.slice(0, 2) : [];
  for (const im of images) {
    if (!im || !(IMAGE_TYPES.has(im.type) || DOC_TYPES.has(im.type)) || typeof im.data !== "string" || im.data.length > MAX_B64) {
      return res.status(400).json({ error: "image" });
    }
  }

  const ip = clientIp(req);
  const hour = new Date().toISOString().slice(0, 13);
  const day = hour.slice(0, 10);
  if (await overLimit(`rl:ai:${ip}:${hour}`, Number(process.env.AI_HOURLY_LIMIT || 40), 3600)) {
    return res.status(429).json({ error: "busy" });
  }
  if (await overLimit(`rl:ai:all:${day}`, Number(process.env.AI_DAILY_LIMIT || 3000), 90000)) {
    return res.status(429).json({ error: "busy" });
  }

  const fast = process.env.AI_MODEL_FAST;
  const smart = process.env.AI_MODEL_SMART || fast;
  let model = images.length || body.tier === "default" || body.tier === "complex" ? smart : fast;
  // A test run may name a model, but only one from the allowed list (cheap, fast models by default).
  const choices = (process.env.AI_MODEL_CHOICES || "gemini-3.1-flash-lite,gemini-3.5-flash,gemini-3-flash-preview").split(",").map((x) => x.trim()).filter(Boolean);
  const noFallback = body.noFallback === true;
  if (typeof body.model === "string" && choices.includes(body.model)) model = body.model;

  const gemini = isGemini(url);
  try {
    const out = await hedged(gemini, url, key, model, images, prompt, noFallback);
    if (out.ok) return res.status(200).json({ text: out.text, model: out.model });
    console.error("ai failed", out.status, out.detail || "");
    if ([429, 503, 529, 599].includes(out.status)) return res.status(429).json({ error: "busy" });
    return res.status(502).json({ error: "upstream" });
  } catch (e) {
    console.error("ai error", e);
    return res.status(502).json({ error: "upstream" });
  }
};

// Free AI plans sometimes hang on a call that would normally answer in 2-7 s.
// Rather than wait for a stuck call, start another one after AI_HEDGE_MS (default 6 s)
// and use whichever answers first. A call that fails fast (429/503/404) starts the next
// one at once. Up to three calls: the main model, the fallback model, the main model again.
// Everything stops after AI_TIMEOUT_MS (default 25 s).
function hedged(gemini, url, key, model, images, prompt, noFallback) {
  const backup = process.env.AI_MODEL_FALLBACK || model;
  // A side-by-side test asks for one model only, so its numbers are that model's own.
  const plan = noFallback ? [model] : [model, backup, model];
  const hedgeMs = Number(process.env.AI_HEDGE_MS || 6000);
  const capMs = Number(process.env.AI_TIMEOUT_MS || 25000);
  return new Promise((resolve) => {
    const controllers = [];
    const timers = [];
    let next = 0, finishedCalls = 0, settled = false;
    let last = { ok: false, status: 599, detail: "timeout" };
    const finish = (r) => {
      if (settled) return;
      settled = true;
      timers.forEach(clearTimeout);
      controllers.forEach((c) => c.abort());
      resolve(r);
    };
    const doneOne = (r) => {
      finishedCalls++;
      if (r.ok) return finish(r);
      last = r;
      if (next < plan.length) launch();
      else if (finishedCalls >= plan.length) finish(last);
    };
    const launch = () => {
      if (settled || next >= plan.length) return;
      const m = plan[next++];
      const ac = new AbortController();
      controllers.push(ac);
      if (next < plan.length) timers.push(setTimeout(launch, hedgeMs));
      const call = gemini ? callGemini(url, key, m, images, prompt, ac.signal) : callAnthropic(url, key, m, images, prompt, ac.signal);
      call.then(async (r) => {
        if (!r.ok) return doneOne({ ok: false, status: r.status, detail: m + " " + (await r.text().catch(() => "")).slice(0, 200) });
        const j = await r.json().catch(() => null);
        const text = extractText(gemini, j);
        if (text) return doneOne({ ok: true, text, model: m });
        doneOne({ ok: false, status: 503, detail: m + " empty " + JSON.stringify((gemini ? j && j.candidates && j.candidates[0] && j.candidates[0].finishReason : j && j.stop_reason) || "").slice(0, 100) });
      }).catch((e) => doneOne({ ok: false, status: 599, detail: m + " " + (e && e.name) }));
    };
    timers.push(setTimeout(() => finish(last.status === 599 ? last : { ok: false, status: 599, detail: "cap" }), capMs));
    launch();
  });
}

function extractText(gemini, j) {
  if (!j) return "";
  return gemini
    ? ((j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || []).filter((p) => !p.thought && typeof p.text === "string").map((p) => p.text).join("")
    : (j.content || []).filter((c) => c.type === "text").map((c) => c.text).join("");
}

async function withTimeout(fn, ms) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try { return await fn(ac.signal); } finally { clearTimeout(t); }
}

function isGemini(url) {
  return process.env.AI_PROVIDER === "gemini" || /generativelanguage\.googleapis\.com/.test(url);
}

function callAnthropic(url, key, model, images, prompt, signal) {
  const content = [
    ...images.map((im) => DOC_TYPES.has(im.type)
      ? { type: "document", source: { type: "base64", media_type: im.type, data: im.data } }
      : { type: "image", source: { type: "base64", media_type: im.type, data: im.data } }),
    { type: "text", text: prompt },
  ];
  return fetch(url, { method: "POST", signal, headers: providerHeaders(key), body: JSON.stringify({ model, max_tokens: 1500, messages: [{ role: "user", content }] }) });
}

// Gemini generateContent: photos and PDFs go inline; the key goes in a header, never in the URL.
async function callGemini(url, key, model, images, prompt, signal) {
  const base = url.replace(/\/+$/, "").replace(/\/models\/.*$/, "");
  const parts = [...images.map((im) => ({ inline_data: { mime_type: im.type, data: im.data } })), { text: prompt }];
  const send = (cfg) => fetch(`${base}/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    signal,
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig: cfg }),
  });
  const cfg = geminiConfig();
  const r = await send(cfg);
  // A model that doesn't take the thinking setting answers 400: send it again without.
  if (r.status === 400 && cfg.thinkingConfig) { delete cfg.thinkingConfig; return send(cfg); }
  return r;
}

function geminiConfig() {
  const c = { maxOutputTokens: 4096, temperature: 0.2 };
  const level = process.env.AI_THINKING_LEVEL;
  if (level && /^(minimal|low|medium|high)$/.test(level)) c.thinkingConfig = { thinkingLevel: level };
  return c;
}

function providerHeaders(key) {
  const h = { "content-type": "application/json", "x-api-key": key };
  if (process.env.AI_VERSION_HEADER && process.env.AI_API_VERSION) h[process.env.AI_VERSION_HEADER] = process.env.AI_API_VERSION;
  return h;
}

function safeParse(s) {
  try { return JSON.parse(s); } catch { return {}; }
}
