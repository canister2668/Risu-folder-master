// 폴더 재정리(1.4.0) 화면 시험: 가짜 runLLMModel 로 분석 → 미리보기 → 적용 → 되돌리기, 모두 다시 만들기, 오류 표시.
const assert = require('node:assert/strict');
const { chromium } = require('/volume2/risu/itemx-plugin/node_modules/playwright');
const path = require('node:path');

async function page(browser, setup) {
  const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.setDefaultTimeout(6000);
  await p.setContent('<meta name="viewport" content="width=device-width, initial-scale=1">');
  await p.addScriptTag({ path: path.join(__dirname, 'mock-risuai.js') });
  await p.evaluate(setup || (() => {}));
  await p.evaluate(() => {
    __db.characters[10].desc = '<p>{{#if x}}{{/if}}블루 아카이브 팬봇 설명</p>';
    window.__llm = [];
    // 이름 번호로 답한다: c0~c19 블루 아카이브 단일, c20 오리지널 단일 현대, c21~ 동방 시뮬 판타지.
    Risuai.runLLMModel = async ({ mode, messages }) => {
      window.__llm.push({ mode, user: messages[1].content });
      if (window.__llmDelay) await new Promise((r) => setTimeout(r, window.__llmDelay));
      if (window.__llmFail) return { type: 'fail', result: 'API 키가 없습니다' };
      // __llmBlock: 이 이름이 들어 있는 묶음은 빈 응답(차단처럼).
      if (window.__llmBlock && messages[1].content.includes(window.__llmBlock)) return { type: 'success', result: '' };
      const names = [...messages[1].content.matchAll(/^(\d+)\. ([^|\n]+)/gm)].map((m) => [Number(m[1]), m[2].trim()]);
      const out = names.map(([i, name]) => {
        const k = __db.characters.findIndex((c) => c.name === name);
        if (k < 20 && k !== 4) return { i, f: 'single', g: 'school', ip: '블루 아카이브', s: '', t: [] };
        if (k === 4) return { i, f: 'multi', g: 'school', ip: '블루아카이브', s: '', t: [] };
        if (k === 20) return { i, f: 'single', g: 'modern', ip: '', s: '', t: [] };
        return { i, f: 'sim', g: 'fantasy', ip: '동방 프로젝트', s: '', t: ['탄막'] };
      });
      const text = '```json\n' + JSON.stringify(out) + '\n```';
      // __llmCut: 응답 길이 제한처럼 앞 3개 객체 뒤에서 자른다.
      if (window.__llmCut && out.length > 3) { const j = JSON.stringify(out); let n = 0, k = 0; for (; k < j.length; k++) if (j[k] === '}' && ++n === 3) break; return { type: 'success', result: j.slice(0, k + 1) + ',{"i":' }; }
      // __llmStream: 플러그인 제공 모델처럼 누적 글 조각 스트림으로 준다.
      if (window.__llmStream) { const parts = [text.slice(0, 40), text]; return { type: 'streaming', result: new ReadableStream({ start(c) { for (const p of parts) c.enqueue({ 0: p }); c.close(); } }) }; }
      return { type: 'success', result: text };
    };
  });
  await p.addScriptTag({ path: path.join(__dirname, '../dist/risu-folder-master.plugin.js') });
  await p.waitForFunction(() => window.__open);
  await p.evaluate(() => window.__open());
  await p.waitForSelector('.fm-card:not(.loading)');
  return { p, errors };
}

const shot = async (p, n) => { if (process.env.FMRZ_DIR) { await p.locator('.fm-rz').screenshot({ path: path.join(process.env.FMRZ_DIR, n + '.png') }); } };
const folders = (p) => p.evaluate(() => __db.characterOrder.filter((x) => typeof x === 'object').map((f) => `${f.name}[${f.data.length}]`).join(' '));

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  let pass = 0;
  const ok = (cond, name, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== '' ? ' :: ' + JSON.stringify(extra) : ''}`); if (cond) pass++; else process.exitCode = 1; };
  try {
    const { p, errors } = await page(browser);
    await p.click('[data-act="menu"]');
    await p.click('.fm-menu [data-act="reorg"]');
    await p.waitForSelector('.fm-rz');
    ok(/분석 0 \/ 6/.test(await p.innerText('[data-rz-an]')), 'starts with nothing analysed for 6 loose bots', await p.innerText('[data-rz-an] b'));
    await p.click('[data-rz-run="need"]');
    await p.waitForSelector('[data-rz-pick]');
    const llm = await p.evaluate(() => window.__llm);
    ok(llm.length === 1 && llm[0].mode === 'otherAx', 'one batch sent to the auxiliary model', llm.map((x) => x.mode));
    ok(llm[0].user.includes('설명: 블루 아카이브 팬봇 설명') && !llm[0].user.includes('{{'), 'prompt carries cleaned description');
    ok(/분석 6 \/ 6/.test(await p.innerText('[data-rz-an]')), 'all loose bots analysed');
    const prev = await p.innerText('[data-rz-prev]');
    ok(/블루 아카이브 \(있는 폴더에 추가\)/.test(prev) && /봇 5개/.test(prev), 'loose BA bots go to the existing BA folder', prev.split('\n').slice(0, 3));
    ok(/그대로 두는 봇 1개/.test(prev), 'single small group stays put');
    await p.waitForSelector('.fm-toast', { state: 'detached', timeout: 9000 }).catch(() => {});
    await shot(p, 'reorg-root');
    const stored = await p.evaluate(() => Object.keys(window.__local.get('risuFolderMaster.profiles')?.by || {}).length);
    ok(stored === 6, 'profiles saved on this device', stored);
    await p.click('.fm-rz [data-ok]');
    await p.waitForSelector('.fm-rz', { state: 'detached' });
    await p.waitForFunction(() => __db.characterOrder[0].data.length === 15);
    ok(true, 'apply moves 5 bots into 블루 아카이브');
    const snaps = await p.evaluate(() => window.__local.get('risuFolderMaster.snapshots')?.list?.[0]?.label);
    ok(snaps === '폴더 재정리 전', 'pinned snapshot taken before applying', snaps);
    await p.click('[data-act="undo-top"]');
    await p.waitForFunction(() => __db.characterOrder[0].data.length === 10);
    ok(true, 'undo restores');

    // 모든 폴더 다시 만들기: 아비도스 폴더는 블루 아카이브로 합쳐 지우고, 동방환유기는 이름 그대로 이어 씀.
    await p.click('[data-act="menu"]');
    await p.click('.fm-menu [data-act="reorg"]');
    await p.click('[data-rz-scope="all"]');
    ok(await p.getAttribute('[data-rz-scope="all"]', 'aria-pressed') === 'true' && await p.getAttribute('[data-rz-scope="root"]', 'aria-pressed') === 'false', 'scope toggle follows the choice');
    ok(/분석 6 \/ 30/.test(await p.innerText('[data-rz-an]')), 'all scope counts every bot (ghost excluded)', await p.innerText('[data-rz-an] b'));
    await p.click('[data-rz-run="need"]');
    await p.waitForFunction(() => /분석 30 \/ 30/.test(document.querySelector('[data-rz-an]')?.innerText || ''));
    const prev2 = await p.innerText('[data-rz-prev]');
    await p.waitForSelector('.fm-toast', { state: 'detached', timeout: 9000 }).catch(() => {});
    await shot(p, 'reorg-all');
    if (process.env.FMRZ_DIR) { await p.evaluate(() => { const m = document.querySelector('.fm-rz'); m.scrollTop = m.scrollHeight; }); await shot(p, 'reorg-all-preview'); }
    ok(/블루 아카이브 \(다시 채움\)/.test(prev2), 'BA folder is refilled', prev2.split('\n').slice(0, 2));
    ok(/동방환유기 \(「동방 프로젝트」로 변환\)/.test(prev2), 'Touhou folder converted, keeps its name');
    ok(/지워지는 폴더 1개: 아비도스 대책위원회\(5\)/.test(prev2), 'Abydos folder listed for removal');
    await p.click('[data-rz-lock="f-abydos"]');
    const prev3 = await p.innerText('[data-rz-prev]');
    ok(!/지워지는 폴더/.test(prev3) && /봇 15개/.test(prev3), 'locking a folder keeps it out of the plan');
    await p.click('[data-rz-lock="f-abydos"]');
    await p.click('.fm-rz [data-ok]');
    await p.waitForFunction(() => __db.characterOrder.filter((x) => typeof x === 'object').length === 2);
    ok(await folders(p) === '블루 아카이브[20] 동방환유기[10]', 'rebuild result', await folders(p));
    ok(await p.evaluate(() => __db.characterOrder.filter((x) => typeof x === 'string').join()) === 'c20', 'unmatched bot left at root');
    ok(await p.evaluate(() => __db.characterOrder[1].color) === 'purple', 'converted folder keeps colour');

    // 폴더 메뉴 「이 폴더 나누기」: 범위가 그 폴더로 잡힌다.
    await p.click('.fm-rail [data-view="f-th"]', { button: 'right' }).catch(() => {});
    const hasItem = await p.$('.fm-ctx [data-a="reorg-split"]');
    if (hasItem) {
      await hasItem.click();
      await p.waitForSelector('.fm-rz');
      ok(/동방환유기」 나누기/.test(await p.innerText('.fm-rz [data-rz-scope="folder"]')) && await p.getAttribute('[data-rz-scope="folder"]', 'aria-pressed') === 'true', 'folder menu opens split scope');
      await p.click('.fm-rz [data-x]');
    } else ok(false, 'folder menu has split item');
    ok(errors.length === 0, 'no page errors', errors);
    await p.close();

    // 모델 오류는 창에 그대로 보인다.
    const b = await page(browser, () => { window.__llmFail = true; });
    await b.p.click('[data-act="menu"]');
    await b.p.click('.fm-menu [data-act="reorg"]');
    await b.p.click('[data-rz-run="need"]');
    await b.p.waitForSelector('[data-rz-an] .fm-note.warn');
    ok(/API 키가 없습니다/.test(await b.p.innerText('[data-rz-an] .fm-note')), 'model failure is shown', await b.p.innerText('[data-rz-an] .fm-note'));
    ok(await b.p.evaluate(() => window.__llm.length) === 2, 'failed batch retried once');
    ok(b.errors.length === 0, 'no page errors (fail)', b.errors);

    // 응답이 잘려도 빠진 봇을 작은 묶음으로 다시 물어 모두 채운다. 분석 중 창을 닫아도 계속된다.
    const d = await page(browser, () => { window.__llmCut = true; window.__llmDelay = 400; });
    await d.p.click('[data-act="menu"]');
    await d.p.click('.fm-menu [data-act="reorg"]');
    await d.p.click('[data-rz-run="need"]');
    await d.p.click('.fm-rz [data-x]');
    await d.p.waitForFunction(() => Object.keys(window.__local.get('risuFolderMaster.profiles')?.by || {}).length === 6, null, { timeout: 15000 });
    ok(true, 'truncated replies: all 6 bots filled after closing the dialog');
    const calls = await d.p.evaluate(() => window.__llm.length);
    ok(calls === 2, 'one split retry for the 3 missing bots', calls);
    await d.p.waitForSelector('.fm-toast');
    ok(/AI 분석 완료 · 6개/.test(await d.p.innerText('.fm-toast')), 'toast reports the result when the dialog is closed', await d.p.innerText('.fm-toast'));
    ok(d.errors.length === 0, 'no page errors (cut)', d.errors);

    // 스트리밍 응답도 읽는다.
    const f = await page(browser, () => { window.__llmStream = true; });
    await f.p.click('[data-act="menu"]');
    await f.p.click('.fm-menu [data-act="reorg"]');
    await f.p.click('[data-rz-run="need"]');
    await f.p.waitForFunction(() => /분석 6 \/ 6/.test(document.querySelector('[data-rz-an]')?.innerText || ''));
    ok(true, 'streaming replies are read to the end');
    ok(f.errors.length === 0, 'no page errors (stream)', f.errors);

    // 한 봇 때문에 묶음 전체가 빈 응답이면 반으로 나눠 그 봇만 실패로 남긴다(끝에 한 번 더 묻는다).
    const g = await page(browser, () => { window.__llmBlock = '세리카'; });
    await g.p.click('[data-act="menu"]');
    await g.p.click('.fm-menu [data-act="reorg"]');
    await g.p.click('[data-rz-run="need"]');
    await g.p.waitForFunction(() => /분류하지 못한 봇/.test(document.querySelector('[data-rz-an]')?.innerText || ''), null, { timeout: 40000 });
    const gt = await g.p.innerText('[data-rz-an]');
    ok(/분석 5 \/ 6/.test(gt) && /분류하지 못한 봇 1개/.test(gt) && /빈 응답/.test(gt), 'blocked bot isolated, others classified', gt.replace(/\s+/g, ' ').slice(0, 160));
    ok(g.errors.length === 0, 'no page errors (block)', g.errors);

    // 폴더 마스터를 닫아도 분석이 이어지고, RisuAI 화면 위쪽 진행 막대 → 완료 표시 → 누르면 재정리 창이 열린다.
    const e = await page(browser, () => { window.__single = true; window.__singleDelay = 120; window.__llmDelay = 700; });
    await e.p.click('[data-act="menu"]');
    await e.p.click('.fm-menu [data-act="reorg"]');
    await e.p.click('[data-rz-run="need"]');
    await e.p.click('.fm-rz [data-x]');
    await e.p.click('[data-act="close"]');
    const pill = () => e.p.evaluate(() => (window.__rootEls || []).find((x) => x['x-id'] === 'risu-folder-master-progress') || null);
    await e.p.waitForFunction(() => (window.__rootEls || []).some((x) => x['x-id'] === 'risu-folder-master-progress' && /폴더 재정리 · (봇 소개 읽는 중|AI 분류 중)/.test(x.html)), null, { timeout: 8000 });
    const running = await pill();
    ok(/class="fmrz-fill" style="width:\d+%"/.test(running.html), 'progress pill with bar shown after closing Folder Master', running.html.replace(/<[^>]+>/g, ' ').trim());
    await e.p.waitForFunction(() => (window.__rootEls || []).some((x) => x['x-id'] === 'risu-folder-master-progress' && /AI 분석 완료 · 6개/.test(x.html)), null, { timeout: 15000 });
    ok((await pill()).cls === 'fmrz-ok', 'completion badge stays after finishing in the background');
    ok(await e.p.evaluate(() => Object.keys(window.__local.get('risuFolderMaster.profiles')?.by || {}).length) === 6, 'all bots analysed with Folder Master closed');
    ok(await e.p.evaluate(() => window.__llm[0].user.includes('설명: 블루 아카이브 팬봇 설명')), 'descriptions read with Folder Master closed');
    await e.p.evaluate(() => window.__rootClicks[window.__rootClicks.length - 1]({ clientX: 500, clientY: 500 }));
    await e.p.waitForTimeout(300);
    ok(!(await e.p.$('.fm-rz')), 'click outside the badge does nothing');
    await e.p.evaluate(() => window.__rootClicks[window.__rootClicks.length - 1]({ clientX: 20, clientY: 20 }));
    await e.p.waitForSelector('.fm-rz');
    ok(/분석 6 \/ 6/.test(await e.p.innerText('[data-rz-an]')), 'tapping the badge opens the result');
    await e.p.waitForFunction(() => !(window.__rootEls || []).some((x) => x['x-id'] === 'risu-folder-master-progress'));
    ok(true, 'badge removed once seen');
    ok(e.errors.length === 0, 'no page errors (background)', e.errors);

    // 해적판(single): 기기 캐시에만 있는 봇은 소개를 다시 읽고 나서 묻는다.
    const c = await page(browser, () => { window.__single = true; window.__singleDelay = 10; });
    await c.p.click('[data-act="menu"]');
    await c.p.click('.fm-menu [data-act="reorg"]');
    await c.p.click('[data-rz-run="need"]');
    await c.p.waitForSelector('[data-rz-pick]', { timeout: 15000 });
    ok(await c.p.evaluate(() => window.__llm[0].user.includes('설명: 블루 아카이브 팬봇 설명')), 'single mode reads description before asking');
    ok(c.errors.length === 0, 'no page errors (single)', c.errors);
  } finally {
    await browser.close();
  }
  console.log(`\n${pass} passed${process.exitCode ? ' (with failures)' : ''}`);
})();
