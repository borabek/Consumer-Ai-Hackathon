// Tiny REST client for Upstash Redis (free tier). No dependencies.
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

const hasStore = () => Boolean(URL_ && TOKEN);

async function cmd(...args) {
  const r = await fetch(URL_, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify(args),
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

async function pipeline(commands) {
  const r = await fetch(`${URL_}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify(commands),
  });
  const j = await r.json();
  return Array.isArray(j) ? j.map((x) => x.result) : [];
}

function clientIp(req) {
  const xf = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return xf || req.socket?.remoteAddress || "unknown";
}

// Fixed-window limiter. Returns true when the caller is over the limit.
async function overLimit(key, limit, windowSec) {
  if (!hasStore()) return false;
  try {
    const [count] = await pipeline([["INCR", key], ["EXPIRE", key, String(windowSec), "NX"]]);
    return Number(count) > limit;
  } catch {
    return false;
  }
}

module.exports = { hasStore, cmd, pipeline, clientIp, overLimit };
