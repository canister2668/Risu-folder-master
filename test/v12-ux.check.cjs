// v1.2 UI/UX 개편 검증: 폴더 내부 정렬·필터·저장, 상단 되돌리기, 개별 봇 폴더 밖으로, 라벨 검색, 중복 봇 비교 칩, 4테마·모바일 캡처.
const { chromium } = require('/volume2/risu/itemx-plugin/node_modules/playwright');
const fs = require('node:fs');
const path = require('node:path');
const nav = require('./nav.cjs');

const dist = fs.readFileSync(path.join(__dirname, '../dist/risu-folder-master.plugin.js'), 'utf8');
const mock = fs.readFileSync(path.join(__dirname, 'mock-risuai.js'), 'utf8');
const outDir = process.env.FM_SHOT_DIR || path.join(__dirname, 'shots');
fs.mkdirSync(outDir, { recursive: true });

const results = [];
const ok = (c, m, x) => { results.push(!!c); console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== undefined ? ' :: ' + JSON.stringify(x).slice(0, 260) : '')); };

async function boot(browser, viewport, opts = {}) {
  const mobile = viewport.width < 700;
  const page = await browser.newPage({ viewport, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: 1.35 });
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.setContent('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body></body></html>');
  await page.evaluate(([extra, storeSeed, localSeed]) => {
    if (extra) window.__extraChars = extra;
    if (storeSeed) window.__storeSeed = storeSeed;
    if (localSeed) window.__localSeed = localSeed;
  }, [opts.extra || null, opts.storeSeed || null, opts.localSeed || null]);
  await page.addScriptTag({ content: mock });
  await page.addScriptTag({ content: dist });
  await page.waitForFunction(() => window.__open);
  await page.evaluate(() => window.__open());
  await page.waitForSelector('.fm-ftile');
  await page.waitForTimeout(700);
  return { page, errs };
}

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  try {
    const DAY = 86400e3;
    const extra = [
      { chaId: 'c30', name: '아리스 v2.0', lastInteraction: Date.now() - 20 * DAY, modules: 2, assets: 45 },
      { chaId: 'c31', name: '테스트 봇 A', lastInteraction: Date.now() - 90 * DAY, modules: 1, assets: 12 },
    ];
    const storeSeed = {
      'risuFolderMaster.favorites': { stars: ['c0', 'c10'], pins: ['f-th'], folder: { on: false, name: '', imgFile: '' } },
      'risuFolderMaster.labels': {
        defs: [
          { id: 'l-play', name: '진행 중', emoji: '▶️', color: 'yellow' },
          { id: 'l-fav', name: '최애', emoji: '❤️', color: 'pink' },
          { id: 'l-done', name: '엔딩 봄', emoji: '🏁', color: 'green' },
        ],
        tags: { c0: ['l-fav'], c1: ['l-play'], c2: ['l-fav', 'l-play'], c10: ['l-done'] },
        opts: { solo: '', finish: 'l-done' },
      },
    };
    const { page: p, errs } = await boot(browser, { width: 1280, height: 860 }, { extra, storeSeed });

    // 색 미지정 폴더를 추가해 스마트 콜라주(2개=2분할, 3개=좌1+우2) + 레일 통일을 함께 검증
    await p.evaluate(() => {
      const fba = window.__db.characterOrder.find((x) => x.id === 'f-ba');
      const pair = fba.data.splice(-2, 2);
      window.__db.characterOrder.splice(1, 0,
        { id: 'f-col2', name: '콜라주2', data: pair, color: 'default', imgFile: '' },
        { id: 'f-col3', name: '콜라주3', data: ['c10', 'c11', 'c12'], color: 'default', imgFile: '' },
      );
      window.__db.characterOrder = window.__db.characterOrder.filter((x) => !['c10', 'c11', 'c12'].includes(x));
    });
    await nav.more(p, 'reload');
    await p.waitForTimeout(600);
    await nav.home(p);
    const homeMosaics = await p.locator('.fm-folders .fm-thumb.fm-mosaic').count();
    await nav.root(p); await p.waitForTimeout(300);

    // 1. 홈 화면: 스마트 콜라주에 빈 슬롯 없음 + 레일 미니 모자이크 통일 + 접힌 라벨 색 점 프리뷰
    const mosaicCheck = await p.evaluate(() => {
      const mosaics = [...document.querySelectorAll('.fm-thumb.fm-mosaic')];
      const emptySlots = mosaics.flatMap((m) => [...m.querySelectorAll(':scope > i')]).filter((i) => !i.querySelector('img') && !i.dataset.src);
      return {
        total: mosaics.length,
        rail: document.querySelectorAll('.fm-rail .fm-thumb.fm-mosaic').length,
        c2: document.querySelectorAll('.fm-thumb.fm-mosaic.c2').length,
        c3: document.querySelectorAll('.fm-thumb.fm-mosaic.c3').length,
        empty: emptySlots.length,
      };
    });
    ok(homeMosaics >= 2 && mosaicCheck.rail >= 2 && mosaicCheck.c2 >= 1 && mosaicCheck.c3 >= 1 && mosaicCheck.empty === 0, 'smart collage fills all slots and unifies rail + home', mosaicCheck);
    ok(await p.locator('.fm-rail .fm-dot-strip i').count() >= 3, 'folded label section shows color dot preview');
    await nav.home(p);
    ok(await p.isVisible('[data-act="settings"]'), 'direct settings gear button in top bar');
    await p.locator('.fm-app').screenshot({ path: path.join(outDir, 'fm-live-v12-home-dark.jpg'), type: 'jpeg', quality: 92 });

    // 2. 폴더 내부: 정렬 + 라벨 빠른 필터 + 이 순서로 저장 + 상단 되돌리기 필
    await p.click('.fm-ftile[data-view="f-ba"]');
    await p.waitForTimeout(300);
    ok(await p.isVisible('.fm-filterbar'), 'in-folder sort & label filter bar shown');
    ok(await p.locator('.fm-filterbar [data-flab="l-fav"]').count() === 1, 'label filter chip reflects used labels in folder');
    await p.click('.fm-filterbar [data-flab="l-fav"]');
    await p.waitForTimeout(200);
    ok(await p.locator('.fm-scroll .fm-card').count() === 2, 'label filter chip filters bots in folder');
    await p.click('.fm-filterbar [data-flab=""]');
    await p.selectOption('.fm-filterbar [data-fsort]', 'name');
    await p.waitForTimeout(200);
    ok(await p.isVisible('[data-act="save-folder-sort"]'), 'save-order button appears when sorted');
    await p.click('.fm-card[data-id="c0"]');
    await p.locator('.fm-app').screenshot({ path: path.join(outDir, 'fm-live-v12-folder-filter.jpg'), type: 'jpeg', quality: 92 });
    await p.click('[data-act="clear"]');
    await p.click('[data-act="save-folder-sort"]');
    await p.waitForTimeout(500);
    ok(await p.isEnabled('[data-act="undo-top"]'), 'top undo button enabled after save');
    await p.click('[data-act="undo-top"]');
    await p.waitForTimeout(500);

    // 3. 개별 봇 ⋯ 메뉴에 '폴더 밖으로' 항목 존재 및 동작
    await p.click('.fm-card[data-id="c0"] [data-more]');
    await p.waitForTimeout(150);
    ok(await p.locator('.fm-ctx [data-a="to-root-one"]').count() === 1, 'card menu offers to-root for bots inside folder');
    await p.keyboard.press('ArrowDown');
    await p.keyboard.press('Escape');
    await p.waitForTimeout(150);
    ok(await p.locator('.fm-ctx').count() === 0, 'Esc closes card menu');

    // 4. 검색: 라벨명 검색 + 커스텀 × 지우기 + 검색 헤더 전환
    await p.click('[data-act="back"]');
    await p.fill('.fm-top .fm-search input', '최애');
    await p.waitForTimeout(300);
    ok((await p.textContent('.fm-head h2')).includes('최애'), 'search updates main header');
    ok(await p.isVisible('.fm-search-clear'), 'custom clear button visible while searching');
    ok(await p.locator('.fm-card[data-id="c0"]').count() >= 1, 'search matches bots by label name');
    await p.click('.fm-search-clear');
    await p.waitForTimeout(250);
    ok(await p.textContent('.fm-head h2') === '모든 폴더', 'clear button resets search');

    // 5. 중복 봇 찾기: 유지/정리 대상 필 + 스펙 칩
    await nav.tool(p, 'dups');
    await p.waitForSelector('.fm-state-pill');
    ok(await p.locator('.fm-state-pill.keep').count() === 1 && await p.locator('.fm-state-pill.del').count() === 1, 'duplicates modal shows keep & clean state pills');
    ok(await p.locator('.fm-spec-chip').count() >= 1, 'duplicates modal shows module/asset spec chips');
    await p.locator('.fm-app').screenshot({ path: path.join(outDir, 'fm-live-v12-dups.jpg'), type: 'jpeg', quality: 92 });
    await p.keyboard.press('Escape');
    await p.waitForTimeout(200);

    // 6. 설정 모달 닫기(×) + Mint Light 테마 캡처
    await p.click('[data-act="settings"]');
    await p.waitForSelector('.fm-set-modal .fm-modal-hd [data-x]');
    await p.click('[data-tab="side"]');
    await p.click('[data-mode="all"]'); await p.click('[data-cols="4"]');
    ok(await p.evaluate(() => getComputedStyle(document.querySelector('[data-sb-preview]')).gridTemplateColumns.split(' ').length) === 4, 'sidebar tab previews the grid live');
    await p.click('[data-mode="off"]');
    await p.click('[data-tab="look"]');
    await p.click('[data-theme="mint"]');
    await p.click('.fm-modal [data-ok]');
    await p.waitForTimeout(350);
    await p.locator('.fm-app').screenshot({ path: path.join(outDir, 'fm-live-v12-home-mint.jpg'), type: 'jpeg', quality: 92 });

    // 7. 모바일 캡처 (Dark)
    const { page: m, errs: mErrs } = await boot(browser, { width: 390, height: 844 }, { extra, storeSeed });
    const mobOv = await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    ok(mobOv <= 0, 'mobile has zero horizontal overflow', mobOv);
    await m.screenshot({ path: path.join(outDir, 'fm-live-v12-mobile.jpg'), type: 'jpeg', quality: 92 });
    ok(errs.length === 0 && mErrs.length === 0, 'zero page errors', { errs, mErrs });

    await p.close();
    await m.close();
  } finally {
    await browser.close();
  }
  const fail = results.filter((x) => !x).length;
  console.log(`\nv1.2 checks: ${results.length - fail}/${results.length} passed`);
  process.exit(fail ? 1 : 0);
})();
