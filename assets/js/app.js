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
    updateNav();
  },
  displayName() {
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

  boot() {
    this._nav();
    window.addEventListener('hashchange', () => this.route());
    FirebaseServer.onStatus(() => updateNav());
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
        <a href="#/help" data-page="help">❓ Помощь</a>
      </nav>
      <div class="nav-right">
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

    this.page = page;
    document.body.classList.toggle('no-footer', page === 'studio' || page === 'play');
    for (const a of U.$$('#nav .nav-links a')) a.classList.toggle('active', a.dataset.page === page);

    const app = U.$('#app');
    app.innerHTML = '';

    if (page === 'home') this.pageHome(app);
    else if (page === 'studio') this.pageStudio(app);
    else if (page === 'avatar') this.pageAvatar(app);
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
    <a href="#h-studio">Студия</a> ·
    <a href="#h-avatar">Аватар</a> ·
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
    <p>В разделе <a href="#/avatar">Аватар</a> настрои внешнего своего персонажа: цвет кожи, футболки, штанов, лицо и шапку. Аватар видят другие игроки на сервере и его используют все твои игры. Нажми <b>💾 Сохранить аватар</b>, чтобы он сохранился в профиль.</p>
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