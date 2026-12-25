'use strict';
// Origin allow-list check shared by the worker (server.js) and the master (master.js).
function originAllowed(origin, cfg) {
  if (!origin) return cfg.allowNoOrigin;
  for (const rule of cfg.allowedOrigins) {
    if (rule === '*') return true;
    if (rule === origin) return true;
    const m = /^(https?:\/\/)\*\.(.+)$/.exec(rule);
    if (m && origin.startsWith(m[1]) && origin.endsWith('.' + m[2]) && !origin.slice(m[1].length).includes('/')) return true;
  }
  return false;
}
module.exports = { originAllowed };
