'use strict';
const WebSocket = require('ws');
class Client {
  constructor(url, opts = {}) { this.url = url; this.opts = opts; this.msgs = []; this.waiters = []; this.closed = null; }
  open() {
    return new Promise((res, rej) => {
      this.ws = new WebSocket(this.url, this.opts.origin ? { origin: this.opts.origin } : {});
      this.ws.on('open', () => res(this));
      this.ws.on('error', (e) => rej(e));
      this.ws.on('unexpected-response', (rq, rs) => rej(new Error('HTTP ' + rs.statusCode)));
      this.ws.on('message', (d) => { const m = JSON.parse(d.toString()); this.msgs.push(m); this.waiters = this.waiters.filter(w => !w(m)); });
      this.ws.on('close', (c) => { this.closed = c; this.waiters = this.waiters.filter(w => !w(null)); });
    });
  }
  send(o) { this.ws.send(JSON.stringify(Object.assign({ version: 1 }, o))); }
  raw(s) { this.ws.send(s); }
  // wait for a message matching predicate (looks at already received unconsumed msgs too)
  wait(pred, ms = 3000) {
    if (typeof pred === 'string') { const t = pred; pred = m => m.type === t; }
    const idx = this.msgs.findIndex(pred); if (idx >= 0) return Promise.resolve(this.msgs.splice(idx, 1)[0]);
    return new Promise((res, rej) => {
      const to = setTimeout(() => { this.waiters = this.waiters.filter(w => w !== f); rej(new Error('timeout waiting; got ' + JSON.stringify(this.msgs.map(m => m.type)))); }, ms);
      const f = (m) => { if (m && pred(m)) { clearTimeout(to); const i = this.msgs.indexOf(m); if (i >= 0) this.msgs.splice(i, 1); res(m); return true; } return false; };
      this.waiters.push(f);
    });
  }
  async hello(name = 'P', extra = {}) { this.send(Object.assign({ type: 'hello', name }, extra)); const c = await this.wait('connected'); this.id = c.playerId; this.token = c.reconnectToken; return c; }
  close(code) { try { this.ws.close(code); } catch (e) {} }
  kill() { this.ws.terminate(); }
  closedP(ms = 3000) { return new Promise((res, rej) => { if (this.closed !== null) return res(this.closed); const to = setTimeout(() => rej(new Error('not closed')), ms); this.waiters.push(m => { if (m === null) { clearTimeout(to); res(this.closed); return true; } return false; }); }); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
module.exports = { Client, sleep };
