/* ============================================================
   FOGBLOX — game.js : игровой режим.
   Запуск игры: мир + физика + скрипты Luau + игроки сервера + чат.
   ============================================================ */
'use strict';

/* ---------- сериализация игры ---------- */
const GameData = {
  serialize(st) {
    return {
      name: st.name,
      desc: st.desc || '',
      gravity: st.gravity,
      parts: st.parts.map(p => ({
        n: p.name,
        p: [+p.pos.x.toFixed(2), +p.pos.y.toFixed(2), +p.pos.z.toFixed(2)],
        s: [+p.size.x.toFixed(2), +p.size.y.toFixed(2), +p.size.z.toFixed(2)],
        c: p.colorHex,
        a: !!p.anchored,
        t: +p.transparency.toFixed(2),
        m: p.material,
        sp: !!p.isSpawn
      })),
      scripts: st.scripts.map(s => ({ name: s.name, code: s.code }))
    };
  },
  deserialize(d) {
    d = d || {};
    const parts = (d.parts || []).map(q => ({
      name: q.n || 'Part',
      pos: { x: q.p ? q.p[0] : 0, y: q.p ? q.p[1] : 5, z: q.p ? q.p[2] : 0 },
      size: { x: q.s ? q.s[0] : 4, y: q.s ? q.s[1] : 1.2, z: q.s ? q.s[2] : 2 },
      colorHex: q.c || '#a0a0a0',
      color: U.hexToRgb01(q.c || '#a0a0a0'),
      anchored: !!q.a,
      transparency: q.t || 0,
      material: q.m || 'Plastic',
      canCollide: true,
      isSpawn: !!q.sp
    }));
    return {
      name: d.name || 'Без названия',
      desc: d.desc || '',
      gravity: d.gravity !== undefined ? d.gravity : -196.2,
      parts,
      scripts: (d.scripts || []).map(s => ({ name: s.name || 'Скрипт', code: s.code || '' }))
    };
  },
  starter() {
    return {
      name: 'Моя первая игра',
      desc: 'Добро пожаловать в Fogblox!',
      gravity: -196.2,
      parts: [
        { name: 'SpawnLocation', pos: { x: 0, y: 0.5, z: 0 }, size: { x: 12, y: 1, z: 12 }, colorHex: '#2ea44f', color: U.hexToRgb01('#2ea44f'), anchored: true, transparency: 0, material: 'Grass', canCollide: true, isSpawn: true },
        { name: 'Платформа', pos: { x: 14, y: 2, z: 0 }, size: { x: 8, y: 1, z: 8 }, colorHex: '#c86428', color: U.hexToRgb01('#c86428'), anchored: true, transparency: 0, material: 'Wood', canCollide: true, isSpawn: false },
        { name: 'Стена', pos: { x: -10, y: 3.5, z: 0 }, size: { x: 1, y: 7, z: 14 }, colorHex: '#7d7d85', color: U.hexToRgb01('#7d7d85'), anchored: true, transparency: 0, material: 'Stone', canCollide: true, isSpawn: false }
      ],
      scripts: [
        {
          name: 'Приветствие',
          code: `-- Скрипт выполняется при запуске игры
print("Добро пожаловать в Fogblox!")

game.Players.PlayerAdded:Connect(function(player)
    print(player.Name .. " зашёл на сервер!")
end)

-- Частицы настроения: каждые 3 секунды создаём шарик
local n = 0
while true do
    wait(3)
    n = n + 1
    local part = Instance.new("Part")
    part.Size = Vector3.new(2, 2, 2)
    part.Color = Color3.fromRGB(math.random(255), math.random(255), math.random(255))
    part.Material = "Neon"
    part.Position = Vector3.new(math.random(-10, 10), 20, math.random(-10, 10))
    part.Parent = workspace
end`
        },
        {
          name: 'Лава',
          code: `-- Лава: тронул — возродился
local lava = workspace:FindFirstChild("Лава")
if not lava then
    lava = Instance.new("Part")
    lava.Name = "Лава"
    lava.Size = Vector3.new(10, 1, 10)
    lava.Position = Vector3.new(0, 0.6, 18)
    lava.Color = Color3.fromRGB(255, 60, 0)
    lava.Material = "Neon"
    lava.Anchored = true
    lava.Parent = workspace
end

lava.Touched:Connect(function(hit)
    print("Осторожно, лава!")
    respawn()
end)`
        }
      ]
    };
  }
};

/* ---------- Lua-обёртки игровых объектов ---------- */
class V3Ref {
  constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
  luaType() { return 'Vector3'; }
  luaGet(k) {
    if (k === 'X' || k === 'x') return this.x;
    if (k === 'Y' || k === 'y') return this.y;
    if (k === 'Z' || k === 'z') return this.z;
    if (k === 'Magnitude') return { __native: true, name: 'Magnitude', fn: () => Math.hypot(this.x, this.y, this.z) };
    if (k === 'Unit') return { __native: true, name: 'Unit', fn: () => { const m = Math.hypot(this.x, this.y, this.z) || 1; return new V3Ref(this.x / m, this.y / m, this.z / m); } };
    return null;
  }
  luaSet(k, v) {
    if (k === 'X' || k === 'x') this.x = v;
    else if (k === 'Y' || k === 'y') this.y = v;
    else if (k === 'Z' || k === 'z') this.z = v;
  }
  luaToString() { return `(${U.fmtNum(this.x)}, ${U.fmtNum(this.y)}, ${U.fmtNum(this.z)})`; }
}

class Color3Ref {
  constructor(r, g, b) { this.r = r; this.g = g; this.b = b; } // 0..255
  luaType() { return 'Color3'; }
  luaGet(k) {
    if (k === 'R') return this.r;
    if (k === 'G') return this.g;
    if (k === 'B') return this.b;
    return null;
  }
  luaSet(k, v) {
    if (k === 'R') this.r = v; else if (k === 'G') this.g = v; else if (k === 'B') this.b = v;
  }
  luaToString() { return `Color3(${this.r|0}, ${this.g|0}, ${this.b|0})`; }
  to01() { return { r: this.r / 255, g: this.g / 255, b: this.b / 255 }; }
}

class SignalRef {
  constructor(rt, signal, label) {
    this._rt = rt; this._signal = signal; this._label = label || 'Signal';
    this._conns = [];
  }
  luaType() { return 'Signal (' + this._label + ')'; }
  luaGet(k) {
    const self = this;
    if (k === 'Connect') {
      return {
        __native: true, name: 'Connect',
        fn: (args) => {
          const cb = args[args.length - 1];
          if (!cb) throw new LuaError('Connect() требует функцию');
          const conn = self._signal.connect((...payload) => {
            try { self._rt.lua.spawnFunction(cb, payload); } catch (e) { }
          });
          self._conns.push(conn);
          return new ConnectionRef(conn);
        }
      };
    }
    if (k === 'Wait') {
      return { __native: true, name: 'Wait', fn: () => null };
    }
    return null;
  }
  fire(...args) { this._signal.fire(...args); }
}

class ConnectionRef {
  constructor(conn) { this._conn = conn; }
  luaType() { return 'Connection'; }
  luaGet(k) {
    if (k === 'Disconnect') return { __native: true, name: 'Disconnect', fn: () => { this._conn.disconnect(); return null; } };
    return null;
  }
}

class PartRef {
  constructor(rt, world, part) {
    this._rt = rt; this._world = world; this._part = part;
    if (!part._touched) { part._touched = new Signal(); }
    this._touchSig = new SignalRef(rt, part._touched, part.name + '.Touched');
  }
  luaType() { return 'Instance'; }
  luaToString() { return this._part.name; }
  luaGet(k) {
    const p = this._part;
    switch (k) {
      case 'Name': return p.name;
      case 'ClassName': return p.className;
      case 'Position': return new V3Ref(p.pos.x, p.pos.y, p.pos.z);
      case 'Size': return new V3Ref(p.size.x, p.size.y, p.size.z);
      case 'Color': return new Color3Ref(p.color.r * 255, p.color.g * 255, p.color.b * 255);
      case 'Anchored': return !!p.anchored;
      case 'Transparency': return p.transparency;
      case 'Material': return p.material;
      case 'CanCollide': return p.canCollide !== false;
      case 'Parent': return this._world.parts.includes(p) ? this._rt.workspaceRef : null;
      case 'Touched': return this._touchSig;
      case 'Destroy': return { __native: true, name: 'Destroy', fn: () => { this._rt.destroyPart(p); return null; } };
      case 'Clone': return {
        __native: true, name: 'Clone', fn: () => {
          const copy = Object.assign({}, p, {
            id: p.id + '_c', pos: { ...p.pos }, size: { ...p.size }, color: { ...p.color }
          });
          return new PartRef(this._rt, this._world, copy);
        }
      };
      case 'BreakJoints': return { __native: true, fn: () => null };
      default: return null;
    }
  }
  luaSet(k, v) {
    const p = this._part;
    const rt = this._rt;
    switch (k) {
      case 'Name': p.name = String(v); break;
      case 'Position': {
        const x = v && v.x !== undefined ? v.x : v;
        if (typeof x === 'object' && v.luaGet) {
          p.pos.x = rt.lua.lua._num(v.luaGet('X')); p.pos.y = rt.lua.lua._num(v.luaGet('Y')); p.pos.z = rt.lua.lua._num(v.luaGet('Z'));
        }
        break;
      }
      case 'Size': {
        if (v && v.luaGet) {
          p.size.x = Math.max(0.05, rt.lua.lua._num(v.luaGet('X')));
          p.size.y = Math.max(0.05, rt.lua.lua._num(v.luaGet('Y')));
          p.size.z = Math.max(0.05, rt.lua.lua._num(v.luaGet('Z')));
        }
        break;
      }
      case 'Color': {
        let c = null;
        if (v instanceof Color3Ref) c = v.to01();
        else if (typeof v === 'string') c = U.hexToRgb01(v.startsWith('#') ? v : '#' + v);
        else if (v instanceof LuaTable) {
          const r = v.get('r') !== null ? v.get('r') : v.get('R');
          const g = v.get('g') !== null ? v.get('g') : v.get('G');
          const b = v.get('b') !== null ? v.get('b') : v.get('B');
          if (r !== null && g !== null && b !== null) c = { r: rt.lua.lua._num(r) / 255, g: rt.lua.lua._num(g) / 255, b: rt.lua.lua._num(b) / 255 };
        }
        if (c) { p.color = c; p.colorHex = U.rgb01ToHex(c); }
        break;
      }
      case 'Anchored': p.anchored = !!v; break;
      case 'Transparency': p.transparency = U.clamp(rt.lua.lua._num(v), 0, 1); break;
      case 'Material': p.material = String(v); break;
      case 'CanCollide': p.canCollide = !!v; break;
      case 'Parent': {
        if (v === null || v === undefined) rt.unchparentPart(p);
        else if (v === rt.workspaceRef) rt.parentPart(p);
        break;
      }
      default: break;
    }
  }
}

class CharRef {
  constructor(rt, playerObj) {
    this._rt = rt; this._pl = playerObj;
    this._parts = {};
  }
  luaType() { return 'Model'; }
  luaToString() { return this._pl.name; }
  luaGet(k) {
    const names = { Head: 1, Torso: 1, LeftArm: 1, RightArm: 1, LeftLeg: 1, RightLeg: 1 };
    if (names[k]) {
      if (!this._parts[k]) {
        const box = this._rt.getCharPartBox(this._pl, k);
        const fake = this._rt.makeFakePart(k, box);
        this._parts[k] = new PartRef(this._rt, this._rt.world, fake);
      }
      return this._parts[k];
    }
    if (k === 'Name') return this._pl.name;
    if (k === 'FindFirstChild') return { __native: true, name: 'FindFirstChild', fn: (args) => this.luaGet(String(args[args.length - 1])) };
    if (k === 'Humanoid') return null;
    return null;
  }
  luaSet(k, v) { }
  syncBoxes(rt) {
    for (const k in this._parts) {
      const box = rt.getCharPartBox(this._pl, k);
      if (box) {
        const p = this._parts[k]._part;
        p.pos = { x: (box.min.x + box.max.x) / 2, y: (box.min.y + box.max.y) / 2, z: (box.min.z + box.max.z) / 2 };
      }
    }
  }
}

class PlayerRef {
  constructor(rt, obj) {
    this._rt = rt; this._obj = obj; // obj: {uid,name,avatar,...}
    this.char = new CharRef(rt, obj);
    if (!obj._chatted) obj._chatted = new Signal();
    this.chatSig = new SignalRef(rt, obj._chatted, obj.name + '.Chatted');
  }
  luaType() { return 'Player'; }
  luaToString() { return this._obj.name; }
  luaGet(k) {
    switch (k) {
      case 'Name': return this._obj.name;
      case 'DisplayName': return this._obj.name;
      case 'UserId': return this._obj.uid;
      case 'Character': return this.char;
      case 'WalkSpeed': return this._obj.walkSpeed !== undefined ? this._obj.walkSpeed : 16;
      case 'JumpPower': return this._obj.jumpPower !== undefined ? this._obj.jumpPower : 50;
      case 'Parent': return this._rt.playersRef;
      case 'Chatted': return this.chatSig;
      default: return null;
    }
  }
  luaSet(k, v) {
    if (k === 'WalkSpeed') this._obj.walkSpeed = U.clamp(this._rt.lua.lua._num(v), 0, 500);
    if (k === 'JumpPower') this._obj.jumpPower = U.clamp(this._rt.lua.lua._num(v), 0, 500);
  }
}

class PlayersRef {
  constructor(rt) { this._rt = rt; }
  luaType() { return 'Players'; }
  luaGet(k) {
    const rt = this._rt;
    switch (k) {
      case 'LocalPlayer': return rt.localPlayerRef;
      case 'GetPlayers': return {
        __native: true, name: 'GetPlayers',
        fn: () => new MV(rt.playerRefs.slice())
      };
      case 'GetChildren': return { __native: true, fn: () => new MV(rt.playerRefs.slice()) };
      case 'PlayerAdded': return rt.playerAddedSigRef;
      case 'PlayerRemoving': return rt.playerRemovingSigRef;
      default: return null;
    }
  }
}

class WorkspaceRef {
  constructor(rt) { this._rt = rt; }
  luaType() { return 'Workspace'; }
  luaGet(k) {
    const rt = this._rt;
    if (k === 'FindFirstChild') return {
      __native: true, name: 'FindFirstChild',
      fn: (args) => {
        const name = String(args[args.length - 1]);
        const p = rt.world.findByName(name);
        return p ? new PartRef(rt, rt.world, p) : null;
      }
    };
    if (k === 'GetChildren') return {
      __native: true, name: 'GetChildren',
      fn: () => new MV(rt.world.parts.map(p => new PartRef(rt, rt.world, p)))
    };
    if (k === 'SpawnLocation') {
      const s = rt.world.findSpawn();
      return s ? new PartRef(rt, rt.world, s) : null;
    }
    const byName = rt.world.findByName(k);
    if (byName) return new PartRef(rt, rt.world, byName);
    return null;
  }
  luaSet() { }
}

class GameRef {
  constructor(rt) { this._rt = rt; }
  luaType() { return 'DataModel'; }
  luaGet(k) {
    const rt = this._rt;
    if (k === 'Players') return rt.playersRef;
    if (k === 'Workspace') return rt.workspaceRef;
    if (k === 'GetService') return { __native: true, fn: (args) => String(args[args.length - 1]) === 'Players' ? rt.playersRef : rt.workspaceRef };
    return null;
  }
}

/* ---------- Игровой режим ---------- */
class GameRuntime {
  constructor(gameData, opts) {
    opts = opts || {};
    this.data = gameData;
    this.container = opts.container;
    this.local = !!opts.local;               // оффлайн-тест из студии
    this.playerName = opts.playerName || 'Игрок';
    this.uid = opts.uid || U.myUid();
    this.avatar = opts.avatar || avatarDefaults();
    this.onExit = opts.onExit || (() => { });
    this.gid = opts.gid || 'draft';

    this.world = new PhysWorld();
    this.world.gravity = gameData.gravity !== undefined ? gameData.gravity : -196.2;
    this._buildWorld();

    /* игрок */
    const spawn = this.world.findSpawn();
    this.spawnPos = spawn ? { x: spawn.pos.x, y: spawn.pos.y + spawn.size.y / 2 + 3, z: spawn.pos.z } : { x: 0, y: 6, z: 0 };
    this.player = {
      uid: this.uid, name: this.playerName, avatar: this.avatar,
      body: {
        pos: { ...this.spawnPos }, vel: { x: 0, y: 0, z: 0 },
        size: { x: 2, y: 5, z: 1 }, onGround: false, material: 'Plastic'
      },
      yaw: 0, walkSpeed: 16, jumpPower: 50, walkPhase: 0, moving: 0
    };
    this.cam = new Camera3D({ yaw: 0.6, pitch: 0.35, dist: 22, target: { x: 0, y: 4, z: 0 } });

    /* состояние сети */
    this.remote = new Map();   // uid -> {target:{pos,yaw}, cur:{pos,yaw}, name, avatar, lastSeen}
    this.chatLog = [];
    this.lastChatTs = Date.now() - 60000;
    this.seenPlayers = new Set([this.uid]);
    this.outputLines = [];

    /* касания */
    this._touching = new Map(); // partId -> Set(uid)

    this._initLua();
    this._initHud();
    this._initInput();

    this.running = false;
    this._raf = 0;
    this._lastT = 0;
    this._acc = 0;
    this._netT = 0;
    this._chatT = 0;
    this._hbT = 0;
  }

  _buildWorld() {
    for (const p of this.data.parts) {
      this.world.add(Object.assign(this.world.makePart(), {
        name: p.name, pos: { ...p.pos }, size: { ...p.size },
        color: { ...p.color }, colorHex: p.colorHex,
        anchored: p.anchored, transparency: p.transparency,
        material: p.material, canCollide: p.canCollide !== false,
        isSpawn: !!p.isSpawn
      }));
    }
  }

  /* ---------- Lua ---------- */
  _initLua() {
    const self = this;
    this.localPlayerRef = null;
    this.playerRefs = [];
    this.playerAddedSig = new Signal();
    this.playerRemovingSig = new Signal();
    this.playerAddedSigRef = new SignalRef(this, this.playerAddedSig, 'PlayerAdded');
    this.playerRemovingSigRef = new SignalRef(this, this.playerRemovingSig, 'PlayerRemoving');

    const globals = {
      workspace: null, game: null, Instance: null, Vector3: null, Color3: null,
      respawn: nat2('respawn', () => { self.respawnPlayer(); return null; }),
      task: null
    };
    this.workspaceRef = new WorkspaceRef(this);
    this.playersRef = new PlayersRef(this);
    this.gameRef = new GameRef(this);
    globals.workspace = this.workspaceRef;
    globals.game = this.gameRef;

    globals.Instance = {
      luaType: () => 'InstanceFactory',
      luaGet: (k) => k === 'new' ? {
        __native: true, name: 'Instance.new',
        fn: (args) => {
          const cls = String(args[args.length - 1] || 'Part');
          return self.instanceNew(cls);
        }
      } : null
    };
    globals.Vector3 = {
      luaType: () => 'Vector3Factory',
      luaGet: (k) => k === 'new' || k === 'New' ? {
        __native: true, fn: (args) => new V3Ref(
          args.length > 0 ? self.lua.lua._num(args[0]) : 0,
          args.length > 1 ? self.lua.lua._num(args[1]) : 0,
          args.length > 2 ? self.lua.lua._num(args[2]) : 0)
      } : k === 'Zero' ? new V3Ref(0, 0, 0) : null
    };
    globals.Color3 = {
      luaType: () => 'Color3Factory',
      luaGet: (k) => {
        if (k === 'new' || k === 'fromRGB' || k === 'FromRGB') return {
          __native: true, fn: (args) => new Color3Ref(
            args.length > 0 ? self.lua.lua._num(args[0]) : 200,
            args.length > 1 ? self.lua.lua._num(args[1]) : 200,
            args.length > 2 ? self.lua.lua._num(args[2]) : 200)
        };
        if (k === 'fromHex' || k === 'FromHex') return {
          __native: true, fn: (args) => {
            const c = U.hexToRgb01(String(args[args.length - 1]));
            return new Color3Ref(c.r * 255, c.g * 255, c.b * 255);
          }
        };
        return null;
      }
    };
    globals.task = {
      luaType: () => 'task',
      luaGet: (k) => {
        if (k === 'wait') return { __native: true, name: 'task.wait', fn: () => { }, yield: 'wait' };
        if (k === 'spawn') return { __native: true, name: 'task.spawn', fn: () => { }, yield: 'spawn' };
        if (k === 'delay') return { __native: true, name: 'task.delay', fn: () => { }, yield: 'delay' };
        return null;
      }
    };

    /* локальный игрок */
    const localObj = { uid: this.uid, name: this.playerName, avatar: this.avatar, walkSpeed: 16, jumpPower: 50 };
    this.localPlayerObj = localObj;
    this.localPlayerRef = new PlayerRef(this, localObj);
    this.playerRefs.push(this.localPlayerRef);

    this.lua = new LuauRuntime('', {
      globals,
      hooks: {
        onPrint: (args) => self._log('print', args.join(' ')),
        onWarn: (args) => self._log('warn', args.join(' ')),
        onError: (msg) => self._log('error', msg)
      }
    });
    this.lua.now = 0;

    /* запустить скрипты игры */
    for (const s of this.data.scripts) {
      const comp = LuauLib.compile(s.code);
      if (!comp.ok) {
        this._log('error', `Скрипт «${s.name}»: строка ${comp.line}: ${comp.message}`);
        continue;
      }
      try {
        const comp2 = LuauLib.compile(s.code);
        if (!comp2.ok) continue;
        const ast = luauParse(s.code);
        const th = this.lua._newThread();
        if (th) {
          th.it = this.lua.lua.runChunk(ast);
          th.name = s.name;
          this.lua.threads.push(th);
          this.lua._pump(th);
        }
      } catch (e) {
        this._log('error', `Скрипт «${s.name}»: ${e.message}`);
      }
    }
  }

  instanceNew(cls) {
    const p = this.world.makePart();
    if (cls === 'SpawnLocation') {
      p.name = 'SpawnLocation';
      p.className = 'SpawnLocation';
      p.size = { x: 12, y: 1, z: 12 };
      p.color = { r: 0.18, g: 0.64, b: 0.31 };
      p.colorHex = '#2ea44f';
      p.anchored = true;
      p.material = 'Grass';
      p.isSpawn = true;
    } else if (cls !== 'Part') {
      throw new LuaError('Instance.new: класс "' + cls + '" пока не поддерживается (доступны Part и SpawnLocation)');
    }
    return new PartRef(this, this.world, p);
  }
  parentPart(p) { if (!this.world.parts.includes(p)) this.world.add(p); }
  unchparentPart(p) { this.world.remove(p); }
  destroyPart(p) { this.world.remove(p); }

  getCharPartBox(pl, partName) {
    const isRemote = pl.uid !== this.uid;
    const st = isRemote ? this.remote.get(pl.uid) : null;
    const pos = st ? st.cur.pos : pl.body ? pl.body.pos : { x: 0, y: 0, z: 0 };
    const yaw = st ? st.cur.yaw : (pl.body ? pl.body.yaw || 0 : 0);
    const boxes = buildAvatarBoxes(pl.avatar || this.avatar, { pos, yaw, walk: pl.moving || 0, phase: pl.walkPhase || 0 });
    const map = {
      Head: 'head', Torso: 'torso', LeftArm: 'armL', RightArm: 'armR', LeftLeg: 'legL', RightLeg: 'legR'
    };
    const tag = map[partName];
    const b = boxes.find(x => x.tag === tag);
    return b ? b.box : null;
  }
  makeFakePart(name, box) {
    return {
      name, className: 'Part',
      pos: { x: (box.min.x + box.max.x) / 2, y: (box.min.y + box.max.y) / 2, z: (box.min.z + box.max.z) / 2 },
      size: { x: box.max.x - box.min.x, y: box.max.y - box.min.y, z: box.max.z - box.min.z },
      color: { r: .8, g: .6, b: .4 }, colorHex: '#cccccc',
      anchored: true, transparency: 0, material: 'Plastic', canCollide: true, _fake: true
    };
  }

  respawnPlayer() {
    const b = this.player.body;
    b.pos = { ...this.spawnPos };
    b.vel = { x: 0, y: 0, z: 0 };
    this._log('sys', this.player.name + ' возродился');
  }

  _log(kind, text) {
    this.outputLines.push({ kind, text, t: this.lua ? this.lua.now : 0 });
    if (this.outputLines.length > 200) this.outputLines.shift();
    if (this._outEl) this._renderOutput();
  }

  /* ---------- HUD ---------- */
  _initHud() {
    const c = this.container;
    c.innerHTML = '';
    const hud = U.el('div', { class: 'game-page' });
    hud.innerHTML = `
      <canvas id="game-canvas"></canvas>
      <div class="game-top">
        <div class="game-title">🎮 ${U.escapeHtml(this.data.name)}</div>
        <div class="game-top-right">
          <span id="game-net" class="net-badge">…</span>
          <button class="btn btn-danger" id="game-stop">■ Стоп</button>
        </div>
      </div>
      <div class="game-players panel">
        <div class="panel-title">Игроки на сервере</div>
        <div id="game-players-list"></div>
      </div>
      <div class="game-chat panel">
        <div class="game-emote-row">
          <button class="btn btn-small" id="game-emote-btn">🕺 Эмоции</button>
          <div id="game-emote-list" class="emote-list" hidden></div>
        </div>
        <div id="game-chat-log"></div>
        <div class="game-chat-row">
          <input id="game-chat-input" type="text" placeholder="Чат… или /e танец" maxlength="180">
          <button class="btn btn-small" id="game-chat-send">➤</button>
        </div>
      </div>
      <div class="game-help panel">
        <div class="panel-title">Управление</div>
        <div class="muted small">WASD — ходьба • Пробел — прыжок<br>Мышь — камера • Колесо — зум</div>
        <div class="panel-title" style="margin-top:8px">Вывод <button class="btn btn-small" id="game-out-toggle">скрыть</button></div>
        <div id="game-output"></div>
      </div>`;
    c.appendChild(hud);
    this.hudEl = hud;
    this.canvas = U.$('#game-canvas', hud);
    this.ctx = this.canvas.getContext('2d');
    this._outEl = U.$('#game-output', hud);
    this._playersEl = U.$('#game-players-list', hud);
    this._chatLogEl = U.$('#game-chat-log', hud);
    this._chatInput = U.$('#game-chat-input', hud);
    this._netEl = U.$('#game-net', hud);

    U.$('#game-stop', hud).addEventListener('click', () => this.stop());
    U.$('#game-out-toggle', hud).addEventListener('click', (e) => {
      const hidden = this._outEl.style.display === 'none';
      this._outEl.style.display = hidden ? '' : 'none';
      e.target.textContent = hidden ? 'скрыть' : 'показать';
    });
    const send = () => {
      const t = this._chatInput.value.trim();
      if (!t) return;
      this._chatInput.value = '';
      this.sendChat(t);
    };
    U.$('#game-chat-send', hud).addEventListener('click', send);
    this._chatInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') send();
    });

    /* эмоции */
    this._emoteListEl = U.$('#game-emote-list', hud);
    U.$('#game-emote-btn', hud).addEventListener('click', () => {
      const hidden = this._emoteListEl.hidden;
      this._emoteListEl.hidden = !hidden;
      if (hidden) this._renderEmoteList();
    });
    this._emoteCache = {};
    this._renderOutput();
  }

  _getEmotePlayer(moves) {
    const key = (moves || []).join(',');
    if (!this._emoteCache[key]) this._emoteCache[key] = new EmotePlayer(moves);
    return this._emoteCache[key];
  }

  _renderEmoteList() {
    const list = (typeof Shop !== 'undefined') ? Shop.ownedEmotes() : [];
    if (!list.length) {
      this._emoteListEl.innerHTML = '<div class="muted small">Эмоций нет — купи в магазине 🛒</div>';
      return;
    }
    this._emoteListEl.innerHTML = '';
    for (const em of list) {
      const b = U.el('button', { class: 'emote-chip', text: em.emoji + ' ' + em.name });
      b.addEventListener('click', () => { this.playEmote(em); this._emoteListEl.hidden = true; });
      this._emoteListEl.appendChild(b);
    }
  }

  playEmote(entry) {
    if (!entry || !entry.moves) return;
    this._emotePlayer = this._getEmotePlayer(entry.moves);
    this._emoteStart = this.lua.now;
    this._log('sys', 'Ты показываешь эмоцию: ' + (entry.emoji || '') + ' ' + entry.name);
  }

  /* текущая поза эмоции локального игрока */
  _localPose() {
    if (!this._emotePlayer) return null;
    const el = this.lua.now - this._emoteStart;
    if (el > this._emotePlayer.dur + 0.05) { this._emotePlayer = null; return null; }
    return this._emotePlayer.poseAt(el);
  }

  _activeEmoteForPresence() {
    if (!this._emotePlayer) return null;
    const el = this.lua.now - this._emoteStart;
    if (el > this._emotePlayer.dur) return null;
    return { moves: this._emotePlayer.moves, t: Date.now() / 1000 };
  }

  _renderOutput() {
    if (!this._outEl) return;
    this._outEl.innerHTML = this.outputLines.slice(-60).map(l => {
      const cls = l.kind === 'error' ? 'out-error' : l.kind === 'warn' ? 'out-warn' : l.kind === 'sys' ? 'out-sys' : '';
      return `<div class="out-line ${cls}">${U.escapeHtml(l.text)}</div>`;
    }).join('');
    this._outEl.scrollTop = this._outEl.scrollHeight;
  }

  _renderPlayers() {
    if (!this._playersEl) return;
    const rows = [];
    rows.push(`<div class="pl-row"><span class="pl-dot"></span>${U.escapeHtml(this.player.name)} <em>(ты)</em></div>`);
    for (const [uid, r] of this.remote) {
      if (r.game !== this.gid) continue;
      rows.push(`<div class="pl-row"><span class="pl-dot"></span>${U.escapeHtml(r.name)}</div>`);
    }
    this._playersEl.innerHTML = rows.join('') || '<div class="muted small">Пока ты один…</div>';
  }

  _renderChat() {
    if (!this._chatLogEl) return;
    this._chatLogEl.innerHTML = this.chatLog.slice(-40).map(m =>
      `<div class="chat-line"><b>${U.escapeHtml(m.name)}:</b> ${U.escapeHtml(m.text)}</div>`).join('');
    this._chatLogEl.scrollTop = this._chatLogEl.scrollHeight;
  }

  async sendChat(text) {
    /* команда эмоции: /e танец */
    if (text.startsWith('/e ') || text === '/e') {
      const q = text.slice(2).trim().toLowerCase();
      const list = (typeof Shop !== 'undefined') ? Shop.ownedEmotes() : [];
      const em = list.find(e => e.name.toLowerCase() === q || e.id === q || (e.emoji || '') === q);
      if (em) { this.playEmote(em); return; }
      this._log('warn', 'Эмоция не найдена: ' + text + '. Доступные: ' + list.map(e => e.name).join(', '));
      return;
    }
    this.chatLog.push({ name: this.player.name, text });
    this._renderChat();
    for (const pr of this.playerRefs) pr.chatSig.fire(text);
    if (!this.local) {
      try {
        await FirebaseServer.sendChat(this.player.name, text, this.uid);
        this.lastChatTs = Date.now();
        if (Math.random() < 0.2) FirebaseServer.pruneChat();
      } catch (e) { }
    }
  }

  /* ---------- ввод ---------- */
  _initInput() {
    this.keys = new Set();
    this._kd = (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable)) return;
      this.keys.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    };
    this._ku = (e) => { this.keys.delete(e.code); };
    window.addEventListener('keydown', this._kd);
    window.addEventListener('keyup', this._ku);

    let dragging = false, lx = 0, ly = 0;
    this.canvas.addEventListener('mousedown', (e) => { dragging = true; lx = e.clientX; ly = e.clientY; this._chatInput.blur(); });
    window.addEventListener('mouseup', () => { dragging = false; });
    this._mm = (e) => {
      if (!dragging) return;
      this.cam.yaw -= (e.clientX - lx) * 0.008;
      this.cam.pitch = U.clamp(this.cam.pitch + (e.clientY - ly) * 0.006, -0.15, 1.3);
      lx = e.clientX; ly = e.clientY;
    };
    window.addEventListener('mousemove', this._mm);
    this._wh = (e) => {
      e.preventDefault();
      this.cam.dist = U.clamp(this.cam.dist + e.deltaY * 0.03, 6, 80);
    };
    this.canvas.addEventListener('wheel', this._wh, { passive: false });
  }

  /* ---------- сеть ---------- */
  async netTick() {
    if (this.local) return;
    try {
      const players = await FirebaseServer.pollPlayers();
      const now = Date.now();
      const seen = new Set();
      for (const p of players) {
        seen.add(p.uid);
        if (p.uid === this.uid) continue;
        if (p.game !== this.gid) continue;
        let r = this.remote.get(p.uid);
        if (!r) {
          r = {
            name: p.name || 'Игрок', avatar: p.avatar || avatarDefaults(),
            game: p.game, target: { pos: p.pos ? { ...p.pos } : { x: 0, y: 5, z: 0 }, yaw: p.yaw || 0 },
            cur: { pos: p.pos ? { ...p.pos } : { x: 0, y: 5, z: 0 }, yaw: p.yaw || 0 },
            moving: 0, phase: 0, lastSeen: now
          };
          this.remote.set(p.uid, r);
          if (!this.seenPlayers.has(p.uid)) {
            this.seenPlayers.add(p.uid);
            const pr = new PlayerRef(this, { uid: p.uid, name: r.name, avatar: r.avatar });
            this.playerRefs.push(pr);
            this.playerAddedSig.fire(pr);
            this._log('sys', r.name + ' присоединился к игре');
          }
        } else {
          if (p.pos) r.target.pos = { ...p.pos };
          if (p.yaw !== undefined) r.target.yaw = p.yaw;
          r.emote = p.emote || null;
          r.lastSeen = now;
        }
      }
      /* ушедшие */
      for (const [uid, r] of Array.from(this.remote)) {
        if (!seen.has(uid) || now - r.lastSeen > 12000) {
          this.remote.delete(uid);
          const idx = this.playerRefs.findIndex(pr => pr._obj.uid === uid);
          if (idx >= 0) {
            this.playerRemovingSig.fire(this.playerRefs[idx]);
            this.playerRefs.splice(idx, 1);
            this._log('sys', r.name + ' вышел из игры');
          }
          this.seenPlayers.delete(uid);
        }
      }
      this._renderPlayers();
      this._netEl.textContent = '🟢 ' + (players.length + 1) + ' игрок(ов) онлайн';
      this._netEl.className = 'net-badge ok';
    } catch (e) {
      this._netEl.textContent = '🔴 оффлайн';
      this._netEl.className = 'net-badge err';
    }
    try {
      await FirebaseServer.heartbeat(this.uid, {
        name: this.player.name, avatar: this.avatar,
        game: this.gid, status: 'playing',
        pos: { x: +this.player.body.pos.x.toFixed(1), y: +this.player.body.pos.y.toFixed(1), z: +this.player.body.pos.z.toFixed(1) },
        yaw: +this.player.yaw.toFixed(2),
        emote: this._activeEmoteForPresence()
      });
    } catch (e) { }
  }

  async chatTick() {
    if (this.local) return;
    try {
      const msgs = await FirebaseServer.pollChat(this.lastChatTs);
      for (const m of msgs) {
        this.lastChatTs = Math.max(this.lastChatTs, m.t);
        if (m.uid === this.uid) continue; /* своё сообщение уже показано локально */
        if (this.chatLog.some(c => c._key === m.key)) continue;
        m._key = m.key;
        this.chatLog.push(m);
        for (const pr of this.playerRefs) pr.chatSig.fire(m.text);
      }
      this._renderChat();
    } catch (e) { }
  }

  /* ---------- касания ---------- */
  _touchTick() {
    const b = this.player.body;
    /* небольшой запас, чтобы касание срабатывало и когда игрок стоит поверх детали */
    const m = 0.3;
    const bb = {
      minx: b.pos.x - b.size.x / 2 - m, maxx: b.pos.x + b.size.x / 2 + m,
      miny: b.pos.y - b.size.y / 2 - m, maxy: b.pos.y + b.size.y / 2 + m,
      minz: b.pos.z - b.size.z / 2 - m, maxz: b.pos.z + b.size.z / 2 + m
    };
    for (const p of this.world.parts) {
      if (p._fake || !p._touched) continue;
      const hit = this.world.overlaps(bb, this.world.aabb(p));
      let set = this._touching.get(p.id);
      if (!set) { set = new Set(); this._touching.set(p.id, set); }
      if (hit && !set.has(this.uid)) {
        set.add(this.uid);
        p._touched.fire(this.localPlayerRef.char);
      } else if (!hit && set.has(this.uid)) {
        set.delete(this.uid);
      }
    }
    /* чистим удалённые детали */
    if (this._touching.size > this.world.parts.length + 50) this._touching.clear();
  }

  /* ---------- главный цикл ---------- */
  start() {
    if (this.running) return;
    this.running = true;
    this._lastT = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      let dt = (now - this._lastT) / 1000;
      this._lastT = now;
      dt = Math.min(dt, 0.1);
      this._acc += dt;
      const step = 1 / 60;
      let n = 0;
      while (this._acc >= step && n < 5) {
        this._fixedStep(step);
        this._acc -= step;
        n++;
      }
      this._netT += dt; this._chatT += dt; this._hbT += dt;
      if (this._netT > 2.5) { this._netT = 0; this.netTick(); }
      if (this._chatT > 4) { this._chatT = 0; this.chatTick(); }
      this._render(now);
      this._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
    if (!this.local) { this.netTick(); this.chatTick(); }
    this._renderPlayers();
    this._log('sys', 'Игра запущена: ' + this.data.name);
  }

  _fixedStep(dt) {
    /* физика деталей */
    this.world.step(dt);
    /* игрок */
    const b = this.player.body;
    const k = this.keys;
    let ix = 0, iz = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) iz += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) iz -= 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) ix -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) ix += 1;
    const len = Math.hypot(ix, iz);
    const speed = this.localPlayerObj.walkSpeed !== undefined ? this.localPlayerObj.walkSpeed : 16;
    if (len > 0) {
      ix /= len; iz /= len;
      /* направление относительно камеры */
      const cy = Math.cos(this.cam.yaw), sy = Math.sin(this.cam.yaw);
      const wx = ix * cy + iz * sy;
      const wz = -ix * sy + iz * cy;
      const target = { x: wx * speed, z: wz * speed };
      const accel = b.onGround ? 12 : 4;
      b.vel.x = U.lerp(b.vel.x, target.x, Math.min(1, accel * dt));
      b.vel.z = U.lerp(b.vel.z, target.z, Math.min(1, accel * dt));
      this.player.yaw = Math.atan2(wx, wz);
      this.player.moving = Math.min(1, this.player.moving + dt * 6);
    } else {
      if (b.onGround) { b.vel.x *= Math.max(0, 1 - 10 * dt); b.vel.z *= Math.max(0, 1 - 10 * dt); }
      this.player.moving = Math.max(0, this.player.moving - dt * 6);
    }
    if ((k.has('Space')) && b.onGround) {
      b.vel.y = this.localPlayerObj.jumpPower !== undefined ? this.localPlayerObj.jumpPower : 50;
      b.onGround = false;
    }
    b.vel.y += this.world.gravity * dt;
    /* материал под ногами — лёд/песок */
    const under = this.world.queryOverlap({ x: b.pos.x, y: b.pos.y - b.size.y / 2 - 0.2, z: b.pos.z }, { x: 1, y: 0.4, z: 1 });
    b.material = under.length ? under[0].material : 'Plastic';
    this.world.moveBody(b, dt);
    if (b.onGround) this.player.walkPhase += dt * 9 * Math.min(1, Math.hypot(b.vel.x, b.vel.z) / 8);
    /* падение в бездну */
    if (b.pos.y < -60) this.respawnPlayer();

    /* скрипты */
    this.lua.tick(dt);

    /* касания */
    this._touchTick();

    /* синхронизация CharRef */
    this.localPlayerRef.char.syncBoxes(this);
    for (const pr of this.playerRefs) if (pr._obj.uid !== this.uid) pr.char.syncBoxes(this);

    /* интерполяция удалённых игроков */
    for (const [uid, r] of this.remote) {
      const prev = { ...r.cur.pos };
      const kk = 1 - Math.exp(-dt * 8);
      r.cur.pos.x = U.lerp(r.cur.pos.x, r.target.pos.x, kk);
      r.cur.pos.y = U.lerp(r.cur.pos.y, r.target.pos.y, kk);
      r.cur.pos.z = U.lerp(r.cur.pos.z, r.target.pos.z, kk);
      let dyaw = r.target.yaw - r.cur.yaw;
      while (dyaw > Math.PI) dyaw -= 2 * Math.PI;
      while (dyaw < -Math.PI) dyaw += 2 * Math.PI;
      r.cur.yaw += dyaw * kk;
      const dist = Math.hypot(r.cur.pos.x - prev.x, r.cur.pos.z - prev.z);
      r.moving = U.clamp(dist / (dt * 0.1), 0, 1);
      r.phase = (r.phase || 0) + dt * 9 * r.moving;
    }
  }

  _render(now) {
    const canvas = this.canvas;
    const rect = canvas.parentElement.getBoundingClientRect();
    const W = Math.max(320, rect.width), H = Math.max(240, rect.height);
    if (canvas.width !== Math.round(W * devicePixelRatio) || canvas.height !== Math.round(H * devicePixelRatio)) {
      canvas.width = Math.round(W * devicePixelRatio);
      canvas.height = Math.round(H * devicePixelRatio);
      canvas.style.width = W + 'px';
      canvas.style.height = H + 'px';
    }
    const ctx = this.ctx;
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);

    /* камера следует за игроком */
    const b = this.player.body;
    this.cam.target.x = U.lerp(this.cam.target.x, b.pos.x, 0.2);
    this.cam.target.y = U.lerp(this.cam.target.y, b.pos.y + 2.5, 0.2);
    this.cam.target.z = U.lerp(this.cam.target.z, b.pos.z, 0.2);

    const items = gridItems(60, 5, { r: 130, g: 150, b: 190 });
    /* базовая плита */
    items.push({
      box: { min: { x: -60, y: -1, z: -60 }, max: { x: 60, y: 0, z: 60 } },
      color: { r: 0.36, g: 0.42, b: 0.36 }, alpha: 1, outline: false
    });
    for (const p of this.world.parts) {
      if (p._fake) continue;
      items.push({
        box: {
          min: { x: p.pos.x - p.size.x / 2, y: p.pos.y - p.size.y / 2, z: p.pos.z - p.size.z / 2 },
          max: { x: p.pos.x + p.size.x / 2, y: p.pos.y + p.size.y / 2, z: p.pos.z + p.size.z / 2 }
        },
        color: p.color, alpha: 1 - p.transparency,
        outline: p.transparency < 0.5,
        shadow: p.pos.y > 0.5
      });
    }
    /* аватар игрока */
    const myBoxes = buildAvatarBoxes(this.avatar, {
      pos: { x: b.pos.x, y: b.pos.y - b.size.y / 2, z: b.pos.z },
      yaw: this.player.yaw, walk: this.player.moving, phase: this.player.walkPhase,
      pose: this._localPose()
    });
    items.push(...myBoxes);
    const headB = myBoxes.find(x => x.tag === 'head');
    /* удалённые игроки */
    for (const [uid, r] of this.remote) {
      if (r.game !== this.gid) continue;
      let gPose = null;
      if (r.emote && r.emote.moves) {
        const ep = this._getEmotePlayer(r.emote.moves);
        const el = Date.now() / 1000 - (r.emote.t || 0);
        if (el >= 0 && el < ep.dur) gPose = ep.poseAt(el);
      }
      const boxes = buildAvatarBoxes(r.avatar, {
        pos: { x: r.cur.pos.x, y: r.cur.pos.y - 2.5, z: r.cur.pos.z },
        yaw: r.cur.yaw, walk: gPose ? 0 : r.moving, phase: r.phase || 0, alpha: 0.95,
        pose: gPose
      });
      items.push(...boxes);
      const hb = boxes.find(x => x.tag === 'head');
      if (hb) items.push({ text: { p: { x: hb.box.min.x + 1, y: hb.box.max.y + 1.2, z: hb.box.min.z }, str: r.name, size: 13, color: '#fff' } });
    }
    Engine3D.render(ctx, W, H, this.cam, items, { sky: ['#1b2a4a', '#3d5a80'] });
    if (headB) drawAvatarFace(ctx, W, H, this.cam, headB.box, this.player.yaw, this.avatar.face || 'smile', 1);
  }

  dispose() {
    this.running = false;
    cancelAnimationFrame(this._raf);
    window.removeEventListener('keydown', this._kd);
    window.removeEventListener('keyup', this._ku);
    window.removeEventListener('mousemove', this._mm);
    if (!this.local) FirebaseServer.leave(this.uid);
  }

  stop() {
    this.dispose();
    this.onExit();
  }
}

function nat2(name, fn) { return { __native: true, name, fn }; }