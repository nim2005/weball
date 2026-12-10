const { Redis } = require("@upstash/redis");
const crypto = require("crypto");

const COLORS = {
  yellow: ["1", "9"], blue: ["2", "10"], red: ["3", "11"], purple: ["4", "12"],
  orange: ["5", "13"], green: ["6", "14"], maroon: ["7", "15"], black: ["8"], white: ["cue"],
};
const ORDER = Object.keys(COLORS);
const NAMES = {
  yellow: "Yellow", blue: "Blue", red: "Red", purple: "Purple", orange: "Orange",
  green: "Green", maroon: "Maroon", black: "Black", white: "White",
};

// Redis layout (all changes happen inside single Lua scripts, so they are atomic):
//   weball:picks   hash  deviceId -> JSON {name,color,ball,at,retries}
//   weball:colors  hash  color    -> deviceId   (a color can have only one owner)
//   weball:names   hash  lowercase name -> deviceId
const K_PICKS = "weball:picks", K_COLORS = "weball:colors", K_NAMES = "weball:names";

const LUA_HEAD = `
local COLORS = cjson.decode(ARGV[1])
local ORDER = cjson.decode(ARGV[2])
local picks, colors, names = KEYS[1], KEYS[2], KEYS[3]
local function freeList(skip)
  local out = {}
  for _, c in ipairs(ORDER) do
    if redis.call('HEXISTS', colors, c) == 0 and c ~= skip then out[#out + 1] = c end
  end
  return out
end
local function choose(list, r1, r2)
  local color = list[math.floor(r1 * #list) + 1]
  local balls = COLORS[color]
  return color, balls[math.floor(r2 * #balls) + 1]
end
`;

// ARGV: 1 colors json, 2 order json, 3 dev, 4 name, 5 lower name, 6 now, 7 r1, 8 r2
const LUA_SPIN = LUA_HEAD + `
local dev, name, lower, now = ARGV[3], ARGV[4], ARGV[5], ARGV[6]
local r1, r2 = tonumber(ARGV[7]), tonumber(ARGV[8])
local mine = redis.call('HGET', picks, dev)
if mine then return cjson.encode({status = 'already', mine = cjson.decode(mine)}) end
if redis.call('HEXISTS', names, lower) == 1 then return cjson.encode({status = 'name_taken'}) end
local free = freeList(nil)
if #free == 0 then return cjson.encode({status = 'full'}) end
local color, ball = choose(free, r1, r2)
local pick = {name = name, color = color, ball = ball, at = tonumber(now), retries = 0}
redis.call('HSET', colors, color, dev)
redis.call('HSET', names, lower, dev)
redis.call('HSET', picks, dev, cjson.encode(pick))
return cjson.encode({status = 'ok', pick = pick, free = free})
`;

// ARGV: 1 colors json, 2 order json, 3 dev, 4 now, 5 r1, 6 r2
const LUA_RETRY = LUA_HEAD + `
local dev, now = ARGV[3], ARGV[4]
local r1, r2 = tonumber(ARGV[5]), tonumber(ARGV[6])
local raw = redis.call('HGET', picks, dev)
if not raw then return cjson.encode({status = 'no_pick'}) end
local mine = cjson.decode(raw)
local options = freeList(mine.color)
if #options == 0 then return cjson.encode({status = 'stuck', pick = mine, free = {mine.color}}) end
local color, ball = choose(options, r1, r2)
redis.call('HDEL', colors, mine.color)
redis.call('HSET', colors, color, dev)
mine.color = color
mine.ball = ball
mine.at = tonumber(now)
mine.retries = (mine.retries or 0) + 1
redis.call('HSET', picks, dev, cjson.encode(mine))
return cjson.encode({status = 'ok', pick = mine, free = options})
`;

let _redis;
function redis() {
  if (!_redis) {
    const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
    if (!url || !token) throw new Error("Redis env vars missing");
    _redis = new Redis({ url, token });
  }
  return _redis;
}

function parse(v) {
  if (v == null) return null;
  return typeof v === "string" ? JSON.parse(v) : v;
}

async function allPicks() {
  const h = (await redis().hgetall(K_PICKS)) || {};
  return Object.values(h).map(parse).sort((a, b) => (a.at || 0) - (b.at || 0));
}

async function freeColors() {
  const taken = (await redis().hkeys(K_COLORS)) || [];
  return ORDER.filter((c) => !taken.includes(c));
}

function spin(dev, name) {
  return redis().eval(
    LUA_SPIN, [K_PICKS, K_COLORS, K_NAMES],
    [JSON.stringify(COLORS), JSON.stringify(ORDER), dev, name, name.toLowerCase(), String(Date.now()),
      String(Math.random()), String(Math.random())]
  ).then(parse);
}

function retry(dev) {
  return redis().eval(
    LUA_RETRY, [K_PICKS, K_COLORS, K_NAMES],
    [JSON.stringify(COLORS), JSON.stringify(ORDER), dev, String(Date.now()),
      String(Math.random()), String(Math.random())]
  ).then(parse);
}

async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") { try { return JSON.parse(req.body); } catch { return null; } }
  return {};
}

function send(res, code, body) {
  res.statusCode = code;
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

function safeEqual(a, b) {
  const ha = crypto.createHash("sha256").update(String(a)).digest();
  const hb = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

module.exports = {
  COLORS, ORDER, NAMES, redis, parse, allPicks, freeColors, spin, retry, readBody, send, safeEqual,
  K_PICKS,
};
