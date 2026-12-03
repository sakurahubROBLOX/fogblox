/* ============================================================
   FOGBLOX — shop.js : каталог магазина, эмоции, FogBux-экономика.
   ============================================================ */
'use strict';

/* ---------- движения для эмоций (примитивы поз) ----------
   pose(t, p): t = 0..1 внутри движения; p — смещения конечностей */
const EMOTE_MOVES = {
  wave:  { name: 'Помах',   emoji: '👋', dur: 1.6, pose(t, p) { const s = Math.sin(t * Math.PI * 4); p.armR = { dy: 1.1, dx: 0.35, dz: s * 0.5 }; } },
  dance: { name: 'Танец',   emoji: '🕺', dur: 2.4, pose(t, p) { const s = Math.sin(t * Math.PI * 6); p.armL = { dy: 0.9, dz: s * 0.6 }; p.armR = { dy: 0.9, dz: -s * 0.6 }; p.yAll = Math.abs(s) * 0.3; p.yaw = Math.sin(t * Math.PI * 2) * 0.4; } },
  spin:  { name: 'Вертушка', emoji: '🌀', dur: 1.6, pose(t, p) { p.yaw = t * Math.PI * 2; p.armL = { dy: 0.8, dx: -0.4 }; p.armR = { dy: 0.8, dx: 0.4 }; } },
  jump:  { name: 'Прыгуны', emoji: '🦘', dur: 1.8, pose(t, p) { p.yAll = Math.abs(Math.sin(t * Math.PI * 3)) * 1.4; p.armL = { dy: 0.6 }; p.armR = { dy: 0.6 }; } },
  clap:  { name: 'Хлопки',  emoji: '👏', dur: 1.6, pose(t, p) { const s = Math.abs(Math.sin(t * Math.PI * 6)) * 0.35; p.armL = { dx: s, dy: 0.9 }; p.armR = { dx: -s, dy: 0.9 }; } },
  flex:  { name: 'Качалка', emoji: '💪', dur: 2.0, pose(t, p) { p.armL = { dy: 1.3, dx: -0.2 }; p.armR = { dy: 1.3, dx: 0.2 }; p.yAll = Math.abs(Math.sin(t * Math.PI * 4)) * 0.15; } },
  sit:   { name: 'Сидеть',  emoji: '🪑', dur: 2.5, pose(t, p) { const k = U.clamp(t * 3, 0, 1); p.yAll = -1.1 * k; p.legL = { dz: 0.5 * k }; p.legR = { dz: 0.5 * k }; } },
  laugh: { name: 'Хохот',   emoji: '😂', dur: 1.8, pose(t, p) { const s = Math.sin(t * Math.PI * 10) * 0.15; p.head = { dy: s }; p.armL = { dy: 0.4, dz: s }; p.armR = { dy: 0.4, dz: -s }; } },
  panic: { name: 'Паника',  emoji: '😱', dur: 1.6, pose(t, p) { const s = Math.sin(t * Math.PI * 8); p.armL = { dy: 1.2, dz: s * 0.7 }; p.armR = { dy: 1.2, dz: -s * 0.7 }; p.yaw = s * 0.2; } },
  bow:   { name: 'Поклон',  emoji: '🙇', dur: 1.8, pose(t, p) { const k = Math.sin(t * Math.PI); p.torso = { dy: -0.5 * k }; p.head = { dy: -0.5 * k, dz: 0.4 * k }; } }
};

/* встроенные эмоции (продаются в каталоге) */
const EMOTES = {
  wave:  { id: 'wave',  name: 'Помахивать', emoji: '👋', price: 0,   moves: ['wave'] },
  dance: { id: 'dance', name: 'Танец',      emoji: '🕺', price: 100, moves: ['dance'] },
  spin:  { id: 'spin',  name: 'Вертушка',   emoji: '🌀', price: 80,  moves: ['spin'] },
  jump:  { id: 'jump',  name: 'Прыгуны',    emoji: '🦘', price: 60,  moves: ['jump'] },
  clap:  { id: 'clap',  name: 'Хлопки',     emoji: '👏', price: 70,  moves: ['clap'] },
  flex:  { id: 'flex',  name: 'Качалка',    emoji: '💪', price: 90,  moves: ['flex'] },
  sit:   { id: 'sit',   name: 'Сидеть',     emoji: '🪑', price: 50,  moves: ['sit'] },
  laugh: { id: 'laugh', name: 'Хохот',      emoji: '😂', price: 60,  moves: ['laugh'] },
  panic: { id: 'panic', name: 'Паника',     emoji: '😱', price: 120, moves: ['panic'] },
  bow:   { id: 'bow',   name: 'Поклон',     emoji: '🙇', price: 40,  moves: ['bow'] }
};

/* проигрыватель последовательности движений */
class EmotePlayer {
  constructor(moves) {
    this.moves = (moves || []).filter(m => EMOTE_MOVES[m]);
    this.dur = this.moves.reduce((s, m) => s + EMOTE_MOVES[m].dur, 0);
  }
  poseAt(el) {
    if (!this.moves.length || el < 0 || el > this.dur) return null;
    const pose = {};
    let t = el;
    for (const m of this.moves) {
      const def = EMOTE_MOVES[m];
      if (t <= def.dur) { def.pose(t / def.dur, pose); return pose; }
      t -= def.dur;
    }
    return pose;
  }
}

/* ---------- каталог магазина ---------- */
const CATALOG = [
  /* лица */
  { id: 'face_happy', type: 'face', face: 'happy', name: 'Лицо «Счастливое»', emoji: '😄', price: 60,  desc: 'Улыбка до ушей!' },
  { id: 'face_cool',  type: 'face', face: 'cool',  name: 'Лицо «Крутое»',     emoji: '😎', price: 150, desc: 'Солнечные очки — стиль!' },
  { id: 'face_wow',   type: 'face', face: 'wow',   name: 'Лицо «Удивление»',  emoji: '😮', price: 100, desc: 'Вау-эффект guaranteed.' },
  { id: 'face_angry', type: 'face', face: 'angry', name: 'Лицо «Злость»',     emoji: '😠', price: 120, desc: 'Для серьёзных игр.' },
  { id: 'face_wink',  type: 'face', face: 'wink',  name: 'Лицо «Подмигивание»', emoji: '😉', price: 80, desc: 'Хитрый взгляд.' },
  /* аксессуары */
  { id: 'acc_cap',        type: 'accessory', shape: 'cap',        color: '#d43b3b', name: 'Кепка',        emoji: '🧢', price: 50,  desc: 'Классика.' },
  { id: 'acc_tophat',     type: 'accessory', shape: 'tophat',     color: '#22222a', name: 'Цилиндр',      emoji: '🎩', price: 120, desc: 'Для джентльменов.' },
  { id: 'acc_crown',      type: 'accessory', shape: 'crown',      color: '#ffd23e', name: 'Корона',       emoji: '👑', price: 300, desc: 'Король сервера!' },
  { id: 'acc_horns',      type: 'accessory', shape: 'horns',      color: '#c22b2b', name: 'Рога',         emoji: '😈', price: 200, desc: 'Наглый вид.' },
  { id: 'acc_halo',       type: 'accessory', shape: 'halo',       color: '#ffe97a', name: 'Нимб',         emoji: '😇', price: 400, desc: 'Ангел Fogblox.' },
  { id: 'acc_headphones', type: 'accessory', shape: 'headphones', color: '#333340', name: 'Наушники',     emoji: '🎧', price: 90,  desc: 'Лофи-звук.' },
  { id: 'acc_antenna',    type: 'accessory', shape: 'antenna',    color: '#7fd4ff', name: 'Антенна',      emoji: '📡', price: 70,  desc: 'Сигнал из космоса.' },
  { id: 'acc_bow',        type: 'accessory', shape: 'bow',        color: '#ff6fa5', name: 'Бант',         emoji: '🎀', price: 60,  desc: 'Мило.' },
  { id: 'acc_wizard',     type: 'accessory', shape: 'wizard',     color: '#6a3fd4', name: 'Колпак мага',  emoji: '🧙', price: 250, desc: 'Магия Fogblox.' },
  { id: 'acc_viking',     type: 'accessory', shape: 'viking',     color: '#8d8d94', name: 'Шлем викинга', emoji: '⚔️', price: 180, desc: 'Берам-берам!' },
  /* эмоции */
  { id: 'em_dance', type: 'emote', emote: 'dance', name: 'Эмоция «Танец»',      emoji: '🕺', price: 100, desc: 'Двигайся в игре.' },
  { id: 'em_spin',  type: 'emote', emote: 'spin',  name: 'Эмоция «Вертушка»',   emoji: '🌀', price: 80,  desc: 'Круись!' },
  { id: 'em_jump',  type: 'emote', emote: 'jump',  name: 'Эмоция «Прыгуны»',    emoji: '🦘', price: 60,  desc: 'Прыгай на месте.' },
  { id: 'em_clap',  type: 'emote', emote: 'clap',  name: 'Эмоция «Хлопки»',     emoji: '👏', price: 70,  desc: 'Одобрение победителя.' },
  { id: 'em_flex',  type: 'emote', emote: 'flex',  name: 'Эмоция «Качалка»',    emoji: '💪', price: 90,  desc: 'Покажи мышцы.' },
  { id: 'em_sit',   type: 'emote', emote: 'sit',   name: 'Эмоция «Сидеть»',     emoji: '🪑', price: 50,  desc: 'Отдохни.' },
  { id: 'em_laugh', type: 'emote', emote: 'laugh', name: 'Эмоция «Хохот»',      emoji: '😂', price: 60,  desc: 'Смех во весь экран.' },
  { id: 'em_panic', type: 'emote', emote: 'panic', name: 'Эмоция «Паника»',     emoji: '😱', price: 120, desc: 'Для сложных уровней.' },
  { id: 'em_bow',   type: 'emote', emote: 'bow',   name: 'Эмоция «Поклон»',     emoji: '🙇', price: 40,  desc: 'Вежливость.' }
];

/* ---------- помощники магазина ---------- */
const Shop = {
  START_FOGBUX: 400,
  DAILY_GIFT: 100,

  itemById(id) { return CATALOG.find(i => i.id === id) || null; },

  inv() {
    const a = (typeof Auth !== 'undefined' && Auth.current()) ? Auth.current() : null;
    return a && a.inventory ? a.inventory : {};
  },
  owns(id) { return this.inv()[id] === true || this.inv()[id] !== undefined; },

  /* лица, доступные игроку */
  ownedFaces() {
    const out = ['smile'];
    for (const it of CATALOG) if (it.type === 'face' && this.owns(it.id)) out.push(it.face);
    return out;
  },

  /* все аксессуары игрока: каталожные + купленные на рынке + свои */
  ownedAccessories() {
    const a = (typeof Auth !== 'undefined' && Auth.current()) ? Auth.current() : null;
    const out = [];
    for (const it of CATALOG) {
      if (it.type === 'accessory' && this.owns(it.id)) {
        out.push({ uid: it.id, name: it.name, emoji: it.emoji, shape: it.shape, color: it.color, scale: 1 });
      }
    }
    const custom = (a && a.custom && a.custom.accessories) || [];
    for (const c of custom) out.push(Object.assign({ emoji: '🎨' }, c));
    return out;
  },

  /* все эмоции игрока: каталожные + свои + купленные */
  ownedEmotes() {
    const a = (typeof Auth !== 'undefined' && Auth.current()) ? Auth.current() : null;
    const out = [];
    for (const id in EMOTES) {
      if (EMOTES[id].price === 0 || this.owns('em_' + id)) out.push(EMOTES[id]);
    }
    const custom = (a && a.custom && a.custom.emotes) || [];
    for (const c of custom) out.push(c);
    return out;
  },

  balance() {
    const a = (typeof Auth !== 'undefined' && Auth.current()) ? Auth.current() : null;
    return a ? (a.fogbux || 0) : 0;
  },

  /* купить предмет каталога */
  async buy(itemId) {
    const item = this.itemById(itemId);
    if (!item) return { ok: false, msg: 'Предмет не найден' };
    if (this.owns(itemId)) return { ok: false, msg: 'Уже куплено!' };
    if (typeof Auth === 'undefined' || !Auth.current()) return { ok: false, msg: 'Сначала войди в аккаунт' };
    if (Auth.current().fogbux < item.price) return { ok: false, msg: `Не хватает FogBux! Нужно ${item.price}, а есть ${Auth.current().fogbux}` };
    Auth.spend(item.price);
    Auth.addItem(itemId, true);
    return { ok: true, msg: `Куплено: ${item.name}! 🎉` };
  },

  /* купить создание с рынка */
  async buyMarket(mid, entry) {
    if (typeof Auth === 'undefined' || !Auth.current()) return { ok: false, msg: 'Сначала войди в аккаунт' };
    if (Auth.current().fogbux < entry.price) return { ok: false, msg: `Не хватает FogBux! Нужно ${entry.price}` };
    Auth.spend(entry.price);
    if (entry.type === 'accessory') {
      Auth.addCustomAccessory(Object.assign({ uid: 'mkt_' + mid }, entry.data));
    } else {
      Auth.addCustomEmote(Object.assign({ id: 'mkt_' + mid }, entry.data));
    }
    /* автору начисляем награду (best effort) */
    if (entry.authorUid && typeof FirebaseServer !== 'undefined') {
      try {
        const acc = await FirebaseServer.get('/accounts/' + U.fbKey(String(entry.author).toLowerCase()));
        if (acc) await FirebaseServer.update('/accounts/' + U.fbKey(String(entry.author).toLowerCase()), { fogbux: (acc.fogbux || 0) + entry.price });
      } catch (e) { }
    }
    return { ok: true, msg: `Куплено у ${entry.author}! 🎉` };
  },

  async listMarket() {
    try {
      const data = await FirebaseServer.get('/market');
      const out = [];
      if (data) for (const mid in data) if (data[mid]) out.push(Object.assign({ id: mid }, data[mid]));
      out.sort((a, b) => (b.created || 0) - (a.created || 0));
      return out;
    } catch (e) { return []; }
  },

  async publishMarket(entry) {
    const mid = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    const a = Auth.current();
    await FirebaseServer.set('/market/' + mid, Object.assign({
      id: mid, author: a.user, authorUid: a.uid, created: Date.now()
    }, entry));
    return mid;
  }
};