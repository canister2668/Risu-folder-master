// 새 버전 알림(1.4.2): 공개판만 GitHub package.json 을 읽고, 더 높으면 메인 화면 알림 + 창의 버전 표시 → 업데이트 방법.
const { chromium } = require('/volume2/risu/build/nai-studio/work/update-v5.3.1/browser/node_modules/playwright');
const fs = require('fs'); const path = require('path');
const dist = fs.readFileSync(path.join(__dirname, '../dist/risu-folder-master.plugin.js'), 'utf8');
const mock = fs.readFileSync(path.join(__dirname, 'mock-risuai.js'), 'utf8');
const version = JSON.parse(fs.readFileSync(path.join(__dirname, '../package.json'), 'utf8')).version;
const results = []; const ok = (c, m, x) => { results.push(!!c); console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== undefined ? ' :: ' + JSON.stringify(x).slice(0, 300) : '')); };

async function boot(b, setup) {
  const p = await b.newPage({ viewport: { width: 1280, height: 860 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
  await p.addScriptTag({ content: mock });
  await p.evaluate(setup);
  await p.addScriptTag({ content: dist });
  await p.waitForFunction(() => window.__open);
  await p.waitForTimeout(600);
  return { p, errs };
}

(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  // 1) 공개판 + 더 높은 버전 → 메인 화면 알림, 창 버전 표시, 업데이트 방법 창.
  let { p, errs } = await boot(b, () => { window.FM_UPDATE_URL_OVERRIDE = 'https://raw.githubusercontent.com/x/y/main/dist/risu-folder-master.plugin.js'; window.__pkgVersion = '9.9.9'; });
  ok(await p.evaluate(() => (window.__fetched || []).some((u) => u === 'https://raw.githubusercontent.com/x/y/main/package.json')), 'reads package.json next to the update URL');
  const pill = await p.evaluate(() => (window.__rootEls || []).map((e) => e.html).find((h) => h.includes('9.9.9')) || '');
  ok(/새 버전 9\.9\.9/.test(pill), 'main screen notice for the new version', pill);
  await p.evaluate(() => window.__open()); await p.waitForSelector('.fm-ver', { timeout: 3000 }); await p.waitForTimeout(300);
  ok(await p.evaluate(() => !(window.__rootEls || []).some((e) => e.html.includes('9.9.9'))), 'opening the manager takes the notice down');
  ok((await p.innerText('.fm-brand .fm-ver')).includes('→ 9.9.9') && await p.$('.fm-brand .fm-ver.new'), 'version badge shows the newer version', await p.innerText('.fm-brand .fm-ver'));
  await p.click('.fm-brand .fm-ver.new'); await p.waitForSelector('.fm-modal');
  ok(/새 버전 9\.9\.9/.test(await p.innerText('.fm-modal')) && /설정 → 플러그인/.test(await p.innerText('.fm-modal')), 'badge opens update instructions');
  const saved = await p.evaluate(async () => (await Risuai.getLocalPluginStorage()).getItem('risuFolderMaster.update'));
  ok(saved && saved.latest === '9.9.9' && saved.shown === '9.9.9' && saved.at > 0, 'check result remembered on the device', saved);
  ok(!errs.length, 'no page errors (newer)', errs);
  await p.close();

  // 2) 같은 버전 → 알림 없음.
  ({ p, errs } = await boot(b, new Function(`window.FM_UPDATE_URL_OVERRIDE = 'https://raw.githubusercontent.com/x/y/main/dist/a.js'; window.__pkgVersion = ${JSON.stringify(version)};`)));
  await p.evaluate(() => window.__open()); await p.waitForSelector('.fm-ver', { timeout: 3000 });
  ok(!(await p.$('.fm-brand .fm-ver.new')) && !(await p.evaluate(() => (window.__rootEls || []).length)), 'same version: no notice, plain badge');
  await p.close();

  // 3) 업데이트 주소 없는 판(시험판) → 확인하지 않는다.
  ({ p, errs } = await boot(b, () => { window.__pkgVersion = '9.9.9'; }));
  ok(!(await p.evaluate(() => (window.__fetched || []).some((u) => u.includes('package.json')))), 'builds without update URL do not check');
  await p.close();

  await b.close();
  const pass = results.filter(Boolean).length;
  console.log(`update ${pass}/${results.length}`);
  process.exit(pass === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
