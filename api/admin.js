const { allPicks, send, safeEqual, NAMES, readBody, redis, K_PICKS, K_COLORS, K_NAMES } = require("./_lib");

const csvCell = (v) => {
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // neutralise spreadsheet formulas
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
const fmt = (ms) => new Date(ms).toISOString().replace("T", " ").slice(0, 16) + " UTC";

module.exports = async (req, res) => {
  if (req.method !== "GET" && req.method !== "POST") return send(res, 405, { error: "method" });
  const expected = process.env.ADMIN_CODE;
  if (!expected) return send(res, 503, { error: "admin_not_configured" });
  const given = req.headers["x-admin-code"] || "";
  if (!given || !safeEqual(given, expected)) {
    await new Promise((r) => setTimeout(r, 600)); // slow down guessing
    return send(res, 401, { error: "bad_code" });
  }
  try {
    if (req.method === "POST") {
      const body = await readBody(req);
      if (!body || body.action !== "reset") return send(res, 400, { error: "bad_request" });
      await redis().del(K_PICKS, K_COLORS, K_NAMES); // start a fresh session
      return send(res, 200, { ok: true });
    }
    const rows = await allPicks();
    if (req.query && req.query.format === "csv") {
      const lines = [["#", "Name", "Color", "Ball", "Spun at", "Re-spins"].join(",")];
      rows.forEach((p, i) => lines.push([i + 1, p.name, NAMES[p.color], p.ball, fmt(p.at), p.retries || 0].map(csvCell).join(",")));
      res.statusCode = 200;
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="WeBall picks.csv"');
      return res.end("﻿" + lines.join("\r\n") + "\r\n");
    }
    send(res, 200, { rows });
  } catch (e) {
    console.error(e);
    send(res, 500, { error: "server" });
  }
};
