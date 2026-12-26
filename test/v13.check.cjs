const assert = require('node:assert/strict');
const { chromium } = require('/volume2/risu/itemx-plugin/node_modules/playwright');
const path = require('node:path');
const nav = require('./nav.cjs');
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 840 } });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.setDefaultTimeout(5000);
    const click = (s) => p.click(s);
    const act = (a) => click('[data-act="' + a + '"]');
    const search = p.locator('.fm-top input');
    const shot = async (n) => {
      if (process.env.FM13_DIR) await p.waitForSelector('.fm-toast', { state: 'detached', timeout: 8500 });
      if (process.env.FM13_DIR)
        await p.screenshot({ path: path.join(process.env.FM13_DIR, n + '.jpg'), quality: 92 });
    };
    await p.setContent('<meta name="viewport" content="width=device-width, initial-scale=1">');
    await p.evaluate(() => {
      window.__storeSeed = {
        'risuFolderMaster.labels': {
          defs: [{ id: 'play', name: '진행 중', color: 'green' }],
          tags: { c0: ['play'] },
        },
      };
    });
    await p.addScriptTag({ path: path.join(__dirname, 'mock-risuai.js') });
    await p.evaluate(() => {
      const f = __db.characterOrder[0];
      __db.characterOrder.push(...f.data.splice(2));
      __db.characters[0].additionalData = { creator: '유리', character_version: '2.0' };
      __db.characters[0].lastInteraction = Date.now() - 40 * 86400000;
    });
    await p.addScriptTag({ path: path.join(__dirname, '../dist/risu-folder-master.plugin.js') });
    await p.waitForFunction(() => window.__open);
    await p.evaluate(() => window.__open());
    await p.waitForSelector('.fm-ftile');
    await search.fill('동방환유기');
    await p.waitForTimeout(250);
    await search.evaluate((el) => {
      el.value = '아비도스';
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    await p.waitForSelector('.fm-card[data-id=c15]');
    assert.equal(await search.inputValue(), '');
    await click('.fm-rail [data-view="f-ba"]');
    await click('.fm-card[data-id=c1]');
    await click('[data-flab=play]');
    assert.match(await p.innerText('.fm-count'), /숨김 1개/);
    await act('unhide');
    await act('select-all');
    assert.equal(await p.locator('.fm-card.sel').count(), 1);
    await click('.fm-to[data-to="__root__"]');
    await p.waitForSelector('.fm-card[data-id=c1]');
    assert.equal(await p.locator('.fm-card').count(), 1);
    await act('undo-top');
    await p.waitForSelector('.fm-card[data-id=c0]');
    await click('.fm-card[data-id=c0]');
    await click('.fm-selbar [data-act="invert"]');
    assert.deepEqual(await p.locator('.fm-card.sel').evaluateAll((l) => l.map((e) => e.dataset.id)), ['c1']);
    await act('select-all');
    // 폴더가 비게 될 때만 한 번 묻는다. 취소하면 그대로다.
    await click('.fm-to[data-to="f-abydos"]');
    assert.match(await p.innerText('.fm-modal-back'), /폴더가 비게 됩니다[\s\S]*블루 아카이브/);
    await click('.fm-modal-back [data-x]');
    assert.equal(await p.evaluate(() => __db.characterOrder.find((f) => f.id === 'f-ba').data.length), 2);
    await click('.fm-to[data-to="f-abydos"]');
    await click('.fm-modal-back [data-ok]');
    await p.waitForFunction(() => !__db.characterOrder.some((f) => f.id === 'f-ba'));
    await p.waitForSelector('[data-act="undo-top"]:enabled');
    await act('undo-top');
    await p.waitForSelector('.fm-ftile[data-view="f-ba"]');
    await nav.root(p);
    await p.fill('.fm-find-folder', '동방');
    assert.equal(await p.locator('.fm-rail [data-folder]:visible').count(), 1);
    await p.fill('.fm-find-folder', '');
    await nav.home(p);
    await act('settings');
    await p.check('[data-field=creator]');
    await click('.fm-modal [data-ok]');
    await p.waitForSelector('.fm-modal', { state: 'hidden' });
    await act('smart');
    await p.fill('.fm-condition', '라벨:진행중 미사용:30일 제작자:유리 폴더:"블루 아카이브"');
    await click('[data-store]');
    await p.fill('.fm-field', '다시 이어갈 이야기');
    await click('[data-ok]');
    await p.waitForSelector('[data-smart]');
    assert.equal(await p.locator('.fm-card').count(), 1);
    assert.equal(await p.evaluate(() => __local.get('risuFolderMaster.ui').smart.length), 1);
    await act('clear-search');
    await click('[data-smart]');
    await click('.fm-card[data-id=c0]');
    assert.match(await p.innerText('.fm-card.sel'), /유리/);
    await shot('move');
    await click('.fm-to[data-to="f-abydos"]');
    await p.waitForFunction(() => __db.characterOrder[1].data.includes('c0'));
    await p.waitForSelector('[data-act="undo-top"]:enabled');
    await act('undo-top');
    await p.waitForFunction(() => __db.characterOrder[0].data.includes('c0'));
    await act('clear-search');
    await nav.root(p);
    await p.setViewportSize({ width: 390, height: 844 });
    await click('.fm-card[data-id=c10]');
    await act('move');
    await p.waitForSelector('.fm-pick-modal');
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390);
    await shot('mobile');
    assert.deepEqual(errors, []);
    console.log('PASS v1.3 search, hidden selection, last label, saved scope, one-tap move, emptied folder, undo, mobile');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
