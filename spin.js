const { spin, readBody, send } = require("./_lib");

module.exports = async (req, res) => {
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  try {
    const body = await readBody(req);
    if (!body) return send(res, 400, { error: "bad_request" });
    const dev = String(body.id ?? "").slice(0, 64);
    if (dev.length < 8) return send(res, 400, { error: "bad_request" });
    const name = String(body.name ?? "").split(/\s+/).filter(Boolean).join(" ").slice(0, 20);
    if (!name) return send(res, 400, { error: "no_name" });
    const r = await spin(dev, name);
    if (r.status === "already") return send(res, 409, { error: "already", mine: r.mine });
    if (r.status === "name_taken") return send(res, 409, { error: "name_taken" });
    if (r.status === "full") return send(res, 409, { error: "full" });
    send(res, 200, { pick: r.pick, free: r.free });
  } catch (e) {
    console.error(e);
    send(res, 500, { error: "server" });
  }
};
