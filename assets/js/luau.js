/* ============================================================
   FOGBLOX — luau.js : интерпретатор языка Luau (подмножество).
   Поддержка: переменные, таблицы, функции-замыкания, if/while/for,
   корутины (wait/spawn через JS-генераторы), pcall, метаклассы
   для игровых объектов (workspace, game, Instance.new и т.д.).
   ============================================================ */
'use strict';

class LuaError extends Error {
  constructor(msg) { super(msg); this.lua = true; }
}
class LuauSyntaxError extends Error {
  constructor(msg, line) { super(msg); this.lua = true; this.line = line; }
}
/* множественный возврат */
class MV { constructor(vals) { this.vals = vals; } }
/* сигналы управления */
const BREAK = { __break: true };
class ReturnSig { constructor(vals) { this.vals = vals; } }

/* ---------------- Таблица Lua ---------------- */
let _tableId = 0;
class LuaTable {
  constructor() { this.arr = []; this.map = new Map(); this.id = ++_tableId; }
  static keyOf(k) {
    if (k === null || k === undefined) return 'nilkey';
    const t = typeof k;
    if (t === 'number') return 'n:' + k;
    if (t === 'string') return 's:' + k;
    if (t === 'boolean') return 'b:' + k;
    if (k.id !== undefined) return 'o:' + k.id;
    return 'o:?';
  }
  get(k) {
    if (typeof k === 'number' && Number.isInteger(k) && k >= 1 && k <= 100000) {
      const v = this.arr[k - 1];
      return v === undefined ? null : v;
    }
    const v = this.map.get(LuaTable.keyOf(k));
    return v === undefined ? null : v;
  }
  set(k, v) {
    if (typeof k === 'number' && Number.isInteger(k) && k >= 1 && k <= 100000) {
      if (v === null || v === undefined) this.arr[k - 1] = null;
      else this.arr[k - 1] = v;
      return;
    }
    const key = LuaTable.keyOf(k);
    if (v === null || v === undefined) this.map.delete(key);
    else this.map.set(key, v);
  }
  len() {
    let n = 0;
    while (n < this.arr.length && this.arr[n] !== null && this.arr[n] !== undefined) n++;
    return n;
  }
  /* порядок: целые ключи 1..len, затем ключи map */
  entries() {
    const out = [];
    for (let i = 1; i <= this.len(); i++) out.push([i, this.arr[i - 1]]);
    for (const [k, v] of this.map) if (v !== null && v !== undefined) out.push([LuaTable.unkey(k), v]);
    return out;
  }
  static unkey(k) {
    if (k.startsWith('n:')) return parseFloat(k.slice(2));
    if (k.startsWith('s:')) return k.slice(2);
    if (k.startsWith('b:')) return k.slice(2) === 'true';
    return k;
  }
}

/* ---------------- Лексер ---------------- */
const KEYWORDS = new Set(['local', 'if', 'then', 'else', 'elseif', 'while', 'do', 'for', 'in',
  'function', 'end', 'return', 'break', 'true', 'false', 'nil', 'and', 'or', 'not']);

function lex(src) {
  const toks = [];
  let i = 0, line = 1;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '-' && src[i + 1] === '-') {
      if (src[i + 2] === '[' && src[i + 3] === '[') {
        i += 4;
        while (i < n && !(src[i] === ']' && src[i + 1] === ']')) { if (src[i] === '\n') line++; i++; }
        i += 2; continue;
      }
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      let j = i;
      if (c === '0' && (src[i + 1] === 'x' || src[i + 1] === 'X')) {
        j = i + 2;
        while (j < n && /[0-9a-fA-F]/.test(src[j])) j++;
        toks.push({ t: 'num', v: parseInt(src.slice(i + 2, j), 16), line });
        i = j; continue;
      }
      while (j < n && /[0-9]/.test(src[j])) j++;
      if (src[j] === '.') { j++; while (j < n && /[0-9]/.test(src[j])) j++; }
      if (src[j] === 'e' || src[j] === 'E') {
        let k = j + 1;
        if (src[k] === '+' || src[k] === '-') k++;
        if (/[0-9]/.test(src[k] || '')) { j = k; while (j < n && /[0-9]/.test(src[j])) j++; }
      }
      toks.push({ t: 'num', v: parseFloat(src.slice(i, j)), line });
      i = j; continue;
    }
    if (c === '"' || c === "'") {
      const q = c; let j = i + 1, s = '';
      while (j < n && src[j] !== q) {
        if (src[j] === '\\') {
          const e = src[j + 1];
          if (e === 'n') s += '\n'; else if (e === 't') s += '\t';
          else if (e === 'r') s += '\r'; else s += e;
          j += 2;
        } else { if (src[j] === '\n') line++; s += src[j]; j++; }
      }
      if (j >= n) throw new LuauSyntaxError('незакрытая строка', line);
      toks.push({ t: 'str', v: s, line });
      i = j + 1; continue;
    }
    if (c === '[' && src[i + 1] === '[') {
      i += 2; let s = '';
      while (i < n && !(src[i] === ']' && src[i + 1] === ']')) { if (src[i] === '\n') line++; s += src[i]; i++; }
      i += 2;
      toks.push({ t: 'str', v: s, line });
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < n && /[A-Za-z0-9_]/.test(src[j])) j++;
      const w = src.slice(i, j);
      toks.push(KEYWORDS.has(w) ? { t: 'kw', v: w, line } : { t: 'name', v: w, line });
      i = j; continue;
    }
    const three = src.slice(i, i + 3), two = src.slice(i, i + 2);
    if (three === '...') throw new LuauSyntaxError('... (вариативные аргументы) не поддерживаются', line);
    if (['==', '~=', '<=', '>=', '..'].includes(two)) { toks.push({ t: 'op', v: two, line }); i += 2; continue; }
    if ('+-*/%^#(){}[];:,.=<>'.includes(c)) { toks.push({ t: 'op', v: c, line }); i++; continue; }
    throw new LuauSyntaxError(`неизвестный символ '${c}'`, line);
  }
  toks.push({ t: 'eof', v: null, line });
  return toks;
}

/* ---------------- Парсер ---------------- */
class Parser {
  constructor(toks) { this.toks = toks; this.p = 0; }
  peek(k) { return this.toks[Math.min(this.p + (k || 0), this.toks.length - 1)]; }
  next() { return this.toks[this.p++]; }
  expect(t, v) {
    const tok = this.peek();
    if (tok.t !== t || (v !== undefined && tok.v !== v))
      throw new LuauSyntaxError(`ожидалось '${v || t}', получено '${tok.v ?? tok.t}'`, tok.line);
    return this.next();
  }
  isOp(v, k) { const t = this.peek(k || 0); return t.t === 'op' && t.v === v; }
  isKw(v, k) { const t = this.peek(k || 0); return t.t === 'kw' && t.v === v; }

  parse() {
    const block = this.parseBlock();
    this.expect('eof');
    return block;
  }
  parseBlock() {
    const stats = [];
    for (;;) {
      const t = this.peek();
      if (t.t === 'eof') break;
      if (t.t === 'kw' && ['end', 'else', 'elseif', 'until'].includes(t.v)) break;
      stats.push(this.parseStat());
      if (this.isOp(';')) this.next();
    }
    return { t: 'block', stats };
  }
  parseStat() {
    const t = this.peek();
    if (t.t === 'kw') {
      switch (t.v) {
        case 'local': return this.parseLocal();
        case 'if': return this.parseIf();
        case 'while': return this.parseWhile();
        case 'for': return this.parseFor();
        case 'function': return this.parseFuncStat(false);
        case 'do': {
          this.next();
          const body = this.parseBlock();
          this.expect('kw', 'end');
          return { t: 'do', body };
        }
        case 'break': this.next(); return { t: 'break' };
        case 'return': {
          this.next();
          const exprs = [];
          if (!this.isKw('end') && !this.isOp(';') && this.peek().t !== 'eof') {
            do { exprs.push(this.parseExpr()); } while (this.isOp(',') && (this.next(), true));
          }
          return { t: 'return', exprs };
        }
      }
    }
    /* выражение или присваивание */
    const e = this.parseExpr();
    if (this.isOp('=') || (this.isOp(',') && this._isAssignTarget(e))) {
      const targets = [e];
      while (this.isOp(',')) { this.next(); targets.push(this.parseExpr()); }
      this.expect('op', '=');
      const exprs = [];
      do { exprs.push(this.parseExpr()); } while (this.isOp(',') && (this.next(), true));
      return { t: 'assign', targets, exprs };
    }
    return { t: 'exprstat', expr: e };
  }
  _isAssignTarget(e) { return e.t === 'name' || e.t === 'index'; }
  parseLocal() {
    this.expect('kw', 'local');
    if (this.isKw('function')) {
      this.next();
      const name = this.expect('name').v;
      const fn = this.parseFuncBody();
      return { t: 'funcstmt', target: { kind: 'name', name }, params: fn.params, body: fn.body, isLocal: true };
    }
    const names = [this.expect('name').v];
    while (this.isOp(',')) { this.next(); names.push(this.expect('name').v); }
    let exprs = [];
    if (this.isOp('=')) {
      this.next();
      do { exprs.push(this.parseExpr()); } while (this.isOp(',') && (this.next(), true));
    }
    return { t: 'local', names, exprs };
  }
  parseIf() {
    this.expect('kw', 'if');
    const clauses = [];
    const cond = this.parseExpr();
    this.expect('kw', 'then');
    const body = this.parseBlock();
    clauses.push([cond, body]);
    let els = null;
    while (this.isKw('elseif')) {
      this.next();
      const c = this.parseExpr();
      this.expect('kw', 'then');
      const b = this.parseBlock();
      clauses.push([c, b]);
    }
    if (this.isKw('else')) { this.next(); els = this.parseBlock(); }
    this.expect('kw', 'end');
    return { t: 'if', clauses, els };
  }
  parseWhile() {
    this.expect('kw', 'while');
    const cond = this.parseExpr();
    this.expect('kw', 'do');
    const body = this.parseBlock();
    this.expect('kw', 'end');
    return { t: 'while', cond, body };
  }
  parseFor() {
    this.expect('kw', 'for');
    const name = this.expect('name').v;
    if (this.isOp('=')) {
      this.next();
      const from = this.parseExpr();
      this.expect('op', ',');
      const to = this.parseExpr();
      let step = null;
      if (this.isOp(',')) { this.next(); step = this.parseExpr(); }
      this.expect('kw', 'do');
      const body = this.parseBlock();
      this.expect('kw', 'end');
      return { t: 'for', var: name, from, to, step, body };
    }
    const vars = [name];
    while (this.isOp(',')) { this.next(); vars.push(this.expect('name').v); }
    this.expect('kw', 'in');
    const exprs = [];
    do { exprs.push(this.parseExpr()); } while (this.isOp(',') && (this.next(), true));
    this.expect('kw', 'do');
    const body = this.parseBlock();
    this.expect('kw', 'end');
    return { t: 'forin', vars, exprs, body };
  }
  parseFuncStat(isLocal) {
    this.expect('kw', 'function');
    /* имя: Name | a.b | a:b */
    let target;
    const name = this.expect('name').v;
    target = { kind: 'name', name };
    while (this.isOp('.') || this.isOp(':')) {
      const sep = this.next().v;
      const m = this.expect('name').v;
      if (sep === ':') target = { kind: 'method', obj: target, name: m };
      else target = { kind: 'index', obj: target, key: { t: 'lit', v: m } };
    }
    const fn = this.parseFuncBody();
    return { t: 'funcstmt', target, params: fn.params, body: fn.body, isLocal: !!isLocal };
  }
  parseFuncBody() {
    this.expect('op', '(');
    const params = [];
    if (!this.isOp(')')) {
      do { params.push(this.expect('name').v); } while (this.isOp(',') && (this.next(), true));
    }
    this.expect('op', ')');
    const body = this.parseBlock();
    this.expect('kw', 'end');
    return { params, body };
  }

  /* ------- выражения ------- */
  parseExpr() { return this.parseOr(); }
  parseOr() {
    let a = this.parseAnd();
    while (this.isKw('or')) { this.next(); a = { t: 'bin', op: 'or', a, b: this.parseAnd() }; }
    return a;
  }
  parseAnd() {
    let a = this.parseCmp();
    while (this.isKw('and')) { this.next(); a = { t: 'bin', op: 'and', a, b: this.parseCmp() }; }
    return a;
  }
  parseCmp() {
    let a = this.parseConcat();
    for (;;) {
      const t = this.peek();
      if (t.t === 'op' && ['==', '~=', '<', '>', '<=', '>='].includes(t.v)) {
        this.next();
        a = { t: 'bin', op: t.v, a, b: this.parseConcat() };
      } else if (t.t === 'kw' && t.v === 'not' && this.peek(1).t === 'op' && this.peek(1).v === '~') {
        /* невалидно — пропуск */ break;
      } else break;
    }
    return a;
  }
  parseConcat() {
    let a = this.parseAdd();
    while (this.isOp('..')) { this.next(); a = { t: 'bin', op: '..', a, b: this.parseConcat() }; }
    return a;
  }
  parseAdd() {
    let a = this.parseMul();
    for (;;) {
      if (this.isOp('+')) { this.next(); a = { t: 'bin', op: '+', a, b: this.parseMul() }; }
      else if (this.isOp('-')) { this.next(); a = { t: 'bin', op: '-', a, b: this.parseMul() }; }
      else break;
    }
    return a;
  }
  parseMul() {
    let a = this.parseUnary();
    for (;;) {
      if (this.isOp('*')) { this.next(); a = { t: 'bin', op: '*', a, b: this.parseUnary() }; }
      else if (this.isOp('/')) { this.next(); a = { t: 'bin', op: '/', a, b: this.parseUnary() }; }
      else if (this.isOp('%')) { this.next(); a = { t: 'bin', op: '%', a, b: this.parseUnary() }; }
      else break;
    }
    return a;
  }
  parseUnary() {
    if (this.isKw('not')) { this.next(); return { t: 'un', op: 'not', a: this.parseUnary() }; }
    if (this.isOp('-')) { this.next(); return { t: 'un', op: '-', a: this.parseUnary() }; }
    if (this.isOp('#')) { this.next(); return { t: 'un', op: '#', a: this.parseUnary() }; }
    return this.parsePow();
  }
  parsePow() {
    const a = this.parsePrimary();
    if (this.isOp('^')) { this.next(); return { t: 'bin', op: '^', a, b: this.parseUnary() }; }
    return a;
  }
  parsePrimary() {
    const t = this.peek();
    if (t.t === 'num') { this.next(); return { t: 'lit', v: t.v }; }
    if (t.t === 'str') { this.next(); return { t: 'lit', v: t.v }; }
    if (t.t === 'kw' && (t.v === 'true' || t.v === 'false')) { this.next(); return { t: 'lit', v: t.v === 'true' }; }
    if (t.t === 'kw' && t.v === 'nil') { this.next(); return { t: 'lit', v: null }; }
    if (t.t === 'name') { this.next(); return this.parseSuffix({ t: 'name', n: t.v }); }
    if (t.t === 'op' && t.v === '(') {
      this.next();
      const e = this.parseExpr();
      this.expect('op', ')');
      return this.parseSuffix(e);
    }
    if (t.t === 'op' && t.v === '{') return this.parseTable();
    if (t.t === 'kw' && t.v === 'function') {
      this.next();
      const fn = this.parseFuncBody();
      return { t: 'func', params: fn.params, body: fn.body };
    }
    throw new LuauSyntaxError(`неожиданный токен '${t.v ?? t.t}'`, t.line);
  }
  parseTable() {
    this.expect('op', '{');
    const arr = [], hash = [];
    while (!this.isOp('}')) {
      if (this.isOp('[')) {
        this.next();
        const k = this.parseExpr();
        this.expect('op', ']');
        this.expect('op', '=');
        const v = this.parseExpr();
        hash.push([k, v]);
      } else if (this.peek().t === 'name' && this.peek(1).t === 'op' && this.peek(1).v === '=') {
        const k = this.next().v;
        this.next();
        const v = this.parseExpr();
        hash.push([{ t: 'lit', v: k }, v]);
      } else {
        arr.push(this.parseExpr());
      }
      if (this.isOp(',') || this.isOp(';')) this.next();
      else break;
    }
    this.expect('op', '}');
    return { t: 'table', arr, hash };
  }
  parseSuffix(base) {
    let e = base;
    for (;;) {
      if (this.isOp('.')) {
        this.next();
        const name = this.expect('name').v;
        e = { t: 'index', o: e, k: { t: 'lit', v: name } };
      } else if (this.isOp('[')) {
        this.next();
        const k = this.parseExpr();
        this.expect('op', ']');
        e = { t: 'index', o: e, k };
      } else if (this.isOp(':')) {
        this.next();
        const name = this.expect('name').v;
        const args = this.parseArgs();
        e = { t: 'call', callee: { kind: 'method', obj: e, name }, args };
      } else if (this.isOp('(') || this.isOp('{') || this.isOp("'") || this.isOp('"') || this.peek().t === 'str' || this.peek().t === 'num') {
        const args = this.parseArgs();
        e = { t: 'call', callee: { kind: 'expr', fn: e }, args };
      } else break;
    }
    return e;
  }
  parseArgs() {
    this.expect('op', '(');
    const args = [];
    if (!this.isOp(')')) {
      do { args.push(this.parseExpr()); } while (this.isOp(',') && (this.next(), true));
    }
    this.expect('op', ')');
    return args;
  }
}

function luauParse(code) { return new Parser(lex(code)).parse(); }

/* ---------------- Окружение (область видимости) ---------------- */
class Env {
  constructor(parent) { this.vars = new Map(); this.parent = parent || null; }
  lookup(name) {
    let e = this;
    while (e) { if (e.vars.has(name)) return e; e = e.parent; }
    return null;
  }
  get(name) {
    const e = this.lookup(name);
    if (!e) throw new LuaError(`попытка обратиться к необъявленной переменной '${name}'`);
    return e.vars.get(name);
  }
  setExisting(name, v) {
    const e = this.lookup(name);
    if (e) { e.vars.set(name, v); return true; }
    return false;
  }
  setGlobal(name, v) {
    let e = this;
    while (e.parent) e = e.parent;
    e.vars.set(name, v);
  }
}

/* ---------------- Интерпретатор ---------------- */
class Luau {
  constructor(rt) {
    this.rt = rt;
    this.depth = 0;
  }
  budget() {
    if (--this.rt._budget < 0)
      throw new LuaError('скрипт превысил лимит времени за кадр (возможно, бесконечный цикл)');
  }

  *runChunk(block) {
    try {
      yield* this.execBlock(block, this.rt.env);
    } catch (e) {
      if (e instanceof ReturnSig) return;
      throw e;
    }
  }

  *execBlock(block, env) {
    for (const st of block.stats) yield* this.execStat(st, env);
  }

  *execStat(st, env) {
    this.budget();
    switch (st.t) {
      case 'exprstat': {
        yield* this.evalExpr(st.expr, env);
        return;
      }
      case 'local': {
        const vals = [];
        for (let i = 0; i < st.exprs.length; i++) vals.push(yield* this.evalExpr(st.exprs[i], env));
        this._expandLast(vals);
        for (let i = 0; i < st.names.length; i++) env.vars.set(st.names[i], vals[i] !== undefined ? vals[i] : null);
        return;
      }
      case 'assign': {
        const vals = [];
        for (const e of st.exprs) vals.push(yield* this.evalExpr(e, env));
        this._expandLast(vals);
        for (let i = 0; i < st.targets.length; i++) {
          const v = vals[i] !== undefined ? vals[i] : null;
          yield* this.assignTo(st.targets[i], v, env);
        }
        return;
      }
      case 'if': {
        for (const [cond, body] of st.clauses) {
          if (this._truthy(yield* this.evalExpr(cond, env))) { yield* this.execBlock(body, new Env(env)); return; }
        }
        if (st.els) yield* this.execBlock(st.els, new Env(env));
        return;
      }
      case 'while': {
        for (;;) {
          if (!this._truthy(yield* this.evalExpr(st.cond, env))) break;
          try { yield* this.execBlock(st.body, new Env(env)); }
          catch (e) { if (e === BREAK) break; throw e; }
        }
        return;
      }
      case 'for': {
        const from = this._num(yield* this.evalExpr(st.from, env));
        const to = this._num(yield* this.evalExpr(st.to, env));
        const step = st.step ? this._num(yield* this.evalExpr(st.step, env)) : 1;
        if (step === 0) throw new LuaError('шаг числового цикла не может быть 0');
        let i = from, guard = 0;
        for (;;) {
          const ok = step > 0 ? i <= to : i >= to;
          if (!ok) break;
          if (++guard > 5e7) throw new LuaError('цикл слишком длинный');
          const e2 = new Env(env);
          e2.vars.set(st.var, i);
          try { yield* this.execBlock(st.body, e2); }
          catch (e) { if (e === BREAK) break; throw e; }
          i += step;
        }
        return;
      }
      case 'forin': {
        const tri = [];
        for (const e of st.exprs) tri.push(yield* this.evalExpr(e, env));
        this._expandLast(tri);
        const f = tri[0], s = tri[1], c0 = tri[2];
        const callable = f && (f.__native || f.__lua || typeof f.luaCall === 'function' || typeof f === 'function');
        if (!callable) throw new LuaError('в for ... in ожидается функция-итератор');
        let ctrl = c0 === undefined ? null : c0;
        for (;;) {
          const r = yield* this.callValue(f, [s, ctrl]);
          let nextCtrl, results;
          if (r instanceof MV) { results = r.vals.slice(1); nextCtrl = r.vals[0]; }
          else { results = [r]; nextCtrl = r; }
          if (nextCtrl === null || nextCtrl === false || nextCtrl === undefined) break;
          const e2 = new Env(env);
          for (let i = 0; i < st.vars.length; i++) e2.vars.set(st.vars[i], results[i] !== undefined ? results[i] : null);
          try { yield* this.execBlock(st.body, e2); }
          catch (e) { if (e === BREAK) break; throw e; }
          ctrl = nextCtrl;
        }
        return;
      }
      case 'do': {
        yield* this.execBlock(st.body, new Env(env));
        return;
      }
      case 'break': {
        throw BREAK;
        /* eslint-disable no-unreachable */
      }
      case 'return': {
        const vals = [];
        for (const e of st.exprs) vals.push(yield* this.evalExpr(e, env));
        this._expandLast(vals);
        throw new ReturnSig(vals);
      }
      case 'funcstmt': {
        const fn = { __lua: true, params: st.params, body: st.body, env };
        if (st.target.kind === 'name') {
          if (st.isLocal) env.vars.set(st.target.name, fn);
          else {
            if (!env.setExisting(st.target.name, fn)) env.setGlobal(st.target.name, fn);
          }
        } else {
          /* container: a.b = function() ... | a.b:c() ... */
          const obj = this._evalTargetRef(st.target.obj, env);
          if (st.target.kind === 'index') {
            this._setIndex(obj, st.target.key.v, fn);
          } else {
            /* метод: объект получает self первым аргументом */
            const selfFn = { __lua: true, params: ['self', ...st.params], body: st.body, env };
            this._setIndex(obj, st.target.name, selfFn);
          }
        }
        return;
      }
    }
  }

  /* вычислить значение по "цели" из парсера: {kind:'name'} | {kind:'index', obj, key} */
  _evalTargetRef(node, env) {
    if (node.kind === 'name') return env.get(node.name);
    if (node.kind === 'index') {
      const o = this._evalTargetRef(node.obj, env);
      return this._getIndex(o, node.key.v);
    }
    throw new LuaError('некорректная цель присваивания');
  }

  *assignTo(target, v, env) {
    if (target.t === 'name') {
      if (!env.setExisting(target.n, v)) env.setGlobal(target.n, v);
      return;
    }
    if (target.t === 'index') {
      const o = yield* this.evalExpr(target.o, env);
      const k = yield* this.evalExpr(target.k, env);
      this._setIndex(o, k, v);
      return;
    }
    throw new LuaError('нельзя присвоить значение сюда');
  }

  _setIndex(obj, k, v) {
    if (obj === null || obj === undefined)
      throw new LuaError('попытка проиндексировать nil');
    if (obj instanceof LuaTable) { obj.set(k, v); return; }
    if (typeof obj.luaSet === 'function') { obj.luaSet(typeof k === 'string' ? k : this.luaToString(k), v); return; }
    if (typeof obj === 'string') throw new LuaError('нельзя изменять строку');
    throw new LuaError('не поддерживается: index assignment на ' + this.luaType(obj));
  }

  _truthy(v) { return !(v === null || v === undefined || v === false); }

  _expandLast(vals) {
    const last = vals[vals.length - 1];
    if (last instanceof MV) {
      const repl = last.vals;
      vals.length = vals.length - 1;
      for (const v of repl) vals.push(v);
    }
  }

  *evalExpr(e, env) {
    this.budget();
    switch (e.t) {
      case 'lit': return e.v;
      case 'name': return env.get(e.n);
      case 'index': {
        const o = yield* this.evalExpr(e.o, env);
        const k = yield* this.evalExpr(e.k, env);
        return this._getIndex(o, k);
      }
      case 'un': {
        const a = yield* this.evalExpr(e.a, env);
        if (e.op === 'not') return !this._truthy(a);
        if (e.op === '-') return -this._num(a);
        if (e.op === '#') {
          if (typeof a === 'string') return a.length;
          if (a instanceof LuaTable) return a.len();
          if (a && typeof a.luaLen === 'function') return a.luaLen();
          throw new LuaError('нельзя применить # к ' + this.luaType(a));
        }
        return a;
      }
      case 'bin': {
        if (e.op === 'and') {
          const a = yield* this.evalExpr(e.a, env);
          return this._truthy(a) ? (yield* this.evalExpr(e.b, env)) : a;
        }
        if (e.op === 'or') {
          const a = yield* this.evalExpr(e.a, env);
          return this._truthy(a) ? a : (yield* this.evalExpr(e.b, env));
        }
        const a = yield* this.evalExpr(e.a, env);
        const b = yield* this.evalExpr(e.b, env);
        return this._binop(e.op, a, b);
      }
      case 'table': {
        const t = new LuaTable();
        for (let i = 0; i < e.arr.length; i++) {
          const v = yield* this.evalExpr(e.arr[i], env);
          t.set(i + 1, v);
        }
        for (const [k, v] of e.hash) {
          const kv = yield* this.evalExpr(k, env);
          const vv = yield* this.evalExpr(v, env);
          t.set(kv, vv);
        }
        return t;
      }
      case 'func': {
        return { __lua: true, params: e.params, body: e.body, env };
      }
      case 'call': {
        let fn, selfArg = null;
        if (e.callee.kind === 'method') {
          const obj = yield* this.evalExpr(e.callee.obj, env);
          const name = e.callee.name;
          fn = this._getIndex(obj, name);
          selfArg = obj;
        } else {
          fn = yield* this.evalExpr(e.callee.fn, env);
        }
        const args = [];
        for (const a of e.args) args.push(yield* this.evalExpr(a, env));
        this._expandLast(args);
        if (selfArg !== null) args.unshift(selfArg);
        return yield* this.callValue(fn, args);
      }
    }
    throw new LuaError('неизвестное выражение');
  }

  _getIndex(o, k) {
    if (o === null || o === undefined)
      throw new LuaError(`попытка обратиться к полю nil`);
    if (o instanceof LuaTable) return o.get(k);
    if (typeof o === 'string') {
      if (typeof k === 'number' && Number.isInteger(k)) {
        const ch = o[k - 1];
        return ch === undefined ? null : ch;
      }
      return null;
    }
    if (typeof o.luaGet === 'function') return o.luaGet(typeof k === 'string' ? k : this.luaToString(k));
    throw new LuaError('не поддерживается: доступ к полю "' + this.luaToString(k) + '" у ' + this.luaType(o) +
      (o && o.constructor && o.constructor.name ? ' (' + o.constructor.name + ')' : ''));
  }

  _binop(op, a, b) {
    switch (op) {
      case '+': return this._num(a) + this._num(b);
      case '-': return this._num(a) - this._num(b);
      case '*': return this._num(a) * this._num(b);
      case '/': return this._num(a) / this._num(b);
      case '%': return ((this._num(a) % this._num(b)) + Math.abs(this._num(b))) % Math.abs(this._num(b));
      case '^': return Math.pow(this._num(a), this._num(b));
      case '..': {
        if (typeof a !== 'string' && typeof a !== 'number') throw new LuaError("попытка склеить ('..') значение типа " + this.luaType(a));
        if (typeof b !== 'string' && typeof b !== 'number') throw new LuaError("попытка склеить ('..') значение типа " + this.luaType(b));
        return this.luaToString(a) + this.luaToString(b);
      }
      case '==': return this._equals(a, b);
      case '~=': return !this._equals(a, b);
      case '<': case '>': case '<=': case '>=': {
        if (typeof a === 'number' && typeof b === 'number') { /* ok */ }
        else if (typeof a === 'string' && typeof b === 'string') { /* ok */ }
        else if (typeof a === 'number' && typeof b === 'string' && isFinite(parseFloat(b)) && b.trim() !== '') { b = parseFloat(b); }
        else if (typeof b === 'number' && typeof a === 'string' && isFinite(parseFloat(a)) && a.trim() !== '') { a = parseFloat(a); }
        else throw new LuaError('нельзя сравнивать ' + this.luaType(a) + ' и ' + this.luaType(b));
        if (op === '<') return a < b;
        if (op === '>') return a > b;
        if (op === '<=') return a <= b;
        return a >= b;
      }
    }
    throw new LuaError('неизвестная операция ' + op);
  }

  _equals(a, b) {
    if (a === null || a === undefined) return b === null || b === undefined;
    if (b === null || b === undefined) return false;
    if (a instanceof MV || b instanceof MV) return false;
    if (typeof a === 'number' && typeof b === 'number') return a === b;
    if (typeof a === 'string' || typeof b === 'string') return a === b; /* без числовой конверсии для == */
    return a === b;
  }

  _num(v) {
    if (typeof v === 'number') return v;
    if (typeof v === 'string') {
      const n = parseFloat(v.trim());
      if (isFinite(n) && v.trim() !== '') return n;
    }
    throw new LuaError('ожидалось число, получено ' + this.luaType(v));
  }

  *callValue(fn, args) {
    if (fn === null || fn === undefined)
      throw new LuaError('попытка вызвать nil');
    /* нативные функции */
    if (fn.__native) {
      if (fn.yield === 'wait') {
        const secs = args.length ? this._num(args[0]) : 0;
        return yield { kind: 'wait', secs: Math.max(0, secs) };
      }
      if (fn.yield === 'spawn') {
        if (!args.length) throw new LuaError('spawn() требует функцию');
        return yield { kind: 'spawn', fn: args[0] };
      }
      if (fn.yield === 'delay') {
        if (args.length < 2) throw new LuaError('delay(t, f) требует время и функцию');
        return yield { kind: 'delay', secs: Math.max(0, this._num(args[0])), fn: args[1] };
      }
      if (fn.name === 'pcall') return yield* this._pcall(args);
      const r = fn.fn(args, this.rt, this);
      return r === undefined ? null : r;
    }
    if (fn.__lua) {
      if (++this.depth > 180) { this.depth--; throw new LuaError('переполнение стека вызовов'); }
      try {
        const fenv = new Env(fn.env);
        for (let i = 0; i < fn.params.length; i++) fenv.vars.set(fn.params[i], args[i] !== undefined ? args[i] : null);
        let ret;
        try {
          yield* this.execBlock(fn.body, fenv);
        } catch (e) {
          if (e instanceof ReturnSig) ret = e.vals;
          else throw e;
        }
        if (!ret) return null;
        if (ret.length === 1) return ret[0];
        return new MV(ret);
      } finally { this.depth--; }
    }
    /* host-объект с методом */
    if (typeof fn.luaCall === 'function') {
      const r = fn.luaCall(fn.__luaMethodName || '', args);
      return r === undefined ? null : r;
    }
    throw new LuaError('попытка вызвать ' + this.luaType(fn));
  }

  *_pcall(args) {
    if (!args.length) throw new LuaError('pcall() требует функцию');
    const f = args[0], rest = args.slice(1);
    const sub = this._makeCallIter(f, rest);
    let pending;
    try { pending = sub.next(); }
    catch (e) {
      if (e instanceof LuaError) return new MV([false, e.message]);
      throw e;
    }
    for (;;) {
      if (pending.done) {
        const v = pending.value;
        const vals = v instanceof MV ? v.vals : [v === undefined ? null : v];
        return new MV([true, ...vals]);
      }
      const back = yield pending.value; /* wait — пробрасываем наверх */
      try { pending = sub.next(back); }
      catch (e) {
        if (e instanceof LuaError) return new MV([false, e.message]);
        throw e;
      }
    }
  }

  _makeCallIter(fn, args) {
    /* обёртка-генератор для вызова (для pcall) */
    const gen = this.callValue(fn, args);
    return {
      next: (v) => gen.next(v)
    };
  }

  luaType(v) {
    if (v === null || v === undefined) return 'nil';
    if (typeof v === 'boolean') return 'boolean';
    if (typeof v === 'number') return 'number';
    if (typeof v === 'string') return 'string';
    if (v instanceof LuaTable) return 'table';
    if (v.__native || v.__lua) return 'function';
    if (v.luaType && typeof v.luaType === 'function') return v.luaType();
    return 'userdata';
  }

  luaToString(v) {
    if (v === null || v === undefined) return 'nil';
    if (typeof v === 'string') return v;
    if (typeof v === 'number') return U.fmtNum(v);
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    if (v instanceof LuaTable) return 'table: 0x' + v.id.toString(16);
    if (v.__lua) return 'function: 0x' + (Math.random() * 1e9 | 0).toString(16);
    if (v.__native) return 'function: native (' + (v.name || '?') + ')';
    if (v.luaToString) return v.luaToString();
    return String(v);
  }
}

/* ---------------- Базовая библиотека ---------------- */
function nat(name, fn, opts) {
  return Object.assign({ __native: true, name, fn }, opts || {});
}

function buildCoreLib(rt) {
  const g = {};
  const lua = rt.lua;

  g.print = nat('print', (args) => { rt.hooks.onPrint(args.map(a => rt.lua.luaToString(a))); });
  g.warn = nat('warn', (args) => { rt.hooks.onWarn(args.map(a => rt.lua.luaToString(a))); });
  g.tick = nat('tick', () => rt.now);
  g.time = nat('time', () => rt.now);
  g.wait = nat('wait', () => { }, { yield: 'wait' });
  g.spawn = nat('spawn', () => { }, { yield: 'spawn' });
  g.delay = nat('delay', () => { }, { yield: 'delay' });
  g.error = nat('error', (args) => { throw new LuaError(rt.lua.luaToString(args[0] === undefined ? 'ошибка' : args[0])); });
  g.assert = nat('assert', (args) => {
    if (!rt.lua._truthy(args[0])) throw new LuaError(rt.lua.luaToString(args.length > 1 ? args[1] : 'assertion failed!'));
    return args[0];
  });
  g.tonumber = nat('tonumber', (args) => {
    const v = args[0];
    if (typeof v === 'number') return v;
    if (typeof v === 'string') { const n = parseFloat(v.trim()); return isFinite(n) && v.trim() !== '' ? n : null; }
    return null;
  });
  g.tostring = nat('tostring', (args) => rt.lua.luaToString(args[0]));
  g.typeof = nat('typeof', (args) => rt.lua.luaType(args[0]));
  g.pcall = nat('pcall', () => { }, {}); /* обрабатывается специально в callValue */

  /* pairs / ipairs */
  function iterOver(t, mode) {
    if (!(t instanceof LuaTable)) throw new LuaError('ожидалась таблица');
    let list;
    if (mode === 'ipairs') {
      list = [];
      for (let i = 1; i <= t.len(); i++) list.push([i, t.arr[i - 1]]);
    } else {
      list = t.entries();
    }
    const iter = nat('iter', (args) => {
      const idx = args[1] === null || args[1] === undefined ? 0 : rt.lua._num(args[1]);
      if (idx >= list.length) return null;
      return new MV([idx + 1, list[idx][0], list[idx][1]]);
    });
    return new MV([iter, t, null]);
  }
  g.pairs = nat('pairs', (args) => iterOver(args[0], 'pairs'));
  g.ipairs = nat('ipairs', (args) => iterOver(args[0], 'ipairs'));
  g.next = nat('next', (args) => {
    const t = args[0];
    if (!(t instanceof LuaTable)) throw new LuaError('next() требует таблицу');
    const list = t.entries();
    const k = args[1];
    let idx = 0;
    if (k !== null && k !== undefined) {
      idx = -1;
      for (let i = 0; i < list.length; i++) if (rt.lua._equals(list[i][0], k)) { idx = i; break; }
      idx++;
    }
    if (idx >= list.length) return null;
    return new MV([list[idx][0], list[idx][1]]);
  });

  /* math */
  const math = new LuaTable();
  const M = {
    floor: Math.floor, ceil: Math.ceil, abs: Math.abs, sqrt: Math.sqrt,
    sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos,
    atan: Math.atan, exp: Math.exp, pow: (a, b) => Math.pow(a, b), fmod: (a, b) => a % b,
    rad: (d) => d * Math.PI / 180, deg: (r) => r * 180 / Math.PI,
    max: (...a) => Math.max(...a), min: (...a) => Math.min(...a),
    random: (a, b) => {
      if (a === undefined) return Math.random();
      if (b === undefined) return Math.floor(Math.random() * a) + 1;
      return a + Math.floor(Math.random() * (b - a + 1));
    },
    round: (x) => Math.round(x), sign: Math.sign, log: Math.log, log10: Math.log10
  };
  for (const k in M) math.set(k, nat('math.' + k, (args) => M[k](...args.map(x => rt.lua._num(x)))));
  math.set('pi', Math.PI);
  math.set('huge', Infinity);
  g.math = math;

  /* string */
  const str = new LuaTable();
  const S = {
    upper: (s) => s.toUpperCase(),
    lower: (s) => s.toLowerCase(),
    sub: (s, i, j) => {
      i = rt.lua._num(i); j = j === undefined ? -1 : rt.lua._num(j);
      if (i < 0) i = Math.max(1, s.length + i + 1);
      if (j < 0) j = s.length + j + 1; else j = Math.min(j, s.length);
      return s.slice(i - 1, j);
    },
    rep: (s, n, sep) => { n = rt.lua._num(n); return sep ? Array(n).fill(s).join(sep) : s.repeat(Math.max(0, n)); },
    len: (s) => s.length,
    find: (s, sub, init) => {
      const i = s.indexOf(sub, init ? rt.lua._num(init) - 1 : 0);
      return i < 0 ? null : i + 1;
    },
    split: (s, sep) => s.split(sep === undefined ? ',' : sep),
    format: (fmt, ...args) => {
      let ai = 0;
      return String(fmt).replace(/%[dsf]/g, (m) => {
        const a = args[ai++];
        if (m === '%d') return String(Math.round(rt.lua._num(a)));
        if (m === '%f') return rt.lua._num(a).toFixed(2);
        return rt.lua.luaToString(a);
      });
    },
    byte: (s, i) => (s.charCodeAt((i ? rt.lua._num(i) : 1) - 1)),
    char: (...codes) => String.fromCharCode(...codes.map(c => rt.lua._num(c)))
  };
  for (const k in S) str.set(k, nat('string.' + k, (args) => S[k](rt.lua.luaToString(args[0]), ...args.slice(1))));
  g.string = str;

  /* table */
  const tbl = new LuaTable();
  tbl.set('insert', nat('table.insert', (args) => {
    const t = args[0];
    if (!(t instanceof LuaTable)) throw new LuaError('table.insert требует таблицу');
    if (args.length >= 3) {
      const pos = rt.lua._num(args[1]);
      t.arr.splice(pos - 1, 0, args[2]);
    } else t.set(t.len() + 1, args[1]);
    return null;
  }));
  tbl.set('remove', nat('table.remove', (args) => {
    const t = args[0];
    if (!(t instanceof LuaTable)) throw new LuaError('table.remove требует таблицу');
    const pos = args.length >= 2 ? rt.lua._num(args[1]) : t.len();
    if (pos < 1 || pos > t.len()) return null;
    const v = t.arr[pos - 1];
    t.arr.splice(pos - 1, 1);
    return v === undefined ? null : v;
  }));
  tbl.set('concat', nat('table.concat', (args) => {
    const t = args[0], sep = args.length > 1 ? rt.lua.luaToString(args[1]) : '';
    const parts = [];
    for (let i = 1; i <= t.len(); i++) parts.push(rt.lua.luaToString(t.arr[i - 1]));
    return parts.join(sep);
  }));
  tbl.set('sort', nat('table.sort', (args) => {
    const t = args[0];
    const cmpFn = args[1];
    const list = [];
    for (let i = 1; i <= t.len(); i++) list.push(t.arr[i - 1]);
    if (cmpFn) {
      list.sort((a, b) => rt.lua._truthy(runSync(cmpFn, [a, b], rt)) ? -1 : 1);
    } else {
      list.sort((a, b) => {
        if (typeof a === 'number' && typeof b === 'number') return a - b;
        return String(a) < String(b) ? -1 : 1;
      });
    }
    for (let i = 0; i < list.length; i++) t.arr[i] = list[i];
    return null;
  }));
  g.table = tbl;

  function runSync(fn, args, rtRef) {
    /* синхронный запуск для table.sort (без wait внутри) */
    const it = rtRef.lua._makeCallIter(fn, args);
    let r;
    try { r = it.next(); } catch (e) { if (e instanceof LuaError) return null; throw e; }
    while (!r.done) {
      if (r.value && r.value.kind === 'wait') throw new LuaError('wait() внутри table.sort не поддерживается');
      try { r = it.next(); } catch (e) { if (e instanceof LuaError) return null; throw e; }
    }
    const v = r.value;
    return v instanceof MV ? v.vals[0] : v;
  }

  return g;
}

/* ---------------- Runtime: потоки, таймеры ---------------- */
class LuauRuntime {
  constructor(code, opts) {
    opts = opts || {};
    this.hooks = Object.assign({
      onPrint: (args) => console.log(...args),
      onWarn: (args) => console.warn(...args),
      onError: (msg) => console.error('[Lua error]', msg)
    }, opts.hooks || {});
    this.budgetPerTick = opts.budget || 500000;
    this.maxThreads = opts.maxThreads || 64;
    this.now = 0;
    this._budget = this.budgetPerTick;

    this.lua = new Luau(this);
    this.env = new Env(null);
    const core = buildCoreLib(this);
    for (const k in core) this.env.vars.set(k, core[k]);
    if (opts.globals) for (const k in opts.globals) this.env.vars.set(k, opts.globals[k]);

    this.threads = [];
    this.timers = [];
    this.finished = false;

    this.ast = null;
    this.syntaxError = null;
    try {
      this.ast = luauParse(code);
    } catch (e) {
      this.syntaxError = e;
    }
  }

  get hasErrors() { return !!this.syntaxError; }

  start() {
    if (this.syntaxError) return false;
    const th = this._newThread();
    th.it = this.lua.runChunk(this.ast);
    this.threads.push(th);
    this._pump(th);
    return true;
  }

  _newThread() {
    if (this.threads.filter(t => t.alive).length >= this.maxThreads) {
      this.hooks.onError('слишком много одновременных скриптов (лимит ' + this.maxThreads + ')');
      return null;
    }
    return { it: null, alive: true, name: 'thread' };
  }

  /* запустить функцию из host-кода (события и т.п.) */
  spawnFunction(fn, args) {
    if (this.syntaxError) return;
    const th = this._newThread();
    if (!th) return;
    th.it = this.lua.callValue(fn, args || []);
    this.threads.push(th);
    this._pump(th);
  }

  *_wrapCall(fn, args) {
    return yield* this.lua.callValue(fn, args);
  }

  _pump(th) {
    this._budget = this.budgetPerTick;
    for (;;) {
      let r;
      try {
        r = th.it.next();
      } catch (e) {
        th.alive = false;
        if (e instanceof LuaError || e instanceof ReturnSig) {
          if (!(e instanceof ReturnSig)) this.hooks.onError(e.message);
        } else {
          this.hooks.onError('внутренняя ошибка интерпретатора: ' + (e && e.message || e));
          if (e && e.stack) console.error(e);
        }
        return;
      }
      if (r.done) { th.alive = false; return; }
      const eff = r.value;
      if (eff && eff.kind === 'wait') {
        this.timers.push({ time: this.now + Math.max(eff.secs, 0.0005), th });
        return;
      }
      if (eff && eff.kind === 'spawn') {
        const th2 = this._newThread();
        if (th2) {
          th2.it = this.lua.callValue(eff.fn, []);
          this.threads.push(th2);
          this._pump(th2);
        }
        continue;
      }
      if (eff && eff.kind === 'delay') {
        const th2 = this._newThread();
        if (th2) {
          th2.it = this.lua.callValue(eff.fn, []);
          th2.alive = true;
          this.timers.push({ time: this.now + Math.max(eff.secs, 0.0005), th: th2, deferred: true });
        }
        continue;
      }
      /* неожиданный yield — продолжаем */
    }
  }

  tick(dt) {
    this.now += dt;
    this.threads = this.threads.filter(t => t.alive || this.timers.some(tm => tm.th === t));
    const due = [];
    this.timers = this.timers.filter(tm => {
      if (tm.time <= this.now) { due.push(tm); return false; }
      return true;
    });
    for (const tm of due) {
      const th = tm.th;
      if (!th.alive) continue;
      if (tm.deferred) { this.threads.push(th); }
      this._pump(th);
    }
    if (!this.threads.some(t => t.alive) && !this.timers.length) this.finished = true;
  }

  get activeThreads() { return this.threads.filter(t => t.alive).length; }
}

/* Удобная обёртка для studio/game */
const LuauLib = {
  compile(code) {
    try { luauParse(code); return { ok: true }; }
    catch (e) {
      return { ok: false, message: e.message, line: e.line || 0 };
    }
  },
  Runtime: LuauRuntime
};