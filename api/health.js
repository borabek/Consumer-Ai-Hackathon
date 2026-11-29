const { hasStore } = require("./_store");

module.exports = (req, res) => {
  res.setHeader("cache-control", "no-store");
  // aiTrains: the AI plan may use what it reads to improve its products (for example a free Gemini API key).
  res.status(200).json({ ai: Boolean(process.env.AI_API_KEY), db: hasStore(), aiTrains: process.env.AI_FREE_TIER === "1" });
};
