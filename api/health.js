const { hasStore } = require("./_store");

module.exports = (req, res) => {
  res.setHeader("cache-control", "no-store");
  res.status(200).json({ ai: Boolean(process.env.AI_API_KEY), db: hasStore() });
};
