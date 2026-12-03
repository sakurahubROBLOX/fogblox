/* ============================================================
   FOGBLOX — avatar.js : блочные аватары в стиле Roblox (R6).
   Сборка коробочек для 3D-движка + редактор аватара.
   ============================================================ */
'use strict';

const AVATAR_FACES = ['smile', 'happy', 'cool', 'wow', 'angry', 'wink'];
const AVATAR_HATS = ['none', 'cap', 'tophat', 'crown', 'horns'];

const AVATAR_DEFAULT = {
  name: '',
  skin: '#f2c48d',
  torso: '#0aa2ff',
  legs: '#27415e',
  face: 'smile',
  hat: 'none',
  hatColor: '#d43b3b'
};

function avatarDefaults() { return Object.assign({}, AVATAR_DEFAULT); }

/* собрать коробочки аватара.
   avatar — спецификация; o = {pos:{x,y,z}, yaw, walk:0..1 фаза ходьбы (0=стоит), alpha}
   возвращает массив {min,max,color,alpha} для Engine3D (min.y = земля под ногами) */
function buildAvatarBoxes(avatar, o) {
  o = o || {};
  const pos = o.pos || { x: 0, y: 0, z: 0 };
  const yaw = o.yaw || 0;
  const walk = o.walk || 0;           // амплитуда 0..1
  const phase = o.phase || 0;         // радианы
  const av = Object.assign(avatarDefaults(), avatar || {});
  const C = (hex) => U.hexToRgb01(hex);
  const skin = C(av.skin), torso = C(av.torso), legs = C(av.legs), hatC = C(av.hatColor);

  /* локальные координаты: x вправо, y вверх (0 = ступни), z вперёд по направлению взгляда */
  const swing = Math.sin(phase) * 0.55 * walk;
  const parts = [];
  function box(lx, ly, lz, sx, sy, sz, color, tag) {
    parts.push({ lx, ly, lz, sx, sy, sz, color, tag });
  }
  /* ноги (1 x 2 x 1) */
  box(-0.5, 0, 0, 1, 2, 1, legs, 'legL');
  box(0.5, 0, 0, 1, 2, 1, legs, 'legR');
  /* торс (2 x 2 x 1) */
  box(0, 2, 0, 2, 2, 1, torso, 'torso');
  /* руки (1 x 2 x 1) */
  box(-1.5, 2, 0, 1, 2, 1, skin, 'armL');
  box(1.5, 2, 0, 1, 2, 1, skin, 'armR');
  /* голова (1.4 куб) */
  box(0, 4, 0, 1.4, 1.4, 1.4, skin, 'head');

  /* шапка */
  if (av.hat === 'cap') {
    box(0, 5.4, 0, 1.7, 0.5, 1.7, hatC, 'hat');
    box(0, 5.25, 0.95, 1.2, 0.2, 0.9, hatC, 'hat');
  } else if (av.hat === 'tophat') {
    box(0, 5.4, 0, 2.0, 0.15, 2.0, hatC, 'hat');
    box(0, 5.55, 0, 1.4, 1.1, 1.4, hatC, 'hat');
  } else if (av.hat === 'crown') {
    box(0, 5.4, 0, 1.6, 0.5, 1.6, { r: 1, g: 0.84, b: 0.2 }, 'hat');
    box(0, 5.9, 0.6, 0.3, 0.5, 0.3, { r: 1, g: 0.84, b: 0.2 }, 'hat');
    box(0, 5.9, -0.6, 0.3, 0.5, 0.3, { r: 1, g: 0.84, b: 0.2 }, 'hat');
    box(0.6, 5.9, 0, 0.3, 0.5, 0.3, { r: 1, g: 0.84, b: 0.2 }, 'hat');
    box(-0.6, 5.9, 0, 0.3, 0.5, 0.3, { r: 1, g: 0.84, b: 0.2 }, 'hat');
  } else if (av.hat === 'horns') {
    box(0.55, 5.5, 0, 0.3, 0.8, 0.3, { r: 0.85, g: 0.2, b: 0.2 }, 'hat');
    box(-0.55, 5.5, 0, 0.3, 0.8, 0.3, { r: 0.85, g: 0.2, b: 0.2 }, 'hat');
  }

  /* анимация ходьбы: сдвиг конечностей вперёд/назад + лёгкий подскок */
  const bounce = Math.abs(Math.sin(phase)) * 0.12 * walk;
  const sin = Math.sin, cos = Math.cos;
  const out = [];
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  for (const p of parts) {
    let lz = p.lz, ly = p.ly;
    if (p.tag === 'armL') lz += swing;
    if (p.tag === 'armR') lz -= swing;
    if (p.tag === 'legL') lz -= swing;
    if (p.tag === 'legR') lz += swing;
    ly += bounce;
    /* локальные -> мировые: поворот вокруг Y */
    const wx = pos.x + (p.lx * cy + lz * sy);
    const wz = pos.z + (-p.lx * sy + lz * cy);
    const wy = pos.y + ly;
    const half = { x: p.sx / 2, y: p.sy / 2, z: p.sz / 2 };
    out.push({
      tag: p.tag,
      box: {
        min: { x: wx - half.x, y: wy, z: wz - half.z },
        max: { x: wx + half.x, y: wy + p.sy, z: wz + half.z }
      },
      color: p.color,
      alpha: o.alpha !== undefined ? o.alpha : 1
    });
  }
  /* голова в конце — чтобы лицо рисовалось поверх */
  out.sort((a, b) => (a.tag === 'head' ? 1 : 0) - (b.tag === 'head' ? 1 : 0));
  return out;
}

/* нарисовать лицо на передней грани головы */
function drawAvatarFace(ctx, w, h, cam, headBox, yaw, faceType, alpha) {
  const min = headBox.min, max = headBox.max;
  const cx = (min.x + max.x) / 2, cz = (min.z + max.z) / 2;
  const halfX = (max.x - min.x) / 2, halfZ = (max.z - min.z) / 2;
  /* нормаль "лица" зависит от yaw аватара */
  const nx = Math.sin(yaw), nz = Math.cos(yaw);
  const camDir = { x: cx - cam.target.x, z: cz - cam.target.z };
  const dot = nx * -camDir.x + nz * -camDir.z;
  if (dot <= 0.05) return; /* лицо отворачено */

  /* правый и верхний векторы грани головы */
  const rx = Math.cos(yaw), rz = -Math.sin(yaw); // вправо относительно взгляда
  const fx = nx * halfZ, fz = nz * halfZ;         // смещение до передней грани
  const yTop = max.y - (max.y - min.y) * 0.18;
  const yBot = min.y + (max.y - min.y) * 0.12;

  /* 4 угла передней грани (в мире) */
  const corner = (u, v) => ({
    x: cx + fx + rx * (u - 0.5) * 2 * halfX * 0.92,
    y: yBot + (yTop - yBot) * v,
    z: cz + fz + rz * (u - 0.5) * 2 * halfX * 0.92
  });
  const camPos = cam.pos();
  const basis = cam.basis();
  const f = cam.focal(w, h);
  const c00 = cam.project(corner(0, 0), w, h, camPos, basis, f);
  const c10 = cam.project(corner(1, 0), w, h, camPos, basis, f);
  const c11 = cam.project(corner(1, 1), w, h, camPos, basis, f);
  const c01 = cam.project(corner(0, 1), w, h, camPos, basis, f);
  if (!c00 || !c10 || !c11 || !c01) return;

  /* билинейная карта uv -> экран */
  const P = (u, v) => ({
    x: (c00.x * (1 - u) + c10.x * u) * (1 - v) + (c01.x * (1 - u) + c11.x * u) * v,
    y: (c00.y * (1 - u) + c10.y * u) * (1 - v) + (c01.y * (1 - u) + c11.y * u) * v
  });
  const scale = Math.hypot(c10.x - c00.x, c10.y - c00.y);
  ctx.save();
  ctx.globalAlpha = (alpha !== undefined ? alpha : 1) * U.clamp(dot * 1.4, 0, 1);
  ctx.fillStyle = '#1c1c1c';
  ctx.strokeStyle = '#1c1c1c';
  ctx.lineWidth = Math.max(1.5, scale * 0.05);
  ctx.lineCap = 'round';

  const eyeL = P(0.3, 0.68), eyeR = P(0.7, 0.68);
  const r = Math.max(1.2, scale * 0.055);

  if (faceType === 'cool') {
    /* очки */
    ctx.fillStyle = '#111';
    const g1 = P(0.14, 0.6), g2 = P(0.86, 0.78);
    ctx.fillRect(Math.min(g1.x, g2.x), Math.min(g1.y, g2.y), Math.abs(g2.x - g1.x), Math.abs(g2.y - g1.y));
    ctx.restore();
    return;
  }
  if (faceType === 'wink') {
    ctx.beginPath(); ctx.arc(eyeL.x, eyeL.y, r, 0, 7); ctx.fill();
    const a = P(0.6, 0.7), b = P(0.8, 0.7);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.arc(eyeL.x, eyeL.y, r, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(eyeR.x, eyeR.y, r, 0, 7); ctx.fill();
  }
  if (faceType === 'angry') {
    const b1 = P(0.18, 0.82), b2 = P(0.42, 0.74), b3 = P(0.58, 0.74), b4 = P(0.82, 0.82);
    ctx.beginPath(); ctx.moveTo(b1.x, b1.y); ctx.lineTo(b2.x, b2.y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(b3.x, b3.y); ctx.lineTo(b4.x, b4.y); ctx.stroke();
  }
  /* рот */
  const m1 = P(0.3, faceType === 'wow' ? 0.42 : 0.36);
  const m2 = P(0.7, faceType === 'wow' ? 0.42 : 0.36);
  const m3 = P(0.5, faceType === 'happy' || faceType === 'smile' || faceType === 'wink' ? 0.22 : 0.3);
  if (faceType === 'wow') {
    const c = P(0.5, 0.32);
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, scale * 0.09, scale * 0.12, 0, 0, 7);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(m1.x, m1.y);
    ctx.quadraticCurveTo(m3.x, m3.y, m2.x, m2.y);
    ctx.stroke();
  }
  ctx.restore();
}

/* отрисовать аватар на canvas (используется в редакторе и в игре) */
function drawAvatar(ctx, w, h, cam, avatar, o) {
  const boxes = buildAvatarBoxes(avatar, o);
  Engine3D.render(ctx, w, h, cam, boxes, {});
  const head = boxes.find(b => b.tag === 'head');
  if (head) drawAvatarFace(ctx, w, h, cam, head.box, o.yaw || 0, avatar.face || 'smile', o.alpha);
  return boxes;
}

/* ================= Редактор аватара ================= */
const AvatarStudio = {
  mount(root, opts) {
    opts = opts || {};
    const saved = U.store.get('avatar', null);
    let spec = Object.assign(avatarDefaults(), saved || {});
    if (!spec.name) spec.name = 'Игрок' + U.randInt(100, 999);

    root.innerHTML = '';
    const wrap = U.el('div', { class: 'avatar-page' });
    wrap.innerHTML = `
      <div class="avatar-grid">
        <div class="panel avatar-preview-panel">
          <div class="panel-title">Предпросмотр</div>
          <canvas id="av-canvas"></canvas>
          <div class="avatar-hint">Зажми мышь и покрути аватара 🎥 &nbsp;•&nbsp; колесо — приближение</div>
        </div>
        <div class="panel avatar-controls">
          <div class="panel-title">Настроимость аватара</div>
          <label class="field">
            <span>Имя игрока</span>
            <input type="text" id="av-name" maxlength="20" value="${U.escapeHtml(spec.name)}">
          </label>
          <div class="color-row" data-k="skin"><span>Кожа / голова</span><input type="color" id="av-skin"></div>
          <div class="color-row" data-k="torso"><span>Футболка</span><input type="color" id="av-torso"></div>
          <div class="color-row" data-k="legs"><span>Штаны</span><input type="color" id="av-legs"></div>
          <div class="color-row" data-k="hatColor"><span>Цвет шапки</span><input type="color" id="av-hatColor"></div>
          <label class="field">
            <span>Лицо</span>
            <select id="av-face">${AVATAR_FACES.map(f => `<option value="${f}">${f}</option>`).join('')}</select>
          </label>
          <label class="field">
            <span>Шапка</span>
            <select id="av-hat">${AVATAR_HATS.map(f => `<option value="${f}">${f}</option>`).join('')}</select>
          </label>
          <div class="btn-row">
            <button class="btn" id="av-random">🎲 Случайно</button>
            <button class="btn" id="av-reset">↩ По умолчанию</button>
          </div>
          <div class="btn-row">
            <button class="btn btn-primary" id="av-save">💾 Сохранить аватар</button>
          </div>
          <div id="av-msg" class="muted"></div>
        </div>
      </div>`;
    root.appendChild(wrap);

    const canvas = U.$('#av-canvas', wrap);
    const ctx = canvas.getContext('2d');
    const cam = new Camera3D({ yaw: 0.5, pitch: 0.25, dist: 13, target: { x: 0, y: 3, z: 0 } });

    /* элементы управления */
    const nameI = U.$('#av-name', wrap);
    const inputs = {};
    for (const k of ['skin', 'torso', 'legs', 'hatColor']) inputs[k] = U.$('#av-' + k, wrap);
    const faceS = U.$('#av-face', wrap), hatS = U.$('#av-hat', wrap);
    const msg = U.$('#av-msg', wrap);

    function syncUI() {
      nameI.value = spec.name;
      for (const k in inputs) inputs[k].value = spec[k];
      faceS.value = spec.face;
      hatS.value = spec.hat;
    }
    syncUI();

    nameI.addEventListener('input', () => { spec.name = nameI.value.slice(0, 20); });
    for (const k in inputs) inputs[k].addEventListener('input', () => { spec[k] = inputs[k].value; });
    faceS.addEventListener('change', () => { spec.face = faceS.value; });
    hatS.addEventListener('change', () => { spec.hat = hatS.value; });
    U.$('#av-random', wrap).addEventListener('click', () => {
      const rndHex = () => '#' + U.randInt(0, 0xffffff).toString(16).padStart(6, '0');
      const skins = ['#f2c48d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac', '#f1c27d', '#a5d8a5', '#9ad2ff'];
      spec.skin = U.pick(skins);
      spec.torso = rndHex(); spec.legs = rndHex(); spec.hatColor = rndHex();
      spec.face = U.pick(AVATAR_FACES); spec.hat = U.pick(AVATAR_HATS);
      syncUI();
    });
    U.$('#av-reset', wrap).addEventListener('click', () => {
      const n = spec.name;
      spec = Object.assign(avatarDefaults(), { name: n });
      syncUI();
    });
    U.$('#av-save', wrap).addEventListener('click', async () => {
      if (!spec.name.trim()) spec.name = 'Игрок';
      U.store.set('avatar', spec);
      if (typeof Profile !== 'undefined' && Profile.saveAvatar) Profile.saveAvatar(spec);
      msg.textContent = '✅ Аватар сохранён!';
      setTimeout(() => { msg.textContent = ''; }, 2500);
    });

    /* вращение камеры мышью */
    let dragging = false, lx = 0, ly = 0;
    canvas.addEventListener('mousedown', (e) => { dragging = true; lx = e.clientX; ly = e.clientY; });
    window.addEventListener('mouseup', () => { dragging = false; });
    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      cam.yaw += (e.clientX - lx) * 0.01;
      cam.pitch = U.clamp(cam.pitch + (e.clientY - ly) * 0.008, -0.2, 1.2);
      lx = e.clientX; ly = e.clientY;
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      cam.dist = U.clamp(cam.dist + e.deltaY * 0.02, 6, 30);
    }, { passive: false });

    /* рендер-цикл: аватар медленно крутится */
    let t0 = performance.now();
    function frame(now) {
      if (!document.body.contains(canvas)) return; /* редактор закрыт */
      const rect = canvas.parentElement.getBoundingClientRect();
      const W = Math.max(200, rect.width - 32), H = Math.max(260, Math.min(520, window.innerHeight - 260));
      canvas.width = W * devicePixelRatio; canvas.height = H * devicePixelRatio;
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
      ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
      const dt = (now - t0) / 1000; t0 = now;
      if (!dragging) cam.yaw += dt * 0.25;
      const bob = Math.sin(now / 500) * 0.08;
      const boxes = drawAvatar(ctx, W, H, cam, spec, {
        pos: { x: 0, y: 0, z: 0 }, yaw: cam.yaw + Math.PI / 2 + Math.PI, /* лицом к камере */
        walk: 0.35, phase: now / 220, alpha: 1
      });
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);

    this._spec = spec;
    return spec;
  },
  getSpec() {
    const s = U.store.get('avatar', null);
    return Object.assign(avatarDefaults(), s || {});
  }
};