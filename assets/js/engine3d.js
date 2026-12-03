/* ============================================================
   FOGBLOX — engine3d.js : мини-3D движок на canvas 2D.
   Рисует коробочки (как в Roblox), сетку, тени. Камера — орбита.
   ============================================================ */
'use strict';

class Camera3D {
  constructor(opts) {
    opts = opts || {};
    this.yaw = opts.yaw !== undefined ? opts.yaw : 0.7;      // вокруг Y
    this.pitch = opts.pitch !== undefined ? opts.pitch : 0.45; // вверх/вниз
    this.dist = opts.dist !== undefined ? opts.dist : 40;
    this.target = opts.target ? { ...opts.target } : { x: 0, y: 2, z: 0 };
    this.fov = opts.fov !== undefined ? opts.fov : 1.0;       // радианы
    this.near = 0.2;
  }
  pos() {
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    return {
      x: this.target.x + this.dist * cp * sy,
      y: this.target.y + this.dist * sp,
      z: this.target.z + this.dist * cp * cy
    };
  }
  /* мировая точка -> система координат камеры (+z вперёд) */
  toView(p, camPos, basis) {
    const dx = p.x - camPos.x, dy = p.y - camPos.y, dz = p.z - camPos.z;
    return {
      x: dx * basis.rx + dy * basis.ux + dz * basis.fx,
      y: dx * basis.ry + dy * basis.uy + dz * basis.fy,
      z: dx * basis.rz + dy * basis.uz + dz * basis.fz
    };
  }
  basis() {
    const cp = this.pos();
    let fx = this.target.x - cp.x, fy = this.target.y - cp.y, fz = this.target.z - cp.z;
    const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
    // right = normalize(cross(forward, worldUp)); cross(f,(0,1,0)) = (-fz, 0, fx)
    let rx = -fz, ry = 0, rz = fx;
    const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl; rz /= rl;
    // up = cross(right, forward)
    const ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
    return { fx, fy, fz, rx, ry, rz, ux, uy, uz };
  }
  /* мировая точка -> экран. Возвращает {x,y,depth} или null если за камерой */
  project(p, w, h, camPos, basis, f) {
    const v = this.toView(p, camPos, basis);
    if (v.z < this.near) return null;
    return { x: w / 2 + (v.x / v.z) * f, y: h / 2 - (v.y / v.z) * f, depth: v.z };
  }
  projectView(v, w, h, f) {
    if (v.z < this.near) return null;
    return { x: w / 2 + (v.x / v.z) * f, y: h / 2 - (v.y / v.z) * f, depth: v.z };
  }
  focal(w, h) { return (h / 2) / Math.tan(this.fov / 2); }
}

const Engine3D = {
  /* отрисовать сцену.
     items — массив:
       {box:{min:{x,y,z},max:{x,y,z}}, color:{r,g,b}, alpha:0..1, outline:bool, shadow:bool, noCull:bool}
       {line:{a:{x,y,z},b:{x,y,z}}, color, width, alpha}
       {text:{p:{x,y,z}, str, color, size, alpha}}
  */
  render(ctx, w, h, cam, items, opts) {
    opts = opts || {};
    ctx.clearRect(0, 0, w, h);
    if (opts.sky) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, opts.sky[0]);
      g.addColorStop(1, opts.sky[1]);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    const camPos = cam.pos();
    const basis = cam.basis();
    const f = cam.focal(w, h);
    const light = { x: -0.45, y: 0.85, z: 0.3 };
    const ll = Math.hypot(light.x, light.y, light.z);
    light.x /= ll; light.y /= ll; light.z /= ll;

    /* --- линии и тени (рисуем до коробок) --- */
    for (const it of items) {
      if (it.line) {
        const seg = this._clipSeg(cam, camPos, basis, f, w, h, it.line.a, it.line.b);
        if (seg) {
          ctx.strokeStyle = U.css255(it.line.color || { r: 255, g: 255, b: 255 }, it.line.alpha !== undefined ? it.line.alpha : 0.35);
          ctx.lineWidth = it.line.width || 1;
          ctx.beginPath();
          ctx.moveTo(seg[0].x, seg[0].y);
          ctx.lineTo(seg[1].x, seg[1].y);
          ctx.stroke();
        }
      } else if (it.shadow && it.box) {
        this._drawShadow(ctx, cam, camPos, basis, f, w, h, it.box);
      }
    }

    /* --- коробки: сортировка по глубине (дальние первыми) --- */
    const boxes = items.filter(it => it.box);
    const withDepth = boxes.map(it => {
      const b = it.box;
      const cx = (b.min.x + b.max.x) / 2, cy = (b.min.y + b.max.y) / 2, cz = (b.min.z + b.max.z) / 2;
      const d = Math.hypot(cx - camPos.x, cy - camPos.y, cz - camPos.z);
      return { it, d, cx, cy, cz };
    });
    withDepth.sort((a, b) => b.d - a.d);

    for (const wd of withDepth) {
      this._drawBox(ctx, w, h, cam, camPos, basis, f, wd.it, light);
    }

    /* --- текст поверх --- */
    for (const it of items) {
      if (it.text) {
        const p = cam.project(it.text.p, w, h, camPos, basis, f);
        if (p) {
          ctx.save();
          ctx.globalAlpha = it.text.alpha !== undefined ? it.text.alpha : 1;
          ctx.font = `bold ${it.text.size || 14}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(0,0,0,.55)';
          ctx.strokeText(it.text.str, p.x, p.y);
          ctx.fillStyle = it.text.color || '#fff';
          ctx.fillText(it.text.str, p.x, p.y);
          ctx.restore();
        }
      }
    }
  },

  _clipSeg(cam, camPos, basis, f, w, h, a, b) {
    let va = cam.toView(a, camPos, basis);
    let vb = cam.toView(b, camPos, basis);
    const n = cam.near;
    if (va.z < n && vb.z < n) return null;
    if (va.z < n) {
      const t = (n - va.z) / (vb.z - va.z);
      va = { x: va.x + (vb.x - va.x) * t, y: va.y + (vb.y - va.y) * t, z: n };
    } else if (vb.z < n) {
      const t = (n - vb.z) / (va.z - vb.z);
      vb = { x: vb.x + (va.x - vb.x) * t, y: vb.y + (va.y - vb.y) * t, z: n };
    }
    const pa = cam.projectView(va, w, h, f);
    const pb = cam.projectView(vb, w, h, f);
    if (!pa || !pb) return null;
    return [pa, pb];
  },

  _drawShadow(ctx, cam, camPos, basis, f, w, h, box) {
    const y = 0.03;
    const pts = [
      { x: box.min.x, y, z: box.min.z }, { x: box.max.x, y, z: box.min.z },
      { x: box.max.x, y, z: box.max.z }, { x: box.min.x, y, z: box.max.z }
    ].map(p => cam.project(p, w, h, camPos, basis, f));
    if (pts.some(p => !p)) return;
    const heightFade = U.clamp(1 - (box.min.y || 0) / 40, 0.15, 1);
    ctx.save();
    ctx.globalAlpha = 0.16 * heightFade * (box.alpha !== undefined ? box.alpha : 1);
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  },

  /* грани куба: [нормаль, 4 вершины CCW если смотреть снаружи] */
  _FACES: [
    { n: [0, 1, 0], v: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], shade: 1.0 },   // верх
    { n: [0, -1, 0], v: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.45 }, // низ
    { n: [0, 0, 1], v: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], shade: 0.8 },   // +Z
    { n: [0, 0, -1], v: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], shade: 0.8 },  // -Z
    { n: [1, 0, 0], v: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], shade: 0.66 },  // +X
    { n: [-1, 0, 0], v: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], shade: 0.66 }  // -X
  ],

  _drawBox(ctx, w, h, cam, camPos, basis, f, item, light) {
    const b = item.box, col = item.color || { r: .6, g: .6, b: .6 };
    const alpha = item.alpha !== undefined ? item.alpha : 1;
    if (alpha <= 0.01) return;
    const sx = b.max.x - b.min.x, sy = b.max.y - b.min.y, sz = b.max.z - b.min.z;
    const corners = (fi) => Engine3D._FACES[fi].v.map(c => ({
      x: b.min.x + c[0] * sx, y: b.min.y + c[1] * sy, z: b.min.z + c[2] * sz
    }));

    const faces = [];
    for (let fi = 0; fi < 6; fi++) {
      const F = Engine3D._FACES[fi];
      /* backface culling по view-нормали */
      if (!item.noCull) {
        const center = {
          x: b.min.x + (F.n[0] ? (F.n[0] > 0 ? sx : 0) : sx / 2),
          y: b.min.y + (F.n[1] ? (F.n[1] > 0 ? sy : 0) : sy / 2),
          z: b.min.z + (F.n[2] ? (F.n[2] > 0 ? sz : 0) : sz / 2)
        };
        const toCam = { x: camPos.x - center.x, y: camPos.y - center.y, z: camPos.z - center.z };
        if (F.n[0] * toCam.x + F.n[1] * toCam.y + F.n[2] * toCam.z <= 0) continue;
      }
      const pts3 = corners(fi);
      const pts = pts3.map(p => cam.project(p, w, h, camPos, basis, f));
      if (pts.some(p => !p)) continue;
      const depth = (pts[0].depth + pts[1].depth + pts[2].depth + pts[3].depth) / 4;
      /* освещение */
      const dot = Math.max(0, F.n[0] * light.x + F.n[1] * light.y + F.n[2] * light.z);
      const bright = 0.5 + 0.5 * dot;
      faces.push({ pts, depth, bright });
    }
    if (!faces.length) return;
    faces.sort((a, c) => c.depth - a.depth);

    ctx.save();
    ctx.globalAlpha = alpha;
    for (const face of faces) {
      const c = U.shade(col, face.bright);
      ctx.fillStyle = U.css(c);
      ctx.beginPath();
      ctx.moveTo(face.pts[0].x, face.pts[0].y);
      for (let i = 1; i < 4; i++) ctx.lineTo(face.pts[i].x, face.pts[i].y);
      ctx.closePath();
      ctx.fill();
      if (item.outline !== false) {
        ctx.strokeStyle = U.css(U.shade(col, 0.45), Math.min(1, alpha + 0.15));
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
    ctx.restore();
    return;
  },

  /* выбор коробочки мышкой: точка -> ближайшая видимая грань */
  pick(ctx, w, h, cam, items, mx, my) {
    const camPos = cam.pos();
    const basis = cam.basis();
    const f = cam.focal(w, h);
    const boxes = items.filter(it => it.box).map(it => {
      const b = it.box;
      const cx = (b.min.x + b.max.x) / 2, cy = (b.min.y + b.max.y) / 2, cz = (b.min.z + b.max.z) / 2;
      return { it, d: Math.hypot(cx - camPos.x, cy - camPos.y, cz - camPos.z) };
    });
    boxes.sort((a, b) => a.d - b.d); // ближние первыми
    for (const wd of boxes) {
      const b = wd.it.box;
      const sx = b.max.x - b.min.x, sy = b.max.y - b.min.y, sz = b.max.z - b.min.z;
      for (let fi = 0; fi < 6; fi++) {
        const F = Engine3D._FACES[fi];
        const pts3 = F.v.map(c => ({ x: b.min.x + c[0] * sx, y: b.min.y + c[1] * sy, z: b.min.z + c[2] * sz }));
        const pts = pts3.map(p => cam.project(p, w, h, camPos, basis, f));
        if (pts.some(p => !p)) continue;
        if (pointInPoly(mx, my, pts)) return wd.it;
      }
    }
    return null;
  },

  /* пересечение луча (через 2 экран точки) с плоскостью y=planeY -> мировые x,z или null */
  groundPick(cam, w, h, mx, my, planeY) {
    const camPos = cam.pos();
    const f = cam.focal(w, h);
    /* восстановим луч из экранных координат */
    const ndcX = (mx - w / 2) / f, ndcY = -(my - h / 2) / f;
    const b = cam.basis();
    /* направление в view: (ndcX, ndcY, 1), переведём в мир */
    const vx = ndcX, vy = ndcY, vz = 1;
    const dx = vx * b.rx + vy * b.ux + vz * b.fx;
    const dy = vx * b.ry + vy * b.uy + vz * b.fy;
    const dz = vx * b.rz + vy * b.uz + vz * b.fz;
    if (Math.abs(dy) < 1e-6) return null;
    const t = (planeY - camPos.y) / dy;
    if (t <= 0) return null;
    return { x: camPos.x + dx * t, z: camPos.z + dz * t };
  }
};

function pointInPoly(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].x, yi = pts[i].y, xj = pts[j].x, yj = pts[j].y;
    if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}

/* сетка на земле */
function gridItems(size, step, color) {
  const items = [];
  const c = color || { r: 120, g: 140, b: 170 };
  for (let i = -size; i <= size; i += step) {
    items.push({ line: { a: { x: i, y: 0.01, z: -size }, b: { x: i, y: 0.01, z: size }, color: c, alpha: i === 0 ? .5 : .22, width: i === 0 ? 2 : 1 } });
    items.push({ line: { a: { x: -size, y: 0.01, z: i }, b: { x: size, y: 0.01, z: i }, color: c, alpha: i === 0 ? .5 : .22, width: i === 0 ? 2 : 1 } });
  }
  return items;
}