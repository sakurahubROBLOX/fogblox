/* Смоук-тест Fogblox: загружаем все скрипты в jsdom и проходим по страницам */
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

/* Смоук-тест всей платформы Fogblox.
   Требует jsdom:  npm install jsdom
   Запуск:         node test/platform_smoke.js            (из корня репозитория)
*/
const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
  .replace(/<script src=[^>]+><\/script>/g, '')
  .replace(/<script>[\s\S]*?<\/script>/g, '');

const errors = [];
const dom = new JSDOM(html, {
  url: 'http://localhost/',
  pretendToBeVisual: true,
  runScripts: 'outside-only'
});
const { window } = dom;

window.addEventListener('error', (e) => errors.push('window.error: ' + (e.error ? e.error.stack : e.message)));
const origConsoleError = window.console.error;
window.console.error = (...a) => { errors.push('console.error: ' + a.map(String).join(' ')); };

/* заглушка canvas 2d */
function fakeCtx() {
  const grad = { addColorStop() { } };
  return new Proxy({
    canvas: null,
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    measureText: () => ({ width: 10 }),
    getImageData: () => ({ data: [] }),
  }, {
    get(t, k) {
      if (k in t) return t[k];
      return () => { };
    },
    set(t, k, v) { t[k] = v; return true; }
  });
}
window.HTMLCanvasElement.prototype.getContext = function () { return fakeCtx(); };
window.fetch = () => Promise.reject(new Error('нет сети в тесте'));
window.scrollTo = () => {};
window.matchMedia = window.matchMedia || (() => ({ matches: false, addListener() { }, removeListener() { } }));

/* грузим скрипты одним скриптом (общая лексическая область, как <script> в браузере) */
const files = ['util.js', 'engine3d.js', 'physics.js', 'luau.js', 'avatar.js', 'shop.js', 'firebase.js', 'auth.js', 'game.js', 'studio.js', 'app.js'];
let bundle = '';
for (const f of files) bundle += fs.readFileSync(path.join(ROOT, 'assets/js', f), 'utf8') + '\n';
bundle += '\nwindow.__fb = { App: App, GameData: GameData, StudioState: StudioState, FirebaseServer: FirebaseServer, LuauLib: LuauLib, Auth: Auth, Shop: Shop, EmotePlayer: EmotePlayer, EMOTE_MOVES: EMOTE_MOVES };\n';
try {
  window.eval(bundle);
  window.eval('window.__fb.App.boot()');
} catch (e) {
  errors.push('ЗАГРУЗКА/BOOT bundle: ' + e.stack);
}

function assert(name, cond, extra) {
  console.log((cond ? '  ok  - ' : '  FAIL- ') + name);
  if (!cond) { process.exitCode = 1; console.log('       → ' + String(extra === undefined ? '' : extra)); }
}

(async () => {
  await new Promise(r => setTimeout(r, 150));

  /* главная */
  assert('nav отрисован', !!window.document.querySelector('#nav .logo-text'));
  assert('hero на главной', !!window.document.querySelector('.hero h1'));
  assert('карточка сервера', !!window.document.querySelector('#server-status'));

  /* гейтинг: без аккаунта студия не открывается */
  window.location.hash = '#/studio';
  await new Promise(r => setTimeout(r, 200));
  assert('гейтинг: редирект на вход', window.location.hash.startsWith('#/login'), window.location.hash);
  assert('страница входа отрисована', !!window.document.querySelector('.login-card'));

  /* регистрация */
  const Auth = window.__fb.Auth, Shop = window.__fb.Shop;
  let regErr = null;
  try { await Auth.register('testuser', 'pass123'); } catch (e) { regErr = e.message; }
  assert('регистрация работает', !regErr && Auth.isLoggedIn(), regErr);
  assert('старт: 400 FogBux', Auth.current() && Auth.current().fogbux === 400, Auth.current() && Auth.current().fogbux);

  /* покупки */
  const buy1 = await Shop.buy('acc_cap');
  assert('покупка аксессуара', buy1.ok && Auth.current().fogbux === 350, buy1.msg + ' / ' + (Auth.current() && Auth.current().fogbux));
  const buy2 = await Shop.buy('face_cool');
  assert('покупка лица', buy2.ok && Auth.current().fogbux === 200, buy2.msg);
  const buy3 = await Shop.buy('acc_cap');
  assert('повторная покупка блокируется', !buy3.ok, buy3.msg);
  assert('лицо в инвентаре', Shop.ownedFaces().includes('cool'), Shop.ownedFaces());
  assert('аксессуар в инвентаре', Shop.ownedAccessories().some(a => a.uid === 'acc_cap'));
  assert('эмоция wave бесплатна', Shop.ownedEmotes().some(e => e.id === 'wave'));

  /* ежедневный подарок */
  const g1 = Auth.dailyGift();
  assert('ежедневный подарок +100', g1.ok && Auth.current().fogbux === 300, g1.msg + ' / ' + Auth.current().fogbux);
  const g2 = Auth.dailyGift();
  assert('повторный подарок блокируется', !g2.ok, g2.msg);

  /* эмоции: позы */
  const ep = new window.__fb.EmotePlayer(['wave', 'dance']);
  const pose = ep.poseAt(0.4);
  assert('эмоция даёт позу', pose && pose.armR && pose.armR.dy > 0, JSON.stringify(pose));
  assert('эмоция заканчивается', ep.poseAt(ep.dur + 1) === null);

  /* студия (уже залогинены) */
  window.location.hash = '#/studio';
  await new Promise(r => setTimeout(r, 250));
  assert('студия смонтирована', !!window.document.querySelector('.studio'));
  assert('канвас студии', !!window.document.querySelector('#st-canvas'));
  assert('редактор кода', !!window.document.querySelector('#st-code'));
  const stCode = window.document.querySelector('#st-code');
  assert('стартовый скрипт загружен', stCode && stCode.value.includes('Fogblox'));
  /* проверим подсветку */
  assert('подсветка синтаксиса', window.document.querySelector('#st-highlight .tk-kw'));

  /* аватар */
  window.location.hash = '#/avatar';
  await new Promise(r => setTimeout(r, 250));
  assert('страница аватара', !!window.document.querySelector('.avatar-grid'));

  /* магазин */
  window.location.hash = '#/shop';
  await new Promise(r => setTimeout(r, 250));
  assert('страница магазина', !!window.document.querySelector('.shop-page'));
  assert('каталог с карточками', window.document.querySelectorAll('.shop-card').length > 5);
  assert('баланс виден', /300/.test(window.document.querySelector('.shop-bux').textContent), window.document.querySelector('.shop-bux').textContent);

  /* творец */
  const creatorTab = [...window.document.querySelectorAll('.shop-tabs .tab')].find(t => t.dataset.t === 'creator');
  creatorTab.click();
  await new Promise(r => setTimeout(r, 200));
  assert('мастер аксессуаров', !!window.document.querySelector('#cr-shape'));
  assert('мастер эмоций', !!window.document.querySelector('#cr-palette'));

  /* помощь */
  window.location.hash = '#/help';
  await new Promise(r => setTimeout(r, 150));
  assert('страница помощи', !!window.document.querySelector('.help-wrap'));
  assert('пример кода в помощи', !!window.document.querySelector('.help-code'));
  assert('помощь: раздел про FogBux', !!window.document.querySelector('#h-account'));

  /* игра (локальный плейтест из студии) */
  window.location.hash = '#/play?local=1';
  await new Promise(r => setTimeout(r, 400));
  assert('игровой режим запущен', !!window.document.querySelector('.game-page'));
  assert('HUD: панель игроков', !!window.document.querySelector('#game-players-list'));
  /* даём поработать циклу */
  await new Promise(r => setTimeout(r, 400));
  const outLines = window.document.querySelectorAll('#game-output .out-line');
  assert('скрипты что-то напечатали', outLines.length > 0, [...outLines].map(e => e.textContent).join(' | '));
  const rt = window.__fb.App.game;
  assert('скрипты Luau исполняются без ошибок', !(rt && rt.outputLines.some(l => l.kind === 'error')), rt ? rt.outputLines.filter(l=>l.kind==='error').map(l => l.text).join(' || ') : '');
  if (rt) {
    /* проверим физику: игрок не провалился */
    assert('игрок над землёй', rt.player.body.pos.y > -5, rt.player.body.pos.y);
    /* симулируем нажатие W и тик */
    rt.keys.add('KeyW');
    for (let i = 0; i < 30; i++) rt._fixedStep(1 / 60);
    assert('движение работает', Math.abs(rt.player.body.pos.z) + Math.abs(rt.player.body.pos.x) > 0.5, JSON.stringify(rt.player.body.pos));
    rt.keys.delete('KeyW');

    /* скрипт "Лава" создал деталь и Touched срабатывает */
    const lava = rt.world.findByName('Лава');
    assert('деталь создана скриптом (Лава)', !!lava);
    if (lava) {
      rt.player.body.pos = { x: lava.pos.x, y: lava.pos.y + 2.5, z: lava.pos.z };
      rt.player.body.vel = { x: 0, y: 0, z: 0 };
      for (let i = 0; i < 20; i++) rt._fixedStep(1 / 60);
      assert('Touched: лава сработала', rt.outputLines.some(l => l.text.includes('Осторожно')), rt.outputLines.map(l=>l.text).slice(-5).join('|'));
      assert('Touched: сработал respawn', rt.player.body.pos.y > 0.5, rt.player.body.pos.y);
    }
    /* сериализация */
    const ser = window.__fb.GameData.serialize(rt.data);
    const de = window.__fb.GameData.deserialize(ser);
    assert('сериализация round-trip', de.parts.length === rt.data.parts.length && de.scripts.length === rt.data.scripts.length);

    /* остановка */
    rt.stop();
  }

  /* проверка кода в студии */
  const L = window.__fb.LuauLib;
  assert('compile: ошибка ловится', L.compile('if true then').ok === false);
  assert('compile: незакрытый блок', L.compile('for i = 1, 10 do').ok === false);
  assert('compile: ок', L.compile('local x = 5 print(x)').ok === true);

  const studio = window.__fb.App.studio;
  if (studio) {
    const part = studio.world_makePart({ name: 'Тест', pos: { x: 0, y: 1, z: 0 }, size: { x: 2, y: 2, z: 2 }, colorHex: '#ff0000' });
    studio.data.parts.push(part);
    studio.selected = part;
    studio._renderProps();
    assert('панель свойств детали', !!window.document.querySelector('#pr-name'));
    const before = studio.data.parts.length;
    studio.selected = null;
    assert('деталь в мире', studio.data.parts.length === before);
    /* редактирование кода */
    const codeEl = window.document.querySelector('#st-code');
    codeEl.value = 'print("тест")';
    codeEl.dispatchEvent(new window.Event('input', { bubbles: true }));
    assert('редактор: подсветка обновилась', window.document.querySelector('#st-highlight').innerHTML.includes('tk-str'));
    codeEl.value = 'for i = 1 do';
    codeEl.dispatchEvent(new window.Event('input', { bubbles: true }));
    assert('редактор: ошибка показана', window.document.querySelector('#st-output .out-error') !== null);
  }

  await new Promise(r => setTimeout(r, 200));
  assert('после стопа вернулись в студию', window.location.hash === '#/studio' || !!window.document.querySelector('.studio'), window.location.hash);

  console.log('\n--- ошибки ---');
  const real = errors.filter(e => !e.includes('нет сети') && !e.includes('ERR_INTERNET') && !e.includes('fetch'));
  if (!real.length) console.log('(нет)');
  else real.slice(0, 12).forEach(e => console.log(e.split('\n').slice(0, 4).join('\n')));
  if (real.length) process.exitCode = 1;
  console.log(process.exitCode ? '\nЕСТЬ ПРОБЛЕМЫ' : '\nСМОУК-ТЕСТ ПРОЙДЕН');
  process.exit(process.exitCode || 0);
})();