'use strict';
// Strict schema validation. Unknown fields are rejected.
const VERSION = 1;
const CODE_RE = /^[A-HJ-NP-Z2-9]{5}$/;
const TOKEN_RE = /^[0-9a-f]{48}$/;

function cleanName(s) {
  // strip control / bidi / zero-width chars, collapse spaces
  const t = s.replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿]/g, '').replace(/\s+/g, ' ').trim();
  return t;
}
const SCHEMAS = {
  hello: { name: 'string?', avatarId: 'int?', reconnectToken: 'token?', compact: 'bool?' },
  create_room: { worldScale: 'int?' },
  join_room: { roomCode: 'code' },
  set_ready: { ready: 'bool' },
  request_room_state: {},
  leave_room: {},
  start_game: {},
  pos: { x: 'num', y: 'num', dir: 'num', gun: 'gun', hp: 'hp', st: 'st?' },
  fire: { x: 'num', y: 'num', dir: 'num', gun: 'gun', dmg: 'dmg', ts: 'ts?' },
  ping: { c: 'ts' },
  died: { killerId: 'id?' },
  bots_sync: { bots: 'botarray' },
  bot_hit: { botIndex: 'botidx', dmg: 'dmg' },
  loot_pick: { index: 'lootidx' },
  zone: { x: 'num', y: 'num', r: 'num' },
  bot_fire: { x: 'num', y: 'num', dir: 'num', dmg: 'dmg' }
};
function checkField(kind, v) {
  switch (kind.replace('?', '')) {
    case 'string': { if (typeof v !== 'string' || v.length > 64) return false; const c = cleanName(v); return c.length >= 1 && c.length <= 20; }
    case 'int': return Number.isInteger(v) && v >= 0 && v <= 99;
    case 'token': return typeof v === 'string' && TOKEN_RE.test(v);
    case 'code': return typeof v === 'string' && CODE_RE.test(v);
    case 'bool': return typeof v === 'boolean';
    case 'num': return typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 20000;
    case 'gun': return Number.isInteger(v) && v >= 0 && v <= 30;
    case 'hp': return Number.isInteger(v) && v >= 0 && v <= 1000;
    case 'dmg': return Number.isInteger(v) && v >= 1 && v <= 100;
    case 'lootidx': return Number.isInteger(v) && v >= 1 && v <= 260;
    case 'botidx': return Number.isInteger(v) && v >= 1 && v <= 40;
    case 'botarray': return Array.isArray(v) && v.length <= 40 && v.every(b => Array.isArray(b) && b.length === 6 &&
      Number.isInteger(b[0]) && b[0] >= 1 && b[0] <= 40 && b.slice(1, 3).every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 20000) &&
      typeof b[3] === 'number' && Number.isFinite(b[3]) && Math.abs(b[3]) <= 720 && Number.isInteger(b[4]) && b[4] >= 0 && b[4] <= 30 && (b[5] === 0 || b[5] === 1));
    case 'st': return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e10; // sender-side clock (ms), only used for interpolation timing
    case 'ts': return typeof v === 'number' && Number.isFinite(v) && v > 1e12 && v < 4e12; // epoch ms in SERVER time
    case 'id': return typeof v === 'string' && /^[a-z0-9]{3,20}$/.test(v);
  }
  return false;
}
// returns {ok:true,msg} or {ok:false,code,message}
function validate(obj) {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false, code: 'BAD_SCHEMA', message: 'message must be an object' };
  if (typeof obj.type !== 'string') return { ok: false, code: 'BAD_SCHEMA', message: 'missing type' };
  if (obj.version !== VERSION) return { ok: false, code: 'BAD_VERSION', message: 'unsupported protocol version' };
  const schema = Object.prototype.hasOwnProperty.call(SCHEMAS, obj.type) ? SCHEMAS[obj.type] : null;
  if (!schema) return { ok: false, code: 'UNKNOWN_TYPE', message: 'unknown message type' };
  for (const k of Object.keys(obj)) {
    if (k === 'type' || k === 'version') continue;
    if (!Object.prototype.hasOwnProperty.call(schema, k)) return { ok: false, code: 'BAD_SCHEMA', message: 'unexpected field ' + k.slice(0, 20) };
  }
  for (const [k, kind] of Object.entries(schema)) {
    if (obj[k] === undefined) { if (kind.endsWith('?')) continue; return { ok: false, code: 'BAD_SCHEMA', message: 'missing field ' + k }; }
    if (!checkField(kind, obj[k])) return { ok: false, code: 'BAD_SCHEMA', message: 'invalid field ' + k };
  }
  const msg = Object.assign({}, obj);
  if (msg.name !== undefined) msg.name = cleanName(msg.name);
  return { ok: true, msg };
}
module.exports = { validate, cleanName, VERSION, CODE_RE, TOKEN_RE };
