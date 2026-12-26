// 정리 센터: 흩어져 있던 정리 도구를 한 화면에 모은다. 왼쪽은 할 일 목록, 오른쪽은 고른 도구.
// 도구들은 openModal(…, { tool: true }) 로 그리고, 정리 센터가 열려 있으면 떠 있는 창 대신 오른쪽 칸에 들어간다.
// 도구 안에서 여는 이름 묻기·확인은 그대로 창으로 뜬다.

const VIEW_TIDY = '__tidy__';
const tidy = { task: '', open: false, run: 0, close: null, mounted: false, busy: false, counts: {} };

const TIDY_TASKS = [
  ['한 번에', [
    ['reorg', 'sparkle', 'AI 재정리', '봇 소개를 읽고 폴더를 다시 짭니다', () => openReorg()],
  ]],
  ['확인할 것', [
    ['wizard', 'wand', '폴더 밖 봇 넣기', '이름·제작자·태그로 폴더를 제안합니다', () => openWizard()],
    ['archive', 'box', '오래 쉰 봇 보관', '보관함 폴더로 옮길 봇을 고릅니다', () => openArchive()],
    ['dups', 'copy', '중복 봇', '이름이 같거나 비슷한 봇을 비교합니다', () => openDuplicates()],
    ['check', 'scan', '빈 자리·겹침', '지워진 봇의 자리와 겹친 자리를 지웁니다', () => runCheck()],
    ['icons', 'image', '그림 없는 폴더', '어울리는 템플릿을 한 번에 넣습니다', () => openBatchIcons()],
  ]],
  ['기록', [
    ['snapshots', 'history', '배치 기록', '예전 배치로 되돌립니다', () => openSnapshots()],
    ['stats', 'chart', '통계', '폴더별로 쓰는 봇을 봅니다', () => openStats()],
  ]],
];
// 화면을 바꾸지 않고 바로 실행하는 것.
const TIDY_MORE = [
  ['reorder', 'move', '순서 편집'],
  ['sort-folders', 'sort', '폴더 정렬'],
  ['palette', 'command', '명령 창'],
  ['reload', 'refresh', '새로 불러오기'],
];

function tidyFind(key) {
  for (const [, list] of TIDY_TASKS) for (const t of list) if (t[0] === key) return t;
  return null;
}

// 할 일 개수. 봇이 많으면 중복 찾기가 무거울 수 있어 화면을 그린 뒤에 한 번만 센다.
function tidyCount() {
  if (!ui.app) return;
  const { folders, root } = currentModel();
  const ids = orderBotIds(ui.order);
  const a = plusStore.state.archive;
  tidy.counts = {
    wizard: root.length,
    archive: archiveList(a.days).filter((x) => !favIsStar(x.id)).length,
    dups: findDuplicates(ids, roster.chars, plusStore.state.dupIgnore).length,
    check: (ids.length - new Set(ids).size) + ids.filter((id) => roster.missing.has(id)).length,
    icons: folders.filter((f) => !f.imgFile).length,
    snapshots: snaps.list.length,
  };
  tidyPaintCounts();
}
const tidyCountSoon = debounce(tidyCount, 250);

function tidyPaintCounts() {
  if (!ui.app) return;
  const c = tidy.counts;
  const archive = plusStore.state.archive.on && c.archive >= ARCHIVE_MIN;
  const n = ['wizard', 'dups', 'check', 'icons'].filter((k) => c[k] > 0).length + (archive ? 1 : 0);
  const badge = ui.app.querySelector('[data-tidy-badge]');
  if (badge) { badge.textContent = n || ''; badge.hidden = !n; badge.parentElement.title = n ? `확인할 것 ${n}가지` : '정리 센터'; }
  ui.app.querySelectorAll('.fm-tasks [data-n]').forEach((el) => {
    const v = c[el.dataset.n];
    el.textContent = v === undefined ? '' : v ? String(v) : '없음';
    el.classList.toggle('zero', !v);
  });
}

function renderTidy() {
  const box = ui.app.querySelector('.fm-tasks');
  const row = ([key, i, name, desc]) => {
    const on = tidy.task === key;
    const count = key === 'reorg' || key === 'stats' ? '' : `<em data-n="${key}"></em>`;
    return `<button class="fm-task${on ? ' on' : ''}" data-task="${key}"${on ? ' aria-current="true"' : ''}>${icon(i)}<span><b>${name}</b><small>${desc}</small></span>${count}</button>`;
  };
  rerender(box, TIDY_TASKS.map(([title, list]) => `<h6>${title}</h6>${list.map(row).join('')}`).join('')
    + `<h6>바로 실행</h6><div class="fm-task-more">${TIDY_MORE.map(([a, i, t]) => `<button class="fm-btn" data-act="${a}">${icon(i)}${t}</button>`).join('')}</div>`);
  ui.app.classList.toggle('is-task', tidy.open);
  tidyPaintCounts();
}

// 정리 센터로 간다. 지금 옮길 수 없으면 false.
function tidyGo(key) {
  if (tidy.busy) return false;
  if (ui.reorder) { toast('순서 편집을 저장하거나 취소한 뒤 열 수 있습니다'); return false; }
  tidy.run++; // 닫히는 도구가 스스로 다시 열리지 않게
  tidyClosePane();
  ui.pending = null;
  ui.selected.clear();
  resetSearch();
  ui.view = VIEW_TIDY;
  tidy.task = key;
  tidy.open = !!key;
  render();
  return true;
}

// 위쪽 「정리 센터」 버튼. 넓은 화면은 마지막에 보던 도구를 바로 열고, 휴대폰은 목록부터 보인다.
function openTidy() {
  if (isNarrow()) { tidyGo(''); return; }
  (tidyFind(tidy.task) || TIDY_TASKS[0][1][0])[4]();
}

// 도구 함수를 감싼다. 어디서 부르든 정리 센터의 그 도구로 열고, 적용이 끝나면 최신 상태로 다시 그린다.
function tidyTool(key, fn) {
  return async function run(...args) {
    if (!ui.app || !tidyGo(key)) return;
    const id = ++tidy.run;
    tidy.mounted = false;
    let failed = false;
    try { await fn(...args); } catch (err) { failed = true; toastError(err); }
    // 그 사이 다른 도구를 열었거나 화면을 떠났으면 손대지 않는다.
    if (id !== tidy.run || !ui.app || ui.view !== VIEW_TIDY) return;
    if (tidy.mounted && !failed) { run(); return; }
    const t = tidyFind(key);
    ui.app.querySelector('.fm-pane').innerHTML = `<div class="fm-modal fm-inline"><h3>${icon(t[1])} ${t[2]}</h3><div class="fm-empty">${failed ? '열지 못했습니다' : key === 'icons' ? '모든 폴더에 그림이 있습니다' : '지금은 할 것이 없습니다'}</div></div>`;
  };
}

// openModal 과 같은 약속(setup(modal, close) · fm-close · Promise)으로 오른쪽 칸에 그린다.
function mountPane(html, setup) {
  tidy.close?.(null);
  const modal = document.createElement('div');
  modal.className = 'fm-modal fm-inline';
  modal.setAttribute('role', 'region');
  modal.innerHTML = html;
  const title = modal.querySelector('h3');
  title?.removeAttribute('id'); // 위에 뜨는 창의 제목 id 와 겹치지 않게
  if (title) modal.setAttribute('aria-label', title.textContent.trim());
  ui.app.querySelector('.fm-pane').replaceChildren(modal);
  tidy.mounted = true;
  return new Promise((resolve) => {
    let closed = false;
    const close = (value) => {
      if (closed) return;
      closed = true;
      if (tidy.close === close) tidy.close = null;
      modal.inert = true; // 다음 내용이 그려질 때까지 보이기만 한다
      modal.dispatchEvent(new CustomEvent('fm-close', { detail: value }));
      resolve(value);
    };
    tidy.close = close;
    setup(modal, close);
  });
}

function tidyClosePane() {
  tidy.close?.(null);
  ui.app?.querySelector('.fm-pane')?.replaceChildren();
}

// 그림을 받는 중처럼 끊으면 안 되는 동안 다른 곳으로 못 가게 한다.
function tidyLock(on) {
  tidy.busy = on;
  ui.app?.querySelectorAll('.fm-top,.fm-tasks').forEach((el) => { el.inert = on; });
}

const TIDY_CSS = `
.fm-tidy{display:none;min-height:0;min-width:0}
.is-tidy .fm-rail-col,.is-tidy .fm-main{display:none}
.is-tidy .fm-body{grid-template-columns:minmax(0,1fr)}
.is-tidy .fm-tidy{display:grid;grid-template-columns:286px minmax(0,1fr)}
.fm-tasks{min-height:0;overflow:auto;padding:8px 10px 16px;background:var(--panel);border-right:1px solid var(--line);overscroll-behavior:contain}
.fm-tasks h6{padding:12px 10px 5px;font-size:11.5px;font-weight:650;color:var(--muted)}
.fm-task{width:100%;display:flex;align-items:center;gap:11px;padding:9px 11px;border-radius:11px;text-align:left;color:var(--text-2);transition:background-color .12s}
.fm-task:hover{background:var(--surface)}
.fm-task.on{background:var(--surface-2);color:var(--text)}
.fm-task .fm-i{color:var(--muted)}.fm-task.on .fm-i{color:var(--accent-2)}
.fm-task span{flex:1;min-width:0}
.fm-task b{display:block;font-size:13.5px;font-weight:650;color:var(--text)}
.fm-task small{display:block;font-size:11.5px;color:var(--muted);line-height:1.4}
.fm-task em{font-style:normal;font-size:13.5px;font-weight:700;color:var(--text)}
.fm-task em.zero{font-size:11.5px;font-weight:600;color:var(--ok)}
.fm-task-more{display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:2px 4px}
.fm-task-more .fm-btn{padding:0 9px}
.fm-pane{min-width:0;min-height:0;background:var(--bg)}
.fm-modal.fm-inline{width:auto;height:100%;max-height:none;display:flex;flex-direction:column;overflow:auto;padding:18px 22px 0;border:0;border-radius:0;background:var(--bg);box-shadow:none;overscroll-behavior:contain}
.fm-inline>*{flex:none}
.fm-inline>h3{font-size:18px}
.fm-inline .fm-desc{max-width:680px}
.fm-inline .fm-arch-list,.fm-inline .fm-stat-rows{max-height:none;overflow:visible}
.fm-inline>.fm-modal-actions{position:sticky;bottom:0;z-index:2;margin:auto -22px 0;padding:12px 22px;background:var(--panel);border-top:1px solid var(--line)}
.fm-inline>.fm-modal-actions [data-x]{display:none}
.fm-inline>:nth-last-child(2){margin-bottom:18px}
.fm-inline>.fm-modal-actions:not(:has(button:not([data-x]))){display:none}
@media (max-width:760px){
  .is-tidy .fm-tidy{grid-template-columns:minmax(0,1fr)}
  .fm-tasks{border-right:0;background:var(--bg);padding:4px 10px 20px}
  .is-task .fm-tasks,.is-tidy:not(.is-task) .fm-pane{display:none}
  .fm-task{padding:12px 11px}
  .fm-task-more .fm-btn{height:44px}
  .fm-modal.fm-inline{padding:14px 14px 0}
  .fm-inline>.fm-modal-actions{margin:auto -14px 0;padding:10px 14px;flex-wrap:wrap}
  .fm-inline>.fm-modal-actions .fm-btn{height:44px;padding:0 13px}
}
`;
