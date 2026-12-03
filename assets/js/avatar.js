/* ============================================================
   FOGBLOX — avatar.js : блочные аватары в стиле Roblox (R6).
   Аксессуары (шейпы), позы для эмоций, редактор аватара.
   ============================================================ */
'use strict';

const AVATAR_FACES = ['smile', 'happy', 'cool', 'wow', 'angry', 'wink'];

/* ---------- шейпы аксессуаров ----------
   каждая функция возвращает локальные коробочки (голова: y 4..5.4, центр x0 z0) */
const AVATAR_SHAPES = {
  cap: { name: 'Кепка', emoji: '🧢', build: (c) => [
    { lx: 0, ly: 5.4, lz: 0, sx: 1.7, sy: 0.5, sz: 1.7 },
    { lx: 0, ly: 5.25, lz: 0.95, sx: 1.2, sy: 0.2, sz: 0.9 }
  ] },
  tophat: { name: 'Цилиндр', emoji: '🎩', build: () => [
    { lx: 0, ly: 5.4, lz: 0, sx: 2.0, sy: 0.15, sz: 2.0 },
    { lx: 0, ly: 5.55, lz: 0, sx: 1.4, sy: 1.1, sz: 1.4 }
  ] },
  crown: { name: 'Корона', emoji: '👑', build: (c) => [
    { lx: 0, ly: 5.4, lz: 0, sx: 1.6, sy: 0.5, sz: 1.6 },
    { lx: 0, ly: 5.9, lz: 0.6, sx: 0.3, sy: 0.5, sz: 0.3 },
    { lx: 0, ly: 5.9, lz: -0.6, sx: 0.3, sy: 0.5, sz: 0.3 },
    { lx: 0.6, ly: 5.9, lz: 0, sx: 0.3, sy: 0.5, sz: 0.3 },
    { lx: -0.6, ly: 5.9, lz: 0, sx: 0.3, sy: 0.5, sz: 0.3 }
  ] },
  horns: { name: 'Рога', emoji: '😈', build: () => [
    { lx: 0.55, ly: 5.5, lz: 0, sx: 0.3, sy: 0.8, sz: 0.3 },
    { lx: -0.55, ly: 5.5, lz: 0, sx: 0.3, sy: 0.8, sz: 0.3 }
  ] },
  halo: { name: 'Нимб', emoji: '😇', build: () => [
    { lx: 0, ly: 6.1, lz: 0, sx: 1.8, sy: 0.15, sz: 1.8 }
  ] },
  headphones: { name: 'Наушники', emoji: '🎧', build: () => [
    { lx: 0, ly: 5.5, lz: 0, sx: 1.8, sy: 0.2, sz: 0.4 },
    { lx: 0.85, ly: 4.6, lz: 0, sx: 0.3, sy: 0.7, sz: 0.7 },
    { lx: -0.85, ly: 4.6, lz: 0, sx: 0.3, sy: 0.7, sz: 0.7 }
  ] },
  antenna: { name: 'Антенна', emoji: '📡', build: () => [
    { lx: 0, ly: 5.9, lz: 0, sx: 0.12, sy: 1.0, sz: 0.12 },
    { lx: 0, ly: 6.5, lz: 0, sx: 0.35, sy: 0.35, sz: 0.35 }
  ] },
  bow: { name: 'Бант', emoji: '🎀', build: () => [
    { lx: 0.4, ly: 5.45, lz: 0.7, sx: 0.55, sy: 0.45, sz: 0.25 },
    { lx: -0.4, ly: 5.45, lz: 0.7, sx: 0.55, sy: 0.45, sz: 0.25 },
    { lx: 0, ly: 5.45, lz: 0.75, sx: 0.25, sy: 0.25, sz: 0.25 }
  ] },
  wizard: { name: 'Колпак мага', emoji: '🧙', build: () => [
    { lx: 0, ly: 5.45, lz: 0, sx: 1.9, sy: 0.2, sz: 1.9 },
    { lx: 0, ly: 5.7, lz: 0, sx: 1.3, sy: 0.4, sz: 1.3 },
    { lx: 0, ly: 6.1, lz: 0, sx: 0.8, sy: 0.4, sz: 0.8 },
    { lx: 0, ly: 6.5, lz: 0, sx: 0.4, sy: 0.5, sz: 0.4 }
  ] },
  viking: { name: 'Шлем викинга', emoji: '⚔️', build: () => [
    { lx: 0, ly: 5.3, lz: 0, sx: 1.75, sy: 0.55, sz: 1.75 },
    { lx: 0.95, ly: 5.6, lz: 0, sx: 0.3, sy: 0.8, sz: 0.3 },
    { lx: -0.95, ly: 5.6, lz: 0, sx: 0.3, sy: 0.8, sz: 0.3 }
  ] }
};

const AVATAR_DEFAULT = {
  name: '',
  skin: '#f2c48d',
  torso: '#0aa2ff',
  legs: '#27415e',
  face: 'smile',
  accessories: []   /* [{shape, color, scale}] */
};

function avatarDefaults() { return Object.assign({}, AVATAR_DEFAULT, { accessories: [] }); }

/* миграция старого спека (hat/hatColor -> accessories) */
function avatarMigrate(spec) {
  const s = Object.assign(avatarDefaults(), spec || {});
  if ((!s.accessories || !s.accessories.length) && s.hat && s.hat !== 'none') {
    s.accessories = [{ shape: s.hat, color: s.hatColor || '#d43b3b', scale: 1 }];
  }
  if (!Array.isArray(s.accessories)) s.accessories = [];
  return s;
}

/* собрать коробочки аватара.
   o = {pos, yaw, walk, phase, alpha, pose}
   pose — смещения конечностей для эмоций: {armL:{dx,dy,dz}, ..., yAll, yaw} */
function buildAvatarBoxes(avatar, o) {
  o = o || {};
  const pos = o.pos || { x: 0, y: 0, z: 0 };
  const yaw = (o.yaw || 0) + ((o.pose && o.pose.yaw) || 0);
  const walk = o.walk || 0;
  const phase = o.phase || 0;
  const av = avatarMigrate(avatar || {});
  const C = (hex) => U.hexToRgb01(hex);
  const skin = C(av.skin), torso = C(av.torso), legs = C(av.legs);
  const pose = o.pose || null;

  const swing = Math.sin(phase) * 0.55 * walk;
  const parts = [];
  function box(lx, ly, lz, sx, sy, sz, color, tag) {
    parts.push({ lx, ly, lz, sx, sy, sz, color, tag });
  }
  box(-0.5, 0, 0, 1, 2, 1, legs, 'legL');
  box(0.5, 0, 0, 1, 2, 1, legs, 'legR');
  box(0, 2, 0, 2, 2, 1, torso, 'torso');
  box(-1.5, 2, 0, 1, 2, 1, skin, 'armL');
  box(1.5, 2, 0, 1, 2, 1, skin, 'armR');
  box(0, 4, 0, 1.4, 1.4, 1.4, skin, 'head');

  /* аксессуары */
  function pushAcc(acc) {
    const shape = AVATAR_SHAPES[acc.shape];
    if (!shape) return;
    const col = C(acc.color || '#d43b3b');
    const s = acc.scale || 1;
    for (const p of shape.build(col)) {
      const ly = 5.4 + (p.ly - 5.4) * s;
      box(p.lx, ly, p.lz, p.sx * s, p.sy * s, p.sz * s, col, 'acc');
    }
  }
  for (const acc of (av.accessories || [])) pushAcc(acc);
  if (o.extraAcc) pushAcc(o.extraAcc);

  /* анимация ходьбы + поза эмоции */
  const bounce = Math.abs(Math.sin(phase)) * 0.12 * walk;
  const out = [];
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const yAll = (pose && pose.yAll) || 0;
  for (const p of parts) {
    let lx = p.lx, ly = p.ly + bounce + yAll, lz = p.lz;
    if (p.tag === 'armL') lz += swing;
    if (p.tag === 'armR') lz -= swing;
    if (p.tag === 'legL') lz -= swing;
    if (p.tag === 'legR') lz += swing;
    if (pose) {
      const po = pose[p.tag];
      if (po) { lx += po.dx || 0; ly += po.dy || 0; lz += po.dz || 0; }
    }
    const wx = pos.x + (lx * cy + lz * sy);
    const wz = pos.z + (-lx * sy + lz * cy);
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
  out.sort((a, b) => (a.tag === 'head' ? 1 : 0) - (b.tag === 'head' ? 1 : 0));
  return out;
}

/* нарисовать лицо на передней грани головы */
function drawAvatarFace(ctx, w, h, cam, headBox, yaw, faceType, alpha) {
  const min = headBox.min, max = headBox.max;
  const cx = (min.x + max.x) / 2, cz = (min.z + max.z) / 2;
  const halfX = (max.x - min.x) / 2, halfZ = (max.z - min.z) / 2;
  const nx = Math.sin(yaw), nz = Math.cos(yaw);
  const camDir = { x: cx - cam.target.x, z: cz - cam.target.z };
  const dot = nx * -camDir.x + nz * -camDir.z;
  if (dot <= 0.05) return;

  const rx = Math.cos(yaw), rz = -Math.sin(yaw);
  const fx = nx * halfZ, fz = nz * halfZ;
  const yTop = max.y - (max.y - min.y) * 0.18;
  const yBot = min.y + (max.y - min.y) * 0.12;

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

/* отрисовать аватар на canvas */
function drawAvatar(ctx, w, h, cam, avatar, o) {
  const boxes = buildAvatarBoxes(avatar, o);
  Engine3D.render(ctx, w, h, cam, boxes, {});
  const head = boxes.find(b => b.tag === 'head');
  if (head) drawAvatarFace(ctx, w, h, cam, head.box, (o.yaw || 0) + ((o.pose && o.pose.yaw) || 0), avatar.face || 'smile', o.alpha);
  return boxes;
}

/* ================= Редактор аватара ================= */
const AvatarStudio = {
  mount(root, opts) {
    opts = opts || {};
    let spec = avatarMigrate(U.store.get('avatar', null));
    const acc = (typeof Auth !== 'undefined' && Auth.current()) ? Auth.current() : null;
    if (acc && acc.avatar) spec = avatarMigrate(Object.assign(spec, { accessories: acc.avatar.accessories || spec.accessories, face: acc.avatar.face || spec.face }));
    if (!spec.name) spec.name = 'Игрок' + U.randInt(100, 999);
    this._spec = spec;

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
          <div class="color-row"><span>Кожа / голова</span><input type="color" id="av-skin"></div>
          <div class="color-row"><span>Футболка</span><input type="color" id="av-torso"></div>
          <div class="color-row"><span>Штаны</span><input type="color" id="av-legs"></div>
          <label class="field">
            <span>Лицо</span>
            <select id="av-face"></select>
          </label>
          <div class="panel-title" style="margin-top:10px">Аксессуары (до 4)</div>
          <div id="av-acc" class="acc-list"></div>
          <div class="btn-row">
            <button class="btn" id="av-random">🎲 Случайно</button>
            <button class="btn" id="av-reset">↩ Сбросить</button>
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

    const nameI = U.$('#av-name', wrap);
    const skinI = U.$('#av-skin', wrap), torsoI = U.$('#av-torso', wrap), legsI = U.$('#av-legs', wrap);
    const faceS = U.$('#av-face', wrap);
    const accEl = U.$('#av-acc', wrap);
    const msg = U.$('#av-msg', wrap);

    /* лица: только купленные */
    function ownedFaces() {
      const owned = (typeof Shop !== 'undefined') ? Shop.ownedFaces() : ['smile'];
      return AVATAR_FACES.filter(f => owned.includes(f));
    }
    function renderFaceOptions() {
      const cur = spec.face;
      const list = ownedFaces();
      if (!list.includes(cur)) list.push(cur);
      faceS.innerHTML = list.map(f => `<option value="${f}" ${f === cur ? 'selected' : ''}>${f}</option>`).join('')
        + `<option value="" disabled>остальные — в магазине 🔒</option>`;
    }
    function renderAccOptions() {
      const owned = (typeof Shop !== 'undefined') ? Shop.ownedAccessories() : [];
      if (!owned.length) {
        accEl.innerHTML = '<div class="muted small">Нет аксессуаров. Купи в <a href="#/shop">магазине</a> или создай свой в разделе «Творец»!</div>';
        return;
      }
      accEl.innerHTML = owned.map(it => {
        const on = (spec.accessories || []).some(a => a.uid === it.uid);
        return `<label class="field row acc-row">
          <input type="checkbox" data-uid="${it.uid}" ${on ? 'checked' : ''}>
          <span>${(it.emoji || '🎩')} ${U.escapeHtml(it.name)}</span>
        </label>`;
      }).join('');
      for (const cb of U.$$('input[type=checkbox]', accEl)) {
        cb.addEventListener('change', () => {
          const uid = cb.dataset.uid;
          spec.accessories = spec.accessories || [];
          if (cb.checked) {
            if (spec.accessories.length >= 4) { cb.checked = false; msg.textContent = 'Максимум 4 аксессуара!'; setTimeout(() => msg.textContent = '', 2000); return; }
            const it = owned.find(o => o.uid === uid);
            spec.accessories.push({ uid, shape: it.shape, color: it.color, scale: it.scale || 1 });
          } else {
            spec.accessories = spec.accessories.filter(a => a.uid !== uid);
          }
        });
      }
    }

    function syncUI() {
      nameI.value = spec.name;
      skinI.value = spec.skin; torsoI.value = spec.torso; legsI.value = spec.legs;
      renderFaceOptions();
      renderAccOptions();
    }
    syncUI();

    nameI.addEventListener('input', () => { spec.name = nameI.value.slice(0, 20); });
    skinI.addEventListener('input', () => { spec.skin = skinI.value; });
    torsoI.addEventListener('input', () => { spec.torso = torsoI.value; });
    legsI.addEventListener('input', () => { spec.legs = legsI.value; });
    faceS.addEventListener('change', () => { if (faceS.value) spec.face = faceS.value; });

    U.$('#av-random', wrap).addEventListener('click', () => {
      const rndHex = () => '#' + U.randInt(0, 0xffffff).toString(16).padStart(6, '0');
      const skins = ['#f2c48d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac', '#f1c27d', '#a5d8a5', '#9ad2ff'];
      spec.skin = U.pick(skins);
      spec.torso = rndHex(); spec.legs = rndHex();
      const faces = ownedFaces();
      spec.face = faces.length ? U.pick(faces) : 'smile';
      syncUI();
    });
    U.$('#av-reset', wrap).addEventListener('click', () => {
      const n = spec.name;
      spec = Object.assign(avatarDefaults(), { name: n });
      syncUI();
    });
    U.$('#av-save', wrap).addEventListener('click', () => {
      if (!spec.name.trim()) spec.name = 'Игрок';
      U.store.set('avatar', spec);
      if (typeof Profile !== 'undefined' && Profile.saveAvatar) Profile.saveAvatar(spec);
      msg.textContent = '✅ Аватар сохранён!';
      setTimeout(() => { msg.textContent = ''; }, 2500);
    });

    /* вращение камеры мышью */
    let dragging = false, lx = 0, ly = 0;
    canvas.addEventListener('mousedown', (e) => { dragging = true; lx = e.clientX; ly = e.clientY; });
    const mu = () => { dragging = false; };
    window.addEventListener('mouseup', mu);
    const mm = (e) => {
      if (!dragging) return;
      cam.yaw += (e.clientX - lx) * 0.01;
      cam.pitch = U.clamp(cam.pitch + (e.clientY - ly) * 0.008, -0.2, 1.2);
      lx = e.clientX; ly = e.clientY;
    };
    window.addEventListener('mousemove', mm);
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      cam.dist = U.clamp(cam.dist + e.deltaY * 0.02, 6, 30);
    }, { passive: false });

    let t0 = performance.now();
    function frame(now) {
      if (!document.body.contains(canvas)) {
        window.removeEventListener('mouseup', mu);
        window.removeEventListener('mousemove', mm);
        return;
      }
      const rect = canvas.parentElement.getBoundingClientRect();
      const W = Math.max(200, rect.width - 32), H = Math.max(260, Math.min(520, window.innerHeight - 260));
      canvas.width = W * devicePixelRatio; canvas.height = H * devicePixelRatio;
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
      ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
      const dt = (now - t0) / 1000; t0 = now;
      if (!dragging) cam.yaw += dt * 0.25;
      drawAvatar(ctx, W, H, cam, spec, {
        pos: { x: 0, y: 0, z: 0 }, yaw: cam.yaw + Math.PI,
        walk: 0.35, phase: now / 220, alpha: 1
      });
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    return spec;
  },
  getSpec() {
    return avatarMigrate(U.store.get('avatar', null));
  }
};