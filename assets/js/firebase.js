/* ============================================================
   FOGBLOX — firebase.js : сервер платформы на Firebase RTDB.
   Здесь хранятся: игроки в сервере (presence), игры, чат, профили.
   Работает через REST API; если база недоступна — оффлайн-режим.
   ============================================================ */
'use strict';

const FirebaseServer = {
  base: 'https://fogblox-7387f-default-rtdb.firebaseio.com',
  ok: null,            // null — ещё не проверяли, true/false — состояние
  lastError: '',
  _online: new Map(),  // uid -> {data, seen}
  _listeners: [],

  setOk(v, err) {
    this.ok = v;
    if (err) this.lastError = err;
    for (const fn of this._listeners) { try { fn(this.ok, this.lastError); } catch (e) { } }
  },
  onStatus(fn) { this._listeners.push(fn); },

  async req(method, path, body, timeoutMs) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs || 8000);
    try {
      const res = await fetch(this.base + path + (path.endsWith('.json') ? '' : '.json'), {
        method,
        body: body !== undefined && body !== null ? JSON.stringify(body) : undefined,
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal
      });
      if (!res.ok) {
        const err = new Error('HTTP ' + res.status);
        err.status = res.status;
        throw err;
      }
      if (res.status === 204) return null;
      const text = await res.text();
      return text ? JSON.parse(text) : null;
    } finally {
      clearTimeout(timer);
    }
  },

  async get(path) {
    try {
      const r = await this.req('GET', path);
      this.setOk(true);
      return r;
    } catch (e) { this._handleErr(e); throw e; }
  },
  async set(path, val) {
    try {
      const r = await this.req('PUT', path, val);
      this.setOk(true);
      return r;
    } catch (e) { this._handleErr(e); throw e; }
  },
  async update(path, val) {
    try {
      const r = await this.req('PATCH', path, val);
      this.setOk(true);
      return r;
    } catch (e) { this._handleErr(e); throw e; }
  },
  _handleErr(e) {
    if (e.status === 401 || e.status === 402 || e.status === 403) {
      this.setOk(false, 'База закрыта правилами (Permission denied). Включите Test mode в Firebase Console → Realtime Database → Rules.');
    } else if (e.name === 'AbortError') {
      this.setOk(false, 'Сервер не отвечает (таймаут).');
    } else {
      this.setOk(false, 'Нет связи с сервером Fogblox (' + (e.message || e) + ').');
    }
  },

  /* ---------------- Presence: игроки в сервере ---------------- */
  async heartbeat(uid, state) {
    await this.set('/presence/' + U.fbKey(uid), Object.assign({ lastSeen: Date.now() }, state));
  },
  async leave(uid) {
    try { await this.set('/presence/' + U.fbKey(uid), null); } catch (e) { }
  },
  async pollPlayers() {
    const data = await this.get('/presence');
    const now = Date.now();
    const fresh = {};
    if (data) {
      for (const uid in data) {
        const p = data[uid];
        if (p && p.lastSeen && now - p.lastSeen < 12000) fresh[uid] = p;
      }
    }
    this._online = new Map(Object.entries(fresh));
    return this.players();
  },
  players() {
    const out = [];
    for (const [uid, p] of this._online) out.push(Object.assign({ uid }, p));
    out.sort((a, b) => String(a.name).localeCompare(String(b.name)));
    return out;
  },

  /* ---------------- Игры ---------------- */
  async listGames() {
    try {
      const data = await this.get('/games');
      const out = [];
      if (data) for (const gid in data) if (data[gid]) out.push(Object.assign({ id: gid }, data[gid]));
      out.sort((a, b) => (b.updated || 0) - (a.updated || 0));
      return out;
    } catch (e) { return []; }
  },
  async getGame(gid) {
    try { return await this.get('/games/' + U.fbKey(gid)); } catch (e) { return null; }
  },
  async saveGame(gid, game) {
    game.updated = Date.now();
    return this.set('/games/' + U.fbKey(gid), game);
  },
  async incPlays(gid) {
    try {
      const g = await this.get('/games/' + U.fbKey(gid));
      if (g) await this.update('/games/' + U.fbKey(gid), { plays: (g.plays || 0) + 1 });
    } catch (e) { }
  },

  /* ---------------- Чат ---------------- */
  async sendChat(name, text, uid) {
    const key = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    await this.set('/chat/' + key, { t: Date.now(), name, text: String(text).slice(0, 180), uid });
    return key;
  },
  async pollChat(sinceTs) {
    try {
      const data = await this.get('/chat');
      const out = [];
      if (data) {
        for (const key in data) {
          const m = data[key];
          if (m && m.t > sinceTs) out.push(Object.assign({ key }, m));
        }
      }
      out.sort((a, b) => a.t - b.t);
      return out;
    } catch (e) { return []; }
  },
  async pruneChat() {
    try {
      const data = await this.get('/chat');
      if (!data) return;
      const keys = Object.keys(data);
      if (keys.length > 80) {
        keys.sort((a, b) => (data[a] ? data[a].t : 0) - (data[b] ? data[b].t : 0));
        const patch = {};
        for (let i = 0; i < keys.length - 60; i++) patch[keys[i]] = null;
        await this.update('/chat', patch);
      }
    } catch (e) { }
  },

  /* ---------------- Профили ---------------- */
  async saveProfile(uid, profile) {
    return this.set('/profiles/' + U.fbKey(uid), profile);
  },
  async getProfile(uid) {
    try { return await this.get('/profiles/' + U.fbKey(uid)); } catch (e) { return null; }
  }
};