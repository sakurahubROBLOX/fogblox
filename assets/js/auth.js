/* ============================================================
   FOGBLOX — auth.js : аккаунты игроков.
   Регистрация / вход / FogBux / инвентарь / свои создания.
   Хранение: Firebase RTDB (/accounts), оффлайн — локально.
   ВНИМАНИЕ: пароль хэшируется в браузере (SHA-256) — это демо-
   платформа, не храни тут настоящие пароли от важных сервисов!
   ============================================================ */
'use strict';

const Auth = {
  _cur: null,
  _listeners: [],
  _localCache: null,

  /* ---------- хэш пароля ---------- */
  async hash(pass, user) {
    const salted = 'fogblox::' + String(user).toLowerCase() + '::' + pass;
    try {
      if (globalThis.crypto && crypto.subtle) {
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salted));
        return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
      }
    } catch (e) { }
    /* запасной хэш (без crypto.subtle) */
    let h1 = 0x811c9dc5, h2 = 0x1000193;
    for (let i = 0; i < salted.length; i++) {
      h1 = ((h1 ^ salted.charCodeAt(i)) * 0x01000193) >>> 0;
      h2 = ((h2 + salted.charCodeAt(i) * (i + 7)) * 31) >>> 0;
    }
    return ('x' + h1.toString(16) + h2.toString(16)).padEnd(64, '0').slice(0, 64);
  },

  /* ---------- локальный кэш аккаунтов (оффлайн) ---------- */
  _loadCache() {
    if (this._localCache) return this._localCache;
    this._localCache = U.store.get('accounts', {});
    return this._localCache;
  },
  _saveCache() { U.store.set('accounts', this._localCache); },

  onChange(fn) { this._listeners.push(fn); },
  _emit() { for (const fn of this._listeners) { try { fn(this._cur); } catch (e) { } } },

  current() { return this._cur; },
  isLoggedIn() { return !!this._cur; },

  /* ---------- инициализация: читаем сессию ---------- */
  async init() {
    const session = U.store.get('session', null);
    if (!session) { this._cur = null; this._emit(); return null; }
    const key = String(session).toLowerCase();
    let acc = null;
    try {
      acc = await FirebaseServer.get('/accounts/' + U.fbKey(key));
      if (acc) this._loadCache()[key] = acc;
    } catch (e) {
      acc = this._loadCache()[key] || null;
    }
    this._saveCache();
    this._cur = acc || null;
    if (!this._cur) U.store.del('session');
    this._emit();
    return this._cur;
  },

  /* ---------- регистрация ---------- */
  async register(user, pass) {
    user = String(user || '').trim();
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(user))
      throw new Error('Имя: 3–20 символов, только буквы, цифры и _');
    if (!pass || pass.length < 4) throw new Error('Пароль: минимум 4 символа');
    const key = user.toLowerCase();
    /* проверка занятости */
    let existing = null;
    try { existing = await FirebaseServer.get('/accounts/' + U.fbKey(key)); } catch (e) { existing = this._loadCache()[key] || null; }
    if (existing) throw new Error('Такое имя уже занято!');
    const hash = await this.hash(pass, user);
    const acc = {
      user,
      pass: hash,
      uid: 'u_' + key + '_' + Math.random().toString(36).slice(2, 8),
      fogbux: Shop.START_FOGBUX,
      created: Date.now(),
      daily: 0,
      inventory: {},
      custom: { emotes: [], accessories: [] },
      avatar: null
    };
    this._loadCache()[key] = acc;
    this._saveCache();
    try { await FirebaseServer.set('/accounts/' + U.fbKey(key), acc); } catch (e) { }
    U.store.set('session', user);
    this._cur = acc;
    this._emit();
    return acc;
  },

  /* ---------- вход ---------- */
  async login(user, pass) {
    user = String(user || '').trim();
    const key = user.toLowerCase();
    let acc = null;
    try { acc = await FirebaseServer.get('/accounts/' + U.fbKey(key)); } catch (e) { }
    if (!acc) acc = this._loadCache()[key] || null;
    if (!acc) throw new Error('Аккаунт не найден. Зарегистрируйся!');
    const hash = await this.hash(pass, user);
    if (acc.pass !== hash) throw new Error('Неверный пароль');
    this._loadCache()[key] = acc;
    this._saveCache();
    U.store.set('session', user);
    this._cur = acc;
    this._emit();
    return acc;
  },

  logout() {
    U.store.del('session');
    this._cur = null;
    this._emit();
  },

  /* ---------- сохранение аккаунта ---------- */
  save() {
    if (!this._cur) return;
    const key = this._cur.user.toLowerCase();
    this._loadCache()[key] = this._cur;
    this._saveCache();
    FirebaseServer.set('/accounts/' + U.fbKey(key), this._cur).catch(() => { });
    this._emit();
  },

  /* ---------- FogBux ---------- */
  spend(n) {
    if (!this._cur) return false;
    this._cur.fogbux = Math.max(0, (this._cur.fogbux || 0) - n);
    this.save();
    return true;
  },
  earn(n) {
    if (!this._cur) return false;
    this._cur.fogbux = (this._cur.fogbux || 0) + n;
    this.save();
    return true;
  },
  dailyGift() {
    if (!this._cur) return { ok: false, msg: 'Сначала войди в аккаунт' };
    const now = Date.now();
    if (this._cur.daily && now - this._cur.daily < 24 * 3600 * 1000) {
      const left = Math.ceil((24 * 3600 * 1000 - (now - this._cur.daily)) / 3600000);
      return { ok: false, msg: 'Подарок уже получен! Следующий через ~' + left + ' ч.' };
    }
    this._cur.daily = now;
    this.earn(Shop.DAILY_GIFT);
    return { ok: true, msg: '🎁 Ежедневный подарок: +' + Shop.DAILY_GIFT + ' FogBux!' };
  },

  /* ---------- инвентарь ---------- */
  addItem(key, val) {
    if (!this._cur) return;
    this._cur.inventory = this._cur.inventory || {};
    this._cur.inventory[key] = val === undefined ? true : val;
    this.save();
  },
  hasItem(key) { return !!(this._cur && this._cur.inventory && this._cur.inventory[key]); },

  /* ---------- свои создания ---------- */
  addCustomAccessory(acc) {
    if (!this._cur) return;
    this._cur.custom = this._cur.custom || { emotes: [], accessories: [] };
    this._cur.custom.accessories = this._cur.custom.accessories || [];
    this._cur.custom.accessories.push(acc);
    this.save();
  },
  addCustomEmote(em) {
    if (!this._cur) return;
    this._cur.custom = this._cur.custom || { emotes: [], accessories: [] };
    this._cur.custom.emotes = this._cur.custom.emotes || [];
    this._cur.custom.emotes.push(em);
    this.save();
  },

  setAvatar(spec) {
    if (!this._cur) return;
    this._cur.avatar = spec;
    this.save();
  }
};