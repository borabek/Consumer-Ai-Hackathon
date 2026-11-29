// Shared, anonymous data: the agreed-rent pool and simple usage counters.
const { hasStore, cmd, pipeline, clientIp, overLimit } = require("./_store");

const EVENTS = ["tell", "check", "invalid", "message", "flag", "pool", "read", "ask", "evict", "outcome", "translate", "letter", "evidence", "ics", "radar"];
const KINDS = new Set(["agreed", "renewal", "tribunal"]);

module.exports = async (req, res) => {
  res.setHeader("cache-control", "no-store");
  if (!hasStore()) return res.status(503).json({ error: "store_off" });
  const c = String(req.query.c || "");
  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
  const ip = clientIp(req);
  const hour = new Date().toISOString().slice(0, 13);

  try {
    if (c === "pool" && req.method === "GET") {
      const raw = (await cmd("LRANGE", "pool", "0", "999")) || [];
      const items = raw.map(safeParse).filter((x) => x && x.district);
      return res.status(200).json({ items });
    }

    if (c === "pool" && req.method === "POST") {
      const district = String(body.district || "").toUpperCase().trim();
      const beds = Number(body.beds);
      const rent = Number(body.rent);
      const month = String(body.month || "");
      const kind = String(body.kind || "agreed");
      if (!/^[A-Z]{1,2}\d[A-Z\d]?$/.test(district) || !(beds >= 0 && beds <= 4) || !(rent >= 100 && rent <= 20000) ||
          !/^\d{4}-\d{2}$/.test(month) || !KINDS.has(kind)) {
        return res.status(400).json({ error: "invalid" });
      }
      if (await overLimit(`rl:pool:${ip}:${hour}`, 10, 3600)) return res.status(429).json({ error: "busy" });
      const row = JSON.stringify({ district, beds: Math.round(beds), rent: Math.round(rent), month, kind, at: Date.now() });
      await pipeline([["LPUSH", "pool", row], ["LTRIM", "pool", "0", "4999"]]);
      return res.status(200).json({ ok: true });
    }

    if (c === "events" && req.method === "POST") {
      const t = String(body.t || "");
      if (!EVENTS.includes(t)) return res.status(400).json({ error: "invalid" });
      if (await overLimit(`rl:ev:${ip}:${hour}`, 300, 3600)) return res.status(429).json({ error: "busy" });
      const ops = [["INCR", `ev:${t}`]];
      const v = Number(body.v);
      if (t === "outcome" && v > 0 && v < 200000) ops.push(["INCRBY", "ev:saved", String(Math.round(v))]);
      await pipeline(ops);
      return res.status(200).json({ ok: true });
    }

    if (c === "stats" && req.method === "GET") {
      const keys = [...EVENTS, "saved"];
      const vals = (await cmd("MGET", ...keys.map((k) => `ev:${k}`))) || [];
      const counts = {};
      keys.forEach((k, i) => { counts[k] = Number(vals[i] || 0); });
      return res.status(200).json({ counts });
    }

    return res.status(404).json({ error: "not_found" });
  } catch (e) {
    console.error("data error", e);
    return res.status(502).json({ error: "store" });
  }
};

function safeParse(s) {
  try { return typeof s === "string" ? JSON.parse(s) : s; } catch { return null; }
}
