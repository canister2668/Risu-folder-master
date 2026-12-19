// 글씨 아이콘(1.4.0): 지금 그림의 종이판 글씨만 바꾸기, 폴더 이름 바꿀 때 아이콘 글씨 같이 바꾸기, 템플릿 적용 기록. 가짜 Risuai.
const { chromium } = require('/volume2/risu/build/nai-studio/work/update-v5.3.1/browser/node_modules/playwright');
const fs = require('fs'); const path = require('path');
const dist = fs.readFileSync(path.join(__dirname, '../dist/risu-folder-master.plugin.js'), 'utf8');
const mock = fs.readFileSync(path.join(__dirname, 'mock-risuai.js'), 'utf8');
const tdir = path.join(__dirname, '../templates');
const tpl = {};
for (const f of ['fantasy.webp', 'blank/fantasy.webp', 'font.ttf']) tpl[f] = fs.readFileSync(path.join(tdir, f)).toString('base64');
const results = []; const ok = (c, m, x) => { results.push(!!c); console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== undefined ? ' :: ' + JSON.stringify(x).slice(0, 300) : '')); };
const folder = (p, id) => p.evaluate((id) => window.__db.characterOrder.find((x) => x.id === id), id);
const signs = (p) => p.evaluate(() => window.__store.get('risuFolderMaster.signs'));

(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 860 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
  await p.evaluate((t) => { window.__tpl = t; }, tpl);
  await p.addScriptTag({ content: mock });
  await p.evaluate(() => {
    // 블루 아카이브 폴더 그림(img1)은 빈 종이판 blankA 로 만든 글씨 아이콘이라고 기록해 둔다.
    window.__store.set('risuFolderMaster.signs', { img: { img1: { b: 'blankA', r: [[0.17, 0.66, 0.83, 0.94]], s: '블루 아카이브' } } });
    const read = Risuai.readImage;
    Risuai.readImage = async (path) => {
      if (path !== 'blankA') return read(path);
      (window.__blankReads ||= []).push(path);
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const x = c.getContext('2d'); x.fillStyle = '#9ad'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#fff'; x.fillRect(10, 42, 44, 18);
      return new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/png'))).arrayBuffer());
    };
  });
  await p.addScriptTag({ content: dist });
  await p.waitForFunction(() => window.__open);
  await p.evaluate(() => { window.__open(); }); await p.waitForSelector('.fm-ftile', { timeout: 2000 }); await p.waitForTimeout(500);

  // 1) 그림 바꾸기: 지금 그림이 맨 앞에 있고 글씨만 바꿔 저장한다.
  await p.click('.fm-ftile[data-folder="f-ba"]', { button: 'right' }); await p.waitForTimeout(150);
  await p.click('.fm-ctx [data-a="image"]'); await p.waitForSelector('.fm-ip');
  ok(/지금 그림/.test(await p.innerText('.fm-ip-body')) && await p.$('.fm-ip-tile[data-tpl="@cur"]'), 'picker shows the current sign icon first');
  await p.click('.fm-ip-tile[data-tpl="@cur"]'); await p.waitForTimeout(200);
  ok(await p.inputValue('[data-text]') === '블루 아카이브', 'editing starts from the recorded sign text', await p.inputValue('[data-text]'));
  await p.fill('[data-text]', '블아'); await p.waitForTimeout(600);
  ok(await p.evaluate(() => !!document.querySelector('[data-new] canvas') && (window.__blankReads || []).length > 0), 'preview is drawn on the blank board read from the asset');
  await p.click('[data-apply]'); await p.waitForTimeout(700);
  ok((await folder(p, 'f-ba')).imgFile === 'img3', 'new icon saved to the folder');
  let s = await signs(p);
  ok(s && s.img.img3 && s.img.img3.b === 'blankA' && s.img.img3.s === '블아', 'new icon recorded with its blank board and text', s && s.img.img3);

  // 2) 이름 바꾸기: 아이콘 글씨 칸이 이름을 따라가다가, 직접 고치면 멈춘다.
  const saved0 = await p.evaluate(() => window.__saved.length);
  await p.click('.fm-ftile[data-folder="f-ba"]', { button: 'right' }); await p.waitForTimeout(150);
  await p.click('.fm-ctx [data-a="rename"]'); await p.waitForSelector('[data-sign]');
  ok(await p.inputValue('[data-sign]') === '블아', 'rename dialog shows the current sign text');
  await p.fill('[data-name]', '키보토스'); await p.dispatchEvent('[data-name]', 'input');
  ok(await p.inputValue('[data-sign]') === '키보토스', 'sign follows the new name', await p.inputValue('[data-sign]'));
  await p.fill('[data-name]', '키보토스 학생들 모음집'); await p.dispatchEvent('[data-name]', 'input');
  ok([...await p.inputValue('[data-sign]')].length <= 8, 'long names are cut to the sign limit', await p.inputValue('[data-sign]'));
  await p.fill('[data-sign]', '키보토스');
  await p.fill('[data-name]', '키보토스 학생 모음'); await p.dispatchEvent('[data-name]', 'input');
  ok(await p.inputValue('[data-sign]') === '키보토스', 'a hand-edited sign no longer follows the name');
  await p.click('.fm-modal [data-ok]'); await p.waitForTimeout(900);
  const f = await folder(p, 'f-ba');
  ok(f.name === '키보토스 학생 모음' && f.imgFile === 'img3', 'name and icon saved together', [f.name, f.imgFile]);
  ok(await p.evaluate(() => window.__saved.length) === saved0 + 1, 'icon re-lettered once');
  s = await signs(p);
  ok(s.img.img3.s === '키보토스' && s.img.img3.b === 'blankA', 'record follows the new text', s.img.img3);

  // 3) 글씨 아이콘이 아닌 폴더는 예전처럼 이름 칸 하나.
  await p.click('.fm-ftile[data-folder="f-th"]', { button: 'right' }); await p.waitForTimeout(150);
  await p.click('.fm-ctx [data-a="rename"]'); await p.waitForSelector('.fm-modal input');
  ok(!(await p.$('[data-sign]')), 'plain folders get the plain rename dialog');
  await p.click('.fm-modal [data-x]'); await p.waitForTimeout(200);

  // 4) 내장 템플릿을 적용하면 그 템플릿으로 기록되어 나중에 글씨를 바꿀 수 있다.
  await p.click('.fm-ftile[data-folder="f-th"]', { button: 'right' }); await p.waitForTimeout(150);
  await p.click('.fm-ctx [data-a="image"]'); await p.waitForSelector('.fm-ip');
  await p.click('.fm-ip-tile[data-tpl="fantasy"]'); await p.waitForTimeout(200);
  await p.click('[data-apply]'); await p.waitForTimeout(700);
  s = await signs(p);
  ok(s.img.img3 && s.img.img3.k === 'fantasy' && s.img.img3.s === '판타지', 'built-in template recorded by slug', s.img.img3);
  await p.click('.fm-ftile[data-folder="f-th"]', { button: 'right' }); await p.waitForTimeout(150);
  await p.click('.fm-ctx [data-a="rename"]'); await p.waitForSelector('[data-sign]');
  ok(await p.inputValue('[data-sign]') === '판타지', 'template icon offers sign text on rename');
  await p.click('.fm-modal [data-x]');

  ok(!errs.length, 'no page errors', errs);
  await b.close();
  const pass = results.filter(Boolean).length;
  console.log(`signs ${pass}/${results.length}`);
  process.exit(pass === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
