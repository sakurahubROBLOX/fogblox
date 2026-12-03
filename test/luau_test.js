/* Тест интерпретатора Luau (запуск: node test/luau_test.js) */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

/* загрузим util.js и luau.js в общую глобальную область (они браузерные, но без DOM) */
vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', 'util.js'), 'utf8'), { filename: 'util.js' });
vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', 'luau.js'), 'utf8'), { filename: 'luau.js' });

let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  ok  -', name); }
  else { failed++; console.log('  FAIL-', name, extra !== undefined ? JSON.stringify(extra) : ''); }
}

function run(code, opts) {
  opts = opts || {};
  const out = [];
  const errs = [];
  const rt = new LuauRuntime(code, {
    globals: opts.globals || {},
    hooks: {
      onPrint: (a) => out.push(a.join(' ')),
      onWarn: (a) => out.push('WARN ' + a.join(' ')),
      onError: (m) => errs.push(m)
    }
  });
  if (rt.syntaxError) return { out, errs, syntax: rt.syntaxError.message + ' (строка ' + rt.syntaxError.line + ')', rt };
  rt.start();
  /* прокрутим время для wait/spawn */
  for (let i = 0; i < 2000 && !rt.finished; i++) rt.tick(1 / 60);
  return { out, errs, rt };
}

console.log('== базовый язык ==');
{
  const r = run(`
    local a = 10
    local b = 3
    print(a + b, a - b, a * b, a / b, a % b, a ^ b)
    print("sum=" .. a + b)
    local s = "Fog" .. "blox"
    print(s, #s)
    if a > 5 and b < 5 then print("yes") else print("no") end
    for i = 1, 5 do if i == 3 then print("three") end end
    local t = {10, 20, 30}
    for i, v in ipairs(t) do print(i, v) end
    local d = {name = "Bob", age = 8}
    d.age = d.age + 1
    print(d.name, d.age)
    while a > 7 do a = a - 2 end
    print(a)
  `);
  check('арифметика', r.out[0] === '13 7 30 3.33333333333 1 1000', r.out[0]);
  check('конкатенация с приоритетом', r.out[1] === 'sum=13', r.out[1]);
  check('строки', r.out[2] === 'Fogblox 7', r.out[2]);
  check('if/and', r.out[3] === 'yes', r.out[3]);
  check('цикл for', r.out[4] === 'three', r.out[4]);
  check('ipairs', r.out.slice(5, 8).join('|') === '1 10|2 20|3 30', r.out.slice(5, 8));
  check('таблицы-словари', r.out[8] === 'Bob 9', r.out[8]);
  check('while', r.out[9] === '6', r.out[9]);
  check('без ошибок', r.errs.length === 0, r.errs);
}

console.log('== функции и замыкания ==');
{
  const r = run(`
    function fib(n)
      if n < 2 then return n end
      return fib(n - 1) + fib(n - 2)
    end
    print(fib(10))
    local function counter()
      local c = 0
      return function()
        c = c + 1
        return c
      end
    end
    local inc = counter()
    inc(); inc()
    print(inc())
    local obj = {v = 5}
    function obj:get() return self.v * 2 end
    print(obj:get())
    print(math.floor(3.7), math.max(1, 9, 4), math.random(1, 1) == 1)
    print(string.upper("abc"), string.sub("hello", 2, 4), string.rep("ab", 2))
    print(table.concat({1,2,3}, "-"))
    local t = {}
    table.insert(t, "x"); table.insert(t, "y")
    print(#t, t[1], t[2], table.remove(t))
    print(tostring(42), tonumber("3.5"), typeof({}), typeof(print))
  `);
  check('fib', r.out[0] === '55', r.out[0]);
  check('замыкание', r.out[1] === '3', r.out[1]);
  check('методы :', r.out[2] === '10', r.out[2]);
  check('math/string', r.out[3] === '3 9 true' && r.out[4] === 'ABC ell abab' && r.out[5] === '1-2-3', r.out.slice(3, 6));
  check('table', r.out[6] === '2 x y y', r.out[6]);
  check('конверсии', r.out[7] === '42 3.5 table function', r.out[7]);
  check('без ошибок', r.errs.length === 0, r.errs);
}

console.log('== корутины wait/spawn ==');
{
  const r = run(`
    print("start")
    wait(0.1)
    print("after wait")
    spawn(function()
      wait(0.05)
      print("spawned done")
    end)
    wait(0.2)
    print("end")
  `);
  check('порядок wait', r.out.join(',') === 'start,after wait,spawned done,end', r.out);
  check('без ошибок', r.errs.length === 0, r.errs);
}

console.log('== pcall и ошибки ==');
{
  const r = run(`
    local ok, err = pcall(function() error("моя ошибка") end)
    print(ok, err)
    local ok2 = pcall(function() return 5 + 5 end)
    print(ok2)
    local ok3, v3 = pcall(function() return 7 end)
    print(ok3, v3)
  `);
  check('pcall error', r.out[0] === 'false моя ошибка', r.out[0]);
  check('pcall ok', r.out[1] === 'true' && r.out[2] === 'true 7', r.out.slice(1));
}
{
  const r = run(`print(1/0 == 1/0)`);
  check('деление на Infinity', r.out[0] === 'true', r.out[0]);
}
{
  const r = run(`local x = nil print(x)`);
  check('nil', r.out[0] === 'nil', r.out[0]);
}
{
  const r = run(`
    while true do end
  `);
  check('бесконечный цикл ловится', r.errs.some(e => e.includes('лимит')), r.errs);
}
{
  const r = run(`print("x" .. {})`);
  check('ошибка конкатенации', r.errs.some(e => e.includes('склеить')), r.errs);
}
{
  const r = run(`print(unknownVar123)`);
  check('необъявленная переменная', r.errs.some(e => e.includes('необъявленной')), r.errs);
}
{
  const r = run(`if true then print("a") else print("b" end`);
  check('синтаксическая ошибка', !!r.syntax && r.syntax.includes('строка'), r.syntax);
}

console.log('== хост-объекты (имитация игры) ==');
{
  /* имитируем workspace/part/touched */
  const parts = [];
  function makePartHost(name) {
    const part = { name, x: 0, y: 0, z: 0, destroyed: false };
    parts.push(part);
    return {
      luaType: () => 'Instance',
      luaGet(k) {
        if (k === 'Name') return name;
        if (k === 'Position') return { luaType: () => 'Vector3', luaGet: (f) => f === 'X' ? part.x : f === 'Y' ? part.y : part.z, luaSet: (f, v) => { if (f === 'X') part.x = v; if (f === 'Y') part.y = v; if (f === 'Z') part.z = v; } };
        if (k === 'Touched') return signalHost(() => { part.touchedFired = (part.touchedFired || 0) + 1; });
        if (k === 'Destroy') return { __native: true, name: 'Destroy', fn: () => { part.destroyed = true; return null; } };
        return null;
      },
      luaSet(k, v) { if (k === 'Name') name = v; if (k === 'X') part.x = v; }
    };
  }
  function signalHost(onFire) {
    const handlers = [];
    return {
      luaType: () => 'Signal',
      luaGet(k) {
        if (k === 'Connect') return {
          __native: true, name: 'Connect',
          fn: (args) => { handlers.push(args[1]); return { luaType: () => 'Connection', luaGet: (kk) => kk === 'Disconnect' ? { __native: true, fn: () => null } : null }; }
        };
        return null;
      },
      _fire: onFire
    };
  }
  const partRef = makePartHost('Lava');
  let touchedSignal = null;
  /* найдём сигнал через хак: part.Touched создаёт новый — упростим: поймаем при первом get */
  const globals = {
    workspace: {
      luaType: () => 'Workspace',
      luaGet(k) {
        if (k === 'FindFirstChild') return { __native: true, fn: (args) => args[args.length-1] === 'Lava' ? partRef : null };
        return null;
      }
    },
    testSignal: (() => { const s = signalHost(() => {}); touchedSignal = s; return s; })()
  };
  const r = run(`
    local p = workspace:FindFirstChild("Lava")
    print(p.Name)
    p.Position.X = 10
    print(p.Position.X)
    local conn = p.Touched:Connect(function(hit)
      print("touched!", hit)
    end)
    print("script done")
  `, { globals });
  check('host instance', r.out[0] === 'Lava' && r.out[1] === '10' && r.out[2] === 'script done', r.out);
}

console.log('== for-in с pairs и кастомным итератором ==');
{
  const r = run(`
    local t = {b = 2, a = 1}
    local keys = {}
    for k, v in pairs(t) do keys[#keys+1] = k end
    table.sort(keys)
    print(keys[1], keys[2], t[keys[1]], t[keys[2]])
    local function range(n)
      local i = 0
      return function()
        i = i + 1
        if i <= n then return i * 10 end
        return nil
      end
    end
    local sum = 0
    for v in range(4) do sum = sum + v end
    print(sum)
  `);
  check('pairs+sort', r.out[0] === 'a b 1 2', r.out[0]);
  check('кастомный итератор', r.out[1] === '100', r.out[1]);
  check('без ошибок', r.errs.length === 0, r.errs);
}

console.log('== break, вложенность, рекурсия ==');
{
  const r = run(`
    for i = 1, 10 do
      if i == 4 then break end
      print(i)
    end
    local function ack(m, n)
      if m == 0 then return n + 1 end
      if n == 0 then return ack(m - 1, 1) end
      return ack(m - 1, ack(m, n - 1))
    end
    print(ack(2, 3))
    local s = 0
    for i = 1, 100 do
      for j = 1, 100 do
        if j == 50 then break end
        s = s + 1
      end
    end
    print(s)
  `);
  check('break', r.out[0] === '1' && r.out[1] === '2' && r.out[2] === '3', r.out);
  check('аккерман', r.out[3] === '9', r.out[3]);
  check('вложенный break', r.out[4] === '4900', r.out[4]);
}

console.log(`\nИТОГО: ${passed} ок, ${failed} провалов`);
process.exit(failed ? 1 : 0);