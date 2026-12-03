/* ============================================================
   FOGBLOX — app.js : навигация, страницы, профиль, статус сервера.
   ============================================================ */
'use strict';

/* ---------- профиль игрока ---------- */
const Profile = {
  _p: null,
  load() {
    if (this._p) return this._p;
    const stored = U.store.get('profile', null);
    this._p = Object.assign({ uid: U.myUid(), name: null, avatar: avatarDefaults() }, stored || {});
    if (!this._p.avatar) this._p.avatar = avatarDefaults();
    return this._p;
  },
  get() { return this.load(); },
  saveAvatar(spec) {
    const p = this.load();
    p.avatar = spec;
    p.name = spec.name || p.name || ('Игрок' + p.uid.slice(-4));
    U.store.set('profile', p);
    FirebaseServer.saveProfile(p.uid, { name: p.name, avatar: p.avatar, updated: Date.now() }).catch(() => { });
    if (typeof Auth !== 'undefined' && Auth.current()) Auth.setAvatar(spec);
    updateNav();
  },
  displayName() {
    if (typeof Auth !== 'undefined' && Auth.current()) return Auth.current().user;
    const p = this.load();
    return p.name || p.avatar.name || ('Игрок' + p.uid.slice(-4));
  }
};

/* ---------- тосты ---------- */
function toast(text, ms) {
  let box = U.$('#toast-box');
  if (!box) {
    box = U.el('div', { id: 'toast-box', class: 'toast-box' });
    document.body.appendChild(box);
  }
  const t = U.el('div', { class: 'toast', text });
  box.appendChild(t);
  setTimeout(() => t.classList.add('show'), 30);
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 400); }, ms || 3500);
}

/* ---------- статус сервера в шапке ---------- */
let _statusTimer = 0;
function updateNav() {
  const dot = U.$('#nav-status-dot');
  const txt = U.$('#nav-status-text');
  const cnt = U.$('#nav-count');
  if (!dot) return;
  if (FirebaseServer.ok === true) {
    dot.className = 'status-dot ok';
    txt.textContent = 'Сервер онлайн';
  } else if (FirebaseServer.ok === false) {
    dot.className = 'status-dot err';
    txt.textContent = FirebaseServer.lastError || 'Оффлайн';
    txt.title = FirebaseServer.lastError;
  } else {
    dot.className = 'status-dot wait';
    txt.textContent = 'Подключение…';
  }
  if (cnt) cnt.textContent = '👤 ' + FirebaseServer.players().length;
  const acc = U.$('#nav-account');
  if (acc) {
    if (typeof Auth !== 'undefined' && Auth.isLoggedIn()) {
      const a = Auth.current();
      acc.innerHTML = `<span class="nav-bux" title="Твой FogBux">🪙 ${a.fogbux | 0}</span>
        <span class="nav-user" title="Аккаунт">🧑 ${U.escapeHtml(a.user)}</span>
        <button class="btn btn-small" id="nav-logout">Выйти</button>`;
      U.$('#nav-logout', acc).addEventListener('click', () => {
        Auth.logout();
        toast('Вышел из аккаунта. До встречи! 👋');
        location.hash = '#/';
      });
    } else {
      acc.innerHTML = `<a class="btn btn-small btn-primary" href="#/login">Войти / Регистрация</a>`;
    }
  }
}

/* глобальный presence: мы всегда "на сайте" */
async function globalHeartbeat() {
  /* во время игры heartbeat пишет сам GameRuntime */
  if (App.page === 'play' && App.game && App.game.running) { updateNav(); return; }
  const p = Profile.load();
  try {
    await FirebaseServer.heartbeat(p.uid, {
      name: Profile.displayName(),
      avatar: p.avatar,
      game: null,
      status: App.page || 'home'
    });
  } catch (e) { }
  try { await FirebaseServer.pollPlayers(); } catch (e) { }
  updateNav();
}

/* ---------- приложение ---------- */
const App = {
  page: 'home',
  studio: null,
  game: null,

  async boot() {
    this._nav();
    window.addEventListener('hashchange', () => this.route());
    FirebaseServer.onStatus(() => updateNav());
    if (typeof Auth !== 'undefined') Auth.onChange(() => updateNav());
    if (typeof Auth !== 'undefined') await Auth.init();
    this.route();
    globalHeartbeat();
    _statusTimer = setInterval(globalHeartbeat, 2500);
    /* при закрытии вкладки убираем себя из списка игроков сервера */
    window.addEventListener('beforeunload', () => {
      try {
        fetch(FirebaseServer.base + '/presence/' + U.fbKey(U.myUid()) + '.json', {
          method: 'PUT', body: 'null',
          headers: { 'Content-Type': 'application/json' },
          keepalive: true
        });
      } catch (e) { }
    });
    /* профиль по умолчанию */
    const p = Profile.load();
    if (!U.store.get('profile', null)) {
      U.store.set('profile', { uid: p.uid, name: p.avatar.name, avatar: p.avatar });
    }
    updateNav();
  },

  _nav() {
    const nav = U.$('#nav');
    nav.innerHTML = `
      <a class="nav-logo" href="#/">
        <span class="logo-cube"><span class="logo-face f1">F</span></span>
        <span class="logo-text">FOG<span>BLOX</span></span>
      </a>
      <nav class="nav-links">
        <a href="#/" data-page="home">🏠 Главная</a>
        <a href="#/studio" data-page="studio">🛠 Студия</a>
        <a href="#/avatar" data-page="avatar">🧍 Аватар</a>
        <a href="#/shop" data-page="shop">🛒 Магазин</a>
        <a href="#/help" data-page="help">❓ Помощь</a>
      </nav>
      <div class="nav-right">
        <span id="nav-account" class="nav-account"></span>
        <span id="nav-count" class="nav-count" title="Игроков онлайн">👤 0</span>
        <span class="nav-status" title="Статус сервера Fogblox">
          <span id="nav-status-dot" class="status-dot wait"></span>
          <span id="nav-status-text">Подключение…</span>
        </span>
      </div>`;
    nav.addEventListener('click', (e) => {
      const a = e.target.closest('a[data-page]');
      if (a) { /* переход по hash */ }
    });
  },

  route() {
    const hash = location.hash || '#/';
    const [path, qs] = hash.replace('#', '').split('?');
    const parts = path.split('/').filter(Boolean);
    const page = parts[0] || 'home';
    const query = {};
    if (qs) for (const kv of qs.split('&')) { const [k, v] = kv.split('='); query[k] = decodeURIComponent(v || ''); }

    /* остановим предыдущую страницу */
    if (this.studio && page !== 'studio') { this.studio.destroy(); this.studio = null; }
    if (this.game && page !== 'play') { try { this.game.dispose(); } catch (e) { } this.game = null; }
    if (page === 'play' && this.game) return; /* не пересоздаём */

    /* страницы, требующие аккаунта (как в Roblox) */
    if (['studio', 'play', 'avatar', 'shop'].includes(page) && !(typeof Auth !== 'undefined' && Auth.isLoggedIn())) {
      location.hash = '#/login?next=' + encodeURIComponent(location.hash);
      return;
    }

    this.page = page;
    document.body.classList.toggle('no-footer', page === 'studio' || page === 'play');
    for (const a of U.$$('#nav .nav-links a')) a.classList.toggle('active', a.dataset.page === page);

    const app = U.$('#app');
    app.innerHTML = '';

    if (page === 'home') this.pageHome(app);
    else if (page === 'studio') this.pageStudio(app);
    else if (page === 'avatar') this.pageAvatar(app);
    else if (page === 'shop') this.pageShop(app);
    else if (page === 'login') this.pageLogin(app, query);
    else if (page === 'help') this.pageHelp(app);
    else if (page === 'play') this.pagePlay(app, query);
    else this.pageHome(app);

    window.scrollTo(0, 0);
  },

  /* ---------------- Главная ---------------- */
  async pageHome(app) {
    app.innerHTML = `
      <section class="hero">
        <div class="hero-inner">
          <div class="hero-cube-wrap"><div class="big-cube"><span>F</span></div></div>
          <h1>FOGBLOX</h1>
          <p class="tagline">Создавай свои игры с физикой и языком <b>Luau</b>. Строй миры, программируй, играй с друзьями на сервере Fogblox!</p>
          <div class="hero-btns">
            <a class="btn btn-primary btn-big" href="#/studio">🛠 Открыть студию</a>
            <a class="btn btn-big" href="#/avatar">🧍 Настроить аватар</a>
            <a class="btn btn-big" href="#/help">❓ Как играть</a>
          </div>
        </div>
      </section>
      <section class="home-cols">
        <div class="panel server-panel">
          <div class="panel-title">🌍 Сервер Fogblox</div>
          <div id="server-status" class="muted">Подключение к серверу…</div>
          <button class="btn" id="home-gift" style="width:100%;margin-top:8px">🎁 Ежедневный подарок (+100 🪙)</button>
          <div class="panel-title" style="margin-top:10px">Игроки онлайн</div>
          <div id="server-players" class="muted small">…</div>
        </div>
        <div class="panel games-panel">
          <div class="panel-title">🎮 Игры</div>
          <div id="games-grid" class="games-grid"><div class="muted">Загрузка игр…</div></div>
        </div>
      </section>`;

    this._renderServerCard();
    this._serverTimer = setInterval(() => this._renderServerCard(), 3000);
    this._renderGames(app);
    U.$('#home-gift', app).addEventListener('click', () => {
      const r = Auth.dailyGift();
      toast(r.msg);
      updateNav();
    });
  },

  _renderServerCard() {
    const st = U.$('#server-status');
    const pl = U.$('#server-players');
    if (!st) { clearInterval(this._serverTimer); return; }
    const players = FirebaseServer.players();
    if (FirebaseServer.ok === true) {
      st.innerHTML = `<span class="status-dot ok"></span> Сервер подключён. Игроков онлайн: <b>${players.length}</b>`;
    } else if (FirebaseServer.ok === false) {
      st.innerHTML = `<span class="status-dot err"></span> ${U.escapeHtml(FirebaseServer.lastError || 'Сервер недоступен')}<br><span class="small">Игры и аватар сохраняются локально в браузере.</span>`;
    } else {
      st.innerHTML = `<span class="status-dot wait"></span> Подключение к ${FirebaseServer.base}…`;
    }
    pl.innerHTML = players.length
      ? players.map(p => `<div class="mini-pl"><span class="status-dot ok"></span> ${U.escapeHtml(p.name || 'Игрок')} ${p.status === 'playing' ? '— <em>играет</em>' : ''}</div>`).join('')
      : '<div class="small">Пока никого… Позови друзей!</div>';
  },

  async _renderGames(app) {
    const grid = U.$('#games-grid', app);
    if (!grid) return;
    const [remote, localMap] = await Promise.all([
      FirebaseServer.listGames(),
      Promise.resolve(StudioState.loadLocalGames())
    ]);
    const cards = [];
    /* локальные */
    for (const gid in localMap) {
      const g = localMap[gid];
      cards.push(this._gameCard(g, gid, 'Моя (локально)', false));
    }
    /* опубликованные (пропускаем дубли по gid) */
    const localIds = new Set(Object.keys(localMap));
    for (const g of remote) {
      if (localIds.has(g.id) && g.id !== 'draft') continue;
      cards.push(this._gameCard(g, g.id, g.author || 'Игрок', true));
    }
    grid.innerHTML = '';
    if (!cards.length) {
      grid.innerHTML = '<div class="muted">Игр пока нет. Создай первую в <a href="#/studio">студии</a>!</div>';
      return;
    }
    for (const c of cards) grid.appendChild(c);
  },

  _gameCard(g, gid, authorLabel, published) {
    const card = U.el('div', { class: 'game-card' });
    const thumbColors = ['#4f7cff', '#ff7a4f', '#37c96b', '#c94fb8', '#e8b53b'];
    const col = thumbColors[(gid.charCodeAt(gid.length - 1) || 3) % thumbColors.length];
    card.innerHTML = `
      <div class="game-thumb" style="background:linear-gradient(135deg, ${col}, #1b2a4a)">
        <span>🎮</span>
      </div>
      <div class="game-info">
        <div class="game-name">${U.escapeHtml(g.name || 'Без названия')}</div>
        <div class="game-meta muted small">${U.escapeHtml(authorLabel)} • ${published ? '🌍 опубликована' : '💾 локально'} • plays: ${g.plays || 0}</div>
      </div>
      <div class="game-actions">
        <button class="btn btn-small btn-play" data-act="play">▶ Играть</button>
        <button class="btn btn-small" data-act="edit">🛠 В студию</button>
      </div>`;
    card.querySelector('[data-act=play]').addEventListener('click', () => {
      if (!published) StudioState.set(gid, GameData.deserialize(localMapGet(gid) || g));
      if (published) FirebaseServer.incPlays(gid);
      location.hash = '#/play?gid=' + encodeURIComponent(gid);
    });
    card.querySelector('[data-act=edit]').addEventListener('click', () => {
      StudioState.set(gid, GameData.deserialize(g));
      location.hash = '#/studio';
    });
    return card;
  },

  /* ---------------- Студия ---------------- */
  pageStudio(app) {
    const holder = U.el('div', { class: 'studio-holder' });
    app.appendChild(holder);
    this.studio = new Studio(holder, {
      onPlay: () => { location.hash = '#/play?local=1'; },
      onStatus: (msg) => toast(msg, 4200)
    });
  },

  /* ---------------- Аватар ---------------- */
  pageAvatar(app) {
    const holder = U.el('div', { class: 'page' });
    app.appendChild(holder);
    AvatarStudio.mount(holder);
  },

  /* ---------------- Игра ---------------- */
  pagePlay(app, query) {
    const holder = U.el('div', { id: 'play-holder' });
    app.appendChild(holder);
    let data;
    let gid = query.gid || 'draft';
    if (query.local === '1') {
      data = StudioState.get().data;
      gid = 'local';
    } else {
      const localMap = StudioState.loadLocalGames();
      if (localMap[gid]) data = GameData.deserialize(localMap[gid]);
    }
    const finish = () => {
      if (!location.hash.startsWith('#/play')) return; /* пользователь уже ушёл с другой страницы */
      location.hash = query.local === '1' ? '#/studio' : '#/';
    };
    const start = async () => {
      if (!data) {
        const g = await FirebaseServer.getGame(gid);
        if (!g) { toast('Игра не найдена 😢'); finish(); return; }
        data = GameData.deserialize(g);
      }
      const p = Profile.load();
      this.game = new GameRuntime(data, {
        container: holder,
        playerName: Profile.displayName(),
        uid: p.uid,
        avatar: p.avatar,
        local: query.local === '1',
        gid: query.local === '1' ? 'local' : gid,
        onExit: finish
      });
      this.game.start();
      if (query.local !== '1') FirebaseServer.incPlays(gid);
    };
    start();
  },

  /* ---------------- Вход / Регистрация ---------------- */
  pageLogin(app, query) {
    const holder = U.el('div', { class: 'page' });
    app.appendChild(holder);
    holder.innerHTML = `
      <div class="login-wrap">
        <div class="login-hero">
          <div class="big-cube small-cube"><span>F</span></div>
          <h1>FOGBLOX</h1>
          <p class="muted">Аккаунт игрока — как в Roblox: строй, играй, покупай!</p>
        </div>
        <div class="panel login-card">
          <div class="login-tabs">
            <button class="tab active" data-t="login">Вход</button>
            <button class="tab" data-t="reg">Регистрация</button>
          </div>
          <label class="field"><span>Имя игрока</span><input id="lg-user" type="text" maxlength="20" placeholder="например: fog_builder" autocomplete="username"></label>
          <label class="field"><span>Пароль</span><input id="lg-pass" type="password" maxlength="60" autocomplete="current-password"></label>
          <div id="lg-err" class="login-err"></div>
          <button class="btn btn-primary btn-big" id="lg-go" style="width:100%">Войти</button>
          <div class="muted small" style="margin-top:10px">🎁 При регистрации дают <b>400 FogBux</b> на первые покупки в магазине!</div>
        </div>
      </div>`;
    let mode = 'login';
    const err = U.$('#lg-err', holder);
    const go = U.$('#lg-go', holder);
    const setMode = (m) => {
      mode = m;
      for (const t of U.$$('.tab', holder)) t.classList.toggle('active', t.dataset.t === m);
      go.textContent = m === 'login' ? 'Войти' : 'Зарегистрироваться 🎉';
      err.textContent = '';
    };
    for (const t of U.$$('.tab', holder)) t.addEventListener('click', () => setMode(t.dataset.t));
    const submit = async () => {
      err.textContent = '';
      go.disabled = true;
      try {
        const u = U.$('#lg-user', holder).value;
        const p = U.$('#lg-pass', holder).value;
        if (mode === 'login') await Auth.login(u, p);
        else await Auth.register(u, p);
        toast(mode === 'login'
          ? 'С возвращением, ' + Auth.current().user + '! 👋'
          : '🎉 Аккаунт создан! Тебе начислено 400 FogBux!');
        updateNav();
        const next = query.next ? decodeURIComponent(query.next) : '#/';
        location.hash = next.startsWith('#') ? next : '#/' + next;
      } catch (e) {
        err.textContent = e.message || String(e);
      } finally {
        go.disabled = false;
      }
    };
    go.addEventListener('click', submit);
    for (const inp of U.$$('#lg-user,#lg-pass', holder)) {
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    }
    U.$('#lg-user', holder).focus();
  },

  /* ---------------- Магазин ---------------- */
  pageShop(app) {
    const holder = U.el('div', { class: 'page shop-page' });
    app.appendChild(holder);
    let tab = 'catalog', cat = 'all';
    const render = () => {
      holder.innerHTML = `
        <div class="shop-head">
          <h1>🛒 Магазин Fogblox</h1>
          <div class="shop-bux">🪙 <b>${Auth.current().fogbux | 0}</b> FogBux</div>
        </div>
        <div class="shop-tabs">
          <button class="tab ${tab === 'catalog' ? 'active' : ''}" data-t="catalog">Каталог</button>
          <button class="tab ${tab === 'inv' ? 'active' : ''}" data-t="inv">Мои вещи</button>
          <button class="tab ${tab === 'market' ? 'active' : ''}" data-t="market">Рынок игроков</button>
          <button class="tab ${tab === 'creator' ? 'active' : ''}" data-t="creator">🎨 Творец</button>
        </div>
        <div id="shop-body"></div>`;
      for (const t of U.$$('.tab', holder)) t.addEventListener('click', () => { tab = t.dataset.t; render(); });
      const body = U.$('#shop-body', holder);
      if (tab === 'catalog') this._shopCatalog(body, cat, (c) => { cat = c; render(); });
      else if (tab === 'inv') this._shopInv(body, render);
      else if (tab === 'market') this._shopMarket(body, render);
      else this._shopCreator(body, render);
    };
    render();
  },

  _shopCatalog(body, cat, setCat) {
    const cats = [['all', 'Всё'], ['face', 'Лица'], ['accessory', 'Аксессуары'], ['emote', 'Эмоции']];
    body.innerHTML = `
      <div class="shop-cats">${cats.map(([id, nm]) =>
        `<button class="chip ${cat === id ? 'active' : ''}" data-c="${id}">${nm}</button>`).join('')}</div>
      <div class="shop-grid"></div>`;
    for (const c of U.$$('.chip', body)) c.addEventListener('click', () => setCat(c.dataset.c));
    const grid = U.$('.shop-grid', body);
    const items = CATALOG.filter(i => cat === 'all' || i.type === cat);
    for (const it of items) {
      const owned = Shop.owns(it.id);
      const card = U.el('div', { class: 'shop-card' + (owned ? ' owned' : '') });
      card.innerHTML = `
        <div class="shop-icon">${it.emoji}</div>
        <div class="shop-name">${U.escapeHtml(it.name)}</div>
        <div class="muted small">${U.escapeHtml(it.desc || '')}</div>
        <div class="shop-price">🪙 ${it.price}</div>
        <button class="btn btn-small ${owned ? '' : 'btn-play'}" ${owned ? 'disabled' : ''}>${owned ? '✅ Куплено' : 'Купить'}</button>`;
      const btn = card.querySelector('button');
      btn.addEventListener('click', async () => {
        const r = await Shop.buy(it.id);
        toast(r.msg);
        if (r.ok) {
          btn.disabled = true;
          btn.textContent = '✅ Куплено';
          card.classList.add('owned');
          const bux = U.$('.shop-bux b');
          if (bux) bux.textContent = Auth.current().fogbux | 0;
          updateNav();
        }
      });
      grid.appendChild(card);
    }
  },

  _shopInv(body, render) {
    const spec = avatarMigrate(Profile.load().avatar);
    const faces = Shop.ownedFaces();
    const accs = Shop.ownedAccessories();
    const emos = Shop.ownedEmotes();
    body.innerHTML = `
      <div class="inv-cols">
        <div class="panel">
          <div class="panel-title">😎 Лица (${faces.length})</div>
          ${faces.map(f => `<label class="field row"><input type="radio" name="inv-face" value="${f}" ${spec.face === f ? 'checked' : ''}><span>${f}</span></label>`).join('') || '<div class="muted small">Купи лица в каталоге</div>'}
        </div>
        <div class="panel">
          <div class="panel-title">🎩 Аксессуары — надеть/снять</div>
          ${accs.map(it => {
            const on = (spec.accessories || []).some(a => a.uid === it.uid);
            return `<label class="field row"><input type="checkbox" data-uid="${it.uid}" ${on ? 'checked' : ''}><span>${it.emoji || '🎩'} ${U.escapeHtml(it.name)}</span></label>`;
          }).join('') || '<div class="muted small">Нет аксессуаров — загляни в каталог или в Творец!</div>'}
        </div>
        <div class="panel">
          <div class="panel-title">🕺 Эмоции (${emos.length})</div>
          <div class="muted small">В игре нажми «🕺 Эмоции» или напиши в чат <code>/e имя</code>:</div>
          <div class="emote-chips">${emos.map(e => `<span class="emote-chip">${e.emoji} ${U.escapeHtml(e.name)}</span>`).join(' ')}</div>
        </div>
      </div>`;
    for (const r of U.$$('input[name=inv-face]', body)) {
      r.addEventListener('change', () => {
        const sp = avatarMigrate(Profile.load().avatar);
        sp.face = r.value;
        U.store.set('avatar', sp);
        Profile.saveAvatar(sp);
        toast('Лицо изменено!');
      });
    }
    for (const cb of U.$$('input[type=checkbox][data-uid]', body)) {
      cb.addEventListener('change', () => {
        const sp = avatarMigrate(Profile.load().avatar);
        sp.accessories = sp.accessories || [];
        const uid = cb.dataset.uid;
        if (cb.checked) {
          if (sp.accessories.length >= 4) { cb.checked = false; toast('Максимум 4 аксессуара!'); return; }
          const it = accs.find(a => a.uid === uid);
          sp.accessories.push({ uid, shape: it.shape, color: it.color, scale: it.scale || 1 });
        } else {
          sp.accessories = sp.accessories.filter(a => a.uid !== uid);
        }
        U.store.set('avatar', sp);
        Profile.saveAvatar(sp);
        toast('Аватар обновлён!');
      });
    }
  },

  async _shopMarket(body, render) {
    body.innerHTML = '<div class="muted">Загрузка рынка…</div>';
    const list = await Shop.listMarket();
    body.innerHTML = '';
    if (!list.length) {
      body.innerHTML = '<div class="panel muted">На рынке пока пусто. Создай аксессуар или эмоцию в разделе <b>🎨 Творец</b> и выложи на продажу!</div>';
      return;
    }
    const grid = U.el('div', { class: 'shop-grid' });
    for (const it of list) {
      const card = U.el('div', { class: 'shop-card' });
      const emoji = it.type === 'accessory' ? ((AVATAR_SHAPES[it.data && it.data.shape] || {}).emoji || '🎩') : '🕺';
      card.innerHTML = `
        <div class="shop-icon">${emoji}</div>
        <div class="shop-name">${U.escapeHtml(it.name)}</div>
        <div class="muted small">от ${U.escapeHtml(it.author)}</div>
        <div class="shop-price">🪙 ${it.price}</div>
        <button class="btn btn-small btn-play">Купить</button>`;
      card.querySelector('button').addEventListener('click', async () => {
        const r = await Shop.buyMarket(it.id, it);
        toast(r.msg);
        render();
      });
      grid.appendChild(card);
    }
    body.appendChild(grid);
  },

  _shopCreator(body, render) {
    body.innerHTML = `
      <div class="creator-cols">
        <div class="panel">
          <div class="panel-title">🎩 Мастер аксессуаров</div>
          <canvas id="cr-acc-canvas" class="creator-canvas"></canvas>
          <label class="field"><span>Форма</span><select id="cr-shape">${Object.keys(AVATAR_SHAPES).map(k => `<option value="${k}">${AVATAR_SHAPES[k].emoji} ${AVATAR_SHAPES[k].name}</option>`).join('')}</select></label>
          <div class="color-row"><span>Цвет</span><input type="color" id="cr-color" value="#4f7cff"></div>
          <label class="field"><span>Размер: <b id="cr-scale-v">1</b></span><input type="range" id="cr-scale" min="0.6" max="1.8" step="0.1" value="1"></label>
          <label class="field"><span>Название</span><input type="text" id="cr-name" maxlength="24" placeholder="Мой шлем"></label>
          <label class="field"><span>Цена на рынке 🪙</span><input type="number" id="cr-price" min="0" max="1000" value="50"></label>
          <div class="btn-row">
            <button class="btn" id="cr-save">💾 В мои вещи</button>
            <button class="btn btn-primary" id="cr-sell">🌍 Выложить на рынок</button>
          </div>
          <div id="cr-msg" class="muted small"></div>
        </div>
        <div class="panel">
          <div class="panel-title">🕺 Мастер эмоций</div>
          <canvas id="cr-em-canvas" class="creator-canvas"></canvas>
          <div class="muted small">Кликай движения — собери свою эмоцию из шагов:</div>
          <div class="emote-chips" id="cr-palette"></div>
          <div class="muted small" style="margin-top:8px">Твоя последовательность:</div>
          <div class="emote-chips" id="cr-seq"></div>
          <div class="btn-row">
            <button class="btn" id="cr-preview">▶ Показать</button>
            <button class="btn" id="cr-clear">✖ Очистить</button>
          </div>
          <label class="field"><span>Название</span><input type="text" id="cr-em-name" maxlength="24" placeholder="Моя танцевальная фишка"></label>
          <label class="field"><span>Цена на рынке 🪙</span><input type="number" id="cr-em-price" min="0" max="1000" value="80"></label>
          <div class="btn-row">
            <button class="btn" id="cr-em-save">💾 В мои вещи</button>
            <button class="btn btn-primary" id="cr-em-sell">🌍 Выложить на рынок</button>
          </div>
          <div id="cr-em-msg" class="muted small"></div>
        </div>
      </div>`;

    /* --- аксессуар: превью --- */
    const accCanvas = U.$('#cr-acc-canvas', body);
    const actx = accCanvas.getContext('2d');
    const acam = new Camera3D({ yaw: 0.5, pitch: 0.2, dist: 13, target: { x: 0, y: 3, z: 0 } });
    const accState = { shape: 'cap', color: '#4f7cff', scale: 1 };
    U.$('#cr-shape', body).addEventListener('change', e => { accState.shape = e.target.value; });
    U.$('#cr-color', body).addEventListener('input', e => { accState.color = e.target.value; });
    U.$('#cr-scale', body).addEventListener('input', e => {
      accState.scale = parseFloat(e.target.value);
      U.$('#cr-scale-v', body).textContent = accState.scale;
    });

    /* --- эмоция: палитра и последовательность --- */
    const seq = [];
    const pal = U.$('#cr-palette', body);
    for (const m in EMOTE_MOVES) {
      const b = U.el('button', { class: 'emote-chip', text: EMOTE_MOVES[m].emoji + ' ' + EMOTE_MOVES[m].name });
      b.addEventListener('click', () => { seq.push(m); renderSeq(); });
      pal.appendChild(b);
    }
    function renderSeq() {
      const el = U.$('#cr-seq', body);
      el.innerHTML = seq.length ? '' : '<span class="muted small">пусто…</span>';
      seq.forEach((m, i) => {
        const c = U.el('span', { class: 'emote-chip seq', text: EMOTE_MOVES[m].emoji + ' ✕' });
        c.title = 'убрать';
        c.addEventListener('click', () => { seq.splice(i, 1); renderSeq(); });
        el.appendChild(c);
      });
    }
    renderSeq();

    const emCanvas = U.$('#cr-em-canvas', body);
    const emctx = emCanvas.getContext('2d');
    const emcam = new Camera3D({ yaw: 0.5, pitch: 0.2, dist: 13, target: { x: 0, y: 3, z: 0 } });
    let previewPlayer = null, previewStart = 0;
    U.$('#cr-preview', body).addEventListener('click', () => {
      if (!seq.length) { U.$('#cr-em-msg', body).textContent = 'Добавь движения!'; return; }
      previewPlayer = new EmotePlayer(seq);
      previewStart = performance.now() / 1000;
    });
    U.$('#cr-clear', body).addEventListener('click', () => { seq.length = 0; renderSeq(); });

    /* рендер превью */
    let last = performance.now();
    const frame = (now) => {
      if (!document.body.contains(accCanvas)) return;
      const dt = (now - last) / 1000; last = now;
      for (const [cv, cx, cm, pose] of [
        [accCanvas, actx, acam, null],
        [emCanvas, emctx, emcam, previewPlayer ? previewPlayer.poseAt(now / 1000 - previewStart) : null]
      ]) {
        const rect = cv.parentElement.getBoundingClientRect();
        const W = Math.max(180, rect.width - 32), H = 220;
        if (cv.width !== Math.round(W * devicePixelRatio)) {
          cv.width = Math.round(W * devicePixelRatio); cv.height = Math.round(H * devicePixelRatio);
          cv.style.width = W + 'px'; cv.style.height = H + 'px';
        }
        cx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
        cm.yaw += dt * 0.4;
        const av = avatarMigrate(Profile.load().avatar);
        const boxes = buildAvatarBoxes(av, {
          pos: { x: 0, y: 0, z: 0 }, yaw: cm.yaw + Math.PI, walk: 0.3, phase: now / 220, pose,
          extraAcc: cv === accCanvas ? { shape: accState.shape, color: accState.color, scale: accState.scale } : null
        });
        Engine3D.render(cx, W, H, cm, boxes, {});
        const head = boxes.find(b => b.tag === 'head');
        if (head) drawAvatarFace(cx, W, H, cm, head.box, cm.yaw + Math.PI, av.face || 'smile', 1);
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);

    /* сохранение / продажа */
    U.$('#cr-save', body).addEventListener('click', () => {
      const name = U.$('#cr-name', body).value.trim() || 'Мой аксессуар';
      Auth.addCustomAccessory({ uid: 'my_' + Date.now().toString(36), name, shape: accState.shape, color: accState.color, scale: accState.scale });
      U.$('#cr-msg', body).textContent = '✅ Аксессуар сохранён — надень его в «Мои вещи» или в разделе Аватар!';
      toast('Аксессуар добавлен в твои вещи!');
    });
    U.$('#cr-sell', body).addEventListener('click', async () => {
      const name = U.$('#cr-name', body).value.trim();
      if (!name) { U.$('#cr-msg', body).textContent = 'Дай аксессуару название!'; return; }
      const price = U.clamp(parseInt(U.$('#cr-price', body).value) || 0, 0, 1000);
      try {
        U.$('#cr-msg', body).textContent = 'Публикую…';
        await Shop.publishMarket({ type: 'accessory', name, price, data: { shape: accState.shape, color: accState.color, scale: accState.scale } });
        U.$('#cr-msg', body).textContent = '🌍 Аксессуар на рынке! Игроки могут купить его за ' + price + ' 🪙';
        toast('Создание выложено на рынок!');
      } catch (e) {
        U.$('#cr-msg', body).textContent = '⚠️ Не выложилось: ' + (FirebaseServer.lastError || e.message);
      }
    });
    U.$('#cr-em-save', body).addEventListener('click', () => {
      if (!seq.length) { U.$('#cr-em-msg', body).textContent = 'Сначала собери последовательность!'; return; }
      const name = U.$('#cr-em-name', body).value.trim() || 'Моя эмоция';
      Auth.addCustomEmote({ id: 'my_' + Date.now().toString(36), name, emoji: EMOTE_MOVES[seq[0]].emoji, moves: seq.slice() });
      U.$('#cr-em-msg', body).textContent = '✅ Эмоция сохранена — покажи её в игре кнопкой «🕺 Эмоции»!';
      toast('Эмоция добавлена в твои вещи!');
    });
    U.$('#cr-em-sell', body).addEventListener('click', async () => {
      if (!seq.length) { U.$('#cr-em-msg', body).textContent = 'Сначала собери последовательность!'; return; }
      const name = U.$('#cr-em-name', body).value.trim();
      if (!name) { U.$('#cr-em-msg', body).textContent = 'Дай эмоции название!'; return; }
      const price = U.clamp(parseInt(U.$('#cr-em-price', body).value) || 0, 0, 1000);
      try {
        U.$('#cr-em-msg', body).textContent = 'Публикую…';
        await Shop.publishMarket({ type: 'emote', name, price, data: { name, emoji: EMOTE_MOVES[seq[0]].emoji, moves: seq.slice() } });
        U.$('#cr-em-msg', body).textContent = '🌍 Эмоция на рынке!';
        toast('Эмоция выложена на рынок!');
      } catch (e) {
        U.$('#cr-em-msg', body).textContent = '⚠️ Не выложилось: ' + (FirebaseServer.lastError || e.message);
      }
    });
  },

  /* ---------------- Помощь ---------------- */
  pageHelp(app) {
    app.appendChild(U.el('div', { class: 'page help-page', html: HELP_HTML }));
  }
};

function localMapGet(gid) { return StudioState.loadLocalGames()[gid]; }

/* ============================================================
   ТЕКСТ ПОМОЩИ
   ============================================================ */
const HELP_HTML = `
<div class="help-wrap">
  <h1>❓ Помощь Fogblox</h1>

  <div class="help-toc panel">
    <b>Содержание:</b>
    <a href="#h-start">Быстрый старт</a> ·
    <a href="#h-account">Аккаунт и FogBux</a> ·
    <a href="#h-studio">Студия</a> ·
    <a href="#h-avatar">Аватар</a> ·
    <a href="#h-shop">Магазин и рынок</a> ·
    <a href="#h-emotes">Эмоции и творец</a> ·
    <a href="#h-luau">Язык Luau</a> ·
    <a href="#h-api">API игры</a> ·
    <a href="#h-server">Сервер</a> ·
    <a href="#h-faq">Решение проблем</a>
  </div>

  <div class="panel help-sec" id="h-start">
    <h2>🚀 Быстрый старт — игра за 5 минут</h2>
    <ol>
      <li>Открой <a href="#/studio">Студию</a>. Ты увидишь стартовый мир: зелёная площадка <b>SpawnLocation</b>, платформа и стена.</li>
      <li>Поставь инструмент <b>➕ Добавить</b> и кликай по земле — появляются детали. Выбери деталь (<b>🖱 Выбор</b>) и двигай её мышью.</li>
      <li>Внизу справа — <b>Скрипты</b>. Напиши на языке <b>Luau</b>, например: <code>print("Привет!")</code>.</li>
      <li>Нажми <b>▶ Играть</b> — ходи на <b>WASD</b>, прыгай на <b>Пробел</b>.</li>
      <li>Понравилось? <b>💾 Сохранить</b> — игра останется в браузере, <b>🌍 Опубликовать</b> — игра появится у всех на сервере Fogblox.</li>
    </ol>
  </div>

  <div class="panel help-sec" id="h-account">
    <h2>👤 Аккаунт и FogBux</h2>
    <p>Как в Roblox, в Fogblox есть аккаунты: нажми <b>«Войти / Регистрация»</b> в шапке сайта.</p>
    <ul>
      <li><b>Регистрация</b>: имя (3–20 символов) и пароль. При регистрации сразу дают <b>400 FogBux</b> 🪙 — внутришняя валюта Fogblox.</li>
      <li><b>FogBux</b> тратятся в магазине на лица, аксессуары и эмоции. Ещё FogBux дают <b>ежедневные подарки</b> (+100 раз в сутки, кнопка на главной) и продажа своих созданий на рынке.</li>
      <li>Студия, игра, аватар и магазин доступны только залогиненным игрокам.</li>
      <li class="muted small">Пароли хэшируются в браузере (SHA-256) и хранятся в базе как в демо-платформе. Не используй пароли от важных сервисов!</li>
    </ul>
  </div>

  <div class="panel help-sec" id="h-studio">
    <h2>🛠 Студия: инструменты и горячие клавиши</h2>
    <table class="help-table">
      <tr><th>Действие</th><th>Как сделать</th></tr>
      <tr><td>Поставить деталь</td><td>Инструмент «➕ Добавить» → клик по земле</td></tr>
      <tr><td>Выбрать деталь</td><td>Инструмент «🖱 Выбор» → клик по детали</td></tr>
      <tr><td>Двигать деталь</td><td>Тащи выбранную деталь мышью (вверх — по земле, с <b>Shift</b> — по высоте)</td></tr>
      <tr><td>Вращать камеру</td><td>Тащи мышью по пустому месту</td></tr>
      <tr><td>Приблизить/отдалить</td><td>Колесо мыши</td></tr>
      <tr><td>Точный сдвиг</td><td>Стрелки ← ↑ → ↓ (шаг 1), с <b>Shift</b> — шаг 0.25</td></tr>
      <tr><td>Вверх / вниз</td><td>Клавиши <b>R</b> / <b>F</b></td></tr>
      <tr><td>Удалить</td><td><b>Delete</b> или инструмент «🗑 Удалить»</td></tr>
      <tr><td>Копия детали</td><td><b>Ctrl+D</b> или кнопка «Копия»</td></tr>
      <tr><td>Свойства детали</td><td>Левая панель: имя, цвет, размер, материал, Закрепить, Прозрачность, Точка возрождения</td></tr>
    </table>
    <p><b>Материалы</b> влияют на физику: <b>Bouncy</b> — отскок, <b>Ice</b> — скользко, <b>Sand</b> — медленно ходить, <b>Neon</b> — светится.</p>
  </div>

  <div class="panel help-sec" id="h-avatar">
    <h2>🧍 Аватар</h2>
    <p>В разделе <a href="#/avatar">Аватар</a> настрои внешнего своего персонажа: цвет кожи, футболки, штанов, лицо и аксессуары (до 4 штук). Аватар видят другие игроки на сервере, и его используют все твои игры. Купленные в магазине предметы появляются здесь. Нажми <b>💾 Сохранить аватар</b>, чтобы он сохранился в профиль и аккаунт.</p>
  </div>

  <div class="panel help-sec" id="h-shop">
    <h2>🛒 Магазин и рынок</h2>
    <p>В разделе <b>«🛒 Магазин»</b> четыре вкладки:</p>
    <ul>
      <li><b>Каталог</b> — лица, аксессуары и эмоции за FogBux. Купил — предмет появился в «Мои вещи».</li>
      <li><b>Мои вещи</b> — всё купленное и созданное: лица выбираются одним кликом, аксессуары надеваются/снимаются (до 4 одновременно).</li>
      <li><b>Рынок игроков</b> — создания других игроков (аксессуары и эмоции), которые они выложили за FogBux. Покупка сразу попадает в твои вещи, автору начисляется цена.</li>
      <li><b>🎨 Творец</b> — мастерская своих созданий (см. ниже).</li>
    </ul>
  </div>

  <div class="panel help-sec" id="h-emotes">
    <h2>🕺 Эмоции и Творец</h2>
    <p><b>Эмоции в игре:</b> нажми кнопку <b>«🕺 Эмоции»</b> возле чата или напиши в чат <code>/e танец</code>. Эмоция показывается тебе и другим игрокам на сервере.</p>
    <p><b>Мастер аксессуаров</b> (вкладка «Творец»): выбери форму (кепка, корона, нимб, шлем викинга…), цвет и размер — и сохрани аксессуар себе или <b>выложи на рынок</b> за свою цену в FogBux.</p>
    <p><b>Мастер эмоций:</b> кликай движения из палитры (помах, танец, вертушка…), собери последовательность, назови её — и покажи в превью. Готовую эмоцию можно оставить себе или продать на рынке.</p>
    <p><b>Выкладывать игры:</b> в студии кнопка <b>«🌍 Опубликовать»</b> отправляет игру на сервер Fogblox — её увидят все игроки и смогут играть.</p>
  </div>

  <div class="panel help-sec" id="h-luau">
    <h2>📜 Язык Luau</h2>
    <p>Fogblox использует <b>Luau</b> — язык программирования из Roblox. Вот основы:</p>
<pre class="help-code">-- Это комментарий. Двойной минус!

local имя = "Мир"          -- переменная
local число = 42
print("Привет, " .. имя)   -- склеиваем строки точками

if число > 10 then
    print("Большое число!")
elseif число > 5 then
    print("Среднее")
else
    print("Маленькое")
end

for i = 1, 5 do            -- цикл
    print("шаг " .. i)
end

local t = {10, 20, 30}     -- таблица (список)
for i, v in ipairs(t) do
    print(i, v)
end

function привет(кто)       -- функция
    return "Привет, " .. кто .. "!"
end
print(привет("Fogblox"))

wait(1)                    -- подождать 1 секунду
spawn(function()           -- запустить в фоне
    print("через мгновение")
end)</pre>
    <p class="muted small">Поддерживаются: числа, строки, таблицы, функции-замыкания, if/elseif/else, while, for, for-in (pairs/ipairs), break, pcall, error, математика (math.*), строки (string.*), таблицы-помощники (table.*).</p>
  </div>

  <div class="panel help-sec" id="h-api">
    <h2>🎮 API игры (что есть внутри скриптов)</h2>
    <table class="help-table">
      <tr><th>Что</th><th>Пример</th></tr>
      <tr><td>Все детали мира</td><td><code>workspace:GetChildren()</code>, <code>workspace:FindFirstChild("Лава")</code></td></tr>
      <tr><td>Свойства детали</td><td><code>part.Position</code>, <code>part.Size</code>, <code>part.Color</code>, <code>part.Anchored</code>, <code>part.Transparency</code>, <code>part.Material</code>, <code>part.Name</code></td></tr>
      <tr><td>Создать деталь</td><td><code>local p = Instance.new("Part")</code> … <code>p.Parent = workspace</code></td></tr>
      <tr><td>Касание</td><td><code>part.Touched:Connect(function(hit) … end)</code></td></tr>
      <tr><td>Игроки</td><td><code>game.Players.LocalPlayer</code>, <code>game.Players:GetPlayers()</code>, <code>game.Players.PlayerAdded:Connect(fn)</code></td></tr>
      <tr><td>Персонаж игрока</td><td><code>player.Character.Head.Position</code>, <code>player.Name</code>, <code>player.WalkSpeed = 32</code></td></tr>
      <tr><td>Чат</td><td><code>player.Chatted:Connect(function(text) print(text) end)</code></td></tr>
      <tr><td>Векторы и цвета</td><td><code>Vector3.new(1, 2, 3)</code>, <code>Color3.fromRGB(255, 0, 0)</code>, <code>Color3.fromHex("#ff0000")</code></td></tr>
      <tr><td>Время</td><td><code>wait(2)</code>, <code>task.wait(0.5)</code>, <code>tick()</code></td></tr>
      <tr><td>Фон</td><td><code>spawn(fn)</code>, <code>task.delay(3, fn)</code></td></tr>
      <tr><td>Возродить себя</td><td><code>respawn()</code></td></tr>
      <tr><td>Вывод</td><td><code>print("…")</code>, <code>warn("…")</code> — видно в панели «вывод»</td></tr>
    </table>

    <h3>Пример 1: вращающаяся платформа</h3>
<pre class="help-code">local платформа = workspace:FindFirstChild("Платформа")
local угол = 0
while true do
    wait(0.03)
    угол = угол + 0.03
    платформа.Position = Vector3.new(
        math.cos(угол) * 10,   -- X
        5,                     -- Y
        math.sin(угол) * 10)   -- Z
end</pre>

    <h3>Пример 2: монетки</h3>
<pre class="help-code">local монетка = Instance.new("Part")
монетка.Name = "Монетка"
монетка.Size = Vector3.new(2, 2, 0.5)
монетка.Color = Color3.fromRGB(255, 215, 0)
монетка.Material = "Neon"
монетка.Anchored = true
монетка.Position = Vector3.new(0, 3, 10)
монетка.Parent = workspace

монетка.Touched:Connect(function(hit)
    print("Ты поднял монетку!")
    монетка.Transparency = 1
    wait(5)
    монетка.Transparency = 0
end)</pre>

    <h3>Пример 3: приветствие игроков</h3>
<pre class="help-code">game.Players.PlayerAdded:Connect(function(player)
    print(player.Name .. " зашёл на сервер!")
end)

for _, player in ipairs(game.Players:GetPlayers()) do
    print("Уже здесь: " .. player.Name)
end</pre>
  </div>

  <div class="panel help-sec" id="h-server">
    <h2>🌍 Сервер Fogblox (Firebase)</h2>
    <p>Всё многопользовательское работает на <b>Firebase Realtime Database</b>: <code>${FirebaseServer.base}</code></p>
    <ul>
      <li><b>Игроки онлайн</b> —-presence-таблица: имя, аватар, где находится игрок и его позиция. Обновляется каждые 2 секунды.</li>
      <li><b>Игры</b> — опубликованные игры видят все: кнопка «🌍 Опубликовать» в студии.</li>
      <li><b>Чат</b> — сообщения в игре видят все игроки сервера.</li>
      <li><b>Профили</b> — твой аватар и имя сохраняются по твоём ID браузера.</li>
    </ul>
    <p class="muted small">Если сервер недоступен, Fogblox переходит в оффлайн-режим: игры и аватар сохраняются локально в браузере, но другие игроки их не увидят. Для публичного доступа в Firebase Console → Realtime Database → Rules нужно включить <code>"rules": { "read": true, "write": true }</code> (test mode).</p>
  </div>

  <div class="panel help-sec" id="h-faq">
    <h2>🔧 Решение проблем</h2>
    <table class="help-table">
      <tr><th>Проблема</th><th>Решение</th></tr>
      <tr><td>Красный статус «Сервер онлайн»</td><td>Проверь интернет или включи Test mode в правила Firebase (см. выше). Оффлайн-режим всё равно позволяет играть.</td></tr>
      <tr><td>Скрипт не работает</td><td>Смотри панель «вывод» под редактором: там ошибки с номером строки. Нажми «✅ Проверить код».</td></tr>
      <tr><td>Деталь падает</td><td>Поставь галочку «Закрепить» (Anchored) в свойствах детали.</td></tr>
      <tr><td>Бесконечный цикл</td><td>Fogblox остановит такой скрипт сам и напишет об этом в вывод.</td></tr>
      <tr><td>Не вижу других игроков</td><td>Они должны быть в той же игре: открой её через «▶ Играть» с главной страницы.</td></tr>
    </table>
  </div>
</div>`;