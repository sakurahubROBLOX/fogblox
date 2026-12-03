/* ============================================================
   FOGBLOX — physics.js : физика тел (AABB-коробочки).
   Гравитация, прыжки, столкновения, материалы (лёд, резина...).
   Всё в "стадах" (как в Roblox): 1 студ ≈ 0.28 м, гравитация 196.2.
   ============================================================ */
'use strict';

const MATERIALS = {
  Plastic: { friction: 0.85, restitution: 0.0,  color: '#b8b8b8' },
  Bouncy:  { friction: 0.7,  restitution: 0.78, color: '#7a3cf0' },
  Ice:     { friction: 0.02, restitution: 0.02, color: '#bfe8ff' },
  Grass:   { friction: 0.9,  restitution: 0.0,  color: '#4caf50' },
  Stone:   { friction: 0.85, restitution: 0.05, color: '#8d8d94' },
  Wood:    { friction: 0.8,  restitution: 0.1,  color: '#a5713a' },
  Neon:    { friction: 0.6,  restitution: 0.0,  color: '#39ff88' },
  Glass:   { friction: 0.4,  restitution: 0.2,  color: '#cfeef5' },
  Sand:    { friction: 1.4,  restitution: 0.0,  color: '#e8d18a' }
};

class PhysWorld {
  constructor() {
    this.parts = [];        // все детали мира
    this.gravity = -196.2;  // studs/s^2
    this.groundY = 0;       // базовая плита
    this.bounds = 500;      // не даём улетать слишком далеко
    this._idc = 0;
  }

  makePart(props) {
    props = props || {};
    return Object.assign({
      id: 'p' + (++this._idc) + '_' + Math.random().toString(36).slice(2, 6),
      name: 'Part',
      className: 'Part',
      pos: { x: 0, y: 5, z: 0 },   // центр
      size: { x: 4, y: 1.2, z: 2 },
      color: { r: 0.63, g: 0.63, b: 0.63 },
      colorHex: '#a0a0a0',
      anchored: false,
      transparency: 0,
      material: 'Plastic',
      canCollide: true,
      isSpawn: false
    }, props);
  }

  add(part) { this.parts.push(part); return part; }
  remove(part) {
    const i = this.parts.indexOf(part);
    if (i >= 0) this.parts.splice(i, 1);
  }
  clear() { this.parts.length = 0; }
  findByName(name) { return this.parts.find(p => p.name === name) || null; }
  findSpawn() { return this.parts.find(p => p.isSpawn || p.name === 'SpawnLocation') || null; }

  aabb(p) {
    return {
      minx: p.pos.x - p.size.x / 2, maxx: p.pos.x + p.size.x / 2,
      miny: p.pos.y - p.size.y / 2, maxy: p.pos.y + p.size.y / 2,
      minz: p.pos.z - p.size.z / 2, maxz: p.pos.z + p.size.z / 2
    };
  }

  overlaps(a, b) {
    return a.minx < b.maxx && a.maxx > b.minx &&
           a.miny < b.maxy && a.maxy > b.miny &&
           a.minz < b.maxz && a.maxz > b.minz;
  }

  /* какие детали пересекаются с областью (центр+размер) */
  queryOverlap(center, size, exclude) {
    const box = {
      minx: center.x - size.x / 2, maxx: center.x + size.x / 2,
      miny: center.y - size.y / 2, maxy: center.y + size.y / 2,
      minz: center.z - size.z / 2, maxz: center.z + size.z / 2
    };
    const out = [];
    for (const p of this.parts) {
      if (p === exclude || !p.canCollide) continue;
      if (this.overlaps(box, this.aabb(p))) out.push(p);
    }
    return out;
  }

  /* шаг физики для незакреплённых деталей (созданных скриптами) */
  step(dt) {
    for (const p of this.parts) {
      if (p.anchored || p.kinematic) continue;
      p.vel = p.vel || { x: 0, y: 0, z: 0 };
      p.vel.y += this.gravity * dt;
      p.onGround = false;
      this._moveBody(p, dt);
      if (p.pos.y < -250) this.remove(p); // упала за мир — удаляем
    }
  }

  /* перемещение тела с разрешением столкновений по осям.
     body: {pos, size, vel, onGround?} */
  _moveBody(body, dt) {
    const rest = (MATERIALS[body.material] || MATERIALS.Plastic).restitution;
    /* Y */
    let dy = body.vel.y * dt;
    body.pos.y += dy;
    this._resolveAxis(body, 'y', dy, rest);
    /* X */
    let dx = body.vel.x * dt;
    body.pos.x += dx;
    this._resolveAxis(body, 'x', dx, 0);
    /* Z */
    let dz = body.vel.z * dt;
    body.pos.z += dz;
    this._resolveAxis(body, 'z', dz, 0);
    /* наземное трение */
    if (body.onGround) {
      const fr = (MATERIALS[body.material] || MATERIALS.Plastic).friction;
      const k = Math.max(0, 1 - fr * dt * 6);
      body.vel.x *= k; body.vel.z *= k;
    }
  }

  _resolveAxis(body, axis, delta, restitution) {
    if (Math.abs(delta) < 1e-9) {
      if (axis === 'y' && body.vel.y <= 0) this._groundCheck(body);
      return;
    }
    /* земля */
    if (axis === 'y' && delta < 0) {
      const bottom = body.pos.y - body.size.y / 2;
      if (bottom < this.groundY) {
        body.pos.y = this.groundY + body.size.y / 2;
        this._land(body, restitution);
        return;
      }
    }
    const box = this.aabb(body);
    for (const p of this.parts) {
      if (p === body || !p.canCollide) continue;
      if (!this.overlaps(box, this.aabb(p))) continue;
      const pb = this.aabb(p);
      if (axis === 'y') {
        if (delta < 0) { // падаем — встали на крышу
          body.pos.y = pb.maxy + body.size.y / 2;
          this._land(body, restitution);
        } else { // летим вверх — ударились головой
          body.pos.y = pb.miny - body.size.y / 2;
          body.vel.y = Math.min(0, body.vel.y);
        }
      } else if (axis === 'x') {
        if (delta > 0) body.pos.x = pb.minx - body.size.x / 2;
        else body.pos.x = pb.maxx + body.size.x / 2;
        body.vel.x = 0;
      } else {
        if (delta > 0) body.pos.z = pb.minz - body.size.z / 2;
        else body.pos.z = pb.maxz + body.size.z / 2;
        body.vel.z = 0;
      }
      box.minx = body.pos.x - body.size.x / 2; box.maxx = body.pos.x + body.size.x / 2;
      box.miny = body.pos.y - body.size.y / 2; box.maxy = body.pos.y + body.size.y / 2;
      box.minz = body.pos.z - body.size.z / 2; box.maxz = body.pos.z + body.size.z / 2;
    }
  }

  _land(body, restitution) {
    body.onGround = true;
    if (restitution > 0.05 && Math.abs(body.vel.y) > 25) {
      body.vel.y = -body.vel.y * restitution;   // отскок
    } else {
      body.vel.y = 0;
    }
  }

  _groundCheck(body) {
    if (body.pos.y - body.size.y / 2 <= this.groundY + 0.01) body.onGround = true;
  }

  /* публичное перемещение произвольного тела (игрок) */
  moveBody(body, dt) {
    body.onGround = false;
    this._moveBody(body, dt);
    /* страховка от вылета за границы */
    body.pos.x = U.clamp(body.pos.x, -this.bounds, this.bounds);
    body.pos.z = U.clamp(body.pos.z, -this.bounds, this.bounds);
  }
}