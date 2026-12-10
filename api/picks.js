const { allPicks, freeColors, parse, redis, send, K_PICKS } = require("./_lib");

module.exports = async (req, res) => {
  if (req.method !== "GET") return send(res, 405, { error: "method" });
  try {
    const dev = String((req.query && req.query.id) || "");
    const [list, free, mineRaw] = await Promise.all([
      allPicks(), freeColors(), dev ? redis().hget(K_PICKS, dev) : null,
    ]);
    const m = parse(mineRaw);
    send(res, 200, {
      picks: list.map((p) => ({ name: p.name, color: p.color, ball: p.ball })),
      free,
      mine: m ? { name: m.name, color: m.color, ball: m.ball } : null,
    });
  } catch (e) {
    console.error(e);
    send(res, 500, { error: "server" });
  }
};
