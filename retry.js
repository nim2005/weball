const { retry, readBody, send } = require("./_lib");

module.exports = async (req, res) => {
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  try {
    const body = await readBody(req);
    if (!body) return send(res, 400, { error: "bad_request" });
    const dev = String(body.id ?? "").slice(0, 64);
    if (dev.length < 8) return send(res, 400, { error: "bad_request" });
    const r = await retry(dev);
    if (r.status === "no_pick") return send(res, 404, { error: "no_pick" });
    if (r.status === "stuck") return send(res, 200, { stuck: true, pick: r.pick, free: r.free });
    send(res, 200, { pick: r.pick, free: r.free });
  } catch (e) {
    console.error(e);
    send(res, 500, { error: "server" });
  }
};
