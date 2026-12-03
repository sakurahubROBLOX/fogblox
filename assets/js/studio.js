/* ============================================================
   FOGBLOX — studio.js : студия создания игр.
   Редактор мира (коробочки), свойства деталей, скрипты на Luau,
   сохранение и запуск.
   ============================================================ */
'use strict';

/* ---------- подсветка кода Luau ---------- */
function luauHighlight(code) {
  const KW = /\b(local|if|then|else|elseif|while|do|for|in|function|end|return|break|true|false|nil|and|or|not)\b/g;
  let html = U.escapeHtml(code);
  /* комментарии и строки — первыми, чтобы внутри них не красить关键字 */
  html = html.replace(/(--\[\[[\s\S]*?\]\]|--[^\n&lt;]*)/g, '<span class="tk-com">$1</span>');
  html = html.replace(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/g, '<span class="tk-str">$1</span>');
  html = html.replace(KW, '<span class="tk-kw">$1</span>');
  html = html.replace(/\b(\d+\.?\d*)\b/g, '<span class="tk-num">$1</span>');
  html = html.replace(/\b(print|wait|spawn|pairs|ipairs|pcall|tostring|tonumber|typeof|error|assert|tick|respawn|Instance|Vector3|Color3|workspace|game|math|string|table|task)\b/g, '<span class="tk-api">$1</span>');
  return html;
}

/* ---------- состояние студии (живёт между страницами) ---------- */
const StudioState = {
  current: null,   // {gid, data}
  get() {
    if (!this.current) {
      const draft = U.store.get('draft', null);
      this.current = {
        gid: 'draft',
        data: draft ? GameData.deserialize(draft) : GameData.deserialize(GameData.starter())
      };
    }
    return this.current;
  },
  set(gid, data) { this.current = { gid, data }; },
  saveDraft() {
    if (this.current) U.store.set('draft', GameData.serialize(this.current.data));
  },
  saveLocalGames() {
    const g = U.store.get('mygames', {});
    const d = GameData.serialize(StudioState.get().data);
    d.savedAt = Date.now();
    g[StudioState.get().gid] = d;
    U.store.set('mygames', g);
  },
  loadLocalGames() { return U.store.get('mygames', {}); }
};

/* ---------- студия ---------- */
class Studio {
  constructor(container, opts) {
    opts = opts || {};
    this.container = container;
    this.onPlay = opts.onPlay || (() => { });
    this.onStatus = opts.onStatus || (() => { });

    const st = StudioState.get();
    this.gid = st.gid;
    this.data = st.data;                 // живой мир
    this.tool = 'select';
    this.selected = null;                // выбранная деталь
    this.snap = true;
    this.defaultColor = '#c86428';
    this.cam = new Camera3D({ yaw: 0.8, pitch: 0.5, dist: 45, target: { x: 0, y: 2, z: 0 } });
    this.dirty = false;

    this._build();
    this._initCanvas();
    this._initKeys();
    this._selectScript(this.data.scripts[0] || null);
    this._renderLoop();
    this._syncName();
  }

  /* ---------------- UI ---------------- */
  _build() {
    const c = this.container;
    c.innerHTML = '';
    const root = U.el('div', { class: 'studio' });
    root.innerHTML = `
      <div class="studio-top">
        <span class="studio-logo">🛠 Студия</span>
        <input id="st-name" class="studio-name" type="text" maxlength="40" placeholder="Название игры">
        <label class="studio-grav" title="Гравитация (стад/с²)">🌍 <input id="st-gravity" type="number" step="10" value="-196" style="width:70px"></label>
        <span class="spacer"></span>
        <button class="btn" id="st-snap" title="Привязка к сетке">🧲 Сетка</button>
        <button class="btn btn-primary" id="st-save">💾 Сохранить</button>
        <button class="btn" id="st-publish">🌍 Опубликовать</button>
        <button class="btn btn-play" id="st-play">▶ Играть</button>
      </div>
      <div class="studio-main">
        <div class="panel studio-left">
          <div class="panel-title">Инструменты</div>
          <div class="tools">
            <button class="tool active" data-tool="select" title="Выбрать и двигать (1)">🖱 Выбор</button>
            <button class="tool" data-tool="add" title="Клик по земле — добавить деталь (2)">➕ Добавить</button>
            <button class="tool" data-tool="delete" title="Клик по детали — удалить (3)">🗑 Удалить</button>
          </div>
          <div class="panel-title">Новая деталь</div>
          <input type="color" id="st-newcolor" value="#c86428" title="Цвет новых деталей">
          <button class="btn btn-small" id="st-addspawn" style="margin-top:6px;width:100%">🚩 Добавить SpawnLocation</button>
          <div class="panel-title" style="margin-top:12px">Материалы</div>
          <div class="mat-legend muted small">
            Plastic · Bouncy (отскок) · Ice (скользко) · Grass · Stone · Wood · Neon · Glass · Sand
          </div>
          <div class="panel-title" style="margin-top:12px">Свойства</div>
          <div id="st-props" class="props-body"><div class="muted small">Кликни по детали, чтобы изменить её свойства.<br><br>ЛКМ по пустому месту — вращение камеры.<br>Колесо — зум.</div></div>
        </div>
        <div class="studio-center">
          <canvas id="st-canvas"></canvas>
          <div class="studio-hint muted small" id="st-hint">Инструмент: Выбор — ЛКМ по детали выбрать, тащить двигать (Shift — по высоте). Стрелки — сдвиг, R/F — вверх/вниз, Del — удалить, Ctrl+D — копия.</div>
        </div>
        <div class="studio-right">
          <div class="panel scripts-panel">
            <div class="scripts-head">
              <span class="panel-title" style="margin:0">📜 Скрипты (Luau)</span>
              <span class="spacer"></span>
              <button class="btn btn-small" id="st-script-add">＋</button>
              <button class="btn btn-small" id="st-script-del">－</button>
            </div>
            <div class="script-tabs" id="st-script-tabs"></div>
            <div class="script-editor" id="st-editor-wrap">
              <div class="script-gutter" id="st-gutter">1</div>
              <div class="script-code-area">
                <pre class="script-highlight" id="st-highlight"></pre>
                <textarea class="script-input" id="st-code" spellcheck="false"></textarea>
              </div>
            </div>
            <div class="script-bottom">
              <button class="btn btn-small" id="st-check">✅ Проверить код</button>
              <span class="spacer"></span>
              <span class="muted small">вывод:</span>
            </div>
            <div class="script-output" id="st-output"></div>
          </div>
        </div>
      </div>`;
    c.appendChild(root);
    this.root = root;

    /* элементы */
    this.nameI = U.$('#st-name', root);
    this.gravI = U.$('#st-gravity', root);
    this.canvas = U.$('#st-canvas', root);
    this.ctx = this.canvas.getContext('2d');
    this.propsEl = U.$('#st-props', root);
    this.tabsEl = U.$('#st-script-tabs', root);
    this.codeI = U.$('#st-code', root);
    this.hlEl = U.$('#st-highlight', root);
    this.gutterEl = U.$('#st-gutter', root);
    this.outEl = U.$('#st-output', root);
    this.hintEl = U.$('#st-hint', root);

    this.nameI.addEventListener('input', () => { this.data.name = this.nameI.value; this.dirty = true; });
    this.gravI.addEventListener('change', () => { this.data.gravity = parseFloat(this.gravI.value) || -196.2; this.dirty = true; });
    U.$('#st-newcolor', root).addEventListener('input', (e) => { this.defaultColor = e.target.value; });
    U.$('#st-snap', root).addEventListener('click', (e) => {
      this.snap = !this.snap;
      e.target.classList.toggle('off', !this.snap);
    });

    /* инструменты */
    for (const b of U.$$('.tool', root)) {
      b.addEventListener('click', () => this.setTool(b.dataset.tool));
    }
    U.$('#st-addspawn', root).addEventListener('click', () => {
      const p = this.world_makePart({
        name: 'SpawnLocation', pos: { x: 0, y: 0.5, z: 0 }, size: { x: 12, y: 1, z: 12 },
        colorHex: '#2ea44f', anchored: true, material: 'Grass', isSpawn: true
      });
      this.data.parts.push(p);
      this.selected = p;
      this.dirty = true;
      this._renderProps();
    });

    /* кнопки действий */
    U.$('#st-save', root).addEventListener('click', () => this.save(false));
    U.$('#st-publish', root).addEventListener('click', () => this.save(true));
    U.$('#st-play', root).addEventListener('click', () => this.playtest());

    /* скрипты */
    U.$('#st-script-add', root).addEventListener('click', () => {
      const s = { name: 'Скрипт ' + (this.data.scripts.length + 1), code: '-- новый скрипт\nprint("Привет, Fogblox!")\n' };
      this.data.scripts.push(s);
      this._selectScript(s);
      this._renderTabs();
      this.dirty = true;
    });
    U.$('#st-script-del', root).addEventListener('click', () => {
      const i = this.data.scripts.indexOf(this.activeScript);
      if (i < 0 || this.data.scripts.length <= 1) return;
      this.data.scripts.splice(i, 1);
      this._selectScript(this.data.scripts[Math.max(0, i - 1)]);
      this._renderTabs();
      this.dirty = true;
    });
    U.$('#st-check', root).addEventListener('click', () => this._checkCode(true));

    /* редактор кода */
    this.codeI.addEventListener('input', () => {
      if (this.activeScript) {
        this.activeScript.code = this.codeI.value;
        this.dirty = true;
      }
      this._updateHighlight();
      this._checkCode(false);
    });
    this.codeI.addEventListener('scroll', () => {
      this.hlEl.scrollTop = this.codeI.scrollTop;
      this.hlEl.scrollLeft = this.codeI.scrollLeft;
      this.gutterEl.scrollTop = this.codeI.scrollTop;
    });
    this.codeI.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        const s = this.codeI.selectionStart, t = this.codeI.value;
        this.codeI.value = t.slice(0, s) + '    ' + t.slice(this.codeI.selectionEnd);
        this.codeI.selectionStart = this.codeI.selectionEnd = s + 4;
        this.codeI.dispatchEvent(new Event('input'));
      }
    });

    this._renderTabs();
  }

  _syncName() {
    this.nameI.value = this.data.name;
    this.gravI.value = this.data.gravity;
  }

  setTool(t) {
    this.tool = t;
    for (const b of U.$$('.tool', this.root)) b.classList.toggle('active', b.dataset.tool === t);
    this.hintEl.textContent =
      t === 'select' ? 'Инструмент: Выбор — ЛКМ по детали выбрать, тащить двигать (Shift — по высоте). Стрелки — сдвиг, R/F — вверх/вниз, Del — удалить, Ctrl+D — копия.' :
      t === 'add' ? 'Инструмент: Добавить — кликни по земле, чтобы поставить деталь. Колонка цвета выше — цвет новых деталей.' :
      'Инструмент: Удалить — кликни по детали, чтобы удалить её.';
    this.canvas.style.cursor = t === 'add' ? 'copy' : t === 'delete' ? 'not-allowed' : 'default';
  }

  world_makePart(props) {
    const w = { gravity: 0 }; // просто для makePart-стиля
    const p = PhysWorld.prototype.makePart.call({ _idc: 0 }, props);
    p.color = U.hexToRgb01(p.colorHex || props.colorHex || '#a0a0a0');
    return p;
  }

  /* ---------------- канвас ---------------- */
  _initCanvas() {
    let mode = null; /* 'orbit' | 'move' | 'moveY' | null */
    let lx = 0, ly = 0, moved = 0;
    let dragPart = null;

    const pos = (e) => {
      const r = this.canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top, W: r.width, H: r.height };
    };

    this.canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      const p = pos(e);
      lx = e.clientX; ly = e.clientY; moved = 0;
      const hit = Engine3D.pick(this.ctx, p.W, p.H, this.cam, this._itemsCache || [], p.x, p.y);
      if (this.tool === 'select') {
        if (hit && hit._studioPart) {
          this.selected = hit._studioPart;
          dragPart = hit._studioPart;
          mode = 'move';
          this._renderProps();
        } else {
          mode = 'orbit';
        }
      } else if (this.tool === 'add') {
        mode = 'place';
      } else if (this.tool === 'delete') {
        if (hit && hit._studioPart) {
          const i = this.data.parts.indexOf(hit._studioPart);
          if (i >= 0) this.data.parts.splice(i, 1);
          if (this.selected === hit._studioPart) this.selected = null;
          this.dirty = true;
          this._renderProps();
        }
        mode = null;
      }
      this._mouseDown = true;
    });

    this._mm = (e) => {
      if (!this._mouseDown) return;
      const dx = e.clientX - lx, dy = e.clientY - ly;
      moved += Math.abs(dx) + Math.abs(dy);
      lx = e.clientX; ly = e.clientY;
      if (mode === 'orbit') {
        this.cam.yaw -= dx * 0.008;
        this.cam.pitch = U.clamp(this.cam.pitch + dy * 0.006, -0.1, 1.4);
      } else if (mode === 'move' && dragPart) {
        const p = pos(e);
        if (e.shiftKey) {
          dragPart.pos.y = Math.max(dragPart.size.y / 2, dragPart.pos.y - dy * 0.05 * (this.cam.dist / 30));
        } else {
          const g = Engine3D.groundPick(this.cam, p.W, p.H, p.x, p.y, dragPart.pos.y);
          if (g) {
            let nx = g.x, nz = g.z;
            if (this.snap) { nx = Math.round(nx * 2) / 2; nz = Math.round(nz * 2) / 2; }
            dragPart.pos.x = nx; dragPart.pos.z = nz;
          }
        }
        this.dirty = true;
        this._renderProps();
      }
    };
    window.addEventListener('mousemove', this._mm);

    this.canvas.addEventListener('mouseup', (e) => {
      if (!this._mouseDown) return;
      this._mouseDown = false;
      const p = pos(e);
      if (mode === 'place' && moved < 6) {
        const g = Engine3D.groundPick(this.cam, p.W, p.H, p.x, p.y, 0);
        if (g) {
          let x = g.x, z = g.z;
          if (this.snap) { x = Math.round(x); z = Math.round(z); }
          const part = this.world_makePart({
            name: 'Деталь',
            pos: { x, y: 1, z },
            size: { x: 4, y: 2, z: 2 },
            colorHex: this.defaultColor,
            anchored: true
          });
          this.data.parts.push(part);
          this.selected = part;
          this.dirty = true;
          this.setTool('select');
          this._renderProps();
        }
      } else if (this.tool === 'select' && mode === 'orbit' && moved < 4) {
        const hit = Engine3D.pick(this.ctx, p.W, p.H, this.cam, this._itemsCache || [], p.x, p.y);
        this.selected = (hit && hit._studioPart) || null;
        this._renderProps();
      }
      mode = null; dragPart = null;
    });

    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.cam.dist = U.clamp(this.cam.dist + e.deltaY * 0.04, 8, 120);
    }, { passive: false });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _initKeys() {
    this._keyHandler = (e) => {
      if (!document.body.contains(this.root)) return;
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable) return;
      const s = this.selected;
      if (!s) return;
      const step = e.shiftKey ? 0.25 : 1;
      let used = true;
      switch (e.code) {
        case 'ArrowLeft': s.pos.x -= step; break;
        case 'ArrowRight': s.pos.x += step; break;
        case 'ArrowUp': s.pos.z -= step; break;
        case 'ArrowDown': s.pos.z += step; break;
        case 'KeyR': s.pos.y += step; break;
        case 'KeyF': s.pos.y = Math.max(s.size.y / 2, s.pos.y - step); break;
        case 'Delete': case 'Backspace': {
          const i = this.data.parts.indexOf(s);
          if (i >= 0) this.data.parts.splice(i, 1);
          this.selected = null;
          this._renderProps();
          break;
        }
        case 'KeyD': {
          if (e.ctrlKey || e.metaKey) {
            const copy = this.world_makePart(Object.assign({}, s, {
              pos: { x: s.pos.x + 2, y: s.pos.y, z: s.pos.z + 2 },
              color: { ...s.color }, size: { ...s.size }, name: s.name + ' копия'
            }));
            this.data.parts.push(copy);
            this.selected = copy;
            this._renderProps();
          } else used = false;
          break;
        }
        case 'Escape': this.selected = null; this._renderProps(); break;
        default: used = false;
      }
      if (used) { e.preventDefault(); this.dirty = true; }
    };
    window.addEventListener('keydown', this._keyHandler);
  }

  _renderLoop() {
    const frame = () => {
      if (!document.body.contains(this.root)) return; /* студия закрыта */
      this._draw();
      this._raf = requestAnimationFrame(frame);
    };
    this._raf = requestAnimationFrame(frame);
  }

  _draw() {
    const canvas = this.canvas;
    const rect = canvas.parentElement.getBoundingClientRect();
    const W = Math.max(300, rect.width), H = Math.max(240, rect.height);
    if (canvas.width !== Math.round(W * devicePixelRatio)) {
      canvas.width = Math.round(W * devicePixelRatio);
      canvas.height = Math.round(H * devicePixelRatio);
      canvas.style.width = W + 'px';
      canvas.style.height = H + 'px';
    }
    const ctx = this.ctx;
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);

    const items = gridItems(50, 5, { r: 140, g: 160, b: 200 });
    items.push({
      box: { min: { x: -50, y: -1, z: -50 }, max: { x: 50, y: 0, z: 50 } },
      color: { r: 0.42, g: 0.48, b: 0.42 }, outline: false
    });
    for (const p of this.data.parts) {
      const item = {
        box: {
          min: { x: p.pos.x - p.size.x / 2, y: p.pos.y - p.size.y / 2, z: p.pos.z - p.size.z / 2 },
          max: { x: p.pos.x + p.size.x / 2, y: p.pos.y + p.size.y / 2, z: p.pos.z + p.size.z / 2 }
        },
        color: U.hexToRgb01(p.colorHex),
        alpha: 1 - (p.transparency || 0),
        shadow: p.pos.y > 1,
        _studioPart: p
      };
      items.push(item);
    }
    /* аватар-превью у спавна */
    const av = (window.AvatarStudio ? AvatarStudio.getSpec() : avatarDefaults());
    const spawn = this.data.parts.find(p => p.isSpawn);
    const sp = spawn ? spawn.pos : { x: 0, y: 0, z: 0 };
    const avBoxes = buildAvatarBoxes(av, { pos: { x: sp.x, y: (spawn ? spawn.pos.y + spawn.size.y / 2 : 0), z: sp.z }, yaw: this.cam.yaw + Math.PI, walk: 0 });
    for (const b of avBoxes) { b._studioPart = null; items.push(b); }
    const head = avBoxes.find(b => b.tag === 'head');

    this._itemsCache = items;
    Engine3D.render(ctx, W, H, this.cam, items, { sky: ['#20242e', '#3a4152'] });
    if (head) drawAvatarFace(ctx, W, H, this.cam, head.box, this.cam.yaw + Math.PI, av.face || 'smile', 1);

    /* рамка выделения */
    if (this.selected) {
      const p = this.selected;
      const e = 0.15;
      const box = {
        min: { x: p.pos.x - p.size.x / 2 - e, y: p.pos.y - p.size.y / 2 - e, z: p.pos.z - p.size.z / 2 - e },
        max: { x: p.pos.x + p.size.x / 2 + e, y: p.pos.y + p.size.y / 2 + e, z: p.pos.z + p.size.z / 2 + e }
      };
      /* рёбра */
      const pts = {};
      const camPos = this.cam.pos(), basis = this.cam.basis(), f = this.cam.focal(W, H);
      const pr = (x, y, z) => this.cam.project({ x, y, z }, W, H, camPos, basis, f);
      const c = [];
      for (const dx of [0, 1]) for (const dy of [0, 1]) for (const dz of [0, 1]) {
        c.push([box.min.x + dx * (box.max.x - box.min.x), box.min.y + dy * (box.max.y - box.min.y), box.min.z + dz * (box.max.z - box.min.z)]);
      }
      const P = c.map(v => pr(v[0], v[1], v[2]));
      const edges = [[0, 1], [1, 3], [3, 2], [2, 0], [4, 5], [5, 7], [7, 6], [6, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
      ctx.save();
      ctx.strokeStyle = '#ffd23e';
      ctx.lineWidth = 2;
      for (const [a, b] of edges) {
        if (!P[a] || !P[b]) continue;
        ctx.beginPath(); ctx.moveTo(P[a].x, P[a].y); ctx.lineTo(P[b].x, P[b].y); ctx.stroke();
      }
      ctx.restore();
      /* имя детали */
      const top = pr(p.pos.x, p.pos.y + p.size.y / 2 + 1.2, p.pos.z);
      if (top) {
        ctx.save();
        ctx.font = 'bold 13px system-ui';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffd23e';
        ctx.fillText(p.name, top.x, top.y);
        ctx.restore();
      }
    }
  }

  /* ---------------- панель свойств ---------------- */
  _renderProps() {
    const el = this.propsEl;
    const p = this.selected;
    if (!p) {
      el.innerHTML = '<div class="muted small">Кликни по детали, чтобы изменить её свойства.<br><br>ЛКМ по пустому месту — вращение камеры.<br>Колесо — зум.</div>';
      return;
    }
    const matOpts = Object.keys(MATERIALS).map(m => `<option value="${m}" ${p.material === m ? 'selected' : ''}>${m}</option>`).join('');
    el.innerHTML = `
      <label class="field"><span>Имя</span><input type="text" id="pr-name" value="${U.escapeHtml(p.name)}" maxlength="30"></label>
      <div class="color-row"><span>Цвет</span><input type="color" id="pr-color" value="${p.colorHex}"></div>
      <div class="prop-grid">
        <label><span>X</span><input type="number" step="0.5" id="pr-px" value="${p.pos.x}"></label>
        <label><span>Y</span><input type="number" step="0.5" id="pr-py" value="${p.pos.y}"></label>
        <label><span>Z</span><input type="number" step="0.5" id="pr-pz" value="${p.pos.z}"></label>
        <label><span>Ш</span><input type="number" step="0.5" min="0.2" id="pr-sx" value="${p.size.x}"></label>
        <label><span>В</span><input type="number" step="0.5" min="0.2" id="pr-sy" value="${p.size.y}"></label>
        <label><span>Д</span><input type="number" step="0.5" min="0.2" id="pr-sz" value="${p.size.z}"></label>
      </div>
      <label class="field"><span>Материал</span><select id="pr-mat">${matOpts}</select></label>
      <label class="field row"><input type="checkbox" id="pr-anch" ${p.anchored ? 'checked' : ''}><span>Закрепить (не падает)</span></label>
      <label class="field row"><input type="checkbox" id="pr-coll" ${p.canCollide !== false ? 'checked' : ''}><span>Столкновения</span></label>
      <label class="field row"><input type="checkbox" id="pr-spawn" ${p.isSpawn ? 'checked' : ''}><span>Точка возрождения</span></label>
      <label class="field"><span>Прозрачность: <b id="pr-tr-v">${p.transparency || 0}</b></span>
        <input type="range" id="pr-tr" min="0" max="0.95" step="0.05" value="${p.transparency || 0}"></label>
      <div class="btn-row">
        <button class="btn btn-small" id="pr-dup">Копия</button>
        <button class="btn btn-small btn-danger" id="pr-del">Удалить</button>
      </div>`;

    const bind = (id, fn) => U.$(id, el).addEventListener('input', fn);
    bind('#pr-name', e => { p.name = e.target.value; this.dirty = true; });
    bind('#pr-color', e => { p.colorHex = e.target.value; this.dirty = true; });
    bind('#pr-px', e => { p.pos.x = parseFloat(e.target.value) || 0; this.dirty = true; });
    bind('#pr-py', e => { p.pos.y = parseFloat(e.target.value) || 0; this.dirty = true; });
    bind('#pr-pz', e => { p.pos.z = parseFloat(e.target.value) || 0; this.dirty = true; });
    bind('#pr-sx', e => { p.size.x = Math.max(0.2, parseFloat(e.target.value) || 1); this.dirty = true; });
    bind('#pr-sy', e => { p.size.y = Math.max(0.2, parseFloat(e.target.value) || 1); this.dirty = true; });
    bind('#pr-sz', e => { p.size.z = Math.max(0.2, parseFloat(e.target.value) || 1); this.dirty = true; });
    bind('#pr-mat', e => { p.material = e.target.value; this.dirty = true; });
    bind('#pr-anch', e => { p.anchored = e.target.checked; this.dirty = true; });
    bind('#pr-coll', e => { p.canCollide = e.target.checked; this.dirty = true; });
    bind('#pr-spawn', e => { p.isSpawn = e.target.checked; this.dirty = true; });
    bind('#pr-tr', e => { p.transparency = parseFloat(e.target.value); U.$('#pr-tr-v', el).textContent = p.transparency; this.dirty = true; });
    U.$('#pr-dup', el).addEventListener('click', () => {
      const copy = this.world_makePart(Object.assign({}, p, {
        pos: { x: p.pos.x + 3, y: p.pos.y, z: p.pos.z + 3 },
        color: { ...p.color }, size: { ...p.size }, name: p.name + ' копия', isSpawn: false
      }));
      this.data.parts.push(copy);
      this.selected = copy;
      this._renderProps();
      this.dirty = true;
    });
    U.$('#pr-del', el).addEventListener('click', () => {
      const i = this.data.parts.indexOf(p);
      if (i >= 0) this.data.parts.splice(i, 1);
      this.selected = null;
      this._renderProps();
      this.dirty = true;
    });
  }

  /* ---------------- скрипты ---------------- */
  _renderTabs() {
    this.tabsEl.innerHTML = '';
    for (const s of this.data.scripts) {
      const chip = U.el('button', { class: 'chip' + (s === this.activeScript ? ' active' : ''), text: s.name });
      chip.addEventListener('click', () => this._selectScript(s));
      this.tabsEl.appendChild(chip);
    }
  }

  _selectScript(s) {
    if (!s && this.data.scripts.length) s = this.data.scripts[0];
    this.activeScript = s;
    if (!s) { this.codeI.value = ''; this._updateHighlight(); return; }
    this.codeI.value = s.code;
    this._updateHighlight();
    this._checkCode(false);
    this._renderTabs();
    this.outEl.innerHTML = '';
  }

  _updateHighlight() {
    const code = this.codeI.value;
    this.hlEl.innerHTML = luauHighlight(code) + '\n';
    const lines = code.split('\n').length;
    this.gutterEl.innerHTML = Array.from({ length: lines }, (_, i) => i + 1).join('<br>');
    this.gutterEl.scrollTop = this.codeI.scrollTop;
  }

  _checkCode(showOk) {
    if (!this.activeScript) return true;
    const comp = LuauLib.compile(this.activeScript.code);
    if (!comp.ok) {
      this.outEl.innerHTML = `<div class="out-line out-error">Строка ${comp.line}: ${U.escapeHtml(comp.message)}</div>`;
      this.codeI.classList.add('has-error');
      return false;
    }
    this.codeI.classList.remove('has-error');
    if (showOk) this.outEl.innerHTML = '<div class="out-line out-sys">✅ Код без ошибок. Нажми «▶ Играть», чтобы протестировать игру!</div>';
    else this.outEl.innerHTML = '';
    return true;
  }

  /* ---------------- сохранение / запуск ---------------- */
  save(publish) {
    StudioState.set(this.gid, this.data);
    StudioState.saveDraft();
    if (publish) {
      this._publish();
    } else {
      StudioState.saveLocalGames();
      this._flash('💾 Сохранено (локально)');
      this.onStatus('Сохранено локально. Чтобы другие игроки видели игру — нажми «🌍 Опубликовать».');
    }
  }

  async _publish() {
    this._flash('🌍 Публикую…');
    const data = GameData.serialize(this.data);
    const author = (typeof Profile !== 'undefined' && Profile.get) ? Profile.get() : { name: 'Аноним' };
    const payload = Object.assign({}, data, {
      author: author.name || 'Аноним',
      authorUid: author.uid || U.myUid(),
      published: true,
      publishedAt: Date.now()
    });
    try {
      const existing = await FirebaseServer.getGame(this.gid);
      if (existing && existing.plays) payload.plays = existing.plays;
      await FirebaseServer.saveGame(this.gid, payload);
      StudioState.saveLocalGames();
      this._flash('✅ Игра опубликована на сервере!');
      this.onStatus('Игра опубликована: «' + this.data.name + '». Теперь её видят все игроки Fogblox!');
    } catch (e) {
      this._flash('⚠️ Не получилось опубликовать');
      this.onStatus('Ошибка публикации: ' + (FirebaseServer.lastError || e.message) + '. Игра сохранена локально.');
      StudioState.saveLocalGames();
    }
  }

  _flash(text) {
    let f = U.$('#st-flash', this.root);
    if (!f) {
      f = U.el('div', { id: 'st-flash', class: 'st-flash' });
      this.root.appendChild(f);
    }
    f.textContent = text;
    f.classList.add('show');
    clearTimeout(this._flashT);
    this._flashT = setTimeout(() => f.classList.remove('show'), 2600);
  }

  playtest() {
    StudioState.set(this.gid, this.data);
    StudioState.saveDraft();
    this.onPlay(GameData.serialize(this.data));
  }

  destroy() {
    cancelAnimationFrame(this._raf);
    window.removeEventListener('keydown', this._keyHandler);
    window.removeEventListener('mousemove', this._mm);
    StudioState.set(this.gid, this.data);
    StudioState.saveDraft();
  }
}