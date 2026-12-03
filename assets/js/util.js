/* ============================================================
   FOGBLOX — util.js : общие помощники
   ============================================================ */
'use strict';

const U = {
  clamp(v, a, b) { return v < a ? a : (v > b ? b : v); },
  lerp(a, b, t) { return a + (b - a) * t; },
  rand(a, b) { return a + Math.random() * (b - a); },
  randInt(a, b) { return Math.floor(a + Math.random() * (b - a + 1)); },
  pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; },

  uid(prefix) {
    const s = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    return (prefix || 'id') + '_' + s;
  },

  /* локальный id пользователя (сохраняется в браузере) */
  myUid() {
    let id = null;
    try { id = localStorage.getItem('fogblox_uid'); } catch (e) { }
    if (!id) {
      id = 'guest_' + Math.random().toString(36).slice(2, 10);
      try { localStorage.setItem('fogblox_uid', id); } catch (e) { }
    }
    return id;
  },

  /* цвет {r,g,b} 0..1 -> css */
  css(c, alpha) {
    const r = Math.round(U.clamp(c.r, 0, 1) * 255);
    const g = Math.round(U.clamp(c.g, 0, 1) * 255);
    const b = Math.round(U.clamp(c.b, 0, 1) * 255);
    if (alpha === undefined) return `rgb(${r},${g},${b})`;
    return `rgba(${r},${g},${b},${alpha})`;
  },
  css255(c255, alpha) {
    if (alpha === undefined) return `rgb(${c255.r|0},${c255.g|0},${c255.b|0})`;
    return `rgba(${c255.r|0},${c255.g|0},${c255.b|0},${alpha})`;
  },
  /* '#rrggbb' -> {r,g,b} 0..1 */
  hexToRgb01(hex) {
    hex = (hex || '#888888').replace('#', '');
    if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    const n = parseInt(hex, 16);
    if (isNaN(n)) return { r: .5, g: .5, b: .5 };
    return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
  },
  rgb01ToHex(c) {
    const h = (v) => U.clamp(Math.round(v * 255), 0, 255).toString(16).padStart(2, '0');
    return '#' + h(c.r) + h(c.g) + h(c.b);
  },
  shade(c, k) { return { r: U.clamp(c.r * k, 0, 1), g: U.clamp(c.g * k, 0, 1), b: U.clamp(c.b * k, 0, 1) }; },

  /* DOM */
  $(sel, root) { return (root || document).querySelector(sel); },
  $$(sel, root) { return Array.from((root || document).querySelectorAll(sel)); },
  el(tag, attrs, children) {
    const e = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      if (k === 'class') e.className = attrs[k];
      else if (k === 'html') e.innerHTML = attrs[k];
      else if (k === 'text') e.textContent = attrs[k];
      else if (k.startsWith('on') && typeof attrs[k] === 'function') e.addEventListener(k.slice(2), attrs[k]);
      else e.setAttribute(k, attrs[k]);
    }
    if (children) for (const c of children) if (c) e.appendChild(c);
    return e;
  },

  fmtNum(n) {
    if (!isFinite(n)) return n > 0 ? 'inf' : (n < 0 ? '-inf' : 'nan');
    if (Number.isInteger(n)) return String(n);
    return String(parseFloat(n.toPrecision(12)));
  },

  fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec));
    const m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + String(s).padStart(2, '0');
  },

  escapeHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  },

  /* хранилище с защитой от ошибок */
  store: {
    get(key, def) {
      try { const v = localStorage.getItem('fogblox_' + key); return v === null ? def : JSON.parse(v); }
      catch (e) { return def; }
    },
    set(key, val) {
      try { localStorage.setItem('fogblox_' + key, JSON.stringify(val)); } catch (e) { }
    },
    del(key) { try { localStorage.removeItem('fogblox_' + key); } catch (e) { } }
  },

  /* экранирование ключей для firebase (без . # $ / [ ]) */
  fbKey(s) { return String(s).replace(/[.#$/\[\]]/g, '_'); }
};

/* Простой сигнал (события) */
class Signal {
  constructor() { this._handlers = []; }
  connect(fn) {
    if (typeof fn !== 'function') return null;
    const conn = { fn, disconnected: false };
    this._handlers.push(conn);
    return {
      disconnect: () => {
        conn.disconnected = true;
        const i = this._handlers.indexOf(conn);
        if (i >= 0) this._handlers.splice(i, 1);
      }
    };
  }
  fire(...args) {
    for (const h of this._handlers.slice()) {
      if (!h.disconnected) { try { h.fn(...args); } catch (e) { console.error(e); } }
    }
  }
  get count() { return this._handlers.length; }
}