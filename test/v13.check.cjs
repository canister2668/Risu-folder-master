const assert = require('node:assert/strict');
const { chromium } = require('/volume2/risu/itemx-plugin/node_modules/playwright');
const path = require('node:path');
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
    await p.waitForSelector('.fm-card:not(.loading)');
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
    await act('invert');
    assert.equal(await p.locator('.fm-card.sel').count(), 1);
    await act('to-root');
    await click('[data-apply]');
    await p.waitForSelector('.fm-card[data-id=c1]');
    assert.equal(await p.locator('.fm-card').count(), 1);
    await act('undo-top');
    await p.waitForSelector('.fm-card[data-id=c0]');
    await act('invert');
    await act('move');
    await click('[data-pick="f-abydos"]');
    assert.equal(await p.isChecked('[data-empty-ok]'), false);
    await click('[data-confirm-move]');
    assert.equal(await p.isVisible('[data-empty-ok]'), true);
    await p.check('[data-empty-ok]');
    await click('[data-confirm-move]');
    await p.waitForFunction(() => !__db.characterOrder.some((f) => f.id === 'f-ba'));
    await p.waitForSelector('[data-act="undo-top"]:visible');
    await act('undo-top');
    await p.waitForSelector('.fm-ftile[data-view="f-ba"]');
    await p.fill('.fm-find-folder', '동방');
    assert.equal(await p.locator('.fm-rail [data-folder]:visible').count(), 1);
    await p.fill('.fm-find-folder', '');
    await act('settings-top');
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
    await act('split');
    await click('[data-pick="f-abydos"]');
    await p.waitForSelector('.fm-dest');
    assert.match(await p.innerText('.fm-card.sel'), /유리/);
    await shot('split');
    await act('send');
    await click('[data-apply]');
    await p.waitForFunction(() => __db.characterOrder[1].data.includes('c0'));
    await p.waitForSelector('[data-act="undo-top"]:visible');
    await act('undo-top');
    await p.waitForFunction(() => __db.characterOrder[0].data.includes('c0'));
    await act('split');
    await act('clear-search');
    await p.setViewportSize({ width: 390, height: 844 });
    await click('.fm-card[data-id=c10]');
    await act('sheet');
    await p.waitForSelector('.fm-sheet');
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390);
    await shot('mobile');
    assert.deepEqual(errors, []);
    console.log('PASS v1.3 search, hidden selection, last label, saved scope, split move, undo, mobile');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
