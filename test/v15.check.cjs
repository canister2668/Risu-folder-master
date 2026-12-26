// 1.5.0: 첫 화면, 한 번에 옮기기, 편집 모드 없이 끌기, 정리 센터, 휴대폰 배치, 네 테마. 가짜 Risuai.
const { chromium } = require('/volume2/risu/itemx-plugin/node_modules/playwright');
const fs = require('node:fs');
const path = require('node:path');
const nav = require('./nav.cjs');
const results = [];
const ok = (c, m, x) => { results.push(!!c); console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== undefined ? ' :: ' + JSON.stringify(x).slice(0, 300) : '')); };
const file = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');

async function boot(browser, viewport, pre) {
  const mobile = viewport.width < 700;
  const p = await browser.newPage({ viewport, hasTouch: mobile, isMobile: mobile });
  p.setDefaultTimeout(5000);
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.setContent('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body></body></html>');
  if (pre) await p.evaluate(pre);
  await p.addScriptTag({ content: file('mock-risuai.js') });
  await p.addScriptTag({ content: file('../dist/risu-folder-master.plugin.js') });
  await p.waitForFunction(() => window.__open);
  await p.evaluate(() => window.__open());
  await p.waitForSelector('.fm-ftile');
  await p.waitForTimeout(500);
  return { p, errs };
}
const order = (p) => p.evaluate(() => window.__db.characterOrder.map((x) => (typeof x === 'string' ? x : `${x.id}[${x.data.join(',')}]`)));
const data = (p, id) => p.evaluate((i) => window.__db.characterOrder.find((x) => x.id === i)?.data.join(), id);
async function drag(p, from, to, fx = 0.5, fy = 0.5, drop = true) {
  const a = await p.locator(from).first().boundingBox();
  const t = await p.locator(to).first().boundingBox();
  await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await p.mouse.down();
  await p.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 6, { steps: 3 });
  await p.mouse.move(t.x + t.width * fx, t.y + t.height * fy, { steps: 8 });
  await p.waitForTimeout(80);
  if (drop) { await p.mouse.up(); await p.waitForTimeout(450); }
}
const undo = async (p) => { await p.click('[data-act="undo-top"]'); await p.waitForTimeout(450); };

// 1.5.1: 봇도 격자가 기본, 고른 보기는 기억, 1.5.0이 저장한 'tiles' 는 격자로 넘어온다.
async function gridView(browser) {
  for (const [name, vp, min] of [['desktop', { width: 1280, height: 860 }, 6], ['mobile', { width: 390, height: 800 }, 3]]) {
    const { p, errs } = await boot(browser, vp);
    await nav.folder(p, 'f-ba');
    const m = await p.evaluate(() => {
      const cs = [...document.querySelectorAll('.fm-grid .fm-card')]; const r = (e) => e.getBoundingClientRect();
      const s = document.querySelector('.fm-scroll');
      return { on: document.querySelector('[data-display="grid"]').getAttribute('aria-pressed'), cols: getComputedStyle(document.querySelector('.fm-grid')).gridTemplateColumns.split(' ').length,
        above: cs.every((c) => r(c.querySelector('.fm-av')).bottom <= r(c.querySelector('.fm-name')).top), n: cs.length, over: s.scrollWidth - s.clientWidth };
    });
    ok(m.on === 'true' && m.cols >= min && m.above && m.n > 0 && m.over <= 0, `${name}: bots in a folder start as a picture grid`, m);
    if (process.env.FM15_DIR) {
      await p.screenshot({ path: path.join(process.env.FM15_DIR, `grid-${name}.jpg`), type: 'jpeg', quality: 90 });
      if (name === 'desktop') { await p.click('.fm-card >> nth=1'); await nav.home(p).catch(() => {}); await p.click('.fm-qchip[data-view="__root__"]'); await p.waitForTimeout(400); await p.screenshot({ path: path.join(process.env.FM15_DIR, 'grid-root.jpg'), type: 'jpeg', quality: 90 }); }
    }
    ok(!errs.length, `${name}: no console errors in grid view`, errs);
    await p.close();
  }
}

async function gridPrefs(browser) {
  for (const [saved, want] of [[{ display: 'tiles' }, 'grid'], [{ display: 'list' }, 'list'], [{ cards: 'tiles', display: 'list' }, 'tiles']]) {
    const { p } = await boot(browser, { width: 1280, height: 860 });
    // 저장된 값을 바꿔 놓고 창을 닫았다 다시 연다.
    const key = await p.evaluate(() => 'risuFolderMaster.ui');
    await p.evaluate(async ([k, v]) => { await (await Risuai.getLocalPluginStorage()).setItem(k, v); }, [key, saved]);
    await p.click('[data-act="close"]'); await p.waitForTimeout(300);
    await p.evaluate(async ([k, v]) => { await (await Risuai.getLocalPluginStorage()).setItem(k, v); await window.__open(); }, [key, saved]);
    await p.waitForSelector('.fm-ftile'); await p.waitForTimeout(300);
    const got = await p.evaluate(() => ['grid', 'tiles', 'list'].filter((v) => document.querySelector('.fm-app').classList.contains('view-' + v)).join());
    ok(got === want, `saved ${JSON.stringify(saved)} opens as ${want}`, got);
    if (want === 'list') {
      await nav.folder(p, 'f-ba'); await p.click('[data-display="tiles"]'); await p.waitForTimeout(150);
      const s = await p.evaluate(async (k) => (await (await Risuai.getLocalPluginStorage()).getItem(k)), key);
      ok(s.cards === 'tiles', 'the chosen view is saved', s.cards);
    }
    await p.close();
  }
}

async function desktop(browser) {
  const { p, errs } = await boot(browser, { width: 1280, height: 860 });
  const first = JSON.stringify(await order(p));
  // 폴더 타일은 기존 모양 그대로: 그림 뒤에 다른 도형을 그리지 않는다.
  ok(await p.evaluate(() => ['::before', '::after'].every((s) => getComputedStyle(document.querySelector('.fm-ftile[data-folder]'), s).content === 'none')), 'no extra folder shape behind the folder picture');

  // ── 끌기(편집 모드 없이)
  await nav.root(p);
  await drag(p, '.fm-card[data-id="c10"]', '.fm-rail [data-folder="f-abydos"]');
  ok((await data(p, 'f-abydos')).endsWith(',c10'), 'dropping a bot on a rail folder moves it at once', await data(p, 'f-abydos'));
  ok(await p.isVisible('.fm-toast button') && !(await p.evaluate(() => document.querySelector('.fm-app').classList.contains('is-reorder'))), 'undo offered, no edit mode');
  await undo(p);
  ok(JSON.stringify(await order(p)) === first, 'undo restores the order');
  // 고른 봇 여러 개를 함께 끌기
  await p.click('.fm-card[data-id="c11"]'); await p.click('.fm-card[data-id="c12"]');
  await drag(p, '.fm-card[data-id="c11"]', '.fm-rail [data-to="f-th"]');
  ok(/c11,c12$/.test(await data(p, 'f-th')) && !(await p.locator('.fm-card.sel').count()), 'dragging a selected bot moves the whole selection', await data(p, 'f-th'));
  await undo(p);
  // 폴더 안 순서
  await nav.folder(p, 'f-ba');
  await drag(p, '.fm-card[data-id="c3"]', '.fm-card[data-id="c0"]', 0.1);
  ok((await data(p, 'f-ba')).startsWith('c3,c0,c1,c2'), 'dropping between bots reorders the folder', await data(p, 'f-ba'));
  await undo(p);
  await p.selectOption('[data-fsort]', 'name'); await p.waitForTimeout(150);
  const ids = await p.locator('.fm-scroll .fm-card').evaluateAll((l) => l.map((e) => e.dataset.id));
  await drag(p, `.fm-card[data-id="${ids[2]}"]`, `.fm-card[data-id="${ids[0]}"]`, 0.1);
  ok(JSON.stringify(await order(p)) === first, 'no reordering while the list is sorted another way');
  // Esc 로 끌기 취소, 짧게 누르면 고르기
  await p.selectOption('[data-fsort]', 'default');
  await drag(p, '.fm-card[data-id="c3"]', '.fm-rail [data-folder="f-th"]', 0.5, 0.5, false);
  await p.keyboard.press('Escape'); await p.mouse.up(); await p.waitForTimeout(300);
  ok(JSON.stringify(await order(p)) === first && await p.textContent('.fm-head h2') === '블루 아카이브', 'Esc cancels a drag and stays in the folder');
  await p.waitForTimeout(500);
  await p.click('.fm-card[data-id="c3"]');
  ok(await p.locator('.fm-card.sel').count() === 1, 'a plain click still selects');
  await p.click('[data-act="clear"]');
  // 폴더끼리
  await nav.home(p);
  await drag(p, '.fm-ftile[data-folder="f-th"]', '.fm-ftile[data-folder="f-ba"]', 0.1);
  ok((await order(p))[0].startsWith('f-th['), 'folder tiles reorder by dragging', (await order(p)).slice(0, 2));
  ok(await p.textContent('.fm-head h2') === '모든 폴더', 'dragging a folder does not open it');
  await undo(p);

  // ── 폴더가 비게 될 때
  await nav.folder(p, 'f-abydos');
  await p.click('[data-act="select-all"]');
  await p.click('.fm-to[data-to="f-ba"]'); await p.waitForSelector('.fm-modal-back');
  await p.click('.fm-modal-back [data-x]'); await p.waitForTimeout(200);
  ok(JSON.stringify(await order(p)) === first && await p.locator('.fm-card.sel').count() === 5, 'emptying a folder asks first; cancel keeps the selection');
  await p.click('.fm-to[data-to="f-ba"]'); await p.click('.fm-modal-back [data-ok]'); await p.waitForTimeout(500);
  ok(!(await data(p, 'f-abydos')) && await p.textContent('.fm-head h2') === '모든 폴더', 'after confirming, the emptied folder view falls back to home');
  await undo(p);
  ok(JSON.stringify(await order(p)) === first, 'emptied folder comes back with undo');
  // 방금 옮긴 폴더
  await nav.root(p); await p.click('.fm-card[data-id="c10"]');
  ok(/방금 옮긴 폴더/.test(await p.textContent('.fm-rail')), 'recent destinations listed first');
  // 고르는 동안 봇 목록이 밀리지 않는다
  await p.click('[data-act="clear"]');
  const y0 = (await p.locator('.fm-card[data-id="c11"]').boundingBox()).y;
  await p.click('.fm-card[data-id="c10"]');
  ok((await p.locator('.fm-card[data-id="c11"]').boundingBox()).y === y0, 'selecting does not shift the list');
  await p.focus('.fm-to[data-to="f-ba"]'); await p.keyboard.press('Enter'); await p.waitForTimeout(450);
  ok((await data(p, 'f-ba')).endsWith(',c10'), 'keyboard can move through the rail');
  await undo(p);

  // ── 정리 센터
  await p.click('[data-act="tidy"]'); await p.waitForTimeout(400);
  ok(await p.isVisible('.fm-tasks') && await p.isVisible('.fm-pane .fm-inline') && !(await p.locator('.fm-modal-back').count()), 'tidy center shows the tool in the page, not in a window');
  for (const [key, sel] of [['wizard', '.fm-inline'], ['archive', '.fm-inline'], ['dups', '.fm-inline'], ['check', '.fm-report'], ['icons', '.fm-inline'], ['snapshots', '.fm-snap'], ['stats', '.fm-stat-row'], ['reorg', '.fm-rz']]) {
    await p.click(`[data-task="${key}"]`);
    const shown = await p.waitForSelector(`.fm-pane ${sel}`).then(() => true, () => false);
    ok(shown && await p.getAttribute(`[data-task="${key}"]`, 'aria-current') === 'true' && await p.locator('.fm-pane .fm-inline').count() === 1, `tool opens in the pane: ${key}`);
  }
  await p.click('[data-task="check"]'); await p.waitForSelector('[data-fix="ghosts"]');
  await p.click('[data-fix="ghosts"]'); await p.waitForTimeout(700);
  ok(await p.textContent('.fm-tasks [data-n="check"]') === '없음' && !(await p.locator('[data-fix="ghosts"]').count()), 'fixing refreshes both the pane and the count');
  await undo(p); await p.waitForTimeout(400);
  ok(await p.textContent('.fm-tasks [data-n="check"]') === '1', 'undo inside the tidy center updates the count');
  await p.fill('.fm-top input', '유우'); await p.waitForTimeout(300);
  ok(await p.locator('.fm-card').count() === 1 && await p.isHidden('.fm-tidy'), 'typing a search leaves the tidy center');
  await p.click('.fm-search-clear');
  await p.click('[data-act="tidy"]'); await p.waitForTimeout(200);
  await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  ok(await p.textContent('.fm-head h2') === '모든 폴더' && await p.isHidden('.fm-tidy'), 'Esc leaves and the tool does not reopen itself');

  // ── 설정: 사이드바 배열을 함께 저장
  await nav.settings(p, 'side'); await p.click('[data-mode="folder"]'); await p.click('[data-cols="3"]');
  await p.click('.fm-set-modal .fm-modal-actions [data-x]'); await p.waitForTimeout(200);
  ok(!(await p.evaluate(() => window.__store.get('risuFolderMaster.sidebarGrid')?.mode === 'folder')), 'cancelling settings leaves the sidebar alone');

  // ── 창 바깥 막은 반투명 한 겹(대화상자가 떠도 더해지지 않는다)
  const outside = () => p.evaluate(() => {
    const alpha = ['html', 'body', '.fm-root', '.fm-modal-back'].map((q) => document.querySelector(q)).filter(Boolean).map((e) => { const m = getComputedStyle(e).backgroundColor.match(/[\d.]+/g).map(Number); return m.length > 3 ? m[3] : 1; }).filter((a) => a > 0);
    return alpha.length === 1 && alpha[0] >= 0.2 && alpha[0] <= 0.72;
  });
  const plain = await outside(); await nav.settings(p);
  ok(plain && await outside() && await p.evaluate(() => getComputedStyle(document.querySelector('.fm-app'), '::after').content !== 'none'), 'one translucent layer outside the window, dialogs dim only the window');
  await p.click('.fm-set-modal .fm-modal-actions [data-x]');

  // ── 네 테마에서 글자가 배경과 구분된다
  for (const theme of ['classic', 'mint', 'blue', 'ocean']) {
    await nav.settings(p, 'look'); await p.click(`[data-theme="${theme}"]`); await p.click('.fm-modal [data-ok]'); await p.waitForTimeout(250);
    await nav.root(p); await p.click('.fm-card[data-id="c10"]'); await p.hover('.fm-to[data-to="f-ba"]'); await p.waitForTimeout(200);
    const low = await p.evaluate(() => {
      const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const rgba = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
      const over = (t, b) => [0, 1, 2].map((i) => t[i] * t[3] + b[i] * (1 - t[3]));
      const bgOf = (el) => { const st = []; for (let e = el; e; e = e.parentElement) st.push(rgba(getComputedStyle(e).backgroundColor)); return st.reverse().reduce((b, c) => over(c, b), [255, 255, 255]); };
      const lum = (c) => c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
      return ['.fm-head-text h2', '.fm-rail-hd b', '.fm-rail-hd small', '.fm-to[data-to="f-ba"] .fm-nav-name', '.fm-to[data-to="f-ba"] .fm-nav-count', '.fm-to[data-to="f-th"] .fm-nav-name', '.fm-sel select', '.fm-tidy-btn .fm-text', '.fm-tidy-btn em', '.fm-count'].map((s) => {
        const el = document.querySelector(s); const bg = bgOf(el); const a = lum(bg); const t = lum(over(rgba(getComputedStyle(el).color), bg));
        return [s, +((Math.max(a, t) + 0.05) / (Math.min(a, t) + 0.05)).toFixed(2)];
      }).filter(([, r]) => r < 3.5);
    });
    ok(!low.length, `readable text in theme ${theme}`, low);
    if (process.env.FM15_DIR) await p.screenshot({ path: path.join(process.env.FM15_DIR, `theme-${theme}.jpg`), type: 'jpeg', quality: 88 });
    await p.click('[data-act="clear"]'); await nav.home(p);
  }
  ok(!errs.length, 'no page errors (desktop)', errs);
  await p.close();
}

async function mobile(browser) {
  const { p, errs } = await boot(browser, { width: 390, height: 844 });
  const top = await p.evaluate(() => document.querySelector('.fm-ftile').getBoundingClientRect().top);
  ok(top <= 125, 'first folder starts near the top', top);
  const fits = () => p.evaluate(() => { const r = document.querySelector('.fm-top'); return document.documentElement.scrollWidth <= innerWidth && r.scrollWidth <= r.clientWidth; });
  ok(await fits(), 'home header fits');
  await p.tap('.fm-ftile[data-folder="f-abydos"]'); await p.waitForTimeout(250);
  ok(await fits() && await p.evaluate(() => { const h = document.querySelector('.fm-head h2'); return h.scrollWidth <= h.clientWidth; }), 'long folder name is not cut by the icons', await p.textContent('.fm-head h2'));
  // 길게 눌러도 순서 편집 밖에서는 끌리지 않고 메뉴가 뜬다
  const c = await p.locator('.fm-card').first().boundingBox();
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c.x + 80, y: c.y + 20 }] });
  await p.waitForTimeout(700);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(200);
  ok(!(await p.locator('.fm-ghost').count()), 'touch long-press does not start a drag outside edit mode');
  await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  // 아래 창에서 한 번에 옮기기
  await p.locator('.fm-card').nth(0).tap();
  await p.tap('.fm-selbar [data-act="move"]'); await p.waitForTimeout(300);
  const sheet = await p.evaluate(() => { const r = document.querySelector('.fm-pick-modal').getBoundingClientRect(); return [r.left, Math.round(r.bottom), r.width, document.activeElement.tagName]; });
  ok(sheet[0] === 0 && sheet[1] === 844 && sheet[2] === 390 && sheet[3] !== 'INPUT', 'folder picker is a bottom sheet without opening the keyboard', sheet);
  await p.tap('[data-pick="f-ba"]'); await p.waitForTimeout(500);
  ok((await data(p, 'f-ba')).split(',').length === 11, 'one tap in the sheet moves the bot');
  await undo(p);
  // 정리 센터: 목록 ↔ 도구
  await nav.home(p); await p.tap('[data-act="tidy"]'); await p.waitForTimeout(200);
  ok(await p.isVisible('.fm-tasks') && await p.isHidden('.fm-pane') && await fits(), 'tidy center opens on the list');
  for (const key of ['wizard', 'archive', 'dups', 'check', 'icons', 'snapshots', 'stats', 'reorg']) {
    await p.tap(`[data-task="${key}"]`); await p.waitForSelector('.fm-pane .fm-inline'); await p.waitForTimeout(150);
    const wide = await p.evaluate(() => { const m = document.querySelector('.fm-pane .fm-inline'); return m.scrollWidth - m.clientWidth; });
    await p.tap('.fm-back'); await p.waitForTimeout(350);
    ok(wide <= 0 && await p.isVisible('.fm-tasks') && await p.isHidden('.fm-pane'), `mobile tool fits and back returns to the list: ${key}`, wide);
  }
  await p.tap('.fm-back'); await p.waitForTimeout(300);
  ok(await p.textContent('.fm-head h2') === '모든 폴더', 'back again goes home');
  // 검색
  await p.tap('[data-act="search-open"]'); await p.fill('.fm-top input', '유우'); await p.waitForTimeout(300);
  ok(await p.locator('.fm-card').count() === 1 && await fits(), 'mobile search opens in the header');
  await p.tap('.fm-search-clear'); await p.waitForTimeout(200);
  ok(await p.textContent('.fm-head h2') === '모든 폴더' && await p.isHidden('.fm-top .fm-search'), 'closing search restores the header');
  ok(!errs.length, 'no page errors (mobile)', errs);
  await p.close();
}

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const part = (f, n) => f(browser).catch((e) => ok(false, `${n} stopped`, e.message));
  await Promise.all([part(gridView, 'grid'), part(gridPrefs, 'prefs'), part(desktop, 'desktop'), part(mobile, 'mobile')]);
  await browser.close();
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} passed`);
  process.exitCode = pass === results.length ? 0 : 1;
})();
