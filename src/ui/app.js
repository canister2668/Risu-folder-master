// 관리 화면. 상태(ui) → render() 로 다시 그리고, 이벤트는 루트에 한 번만 단다.

const ROOT = '__root__';
const VIEW_ALL = '__all__';
const VIEW_STARS = '__favorites__';
const PREFS_KEY = 'risuFolderMaster.ui';
const LAST_DEST_MAX = 2; // 레일에 「방금 옮긴 폴더」로 남길 수

const ui = {
  chars: roster.chars,
  order: [],
  view: VIEW_ALL,
  display: 'grid',
  query: '',
  folderSort: 'default',
  folderLabel: '',
  selected: new Set(),
  anchor: null,
  lastDest: [],
  visible: [],
  reorder: null,
  grid: normalizeGrid(null),
  observer: null,
  cardObserver: null,
  prefs: null,
  app: null,
};

// ── 데이터 모양 ──

function currentModel() {
  const folders = [];
  const root = [];
  if (ui.reorder) {
    const meta = new Map(ui.order.filter(isFolder).map((f) => [f.id, f]));
    for (const f of ui.reorder.layout.folders) folders.push({ ...meta.get(f.id), data: f.data });
    root.push(...ui.reorder.layout.root);
  } else {
    for (const item of ui.order) {
      if (isFolder(item)) folders.push(item);
      else if (typeof item === 'string') root.push(item);
    }
  }
  return { folders, root };
}

function folderById(id) {
  return currentModel().folders.find((f) => f.id === id) || null;
}

function botName(id) {
  return roster.chars.get(id)?.name || (roster.missing.has(id) ? '(없는 봇)' : '');
}

// ── 조각 ──

// 그림 없는 폴더를 서로 구분하기 위한 표시: 이름 맨 앞 이모지, 없으면 첫 글자.
function folderInitial(name) {
  const s = String(name || '').trim();
  const emo = s.match(/^\p{Extended_Pictographic}\uFE0F?/u)?.[0];
  return emo || s.match(/[\p{L}\p{N}]/u)?.[0] || '';
}

// 색을 고르지 않은 폴더는 이름에서 뽑은 차분한 2톤 색을 쓴다(이 화면 안에서만, RisuAI 사이드바 색은 그대로).
function folderTintPair(folder) {
  if (folder.color && folder.color !== 'default' && FOLDER_HEX[folder.color]) {
    return [FOLDER_HEX[folder.color], FOLDER_HEX_DARK[folder.color] || FOLDER_HEX[folder.color]];
  }
  const s = String(folder.name || '');
  if (!s) return [FOLDER_HEX.default, FOLDER_HEX_DARK.default];
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
  return [`hsl(${h} 36% 45%)`, `hsl(${h} 38% 30%)`];
}

// 스마트 콜라주: 2개면 좌우 2분할, 3개면 좌1+우2, 4개면 2×2(빈 회색 칸 없음). 이미 아는 봇만, 새로 읽지 않는다.
function folderMosaic(folder) {
  const imgs = [];
  for (const id of folder.data || []) {
    const im = roster.chars.get(id)?.image;
    if (im) imgs.push(im);
    if (imgs.length === 4) break;
  }
  if (imgs.length < 2) return '';
  const layout = imgs.length === 2 ? 'c2' : imgs.length === 3 ? 'c3' : 'c4';
  const cell = (im) => { const src = avatars.peek(im); return src ? `<i><img src="${esc(src)}" alt=""></i>` : `<i data-src="${esc(im)}"></i>`; };
  return `<span class="fm-thumb fm-mosaic ${layout}">${imgs.map(cell).join('')}</span>`;
}

function folderThumb(folder, cls = '') {
  const src = folder.imgFile ? avatars.peek(folder.imgFile) : null;
  if (!folder.imgFile) {
    // 색을 고른 폴더는 그 색이 표시이므로 봇 그림 모음은 색 없는 폴더에만 쓴다(메인 타일과 좌측 레일 통일).
    if ((cls.includes('big') || cls.includes('rail')) && (!folder.color || folder.color === 'default')) {
      const m = folderMosaic(folder);
      if (m) return m;
    }
    const ini = folderInitial(folder.name);
    const [c, c2] = folderTintPair(folder);
    return `<span class="fm-thumb ${cls}${ini ? ' fm-ini' : ''}" style="--c:${c};--c2:${c2}">${ini ? esc(ini) : icon('folder')}</span>`;
  }
  const color = FOLDER_HEX[folder.color] || FOLDER_HEX.default;
  const inner = src ? `<img src="${esc(src)}" alt="">` : icon('folder');
  const lazy = !src ? ` data-src="${esc(folder.imgFile)}"` : '';
  return `<span class="fm-thumb ${cls}" style="--c:${color}"${lazy}>${inner}</span>`;
}

function avatarHtml(c, id) {
  const initial = esc(((c ? c.name : '') || '').match(/[\p{L}\p{N}]/u)?.[0] || '?');
  if (!c || !c.image) return `<div class="fm-av">${initial}</div>`;
  const src = avatars.peek(c.image);
  if (src) return `<div class="fm-av">${initial}<img src="${esc(src)}" alt=""></div>`;
  return `<div class="fm-av" data-src="${esc(c.image)}">${initial}</div>`;
}

function cardHtml(id, container) {
  const c = ui.chars.get(id);
  const meta = [];
  if (c) {
    const t = timeAgo(c.last);
    if (manage.fields.creator && c.creator) meta.push(`<span>@${esc(c.creator)}</span>`);
    if (t && manage.fields.last !== false) meta.push(`<span title="마지막 대화 ${esc(t.full)}">${icon('chat')}${esc(t.short)}</span>`);
    if (c.group) meta.push(`<span title="그룹 채팅">${icon('users')}</span>`);
    if (c.modules) meta.push(`<span class="fm-extra" title="모듈 ${c.modules}개">${icon('puzzle')}${c.modules}</span>`);
    if (c.assets) meta.push(`<span class="fm-extra" title="에셋 ${c.assets}개">${icon('image')}${c.assets}</span>`);
    if (container === VIEW_STARS || isLabelView(container)) meta.unshift(`<span class="fm-fav-where" title="원래 위치">${icon('folder')}${esc(favFolderName(id))}</span>`);
    const lbls = labelChipsHtml(id);
    if (lbls && manage.fields.labels !== false) meta.unshift(`<span class="fm-lbls fm-lbls-dots">${labelDotsHtml(id)}</span><span class="fm-lbls fm-lbls-full">${lbls}</span>`);
  } else if (roster.missing.has(id)) meta.push('<span>캐릭터가 지워졌습니다</span>');
  else if (roster.failed.has(id)) meta.push(`<button class="fm-link" data-retry="${esc(id)}">다시 읽기</button>`);
  if (c && roster.failed.has(id)) meta.unshift(`<span class="fm-warn">갱신 실패</span><button class="fm-link" data-retry="${esc(id)}">다시 읽기</button>`);
  const selected = ui.selected.has(id);
  const ghost = !c && roster.missing.has(id);
  const failed = !c && !ghost && roster.failed.has(id);
  const name = c ? c.name : ghost ? '(없는 봇)' : failed ? '읽기 실패' : '불러오는 중…';
  const state = ghost ? ' ghost-bot' : failed ? ' failed' : !c ? ' loading' : '';
  const favCls = container === VIEW_STARS ? ' fav-card' : '';
  return `<div class="fm-card${selected ? ' sel' : ''}${state}${favCls}" data-id="${esc(id)}" data-container="${esc(container)}" title="${esc(c ? c.name : id)}" tabindex="0" role="checkbox" aria-checked="${selected}" aria-label="${esc(name)}">
    <div class="fm-av-wrap">${avatarHtml(c, id)}<div class="fm-tick">${icon('check')}</div></div><div class="fm-txt"><div class="fm-name">${esc(name)}</div><div class="fm-meta">${meta.join('')}</div></div>
    <div class="fm-acts">${favIsStar(id) ? favStarButton(id) : ''}${c ? `<button class="fm-more" data-more="${esc(id)}" title="찾기 · 라벨 · 즐겨찾기 · 옮기기" aria-label="${esc(name)} 메뉴" aria-haspopup="menu">${icon('more')}</button>` : ''}</div></div>`;
}

function gridHtml(ids, container, emptyText, filter = true) {
  const shown = filter ? ids.filter(matches) : ids;
  ui.visible.push(...shown);
  const body = shown.map((id) => cardHtml(id, container)).join('');
  if (body) return `<div class="fm-grid" data-container="${esc(container)}">${body}</div>`;
  return `<div class="fm-grid" data-container="${esc(container)}"><div class="fm-empty" style="grid-column:1/-1">${esc(emptyText)}</div></div>`;
}

// 첫 화면의 폴더 아이콘. 봇 정보 없이 그릴 수 있게 폴더 자체 정보만 쓴다.
function folderTileHtml(f) {
  const gone = f.data.filter((id) => roster.missing.has(id)).length;
  const count = f.data.length - gone;
  const lastAt = f.data.reduce((m, id) => Math.max(m, roster.chars.get(id)?.last || 0), 0);
  const recent = lastAt ? timeAgo(lastAt)?.short : '';
  const metaText = recent ? `${count}개 · ${recent}` : `${count}개`;
  const tip = `${f.name || '이름 없음'} · 봇 ${count}개${gone ? ` · 지워진 자리 ${gone}` : ''}${recent ? ` · 최근 대화 ${recent}` : ''}`;
  return `<button class="fm-ftile${f.data.length ? '' : ' empty'}" style="--c:${FOLDER_HEX[f.color] || FOLDER_HEX.default}" data-view="${esc(f.id)}" data-folder="${esc(f.id)}" data-drop="${esc(f.id)}" title="${esc(tip)}" aria-label="${esc(tip)}">
    ${icon('grip', 'fm-grip')}${favIsPin(f.id) ? `<span class="fm-fav-pin" title="고정한 폴더">${icon('star')}</span>` : ''}<span class="fm-ftile-more" data-fmore="${esc(f.id)}" title="폴더 편집" aria-label="${esc(f.name || '폴더')} 메뉴">${icon('more')}</span>${folderThumb(f, 'big')}<span class="fm-ftile-text"><b>${esc(f.name || '이름 없음')}</b><span class="fm-fcount">${esc(metaText)}</span></span></button>`;
}

// 검색어에 맞는 명령(도구)도 검색 결과 맨 위에 보여 준다. 누르면 바로 실행한다.
function cmdSearchHtml() {
  if (!ui.query || ui.reorder) return '';
  const hits = PALETTE_CMDS.filter(([, , t]) => t.toLowerCase().includes(ui.query));
  if (!hits.length) return '';
  return `<section class="fm-section"><div class="fm-section-head"><h3>명령</h3><span>${hits.length}</span></div><div class="fm-cmds">${hits.map(([a, i, t]) => `<button class="fm-btn" data-act="${a}">${icon(i)}${esc(t)}</button>`).join('')}</div></section>`;
}

// ── 그리기 ──

function isNarrow() {
  return matchMedia('(max-width:760px)').matches;
}

// 첫 화면은 폴더 타일이 목록을 겸하므로 왼쪽 목록을 따로 두지 않는다.
function railHidden() {
  return ui.view === VIEW_TIDY || (ui.view === VIEW_ALL && !ui.query && !ui.reorder);
}

// 봇을 고르면 왼쪽 목록이 「옮길 곳」으로 바뀐다. 새 폴더에 넣을 봇을 고르는 중에는 폴더를 옮겨 다녀야 하므로 그대로 둔다.
function railMoves() {
  return ui.selected.size > 0 && !ui.pending && !ui.reorder && !railHidden();
}

function renderRail() {
  const col = ui.app.querySelector('.fm-rail-col');
  const rail = col.querySelector('.fm-rail');
  const moving = railMoves();
  ui.app.classList.toggle('no-rail', railHidden());
  ui.app.classList.toggle('is-moving', moving);
  const hd = col.querySelector('.fm-rail-hd');
  hd.hidden = !moving;
  if (railHidden()) { rail.innerHTML = ''; return; }
  hd.innerHTML = moving ? `<b>${ui.selected.size}개를 옮길 폴더 누르기</b><small>바로 옮겨지고, 되돌릴 수 있습니다</small>` : '';
  rerender(rail, moving ? railMoveHtml() : railNavHtml());
  filterRail();
}

function railNavHtml() {
  const { folders, root } = currentModel();
  const nav = (attrs, thumb, name, count, extra = '') =>
    `<button class="fm-nav${extra}" ${attrs}>${thumb}<span class="fm-nav-name">${esc(name)}</span><span class="fm-nav-count">${count}</span>${icon('grip', 'fm-grip')}</button>`;
  return [
    ui.reorder ? nav(`data-view="${VIEW_ALL}"`, `<span class="fm-thumb plain">${icon('layers')}</span>`, '모든 폴더', folders.length, ui.view === VIEW_ALL ? ' on' : '') : '',
    nav(`data-view="${ROOT}" data-drop="${ROOT}"`, `<span class="fm-thumb plain">${icon('inbox')}</span>`, '폴더 밖', root.length, ui.view === ROOT ? ' on' : ''),
    favRailHtml({ folders, root }, nav),
    labelRailHtml(nav),
    smartRail(),
    `<div class="fm-rail-label"><span>폴더 ${folders.length}</span>${ui.reorder || folders.length < 2 ? '' : `<button class="fm-rail-add" data-act="sort-folders" title="폴더 정렬" aria-label="폴더 정렬">${icon('sort')}</button>`}</div>`,
    ...folders.map((f) =>
      nav(`data-view="${esc(f.id)}" data-folder="${esc(f.id)}" data-drop="${esc(f.id)}"`, folderThumb(f, 'rail'), f.name || '이름 없음', f.data.length,
        (ui.view === f.id ? ' on' : '') + (f.data.length ? '' : ' empty'))),
  ].join('');
}

function railMoveHtml() {
  const { folders, root } = currentModel();
  const ids = [...ui.selected];
  const row = (key, thumb, name, list, find = true) => {
    const have = new Set(list);
    const add = ids.filter((id) => !have.has(id)).length;
    return `<button class="fm-nav fm-to" data-to="${esc(key)}" data-drop="${esc(key)}"${find ? ` data-folder="${esc(key)}"` : ''}${add ? '' : ' disabled'} aria-label="${esc(add ? `${name}에 ${add}개 옮기기` : `${name}, 지금 여기`)}">${thumb}<span class="fm-nav-name">${esc(name)}</span><span class="fm-nav-count">${add ? `${list.length}<u> → ${list.length + add}</u>` : '지금 여기'}</span></button>`;
  };
  const folderRow = (f, find) => row(f.id, folderThumb(f, 'rail'), f.name || '이름 없음', f.data, find);
  const last = ui.lastDest.map(folderById).filter(Boolean);
  return `<button class="fm-nav" data-act="new-folder"><span class="fm-thumb plain">${icon('plus')}</span><span class="fm-nav-name">새 폴더에 넣기</span></button>`
    + row(ROOT, `<span class="fm-thumb plain">${icon('out')}</span>`, '폴더 밖으로 꺼내기', root, false)
    + (last.length ? `<div class="fm-rail-label"><span>방금 옮긴 폴더</span></div>${last.map((f) => folderRow(f, false)).join('')}` : '')
    + `<div class="fm-rail-label"><span>폴더 ${folders.length}</span></div>`
    + folders.map((f) => folderRow(f, true)).join('');
}

// 위쪽 줄의 제목: 뒤로 + 그림 + 이름 + 한 줄 설명.
function titleHtml(thumb, name, sub, attrs = '') {
  return `<button class="fm-btn ghost fm-icon fm-back" data-act="back" title="모든 폴더로" aria-label="모든 폴더로 돌아가기">${icon('back')}</button>${thumb}<div class="fm-head-text" ${attrs}><h2>${esc(name)}</h2><p>${esc(sub)}</p></div>`;
}

// 폴더 내부 · 폴더 밖 뷰의 정렬 및 라벨 필터 적용.
function applyFolderFilterSort(ids) {
  let out = [...ids];
  if (ui.folderLabel) {
    if (ui.folderLabel === LABEL_NEW) out = out.filter(labelIsNew);
    else out = out.filter((id) => labelsOf(labelStore.state, id).includes(ui.folderLabel));
  }
  if (ui.folderSort === 'recent') {
    const last = (id) => roster.chars.get(id)?.last || 0;
    out = out.map((id, i) => [id, i]).sort((a, b) => last(b[0]) - last(a[0]) || a[1] - b[1]).map(([id]) => id);
  } else if (ui.folderSort === 'name') {
    out = out.map((id, i) => [id, i, botName(id)]).sort((a, b) => (!a[2]) - (!b[2]) || a[2].localeCompare(b[2], 'ko', { numeric: true }) || a[1] - b[1]).map(([id]) => id);
  }
  return out;
}

const barBtn = (act, i, text, cls = '') => `<button class="fm-btn${cls}" data-act="${act}">${icon(i)}<span class="fm-text">${text}</span></button>`;

function sortSelect(attr, options, value) {
  return `<label class="fm-sel"><span class="fm-sr">정렬</span><select ${attr} aria-label="정렬">${options.map(([k, t]) => `<option value="${k}"${k === value ? ' selected' : ''}>${t}</option>`).join('')}</select>${icon('down')}</label>`;
}

function displaySeg() {
  return `<div class="fm-seg" role="group" aria-label="봇 보기">${[['grid', '격자'], ['tiles', '작은 타일'], ['list', '목록']].map(([k, t]) => `<button data-display="${k}" class="${ui.display === k ? 'on' : ''}" title="${t}" aria-label="${t}" aria-pressed="${ui.display === k}">${icon(k)}</button>`).join('')}</div>`;
}

// 제목 아래 한 줄: 왼쪽은 거르기, 오른쪽은 동작.
function barHtml(model) {
  if (ui.reorder || ui.view === VIEW_TIDY) return '';
  const [left, right] = ui.query ? searchBar() : ui.view === VIEW_ALL ? homeBar(model) : ui.view === VIEW_STARS ? favBar() : isLabelView(ui.view) ? labelBar() : folderBar(model);
  return `<div class="fm-bar-l">${left}</div><div class="fm-bar-r">${right}</div>`;
}

function selectButtons() {
  return `${ui.selected.size ? barBtn('invert', 'refresh', '선택 반전', ' fm-touch') : ''}${barBtn('select-all', 'select', '전체 선택')}`;
}

function homeBar(model) {
  const chip = (attrs, lead, name, n) => `<button class="fm-qchip" ${attrs}>${lead}<span>${esc(name)}</span>${n === null ? '' : `<b>${n}</b>`}</button>`;
  const dot = (hex) => `<i style="--lc:${hex}"></i>`;
  const fresh = labelBotIds(LABEL_NEW).length;
  const left = [
    chip(`data-view="${ROOT}" data-drop="${ROOT}"`, icon('inbox'), '폴더 밖', model.root.length),
    chip(`data-view="${VIEW_STARS}" data-fav-menu`, icon('star'), '즐겨찾기', favStarIds().length),
    ...labelStore.state.defs.map((d) => [d, labelBotIds(d.id).length]).filter(([, n]) => n).map(([d, n]) => chip(`data-view="${VIEW_LABEL}${esc(d.id)}" data-label="${esc(d.id)}"`, dot(labelHex(d)), d.name, n)),
    fresh ? chip(`data-view="${VIEW_LABEL}${LABEL_NEW}"`, dot('#7b879e'), '새로 받음', fresh) : '',
    ...manage.smart.map((x, i) => chip(`data-smart="${i}" title="${esc(x.query)}"`, icon('sparkle'), x.name, null)),
  ].join('');
  const right = `${barBtn('smart', 'sparkle', '스마트 폴더')}${barBtn('reorder', 'move', '순서 편집', ' fm-touch')}${model.folders.length > 1 ? barBtn('sort-folders', 'sort', '폴더 정렬') : ''}`;
  return [left, right];
}

function searchBar() {
  const left = termsOf(ui.query).map((t, i) => `<button class="fm-fchip on" data-term="${i}" title="이 조건 빼기">${esc(t)} ×</button>`).join('');
  return [left, `${ui.view === VIEW_ALL ? '' : barBtn('search-all', 'layers', '모든 폴더에서 찾기')}${barBtn('smart', 'sparkle', '스마트 폴더로 저장')}${selectButtons()}`];
}

function folderBar(model) {
  const inRoot = ui.view === ROOT;
  const folder = !inRoot ? model.folders.find((x) => x.id === ui.view) : null;
  if (!inRoot && !folder) return ['', ''];
  const rawIds = inRoot ? model.root : folder.data;
  const labelCounts = new Map();
  let newCount = 0;
  for (const id of rawIds) {
    for (const lid of labelsOf(labelStore.state, id)) labelCounts.set(lid, (labelCounts.get(lid) || 0) + 1);
    if (labelIsNew(id)) newCount++;
  }
  const usedLabels = labelStore.state.defs.filter((d) => labelCounts.has(d.id));
  if (ui.folderLabel && ui.folderLabel !== LABEL_NEW && !labelCounts.has(ui.folderLabel)) ui.folderLabel = '';
  if (ui.folderLabel === LABEL_NEW && !newCount) ui.folderLabel = '';
  const chips = (usedLabels.length || newCount)
    ? `<button class="fm-fchip${!ui.folderLabel ? ' on' : ''}" data-flab="">전체 ${rawIds.length}</button>`
      + usedLabels.map((d) => `<button class="fm-fchip${ui.folderLabel === d.id ? ' on' : ''}" data-flab="${esc(d.id)}"><i style="--lc:${labelHex(d)}"></i>${esc(d.name)} ${labelCounts.get(d.id)}</button>`).join('')
      + (newCount ? `<button class="fm-fchip${ui.folderLabel === LABEL_NEW ? ' on' : ''}" data-flab="${LABEL_NEW}"><i style="--lc:#7b879e"></i>새로 받음 ${newCount}</button>` : '')
    : '';
  const saveBtn = ui.folderSort !== 'default' && !ui.folderLabel && rawIds.length > 1
    ? `<button class="fm-save-order" data-act="save-folder-sort" title="지금 보이는 정렬 순서를 RisuAI 사이드바에 저장">이 순서로 저장</button>`
    : '';
  const sort = rawIds.length > 1 ? sortSelect('data-fsort', [['default', '사이드바 순'], ['recent', '최근 대화순'], ['name', '이름순']], ui.folderSort) : '';
  // 꾸미기 도구(이름·색·그림·순서·삭제)는 「폴더 편집」 하나로 묶는다. 넓은 화면은 작은 메뉴, 휴대폰은 큰 글자 창.
  const edit = inRoot ? '' : `<button class="fm-btn" data-act="folder-more" aria-haspopup="menu">${icon('edit')}<span class="fm-text">폴더 편집</span></button>`;
  return [`${sort}${chips}${saveBtn}`, `${selectButtons()}${barBtn('reorder', 'move', '순서 편집', ' fm-touch')}${edit}${displaySeg()}`];
}

async function saveFolderSort() {
  if (ui.reorder || ui.folderSort === 'default' || ui.folderLabel) return;
  const inRoot = ui.view === ROOT;
  const f = !inRoot ? folderById(ui.view) : null;
  if (!inRoot && !f) return;
  const raw = inRoot ? currentModel().root : f.data;
  const sorted = applyFolderFilterSort(raw);
  if (sorted.every((id, i) => id === raw[i])) { toast('이미 그 순서입니다'); ui.folderSort = 'default'; render(true); return; }
  const modeLabel = ui.folderSort === 'recent' ? '최근 대화순' : '이름순';
  const targetName = inRoot ? '폴더 밖' : (f.name || '폴더');
  const ok = await save(`${targetName} ${modeLabel} 정렬`, (o) => {
    const rank = new Map(sorted.map((id, i) => [id, i]));
    const reorderIds = (list) => [...list].sort((a, b) => (rank.has(a) ? rank.get(a) : 1e9) - (rank.has(b) ? rank.get(b) : 1e9));
    if (inRoot) {
      const loose = reorderIds(o.filter((x) => typeof x === 'string'));
      let k = 0;
      return o.map((x) => (typeof x === 'string' ? loose[k++] : x));
    }
    return o.map((x) => (isFolder(x) && x.id === f.id ? { ...x, data: reorderIds(x.data) } : x));
  });
  if (ok) { ui.folderSort = 'default'; render(true); }
}

function headHtml(model) {
  if (ui.view === VIEW_TIDY) return titleHtml('', '정리 센터', isNarrow() && tidy.open ? tidyFind(tidy.task)[2] : '바꾼 것은 모두 되돌릴 수 있습니다');
  if (ui.query) {
    const scopeName = ui.view === VIEW_ALL ? '모든 폴더' : ui.view === ROOT ? '폴더 밖' : ui.view === VIEW_STARS ? '즐겨찾기'
      : isLabelView(ui.view) ? (labelDef(ui.view.slice(VIEW_LABEL.length))?.name || '라벨') : (folderById(ui.view)?.name || '이 폴더');
    return titleHtml('', `"${ui.query}" 검색`, `${scopeName}에서 찾는 중`);
  }
  if (ui.view === VIEW_STARS) return favHeadHtml();
  if (isLabelView(ui.view)) return labelHeadHtml();
  if (ui.view === VIEW_ALL) {
    const all = model.folders.reduce((n, f) => n + f.data.length, 0) + model.root.length;
    return `<div class="fm-head-text"><h2>모든 폴더</h2><p>폴더 ${model.folders.length} · 봇 ${all}</p></div>`;
  }
  if (ui.view === ROOT) return titleHtml(`<span class="fm-thumb plain">${icon('inbox')}</span>`, '폴더 밖 봇', `${model.root.length}개`);
  const f = model.folders.find((x) => x.id === ui.view);
  const gone = f.data.filter((id) => roster.missing.has(id)).length;
  const lastAt = f.data.reduce((m, id) => Math.max(m, roster.chars.get(id)?.last || 0), 0);
  return titleHtml(folderThumb(f), f.name || '이름 없음', `봇 ${f.data.length - gone}개${gone ? ` · 지워진 자리 ${gone}` : ''}${lastAt ? ` · 최근 대화 ${timeAgo(lastAt).short}` : ''}`);
}

// 보고 있던 폴더·라벨이 없어졌으면 첫 화면으로 돌린다.
function fixView() {
  if ([VIEW_ALL, VIEW_TIDY, ROOT, VIEW_STARS].includes(ui.view)) return;
  const label = isLabelView(ui.view) && (ui.view === VIEW_LABEL + LABEL_NEW || !!labelDef(ui.view.slice(VIEW_LABEL.length)));
  if (!label && !folderById(ui.view)) ui.view = VIEW_ALL;
}

function renderMain(keepScroll) {
  const model = currentModel();
  indexLocations(model);
  activeTerms = compileSearch(ui.query);
  fixView();
  ui.visible = [];
  const app = ui.app;
  app.querySelector('.fm-head').innerHTML = headHtml(model);
  app.classList.toggle('is-home', ui.view === VIEW_ALL && !ui.query);
  app.classList.toggle('is-tidy', ui.view === VIEW_TIDY);
  rerender(app.querySelector('.fm-filterbar'), barHtml(model));
  if (ui.view === VIEW_TIDY) { renderTidy(); observeImages(); return; }
  let html = '';
  if (ui.view === VIEW_ALL && !ui.query) {
    html += cleanupBannerHtml();
    if (ui.reorder) {
      // 순서 편집 중에는 폴더와 폴더 밖 봇을 한 화면에서 끌 수 있게 모두 보인다.
      html += `<section class="fm-section"><div class="fm-folders">${model.folders.map(folderTileHtml).join('')}</div></section>
        <section class="fm-section"><div class="fm-section-head" data-drop="${ROOT}"><i class="fm-dot"></i><h3>폴더 밖 봇</h3><span>${model.root.length}</span></div>${gridHtml(model.root, ROOT, '모든 봇이 폴더에 들어 있습니다')}</section>`;
    } else {
      const pins = favPinnedFolders(model);
      const rest = model.folders.filter((f) => !favIsPin(f.id));
      if (pins.length) html += `<section class="fm-section fm-pins"><div class="fm-section-head"><span class="fm-fav-ic">${icon('star')}</span><h3>고정한 폴더</h3></div><div class="fm-folders">${pins.map(folderTileHtml).join('')}</div></section>`;
      html += `<section class="fm-section"><div class="fm-folders">${rest.map(folderTileHtml).join('')}<button class="fm-ftile fm-new" data-act="create-folder"><span class="fm-thumb">${icon('plus')}</span><span class="fm-ftile-text"><b>새 폴더</b><span class="fm-fcount">봇을 골라 넣기</span></span></button></div></section>`;
    }
  } else if (ui.view === VIEW_ALL) {
    // 검색: 폴더 이름이 맞으면 폴더 타일, 봇 이름·라벨이 맞으면 폴더별로 봇을 보여 준다.
    html += cmdSearchHtml();
    html += favSearchHtml();
    const hitFolders = model.folders.filter((f) => (f.name || '').toLowerCase().includes(ui.query));
    if (hitFolders.length) html += `<section class="fm-section"><div class="fm-section-head"><h3>폴더</h3><span>${hitFolders.length}</span></div><div class="fm-folders">${hitFolders.map(folderTileHtml).join('')}</div></section>`;
    for (const f of model.folders) {
      if (!f.data.some(matches)) continue;
      html += `<section class="fm-section"><div class="fm-section-head" data-drop="${esc(f.id)}"><i class="fm-dot" style="--c:${FOLDER_HEX[f.color] || FOLDER_HEX.default}"></i>
        <h3>${esc(f.name || '이름 없음')}</h3><span>${f.data.length}</span><button data-open="${esc(f.id)}">열기</button></div>${gridHtml(f.data, f.id, '')}</section>`;
    }
    if (model.root.some(matches)) {
      html += `<section class="fm-section"><div class="fm-section-head" data-drop="${ROOT}"><i class="fm-dot"></i><h3>폴더 밖</h3><span>${model.root.length}</span></div>${gridHtml(model.root, ROOT, '')}</section>`;
    }
    const unread = roster.mode === 'single' ? roster.ids.filter((id) => !roster.resolved(id)).length : 0;
    if (unread) html += `<p class="fm-note">아직 이름을 읽지 않은 봇 ${unread}개는 검색에 나오지 않습니다. <button class="fm-link" data-act="load-all">모두 읽기</button></p>`;
    if (!html) html = `<div class="fm-empty">"${esc(ui.query)}"에 맞는 폴더·봇·라벨·명령이 없습니다</div>`;
  } else if (isLabelView(ui.view)) {
    html += labelViewHtml();
  } else {
    const inRoot = ui.view === ROOT;
    const stars = ui.view === VIEW_STARS;
    html += cmdSearchHtml();
    if (stars && !ui.reorder) html += favShortcutBarHtml();
    const rawIds = stars ? favStarIds() : inRoot ? model.root : model.folders.find((x) => x.id === ui.view).data;
    const ids = (!stars && !ui.reorder && !ui.query) ? applyFolderFilterSort(rawIds) : rawIds;
    if (ui.query) {
      const unread = ids.filter((id) => !roster.resolved(id)).length;
      html += `<p class="fm-note">${stars ? '즐겨찾기' : inRoot ? '폴더 밖' : '이 폴더'}에서 "${esc(ui.query)}" 검색${unread ? ` · 이름 미확인 ${unread}개 제외` : ''}</p>`;
    }
    const emptyMsg = ui.query ? '맞는 봇이 없습니다'
      : ui.folderLabel ? '이 라벨이 붙은 봇이 없습니다'
      : stars ? '아직 즐겨찾는 봇이 없습니다. 봇 칸의 ⋯ 메뉴에서 즐겨찾기에 추가하세요'
      : inRoot ? '모든 봇이 폴더에 들어 있습니다' : '비어 있음';
    html += gridHtml(ids, inRoot ? ROOT : ui.view, emptyMsg);
  }
  const scroller = ui.app.querySelector('.fm-scroll');
  const top = scroller.scrollTop;
  // 다시 그려도 키보드 포커스가 있던 봇 칸으로 돌려준다.
  const active = document.activeElement;
  const focusId = scroller.contains(active) ? active.closest('.fm-card')?.dataset.id : null;
  // 지난 화면의 관찰 대상을 버린다(다시 그릴 때마다 쌓이지 않게).
  ui.observer?.disconnect();
  ui.cardObserver?.disconnect();
  scroller.innerHTML = html;
  updateHidden();
  scroller.scrollTop = keepScroll ? top : 0;
  if (focusId) scroller.querySelector(`.fm-card[data-id="${CSS.escape(focusId)}"]`)?.focus({ preventScroll: true });
  observeImages();
}

function renderChrome() {
  const app = ui.app;
  app.classList.toggle('has-selection', ui.view !== VIEW_TIDY && (ui.selected.size > 0 || !!ui.pending));
  app.classList.toggle('is-pending', !!ui.pending);
  if (ui.pending) app.querySelector('[data-pend-title]').textContent = `새 폴더 「${ui.pending}」에 넣을 봇을 고르세요`;
  const pending = roster.pending();
  const chip = app.querySelector('.fm-loading');
  const stuck = roster.mode === 'unknown';
  app.classList.toggle('is-loading', roster.mode === null || pending > 0 || stuck || (roster.mode === 'full' && roster.unknown() > 0));
  chip.classList.toggle('warn', stuck);
  chip.disabled = !stuck;
  chip.innerHTML = `<span>${stuck ? '봇 정보를 읽지 못했습니다 · 다시 시도' : pending ? `봇 정보 불러오는 중 · ${pending}` : '봇 정보 확인 중'}</span>`;
  app.classList.toggle('is-reorder', !!ui.reorder);
  for (const v of ['grid', 'tiles', 'list']) app.classList.toggle('view-' + v, ui.display === v);
  app.querySelectorAll('[data-display]').forEach((b) => { const on = b.dataset.display === ui.display; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  const here = viewIds();
  const others = here ? [...ui.selected].filter((id) => !here.has(id)).length : 0;
  app.querySelector('.fm-count').textContent = ui.pending
    ? `"${ui.pending}"에 넣을 봇 ${ui.selected.size}개${others ? ` · 다른 곳 ${others}개` : ''}`
    : `${ui.selected.size}개 선택${others ? ` · 다른 곳 ${others}개` : ''}`;
  updateHidden();
  app.querySelectorAll('[data-act="pending-make"],[data-act="pending-make-top"]').forEach((b) => { b.disabled = !ui.selected.size; });
  const last = saver.history[saver.history.length - 1];
  const undoTop = app.querySelector('[data-act="undo-top"]');
  undoTop.title = last ? `되돌리기: ${last.label} (Ctrl+Z)` : '되돌릴 것이 없습니다';
  app.querySelector('.fm-top .fm-search').classList.toggle('has-val', !!app.querySelector('.fm-top input').value);
  for (const b of app.querySelectorAll('[data-lock]')) b.disabled = !!ui.reorder || (b === undoTop && !last);
  app.querySelector('[data-act="tidy"]').classList.toggle('on', ui.view === VIEW_TIDY);
  tidyCountSoon();
}

function render(keepScroll = false) {
  if (!ui.app) return;
  fixView();
  if (ui.view !== VIEW_TIDY && tidy.task && tidy.open) { tidyClosePane(); tidy.open = false; tidy.run++; }
  renderRail();
  renderMain(keepScroll);
  renderChrome();
}

// 지금 화면(폴더·폴더 밖)에 속한 봇. 모든 폴더 화면은 null.
function viewIds() {
  if (ui.view === VIEW_ALL) return null;
  if (ui.view === VIEW_STARS) return new Set(favStarIds());
  if (isLabelView(ui.view)) return new Set(labelBotIds(ui.view.slice(VIEW_LABEL.length)));
  const m = currentModel();
  return new Set(ui.view === ROOT ? m.root : (m.folders.find((f) => f.id === ui.view)?.data || []));
}

function syncSelection() {
  renderRail();
  rerender(ui.app.querySelector('.fm-filterbar'), barHtml(currentModel()));
  observeImages();
  ui.app.querySelectorAll('.fm-card').forEach((c) => { const on = ui.selected.has(c.dataset.id); c.classList.toggle('sel', on); c.setAttribute('aria-checked', String(on)); });
  renderChrome();
}

// ── 그림 지연 로드 ──

function observeImages() {
  if (!ui.observer) {
    const load = async (el) => {
      const path = el.dataset.src;
      delete el.dataset.src;
      const src = await avatars.load(path);
      if (!src || !el.isConnected) return;
      const img = document.createElement('img');
      img.alt = '';
      img.src = src;
      if (el.classList.contains('fm-thumb')) el.replaceChildren(img);
      else el.append(img);
    };
    ui.observer = typeof IntersectionObserver === 'function'
      ? new IntersectionObserver((entries) => {
        for (const e of entries) if (e.isIntersecting) { ui.observer.unobserve(e.target); load(e.target); }
      }, { rootMargin: '300px' })
      : { observe: load, unobserve() {}, disconnect() {} };
  }
  ui.app.querySelectorAll('[data-src]').forEach((el) => ui.observer.observe(el));
  // 해적판(single)에서는 화면에 들어온 봇부터 서버에서 읽는다.
  if (roster.mode === 'single' && typeof IntersectionObserver === 'function') {
    if (!ui.cardObserver) {
      ui.cardObserver = new IntersectionObserver((entries) => {
        const ids = [];
        for (const e of entries) if (e.isIntersecting) { ui.cardObserver.unobserve(e.target); ids.push(e.target.dataset.id); }
        if (ids.length) rosterWant(ids);
      }, { rootMargin: '200px' });
    }
    ui.app.querySelectorAll('.fm-card:not([data-seen])').forEach((el) => { el.dataset.seen = '1'; ui.cardObserver.observe(el); });
  }
}

// 봇 정보가 도착하면 그 카드만 바꿔 그린다. 검색 중이면 결과를 다시 계산한다.
const rerenderForSearch = debounce(() => { if (ui.app && ui.query) renderMain(true); }, 400);
let chromeTimer = null;
function onRosterUpdate(ids) {
  if (!ui.app) return;
  // 지워진 봇이 새로 드러나면 개수·타일도 바뀌므로 전체를 다시 그린다(드문 일).
  if (ids.length > 40 || roster.countsChanged) { roster.countsChanged = false; render(true); return; }
  for (const id of ids) {
    for (const el of ui.app.querySelectorAll(`.fm-card[data-id="${CSS.escape(id)}"]`)) {
      const focused = el.contains(document.activeElement) ? (document.activeElement === el ? 'card' : document.activeElement.className) : null;
      const tpl = document.createElement('template');
      tpl.innerHTML = cardHtml(id, el.dataset.container).trim();
      const fresh = tpl.content.firstElementChild;
      fresh.dataset.seen = '1';
      el.replaceWith(fresh);
      if (focused === 'card') fresh.focus();
      else if (focused) (fresh.querySelector(`.${focused.split(' ')[0]}`) || fresh).focus();
    }
  }
  observeImages();
  rerenderForSearch();
  if (!chromeTimer) chromeTimer = setTimeout(() => { chromeTimer = null; if (ui.app) renderChrome(); }, 250);
}

// ── 저장 ──

async function save(label, mutate, opts = {}) {
  try {
    const next = await saver.commit(label, mutate, opts.expect);
    if (!next) { if (!opts.quiet) toast('바뀐 것이 없습니다'); return false; }
    ui.order = next;
    if (opts.after) opts.after(next);
    const warn = saver.takeWarning();
    if (warn) { try { ui.order = await readOrder(); } catch {} }
    render(true);
    if (warn) toast(warn, { error: true, ms: 6000 });
    else toast(label, { action: { label: '되돌리기', run: undo } });
    return true;
  } catch (err) {
    toastError(err);
    try { ui.order = await readOrder(); render(true); } catch {}
    return false;
  }
}

async function undo() {
  try {
    const entry = await saver.undo();
    if (!entry) return;
    ui.order = await readOrder();
    ui.selected.clear();
    render(true);
    const warn = saver.takeWarning();
    toast(warn || `되돌렸습니다: ${entry.label}`, warn ? { error: true, ms: 6000 } : {});
  } catch (err) {
    toastError(err);
    renderChrome();
  }
}

// ── 선택 ──

function toggleCard(id, shift) {
  if (shift && ui.anchor && ui.visible.includes(ui.anchor)) {
    const a = ui.visible.indexOf(ui.anchor);
    const b = ui.visible.indexOf(id);
    const [from, to] = a < b ? [a, b] : [b, a];
    for (let i = from; i <= to; i++) ui.selected.add(ui.visible[i]);
  } else if (ui.selected.has(id)) ui.selected.delete(id);
  else ui.selected.add(id);
  ui.anchor = id;
  syncSelection();
}

function selectAllVisible() {
  const ids = [...new Set(ui.visible)];
  const all = ids.length && ids.every((id) => ui.selected.has(id));
  for (const id of ids) all ? ui.selected.delete(id) : ui.selected.add(id);
  syncSelection();
}

function clearSelection() {
  ui.selected.clear();
  ui.anchor = null;
  syncSelection();
}

// ── 동작 ──

// 옮길 곳 고르기. 누르면 바로 정해진다(잘못 눌러도 되돌리기로 돌아온다). 폴더 id · ROOT · '__new__' 를 돌려준다.
function pickFolder(ids) {
  const { folders, root } = currentModel();
  const inAll = (list) => { const have = new Set(list); return ids.every((id) => have.has(id)); };
  const tile = (key, thumb, name, sub, here) => `<button class="fm-ftile fm-pick" data-pick="${esc(key)}" data-name="${esc(name.toLowerCase())}"${here ? ' disabled' : ''}>${thumb}<span class="fm-ftile-text"><b>${esc(name)}</b><span class="fm-fcount">${here ? '지금 여기' : sub}</span></span></button>`;
  const plain = (i) => `<span class="fm-thumb plain">${icon(i)}</span>`;
  const last = ui.lastDest.map(folderById).filter(Boolean);
  const list = [...last, ...folders.filter((f) => !last.includes(f))];
  return openModal(
    `<div class="fm-modal-hd"><h3 id="fm-dialog-title">${ids.length === 1 ? `「${esc(botName(ids[0]) || '봇')}」` : `${ids.length}개`} 옮길 폴더</h3><button class="fm-btn ghost fm-icon fm-x" data-x aria-label="닫기">${icon('close')}</button></div>
     <label class="fm-search fm-pick-search">${icon('search')}<input type="search" placeholder="폴더 찾기" aria-label="폴더 찾기"></label>
     <div class="fm-folders fm-picker">${tile('__new__', plain('plus'), '새 폴더', '이름 정하기')}${tile(ROOT, plain('out'), '폴더 밖', `${root.length}개`, inAll(root))}${list.map((f) => tile(f.id, folderThumb(f, 'big'), f.name || '이름 없음', `${f.data.length}개`, inAll(f.data))).join('')}<div class="fm-empty fm-pick-none" hidden>맞는 폴더가 없습니다</div></div>`,
    (modal, close) => {
      modal.classList.add('fm-pick-modal');
      modal.querySelector('[data-x]').onclick = () => close(null);
      modal.querySelectorAll('[data-pick]').forEach((b) => { b.onclick = () => close(b.dataset.pick); });
      const input = modal.querySelector('.fm-pick-search input');
      if (input) {
        input.oninput = () => {
          const q = input.value.trim().toLowerCase();
          let shown = 0;
          modal.querySelectorAll('.fm-pick').forEach((b) => { const on = !q || b.dataset.name.includes(q); b.hidden = !on; if (on) shown++; });
          modal.querySelector('.fm-pick-none').hidden = shown > 0;
        };
        if (!isNarrow()) setTimeout(() => input.focus(), 0); // 휴대폰은 자판이 폴더를 가리므로 띄우지 않는다
      }
      lazyAvatars(modal);
    },
  );
}

async function pickAndMove(ids) {
  if (!ids.length) return;
  const target = await pickFolder(ids);
  if (target === '__new__') await newFolderFromSelection(ids);
  else if (target) await moveTo(target, ids);
}

// 봇을 바로 옮긴다. RisuAI가 지우게 될 빈 폴더가 생길 때만 먼저 묻는다.
async function moveTo(target, ids = [...ui.selected]) {
  const dest = target === ROOT ? { data: currentModel().root, name: '폴더 밖' } : folderById(target);
  if (!dest) { toast('그 폴더가 없어졌습니다', { error: true }); return false; }
  const have = new Set(dest.data);
  const moving = ids.filter((id) => !have.has(id));
  if (!moving.length) { toast('이미 거기에 있습니다'); return false; }
  const expect = JSON.stringify(ui.order);
  if (!await okToEmpty(moving, target)) return false;
  const what = moving.length === 1 ? botName(moving[0]) || '봇 1개' : `${moving.length}개`;
  return save(`${what} → ${dest.name || '이름 없음'}`, (o) => (target === ROOT ? moveBotsToRoot(o, moving) : moveBotsToFolder(o, moving, target)), {
    expect,
    after: () => {
      for (const id of ids) ui.selected.delete(id);
      ui.anchor = null;
      if (target !== ROOT) ui.lastDest = [target, ...ui.lastDest.filter((x) => x !== target)].slice(0, LAST_DEST_MAX);
    },
  });
}

async function newFolderFromSelection(ids = [...ui.selected]) {
  if (!ids.length) { toast('새 폴더에 넣을 봇을 먼저 고르세요'); return; }
  const name = await askText('새 폴더', { placeholder: '폴더 이름', confirm: '만들기', desc: `고른 봇 ${ids.length}개를 새 폴더에 넣습니다.` });
  if (!name) return;
  const expect = JSON.stringify(ui.order);
  if (!await okToEmpty(ids, null)) return;
  let made = null;
  const ok = await save(`새 폴더 "${name}"`, (o) => { const r = createFolder(o, name, ids); made = r.folder.id; return r.order; },
    { expect, after: () => { ui.view = made; ui.folderLabel = ""; ui.folderSort = "default"; } });
  if (ok) clearSelection();
}

// 새 폴더: RisuAI는 빈 폴더를 지우므로 이름을 정한 뒤 넣을 봇을 고르게 한다. 이미 고른 봇이 있으면 바로 만든다.
async function createFolderFlow() {
  if (ui.reorder) return;
  if (ui.selected.size) { await newFolderFromSelection(); return; }
  const name = await askText('새 폴더', { placeholder: '폴더 이름', confirm: '다음', desc: 'RisuAI는 빈 폴더를 지우므로, 이어서 넣을 봇을 고릅니다. 다른 폴더의 봇도 고를 수 있습니다.' });
  if (!name) return;
  ui.pending = name;
  // 첫 화면에는 봇이 없으므로 폴더 밖 봇부터 보여 준다. 다른 폴더로 가서 골라도 된다.
  if (currentModel().root.length) openView(ROOT); else render(true);
  toast('넣을 봇을 고른 뒤 「폴더 만들기」를 누르세요', { ms: 4000 });
}

async function makePendingFolder() {
  const name = ui.pending;
  const ids = [...ui.selected];
  if (!name || !ids.length) return;
  const expect = JSON.stringify(ui.order);
  if (!await okToEmpty(ids, null)) return;
  let made = null;
  const ok = await save(`새 폴더 "${name}"`, (o) => { const r = createFolder(o, name, ids); made = r.folder.id; return r.order; },
    { expect, after: () => { ui.view = made; ui.folderLabel = ""; ui.folderSort = "default"; } });
  if (ok) { ui.pending = null; clearSelection(); }
}

function cancelPendingFolder() {
  ui.pending = null;
  clearSelection();
}

async function renameFolder(fid = ui.view) {
  const f = folderById(fid);
  if (!f) return;
  const tpl = signTplFor(f.imgFile);
  if (!tpl) {
    const name = await askText('폴더 이름 바꾸기', { value: f.name || '', confirm: '바꾸기' });
    if (!name || name === f.name) return;
    await save(`이름 바꿈: ${name}`, (o) => updateFolder(o, f.id, { name }));
    return;
  }
  // 글씨 아이콘이면 종이판 글씨도 같이 바꾼다. 글씨 칸을 직접 고치기 전까지는 이름을 따라간다.
  const got = await askRenameWithSign(f.name || '', tpl.text || '');
  if (!got) return;
  const { name, sign } = got;
  let imgFile = null;
  if (sign && sign !== tpl.text) {
    try { imgFile = await signRewrite(tpl, sign); } catch (err) { toastError(err); return; }
  }
  if (name === f.name && !imgFile) return;
  await save(imgFile ? `이름·아이콘 글씨 바꿈: ${name}` : `이름 바꿈: ${name}`, (o) => updateFolder(o, f.id, imgFile ? { name, imgFile } : { name }));
}

function askRenameWithSign(name, sign) {
  return openModal(
    `<h3 id="fm-dialog-title">폴더 이름 바꾸기</h3><div style="height:10px"></div>
     <input class="fm-field" data-name maxlength="80" value="${esc(name)}" aria-label="폴더 이름">
     <label class="fm-sign-row"><span>아이콘 글씨</span><input class="fm-field" data-sign maxlength="${SIGN_MAX}" value="${esc(sign)}" aria-label="아이콘 글씨"></label>
     <p class="fm-desc">폴더 그림의 종이판 글씨도 바꿉니다(최대 ${SIGN_MAX}자). 그대로 두면 그림은 바뀌지 않아요.</p>
     <div class="fm-modal-actions"><button class="fm-btn" data-x>취소</button><button class="fm-btn primary" data-ok>바꾸기</button></div>`,
    (modal, close) => {
      const nameEl = modal.querySelector('[data-name]');
      const signEl = modal.querySelector('[data-sign]');
      let follow = true;
      nameEl.oninput = () => { if (follow) signEl.value = signTextFrom(nameEl.value); };
      signEl.oninput = () => { follow = false; };
      const ok = () => {
        const n = nameEl.value.trim();
        if (!n) { nameEl.focus(); return; }
        close({ name: n, sign: signEl.value.trim() });
      };
      modal.querySelector('[data-x]').onclick = () => close(null);
      modal.querySelector('[data-ok]').onclick = ok;
      [nameEl, signEl].forEach((el) => { el.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); ok(); } }; });
      setTimeout(() => { nameEl.focus(); nameEl.select(); }, 0);
    },
  );
}

async function recolorFolder(fid = ui.view) {
  const f = folderById(fid);
  if (!f) return;
  const pick = await openModal(
    `<h3>폴더 색</h3><p class="fm-desc">RisuAI 사이드바 폴더 색과 같습니다.</p>
     <div class="fm-swatches">${FOLDER_COLORS.map((c) => `<button class="fm-swatch${(f.color || 'default') === c ? ' on' : ''}" style="--c:${FOLDER_HEX[c]}" data-c="${c}">${COLOR_NAMES[c]}</button>`).join('')}</div>
     <div class="fm-modal-actions"><button class="fm-btn" data-x>취소</button></div>`,
    (modal, close) => {
      modal.querySelector('[data-x]').onclick = () => close(null);
      modal.querySelectorAll('[data-c]').forEach((b) => { b.onclick = () => close(b.dataset.c); });
    },
  );
  if (!pick || pick === f.color) return;
  await save(`색 바꿈: ${COLOR_NAMES[pick]}`, (o) => updateFolder(o, f.id, { color: pick }));
}

async function changeFolderImage(fid = ui.view) {
  const f = folderById(fid);
  if (!f) return;
  const result = await openImagePicker(f);
  if (!result) return;
  if (result.reset) await save('폴더 그림을 기본으로', (o) => updateFolder(o, f.id, { imgFile: '' }));
  else await save('폴더 그림 바꿈', (o) => updateFolder(o, f.id, { imgFile: result.path }));
}

async function shiftFolder(delta, fid = ui.view) {
  const f = folderById(fid);
  if (!f) return;
  await save(delta < 0 ? '폴더를 위로' : '폴더를 아래로', (o) => {
    const next = moveFolder(o, f.id, delta);
    if (!next) toast(delta < 0 ? '이미 맨 위입니다' : '이미 맨 아래입니다');
    return next;
  }, { quiet: true });
}

async function unfoldFolder(fid = ui.view) {
  const f = folderById(fid);
  if (!f) return;
  const ok = await askConfirm(`"${f.name}" 폴더 삭제`, `폴더만 지우고 안의 봇 ${f.data.length}개는 폴더 밖으로 꺼냅니다. 봇은 지워지지 않습니다.`, { confirm: '폴더 삭제', danger: true });
  if (!ok) return;
  await save(`"${f.name}" 폴더를 지웠습니다`, (o) => deleteFolder(o, f.id), { after: () => { if (ui.view === f.id) ui.view = ROOT; } });
}

// 정리 점검. 같은 봇이 여러 자리에 있는지는 순서 데이터만으로 바로 본다.
// 지워진 자리·같은 이름은 모든 봇을 알아야 하므로, 해적판에서 아직 모르는 봇이 있으면 '전체 확인'을 따로 실행한다.
const runCheck = tidyTool('check', async () => {
  try {
    ui.order = await readOrder();
    rosterSetIds(orderBotIds(ui.order));
  } catch (err) { toastError(err); return; }
  const unknown = roster.ids.filter((id) => !roster.verified(id));
  const report = inspectOrder(ui.order, [...ui.chars.values()].map((c) => ({ chaId: c.id, name: c.name })));
  const ghosts = report.ghosts.filter((g) => roster.missing.has(g.id));
  const where = (list) => list.map((w) => (w === null ? '폴더 밖' : w)).join(', ');
  const parts = [];
  if (report.duplicates.length) parts.push(`<section><h4>같은 봇이 여러 자리에 있음 ${report.duplicates.length}</h4><ul>${report.duplicates.map((d) => `<li><b>${esc(botName(d.id) || d.id.slice(0, 8))}</b> — ${esc(where(d.where))}</li>`).join('')}</ul></section>`);
  if (ghosts.length) parts.push(`<section><h4>지워진 봇의 빈 자리 ${ghosts.length}</h4><ul>${ghosts.map((g) => `<li>${esc(g.id.slice(0, 8))}… — ${esc(where(g.where))}</li>`).join('')}</ul></section>`);
  if (!unknown.length && report.sameNames.length) parts.push(`<section><h4>이름이 같은 다른 봇 ${report.sameNames.length}</h4><ul>${report.sameNames.map((s) => `<li><b>${esc(s.name)}</b> ${s.list.length}개 — ${esc(s.list.map((x) => where(x.where)).join(' / '))}</li>`).join('')}</ul></section>`);
  const desc = unknown.length
    ? `겹친 자리는 모두 확인했습니다. 아직 확인하지 않은 봇 ${unknown.length}개가 있어 지워진 자리·같은 이름은 일부만 보았습니다.`
    : parts.length ? '아래 항목을 찾았습니다. 이름이 같은 봇은 알려 주기만 합니다.' : '겹치거나 빈 자리가 없습니다.';
  const action = await openModal(
    `<h3 id="fm-dialog-title">${icon('scan')} 빈 자리·겹침</h3><p class="fm-desc">${esc(desc)}</p>
     <div class="fm-report">${parts.join('')}</div>
     ${unknown.length ? `<p class="fm-note warn">전체 확인은 아직 확인하지 않은 ${unknown.length}개를 하나씩 읽습니다. 봇이 많으면 오래 걸리고 서버에 부담이 됩니다.</p>` : ''}
     <div class="fm-modal-actions">
       ${unknown.length ? '<button class="fm-btn" data-fix="full">전체 확인</button>' : ''}
       ${ghosts.length ? '<button class="fm-btn danger" data-fix="ghosts">빈 자리 정리</button>' : ''}
       ${report.duplicates.length ? '<button class="fm-btn danger" data-fix="dups">겹침 정리</button>' : ''}
       <button class="fm-btn primary" data-x>닫기</button></div>`,
    (modal, close) => {
      modal.querySelector('[data-x]').onclick = () => close(null);
      modal.querySelectorAll('[data-fix]').forEach((b) => { b.onclick = () => close(b.dataset.fix); });
    },
    { tool: true },
  );
  if (action === 'full') { if (await readAllWithProgress()) return runCheck(); return; }
  if (action === 'dups') await save('겹친 자리를 정리했습니다', (o) => removeDuplicates(o));
  if (action === 'ghosts') {
    // 지우기 직전에 그 자리들을 다시 읽어 정말 없는지 확인한다(오래된 캐시로 지우지 않게).
    toast('지우기 전에 다시 확인하는 중…', { ms: 60000 });
    const session = ui.session;
    const check = await rosterVerify(ghosts.map((g) => g.id));
    if (session !== ui.session) return; // 그 사이 창을 닫았다
    // 이번 재확인 응답으로 없음이 확인된 자리만 지운다. 실패·시간 초과는 남긴다.
    const gone = new Set(check.missing);
    if (!gone.size) { toast(check.failed.length ? `다시 확인하지 못해 지우지 않았습니다(${check.failed.length}개)` : '다시 확인해 보니 지울 빈 자리가 없습니다', { error: !!check.failed.length }); render(true); return; }
    // 저장 대기열에서 실제로 쓸 차례가 왔을 때도 창이 열려 있는지 다시 본다.
    await save(`빈 자리 ${gone.size}개를 정리했습니다${check.failed.length ? ` · 확인 못 한 ${check.failed.length}개는 남김` : ''}`,
      (o) => (session === ui.session ? removeGhosts(o, orderBotIds(o).filter((id) => !gone.has(id))) : null), { quiet: true });
  }
});

// 모든 봇을 읽는다. 진행·실패 수를 보여 주고 중단할 수 있다. 끝까지 읽으면 true.
async function readAllWithProgress() {
  rosterSetIds(orderBotIds(ui.order));
  let stopped = false;
  let modalClose = null;
  const done = openModal(
    `<h3 id="fm-dialog-title">모든 봇 확인 중</h3><p class="fm-desc" data-progress></p>
     <div class="fm-modal-actions"><button class="fm-btn" data-x>중단</button></div>`,
    (modal, close) => {
      modalClose = close;
      const tick = () => {
        if (!modal.isConnected) return;
        const total = roster.ids.length;
        const checked = roster.ids.filter((id) => roster.verified(id)).length;
        const failed = roster.ids.filter((id) => roster.failed.has(id)).length;
        modal.querySelector('[data-progress]').textContent = `확인 ${checked} / ${total}${failed ? ` · 실패 ${failed}` : ''}`;
        setTimeout(tick, 300);
      };
      tick();
      modal.querySelector('[data-x]').onclick = () => close(null);
    },
  );
  if (roster.mode === 'unknown') { toast('봇 정보를 읽을 방법을 확인하지 못했습니다. 위쪽의 다시 시도를 눌러 주세요', { error: true }); return false; }
  const result = await Promise.race([rosterAll(), done]);
  // 중단 버튼·Esc·바깥 누르기 모두 같은 중단으로 처리한다.
  if (result !== 'done') { stopped = true; rosterCancelQueue(); }
  modalClose?.('done');
  const checked = roster.ids.filter((id) => roster.verified(id)).length;
  const failed = roster.ids.filter((id) => roster.failed.has(id)).length;
  if (ui.app) render(true);
  if (stopped) { toast(`중단했습니다 · 확인 ${checked}개${failed ? ` · 실패 ${failed}개` : ''}`); return false; }
  toast(`확인 ${checked}개${failed ? ` · 실패 ${failed}개` : ''}`);
  return !failed;
}

async function reload() {
  try {
    ui.order = await readOrder();
    roster.fetched.clear();
    await rosterStart(orderBotIds(ui.order));
    for (const id of [...ui.selected]) if (!orderBotIds(ui.order).includes(id)) ui.selected.delete(id);
    render(true);
    toast('새로 불러왔습니다');
  } catch (err) { toastError(err); }
}

// ── 사이드바 배열 ──

// 설정 창의 사이드바 배열 칸. 오른쪽 미리보기는 고르는 대로 바뀐다.
function gridSettingsHtml() {
  return `<span class="fm-label">사이드바 배열</span>
     <div class="fm-options">
       <button class="fm-option" data-mode="off">기본 1열<small>여러 열 끄기</small></button>
       <button class="fm-option" data-mode="all">항상 여러 열<small>목록 전체</small></button>
       <button class="fm-option" data-mode="folder">폴더 열 때만<small>열린 폴더 안만</small></button>
     </div>
     <div class="fm-options cols4 fm-cols">${[2, 3, 4, 5].map((n) => `<button class="fm-option" data-cols="${n}">${n}열</button>`).join('')}</div>
     <span class="fm-label">꾸미기</span>
     <div class="fm-options fm-sidebar-decor">
       <button class="fm-option" data-decor="align" aria-pressed="false">정렬·간격 보정<small>버튼과 목록 정렬</small></button>
       <button class="fm-option" data-decor="motion" aria-pressed="false">열림 효과<small>동작 줄이기 존중</small></button>
       <button class="fm-option" data-decor="borderless" aria-pressed="false">테두리 숨김<small>폴더와 열린 박스</small></button>
     </div>
     <p class="fm-note">처음 저장할 때 RisuAI가 이 플러그인의 '메인 화면 접근' 권한을 묻습니다. 허용해야 사이드바에 반영됩니다.</p>`;
}

function gridSettingsBind(modal, d) {
  const g = d.grid;
  const box = modal.querySelector('[data-sb-preview]');
  const { folders, root } = currentModel();
  const open = folders.find((f) => f.data.length > 3) || folders[0];
  const say = modal.querySelector('[data-sb-say]');
  const sync = () => {
    modal.querySelectorAll('[data-mode]').forEach((b) => { const on = b.dataset.mode === g.mode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    modal.querySelectorAll('[data-cols]').forEach((b) => { b.classList.toggle('on', +b.dataset.cols === g.cols); b.disabled = g.mode === 'off'; });
    modal.querySelectorAll('[data-decor]').forEach((b) => { b.classList.toggle('on', g[b.dataset.decor]); b.setAttribute('aria-pressed', String(g[b.dataset.decor])); });
    const outer = g.mode === 'all' ? g.cols : 1;
    const inner = g.mode === 'off' ? 1 : g.cols;
    const item = (thumb) => `<span class="fm-sbp-i">${thumb}</span>`;
    const top = [
      d.fav ? item(folderThumb({ imgFile: fav.folder.imgFile, color: 'yellow', name: '★' })) : '',
      d.recent ? item(folderThumb({ imgFile: plusStore.state.recent.imgFile, color: 'blue', name: '최근' })) : '',
    ].join('');
    const inside = open ? open.data.slice(0, inner * 2).map((id) => item(avatarHtml(roster.chars.get(id), id))).join('') : '';
    box.className = `fm-sbp${g.borderless ? ' flat' : ''}`;
    box.style.setProperty('--n', outer);
    box.style.setProperty('--m', inner);
    box.innerHTML = top + (open ? item(folderThumb(open, 'big')) + `<div class="fm-sbp-in">${inside}</div>` : '')
      + folders.filter((f) => f !== open).slice(0, outer * 2).map((f) => item(folderThumb(f, 'big'))).join('')
      + root.slice(0, outer).map((id) => item(avatarHtml(roster.chars.get(id), id))).join('');
    say.textContent = g.mode === 'off' ? '기본 1열' : g.mode === 'all' ? `항상 ${g.cols}열` : `폴더를 열면 ${g.cols}열`;
    lazyAvatars(box);
  };
  modal.querySelectorAll('[data-mode]').forEach((b) => { b.onclick = () => { g.mode = b.dataset.mode; sync(); }; });
  modal.querySelectorAll('[data-cols]').forEach((b) => { b.onclick = () => { g.cols = +b.dataset.cols; sync(); }; });
  modal.querySelectorAll('[data-decor]').forEach((b) => { b.onclick = () => { g[b.dataset.decor] = !g[b.dataset.decor]; sync(); }; });
  modal.querySelectorAll('[data-sw]').forEach((b) => b.addEventListener('click', sync));
  sync();
}

async function gridSettingsSave(next) {
  if (JSON.stringify(normalizeGrid(next)) === JSON.stringify(normalizeGrid(ui.grid))) return;
  try {
    ui.grid = await saveGrid(next);
    const applied = await applyGrid(ui.grid);
    if (applied === 'ok') toast(`사이드바: ${gridLabel(ui.grid)}`);
    else if (applied === 'nosidebar') toast(`사이드바: ${gridLabel(ui.grid)} · 사이드바가 보일 때 적용됩니다`);
    else if (applied === 'nostructure') toast('설정은 저장했지만 이 RisuAI의 사이드바 구조를 알아보지 못해 반영되지 않을 수 있습니다', { error: true, ms: 6000 });
    else toast('설정은 저장했지만 메인 화면 접근 권한이 없어 아직 반영하지 못했습니다. 다시 저장하면 권한을 묻습니다', { error: true, ms: 6000 });
  } catch (err) { toastError(err); }
}

// ── 순서 편집 ──

function startReorder() {
  const { folders, root } = currentModel();
  ui.pending = null;
  ui.reorder = {
    layout: { folders: folders.map((f) => ({ id: f.id, data: [...f.data] })), root: [...root] },
    signature: JSON.stringify(ui.order),
  };
  ui.reorder.initial = JSON.stringify(ui.reorder.layout);
  ui.query = '';
  ui.app.querySelector('.fm-search input').value = '';
  ui.selected.clear();
  render();
}

function keyboardMove(el, delta) {
  const layout = ui.reorder.layout;
  if (el.classList.contains('fm-card')) {
    const id = el.dataset.id;
    const list = el.dataset.container === ROOT ? layout.root : layout.folders.find((f) => f.id === el.dataset.container)?.data;
    if (!list) return;
    const i = list.indexOf(id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    render(true);
    ui.app.querySelector(`.fm-card[data-id="${CSS.escape(id)}"]`)?.focus();
    toast(`${botName(id) || '봇'}: ${j + 1}번째`, { ms: 1200 });
  } else {
    const id = el.dataset.folder;
    const list = layout.folders;
    const i = list.findIndex((f) => f.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    const inRail = !!el.closest('.fm-rail');
    render(true);
    ui.app.querySelector(`${inRail ? '.fm-rail .fm-nav' : '.fm-ftile'}[data-folder="${CSS.escape(id)}"]`)?.focus();
    toast(`폴더 ${j + 1}번째`, { ms: 1200 });
  }
}

function reorderDirty() {
  return !!ui.reorder && JSON.stringify(ui.reorder.layout) !== ui.reorder.initial;
}

async function finishReorder() {
  const { layout, signature } = ui.reorder;
  if (!reorderDirty()) { cancelReorder(); return; }
  const emptied = layout.folders.filter((f) => !f.data.length).length;
  if (emptied && !(await askConfirm('빈 폴더', `봇이 하나도 없는 폴더 ${emptied}개는 저장할 때 사라집니다.`, { confirm: '저장' }))) return;
  try {
    const next = await saver.commit('순서를 저장했습니다', (o) => applyLayout(o, layout), signature);
    if (next) ui.order = next;
    const warn = saver.takeWarning();
    if (warn) { try { ui.order = await readOrder(); } catch {} }
    ui.reorder = null;
    ui.selected.clear();
    render(true);
    if (warn) toast(warn, { error: true, ms: 6000 });
    else if (next) toast('순서를 저장했습니다', { action: { label: '되돌리기', run: undo } });
  } catch (err) {
    // 다른 곳에서 바뀐 경우는 그 배치를 다시 저장하면 안 되므로 편집을 닫고, 그 밖의 실패는 배치를 남겨 다시 저장하게 한다.
    if (/다른 곳에서/.test(errorText(err))) {
      ui.reorder = null;
      try { ui.order = await readOrder(); } catch {}
      render(true);
      toast('다른 곳에서 목록이 바뀌어 저장하지 않았습니다. 새 목록에서 다시 편집해 주세요', { error: true, ms: 6000 });
    } else {
      toast(`저장하지 못했습니다: ${errorText(err)} — 편집은 그대로 두었습니다`, { error: true, ms: 6000 });
    }
  }
}

async function cancelReorder() {
  if (reorderDirty() && !(await askConfirm('편집한 순서를 버릴까요?', '저장하지 않은 순서 변경이 사라집니다.', { confirm: '버리기', danger: true }))) return false;
  ui.reorder = null;
  ui.selected.clear();
  render(true);
  return true;
}

// ── 설정 기억 ──

async function loadPrefs() {
  try {
    ui.prefs = await Risuai.getLocalPluginStorage();
    const saved = await ui.prefs.getItem(PREFS_KEY);
    // 1.5.0까지의 display 는 고르지 않아도 'tiles' 로 저장됐다. 직접 고른 목록만 이어받고 나머지는 격자로 시작한다.
    if (saved && ['grid', 'tiles', 'list'].includes(saved.cards)) ui.display = saved.cards;
    else if (saved?.display === 'list') ui.display = 'list';
    if (saved && typeof saved.view === 'string') ui.view = saved.view;
    manage.smart = Array.isArray(saved?.smart) ? saved.smart.filter(s=>s && [s.name,s.query,s.scope].every(v=>typeof v==='string')) : [];
    manage.fields = saved?.fields || {};
    ui.loadAll = !!(saved && saved.loadAll);
    if (saved && FAV_SORTS.some(([k]) => k === saved.favSort)) fav.sort = saved.favSort;
    if (saved && ['recent', 'order'].includes(saved.labelSort)) labelUi.sort = saved.labelSort;
    labelUi.fold = true; // 「내 라벨」 칸은 창을 열 때마다 접힌 상태로 시작한다(펼친 상태를 기억하지 않음)
  } catch {}
  await Promise.all([favLoad(), signStore.load()]);
}

function savePrefs() {
  try { ui.prefs?.setItem(PREFS_KEY, { smart: manage.smart, fields: manage.fields, cards: ui.display, view: ui.view === VIEW_TIDY ? VIEW_ALL : ui.view, loadAll: !!ui.loadAll, favSort: fav.sort, labelSort: labelUi.sort }); } catch {}
}

// ── 껍데기·이벤트 ──

function shellHtml() {
  return `<div class="fm-root"><div class="fm-app view-${ui.display}">
    <header class="fm-top">
      <span class="fm-logo">${icon('folder')}</span>
      <div class="fm-head"></div>
      <div class="fm-brand">${updVersionHtml()}</div>
      <label class="fm-search">${icon('search')}<input type="search" placeholder="봇·폴더·라벨·명령 검색" aria-label="봇·폴더·라벨·명령 검색"><button class="fm-search-clear" type="button" data-act="clear-search" title="검색 지우기" aria-label="검색 지우기">${icon('close')}</button><button class="fm-kbd" type="button" data-act="palette" title="명령 창 (Ctrl+K)" tabindex="-1">Ctrl K</button></label>
      <span class="fm-busy"><span>저장 중</span></span>
      <button class="fm-loading" data-act="roster-retry" disabled></button>
      <button class="fm-btn ghost fm-icon fm-search-open" data-act="search-open" data-lock title="검색" aria-label="검색">${icon('search')}</button>
      <button class="fm-btn fm-tidy-btn" data-act="tidy" data-lock aria-label="정리 센터">${icon('select')}<span class="fm-text">정리 센터</span><em data-tidy-badge hidden></em></button>
      <button class="fm-btn ghost fm-icon" data-act="undo-top" data-lock aria-label="되돌리기">${icon('undo')}</button>
      <button class="fm-btn ghost fm-icon" data-act="settings" data-lock title="설정" aria-label="설정">${icon('gear')}</button>
      <button class="fm-btn ghost fm-icon" data-act="close" title="닫기" aria-label="닫기">${icon('close')}</button>
    </header>
    <div class="fm-banner"><p><b>순서 편집 중</b><span class="fm-only-desktop"> — 봇과 폴더를 끌거나 화살표 키로 옮긴 뒤 한 번에 저장합니다.</span><span class="fm-only-mobile"> — 길게 눌러 끄세요.</span></p>
      <button class="fm-btn" data-act="reorder-cancel">취소</button><button class="fm-btn primary" data-act="reorder-save">${icon('check')}저장</button></div>
    <div class="fm-pend-banner"><p><b data-pend-title></b><span class="fm-only-desktop"> — 다른 폴더의 봇도 함께 고를 수 있습니다.</span></p>
      <button class="fm-btn" data-act="pending-cancel">취소</button><button class="fm-btn primary" data-act="pending-make-top" disabled>${icon('check')}폴더 만들기</button></div>
    <div class="fm-body">
      <div class="fm-rail-col">
        <div class="fm-rail-hd" aria-live="polite" hidden></div>
        <input class="fm-find-folder" placeholder="폴더 찾기" aria-label="폴더 찾기">
        <nav class="fm-rail" aria-label="폴더"></nav>
      </div>
      <main class="fm-main"><div class="fm-filterbar"></div><div class="fm-scroll"></div>
        <div class="fm-selbar" role="toolbar" aria-label="고른 봇">
          <button class="fm-count" data-act="show-selection" title="고른 봇 보기"></button>
          <button class="fm-btn fm-norm" data-act="unhide" hidden>숨긴 선택 해제</button>
          <button class="fm-btn primary fm-pend" data-act="pending-make">${icon('check')}폴더 만들기</button>
          <button class="fm-btn fm-pend" data-act="pending-cancel">취소</button>
          <button class="fm-btn primary fm-norm" data-act="move">${icon('folder')}폴더로 옮기기</button>
          <button class="fm-btn fm-norm" data-act="invert" title="지금 화면에서 고른 것과 안 고른 것을 바꿉니다">${icon('refresh')}<span class="fm-text">선택 반전</span></button>
          <button class="fm-btn fm-norm" data-act="tag-selected" title="고른 봇에 라벨 붙이기" aria-label="고른 봇에 라벨 붙이기">${icon('tag')}<span class="fm-text">라벨</span></button>
          <button class="fm-btn fm-norm" data-act="fav-selected" title="고른 봇 즐겨찾기 추가·해제" aria-label="고른 봇 즐겨찾기 추가·해제">${icon('star')}<span class="fm-text">즐겨찾기</span></button>
          <button class="fm-btn ghost fm-icon fm-norm" data-act="clear" title="선택 해제 (Esc)" aria-label="선택 해제">${icon('close')}</button>
        </div>
      </main>
      <div class="fm-tidy"><nav class="fm-tasks" aria-label="정리 도구"></nav><section class="fm-pane"></section></div>
    </div>
  </div></div>`;
}

// 설정 '열 때 모두 읽기'(해적판): 창을 열면 뒤에서 모든 봇을 3개씩 읽는다. 창을 닫으면 멈춘다.
function startLoadAllIfWanted() {
  if (!ui.loadAll || roster.mode !== 'single' || !ui.app) return;
  rosterSetIds(orderBotIds(ui.order));
  rosterAll().then((r) => { if (r === 'done' && ui.app) renderMain(true); });
}

async function openSettings(tab) {
  if (tab) ui.setTab = tab;
  const originalTheme=plus.theme;
  let loadAll = !!ui.loadAll;
  const draft = { ...plusSidebarDraft(), grid: { ...normalizeGrid(ui.grid) }, solo: labelStore.state.opts.solo, finish: labelStore.state.opts.finish, archOn: plusStore.state.archive.on, archDays: plusStore.state.archive.days };
  const official = roster.mode === 'full';
  const result = await openModal(
    `<div class="fm-modal-hd"><h3 id="fm-dialog-title">${icon('gear')}설정</h3><button class="fm-btn ghost fm-icon fm-x" data-x aria-label="닫기">${icon('close')}</button></div>
     <div class="fm-set">
       <div class="fm-set-tabs" role="tablist" aria-label="설정 갈래">
         ${[['look', 'palette', '화면'], ['side', 'sidebar', '사이드바'], ['label', 'tag', '라벨'], ['clean', 'box', '정리 · 보관함'], ['load', 'refresh', '불러오기']].map(([k, i, t]) => `<button role="tab" data-tab="${k}">${icon(i)}<span>${t}</span></button>`).join('')}
       </div>
       <div class="fm-set-body">
         <section data-pane="look">${plusThemesHtml()}<span class="fm-label">봇 카드 표시</span>
         ${[['labels','라벨'],['last','최근 대화'],['creator','제작자']].map(([k,t])=>`<label><input type="checkbox" data-field="${k}" ${(manage.fields[k]??(k==='labels'||k==='last'))?'checked':''}> ${t}　</label>`).join('')}</section>
         <section data-pane="side" hidden><div class="fm-side-set"><div>${gridSettingsHtml()}${plusSidebarSettingsHtml(draft)}</div><aside><b>미리보기</b><div data-sb-preview></div><small data-sb-say></small></aside></div></section>
         <section data-pane="label" hidden>${labelSettingsHtml(draft)}</section>
         <section data-pane="clean" hidden>${archiveSettingsHtml(draft)}<label><input type="checkbox" data-field="autoEmpty" ${manage.fields.autoEmpty?'checked':''}> 폴더의 마지막 봇을 옮길 때 묻지 않기 (빈 폴더는 RisuAI가 지웁니다)</label></section>
         <section data-pane="load" hidden><span class="fm-label">봇 정보 불러오기</span>
           <div class="fm-options cols2">
             <button class="fm-option" data-load="lazy">보이는 봇만<small>가볍게 · 기본</small></button>
             <button class="fm-option" data-load="all">열 때 모두 한 번에<small>검색·점검이 바로 됨</small></button>
           </div>
           <p class="fm-note" data-load-note></p></section>
       </div>
     </div>
     <div class="fm-modal-actions"><small class="fm-count-note">v${FM_VERSION}</small><span class="fm-spacer"></span><button class="fm-btn" data-x>취소</button><button class="fm-btn primary" data-ok>저장</button></div>`,
    (modal, close) => {
      const sync = () => {
        modal.querySelectorAll('[data-load]').forEach((b) => b.classList.toggle('on', (b.dataset.load === 'all') === loadAll));
        modal.querySelector('[data-load-note]').classList.toggle('warn', !official && loadAll);
        modal.querySelector('[data-load-note]').textContent = official
          ? '이 RisuAI는 봇 정보를 원래 한 번에 읽어 이 설정이 필요 없습니다.'
          : loadAll
            ? '창을 열 때마다 모든 봇을 3개씩 차례로 읽습니다. 해적 RisuAI는 봇 하나를 읽을 때 그 채팅까지 받으므로, 봇이 많으면 오래 걸리고 서버에 부담이 됩니다. 이 기기에만 적용됩니다.'
            : '화면에 보이는 봇만 읽고, 읽은 이름은 이 기기에 저장해 다음에 바로 보여 줍니다. 이 기기에만 적용됩니다.';
      };
      modal.classList.add('fm-big', 'fm-set-modal');
      const showTab = (k) => {
        ui.setTab = k;
        modal.querySelectorAll('[data-tab]').forEach((b) => { const on = b.dataset.tab === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
        modal.querySelectorAll('[data-pane]').forEach((el) => { el.hidden = el.dataset.pane !== k; });
        modal.querySelector('.fm-set-body').scrollTop = 0;
      };
      modal.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => showTab(b.dataset.tab); });
      showTab(modal.querySelector(`[data-tab="${ui.setTab}"]`) ? ui.setTab : 'look');
      modal.querySelectorAll('[data-theme]').forEach(b=>{b.onclick=()=>{plusApplyTheme(b.dataset.theme);modal.querySelectorAll('[data-theme]').forEach(x=>{x.classList.toggle('on',x===b);x.setAttribute('aria-pressed',String(x===b))})}});
      modal.querySelectorAll('[data-load]').forEach((b) => { b.onclick = () => { loadAll = b.dataset.load === 'all'; sync(); }; });
      plusSidebarSettingsBind(modal, draft);
      gridSettingsBind(modal, draft);
      labelSettingsBind(modal, draft);
      archiveSettingsBind(modal, draft);
      modal.querySelectorAll('[data-x]').forEach((b) => { b.onclick = () => close(null); });
      modal.querySelector('[data-ok]').onclick = () => close({ loadAll, fields: Object.fromEntries([...modal.querySelectorAll('[data-field]')].map(el=>[el.dataset.field,el.checked])) });
      sync();
    },
  );
  if (!result) {plusApplyTheme(originalTheme);return;}
  await plusPersist();
  await plusSidebarSave(draft);
  await labelSettingsSave(draft);
  await archiveSettingsSave(draft);
  const turnedOn = result.loadAll && !ui.loadAll;
  manage.fields = result.fields;
  ui.loadAll = result.loadAll;
  savePrefs();
  toast('설정을 저장했습니다');
  await gridSettingsSave(draft.grid);
  if (!ui.app) return;
  if (turnedOn) startLoadAllIfWanted();
  else if (!ui.loadAll) rosterCancelQueue(); // 뒤에서 읽던 것은 멈추고, 보이는 봇은 다시 요청된다
  render(true);
}

async function loadAllNames() {
  await readAllWithProgress();
}

// 사이드바에서 찾기: 관리 화면을 닫고 RisuAI 사이드바에서 그 봇(또는 폴더)을 강조한다.
async function locateInSidebar(target) {
  if (ui.reorder || ui.locating) return;
  ui.locating = true;
  ui.app.classList.add('is-locating');
  const session = ui.session;
  try {
    let doc;
    try { doc = await Risuai.getRootDocument(); } catch { doc = null; }
    if (!doc) { toast('메인 화면 접근 권한이 있어야 사이드바에서 찾을 수 있습니다', { error: true }); return; }
    toast('위치 확인 중…', { ms: 30000 });
    const order = await readRawOrder(); // 사이드바와 칸을 맞추므로 바로가기 폴더까지 그대로
    const folder = target.folder ? order.find((f) => isFolder(f) && f.id === target.folder) : null;
    rootDoc = doc;
    // 먼저 이미 아는 것만으로 맞춰 본다(모르는 봇은 있다고 본다). 칸 수가 안 맞을 때만 그 목록의 모르는 봇을 확인한다.
    const exists = (id) => !roster.missing.has(id);
    let found = await findSidebarTarget(doc, order, target, exists);
    if (found.mismatch && roster.mode === 'single') {
      const scope = [...order.filter((x) => typeof x === 'string'), ...(folder ? folder.data : [])].filter((id) => !roster.verified(id));
      if (scope.length > 80) { toast(`사이드바와 맞춰 보려면 확인하지 않은 봇 ${scope.length}개를 읽어야 합니다. 정리 센터 「빈 자리·겹침」의 전체 확인 뒤 다시 해 주세요`, { error: true, ms: 7000 }); return; }
      await rosterVerify(scope);
      if (session !== ui.session) return;
      found = await findSidebarTarget(doc, order, target, exists);
    }
    if (session !== ui.session) return; // 그 사이 창을 닫았다
    // 찾는 동안 다른 곳에서 순서가 바뀌었으면 엉뚱한 칸일 수 있으니 멈춘다.
    if (!found.error && JSON.stringify(await readRawOrder()) !== JSON.stringify(order)) found = { error: '찾는 동안 목록이 바뀌었습니다. 다시 해 주세요' };
    document.querySelector('.fm-toast')?.remove();
    if (found.error) { toast(found.error, { error: true, ms: 5000 }); return; }
    if (found.folderClosed) {
      const go = await askConfirm('사이드바에서 찾기', `사이드바에서 '${folder.name || '폴더'}' 폴더를 열면 '${botName(target.id) || '그 봇'}'이(가) 강조됩니다.`, { confirm: '사이드바로 가기' });
      if (!go || session !== ui.session) return;
      // 확인창이 떠 있는 동안 순서가 바뀌었으면 다시 찾는다.
      if (JSON.stringify(await readOrder()) !== JSON.stringify(order)) { toast('찾는 동안 목록이 바뀌었습니다. 다시 해 주세요', { error: true, ms: 5000 }); return; }
      found = await findSidebarTarget(doc, order, target, exists);
      if (found.error) { toast(found.error, { error: true, ms: 5000 }); return; }
    }
    await markSidebarTarget(doc, found);
    closeManager();
  } catch (err) { toastError(err); }
  finally { ui.locating = false; ui.app?.classList.remove('is-locating'); }
}

function locateBot(id) {
  const { folders } = currentModel();
  const f = folders.find((x) => x.data.includes(id));
  locateInSidebar({ id, folder: f ? f.id : null });
}

// 휴대폰용: 폴더 꾸미기 도구를 글자 버튼으로 모은 창.
const FOLDER_ITEMS = [['fav-pin', 'star', '즐겨찾기에 고정'], ['image', 'image', '그림 바꾸기'], ['rename', 'edit', '이름 바꾸기'], ['color', 'palette', '색 바꾸기'], ['locate', 'locate', '사이드바에서 찾기'], ['folder-up', 'up', '위로 옮기기'], ['folder-down', 'down', '아래로 옮기기'], ['reorg-split', 'sparkle', '이 폴더 나누기 (AI)'], ['unfold', 'unfold', '폴더 삭제']];

function folderItemLabel(act, text, fid) {
  return act === 'fav-pin' && favIsPin(fid) ? '즐겨찾기 고정 해제' : text;
}

function runFolderAction(act, fid) {
  const run = {
    image: () => changeFolderImage(fid),
    rename: () => renameFolder(fid),
    color: () => recolorFolder(fid),
    locate: () => locateInSidebar({ id: null, folder: fid }),
    'folder-up': () => shiftFolder(-1, fid),
    'folder-down': () => shiftFolder(1, fid),
    unfold: () => unfoldFolder(fid),
    'fav-pin': () => favTogglePin(fid),
    'reorg-split': () => openReorg({ folderId: fid }),
  }[act];
  run?.();
}

// 휴대폰용: 폴더 꾸미기 도구를 글자 버튼으로 모은 창.
async function folderMoreSheet(fid = ui.view) {
  const f = folderById(fid);
  if (!f) return;
  const items = FOLDER_ITEMS;
  const act = await openModal(
    `<h3 id="fm-dialog-title">${esc(f.name || '폴더')}</h3>
     <div class="fm-sheet">${items.map(([a, i, t]) => `<button class="fm-btn${a === 'unfold' ? ' danger' : ''}" data-a="${a}">${icon(i)}${folderItemLabel(a, t, f.id)}</button>`).join('')}</div>
     <div class="fm-modal-actions"><button class="fm-btn" data-x>닫기</button></div>`,
    (modal, close) => {
      modal.querySelector('[data-x]').onclick = () => close(null);
      modal.querySelectorAll('[data-a]').forEach((b) => { b.onclick = () => close(b.dataset.a); });
    },
  );
  if (act) runFolderAction(act, f.id);
}

// 폴더 타일·왼쪽 목록에서 오른쪽 클릭(또는 터치로 길게 누르기)하면 뜨는 작은 메뉴.
let ctxOpener = null;
function closeFolderMenu(restoreFocus = false) {
  document.querySelector('.fm-ctx')?.remove();
  document.removeEventListener('pointerdown', onFolderMenuOutside, true);
  document.removeEventListener('keydown', onFolderMenuKey, true);
  if (restoreFocus && ctxOpener && ctxOpener.isConnected) { try { ctxOpener.focus(); } catch {} }
  ctxOpener = null;
}
function onFolderMenuOutside(e) { if (!e.target.closest?.('.fm-ctx')) closeFolderMenu(false); }
function onFolderMenuKey(e) {
  const ctx = document.querySelector('.fm-ctx');
  if (!ctx) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFolderMenu(true); return; }
  const items = [...ctx.querySelectorAll('button[role="menuitem"]')];
  if (!items.length) return;
  const idx = items.indexOf(document.activeElement);
  if (e.key === 'ArrowDown') { e.preventDefault(); items[(idx + 1 + items.length) % items.length].focus(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); items[(idx - 1 + items.length) % items.length].focus(); }
  else if (e.key === 'Home') { e.preventDefault(); items[0].focus(); }
  else if (e.key === 'End') { e.preventDefault(); items[items.length - 1].focus(); }
}

function openFolderMenu(fid, x, y, only = null) {
  const fav = fid === VIEW_STARS;
  const lab = isLabelView(fid) ? labelDef(fid.slice(VIEW_LABEL.length)) : null;
  const f = fav ? { id: VIEW_STARS, name: favFolderTitle() } : lab ? { id: fid, name: labelText(lab) } : folderById(fid);
  if (!f || ui.reorder || document.querySelector('.fm-modal-back')) return;
  const opener = document.activeElement;
  closeFolderMenu(false);
  ctxOpener = opener;
  ui.menuAt = Date.now();
  const el = document.createElement('div');
  el.className = 'fm-ctx';
  el.setAttribute('role', 'menu');
  const items = fav ? favMenuItems() : lab ? labelMenuItems(lab.id) : only || FOLDER_ITEMS;
  el.innerHTML = `<h4>${esc(f.name || '폴더')}</h4>` + items.map(([a, i, t]) => `<button role="menuitem" data-a="${a}"${a === 'unfold' || a === 'label-delete' ? ' class="danger"' : ''}>${icon(i)}${fav || lab ? t : folderItemLabel(a, t, f.id)}</button>`).join('');
  document.body.append(el);
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  el.style.left = Math.max(8, Math.min(innerWidth - w - 8, x)) + 'px';
  el.style.top = Math.max(8, Math.min(innerHeight - h - 8, y)) + 'px';
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    closeFolderMenu(false);
    if (fav) runFavMenuAction(b.dataset.a); else if (lab) runLabelMenuAction(b.dataset.a, lab.id); else runFolderAction(b.dataset.a, fid);
  });
  document.addEventListener('pointerdown', onFolderMenuOutside, true);
  document.addEventListener('keydown', onFolderMenuKey, true);
  el.querySelector('button')?.focus();
}

// 봇 칸의 ⋯(또는 오른쪽 클릭·길게 누르기) 메뉴.
function openCardMenu(id, x, y) {
  if (ui.reorder || !roster.chars.get(id) || document.querySelector('.fm-modal-back')) return;
  const opener = document.activeElement;
  closeFolderMenu(false);
  ctxOpener = opener;
  ui.menuAt = Date.now();
  const el = document.createElement('div');
  el.className = 'fm-ctx';
  el.setAttribute('role', 'menu');
  const inFolder = currentModel().folders.some((f) => f.data.includes(id));
  const items = [
    ['locate', 'locate', '사이드바에서 찾기'],
    ['label', 'tag', '라벨 붙이기…'],
    ['star', 'star', favIsStar(id) ? '즐겨찾기 해제' : '즐겨찾기에 추가'],
    ['move', 'folder', '다른 폴더로 옮기기…'],
    ...(inFolder ? [['to-root-one', 'out', '폴더 밖으로']] : []),
  ];
  el.innerHTML = `<h4>${esc(botName(id) || '봇')}</h4>` + items.map(([a, i, t]) => `<button role="menuitem" data-a="${a}">${icon(i)}${t}</button>`).join('');
  document.body.append(el);
  el.style.left = Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, x)) + 'px';
  el.style.top = Math.max(8, Math.min(innerHeight - el.offsetHeight - 8, y)) + 'px';
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    closeFolderMenu(false);
    runBotAction(b.dataset.a, id);
  });
  document.addEventListener('pointerdown', onFolderMenuOutside, true);
  document.addEventListener('keydown', onFolderMenuKey, true);
  el.querySelector('button')?.focus();
}

async function runBotAction(act, id) {
  if (act === 'locate') locateBot(id);
  else if (act === 'star') favToggleStar(id);
  else if (act === 'label') openLabelPicker([id]);
  else if (act === 'to-root-one') await moveTo(ROOT, [id]);
  else if (act === 'move') await pickAndMove([id]);
}

// 폴더 정렬: 폴더끼리의 순서만 바꾼다(폴더 안 봇 순서·폴더 밖 봇 자리는 그대로).
async function sortFoldersDialog() {
  if (ui.reorder) return;
  const { folders, root } = currentModel();
  if (folders.length < 2) { toast('정렬할 폴더가 2개 이상 있어야 합니다'); return; }
  const last = (f) => f.data.reduce((m, id) => Math.max(m, roster.chars.get(id)?.last || 0), 0);
  const unread = roster.mode === 'single' ? orderBotIds(ui.order).filter((id) => !roster.resolved(id)).length : 0;
  const by = await openModal(
    `<h3 id="fm-dialog-title">폴더 정렬</h3><p class="fm-desc">폴더 ${folders.length}개의 순서를 한 번에 바꿉니다. 폴더 안의 봇 순서는 그대로이고, 「되돌리기」로 돌아올 수 있습니다.</p>
     <div class="fm-sheet">
       <button class="fm-btn" data-by="name">${icon('sort')}이름순</button>
       <button class="fm-btn" data-by="recent">${icon('clock')}최근 대화한 폴더 먼저</button>
       <button class="fm-btn" data-by="count">${icon('layers')}봇이 많은 폴더 먼저</button>
     </div>
     ${unread ? `<p class="fm-note">아직 읽지 않은 봇 ${unread}개는 대화 시각을 몰라 「최근 대화」 정렬에 반영되지 않습니다.</p>` : ''}
     <div class="fm-modal-actions"><button class="fm-btn" data-x>취소</button></div>`,
    (modal, close) => {
      modal.querySelector('[data-x]').onclick = () => close(null);
      modal.querySelectorAll('[data-by]').forEach((b) => { b.onclick = () => close(b.dataset.by); });
    },
  );
  if (!by) return;
  const key = { name: (a, b) => (a.name || '').localeCompare(b.name || '', 'ko', { numeric: true }), recent: (a, b) => last(b) - last(a), count: (a, b) => b.data.length - a.data.length }[by];
  const sorted = folders.map((f, i) => [f, i]).sort((a, b) => key(a[0], b[0]) || a[1] - b[1]).map(([f]) => f);
  if (sorted.every((f, i) => f.id === folders[i].id)) { toast('이미 그 순서입니다'); return; }
  const label = { name: '폴더를 이름순으로 정렬', recent: '폴더를 최근 대화순으로 정렬', count: '폴더를 봇 수순으로 정렬' }[by];
  const ids = sorted.map((f) => f.id);
  await save(label, (o) => {
    const now = o.filter(isFolder);
    const byId = new Map(now.map((f) => [f.id, f]));
    // 그 사이 생긴 폴더는 원래 순서대로 뒤에 둔다.
    const next = [...ids.filter((id) => byId.has(id)), ...now.map((f) => f.id).filter((id) => !ids.includes(id))];
    let i = 0;
    return o.map((item) => (isFolder(item) ? byId.get(next[i++]) : item));
  });
}

function folderOf(target) {
  const lab = target.closest?.('.fm-rail .fm-nav[data-label], .fm-qchip[data-label], .fm-head-text[data-label]');
  if (lab) return labelDef(lab.dataset.label) ? VIEW_LABEL + lab.dataset.label : null;
  const el = target.closest?.('.fm-ftile[data-folder], .fm-rail .fm-nav[data-view], [data-fav-menu]');
  if (!el) return null;
  if (el.hasAttribute('data-fav-menu') || el.dataset.view === VIEW_STARS) return VIEW_STARS;
  const fid = el.dataset.folder || el.dataset.view;
  return folderById(fid) ? fid : null;
}

// 고른 봇을 있는 곳별로 보여 준다(이름은 이미 읽은 것만, 더 읽지 않는다).
async function showSelection() {
  const { folders, root } = currentModel();
  const groups = [];
  for (const f of folders) { const ids = f.data.filter((id) => ui.selected.has(id)); if (ids.length) groups.push([f.name || '이름 없음', ids]); }
  const loose = root.filter((id) => ui.selected.has(id));
  if (loose.length) groups.push(['폴더 밖', loose]);
  const act = await openModal(
    `<h3 id="fm-dialog-title">고른 봇 ${ui.selected.size}개</h3>
     <div class="fm-report">${groups.map(([name, ids]) => `<section><h4>${esc(name)} ${ids.length}</h4><ul>${ids.map((id) => `<li>${esc(botName(id) || id.slice(0, 8) + '…')}</li>`).join('')}</ul></section>`).join('')}</div>
     <div class="fm-modal-actions"><button class="fm-btn" data-clear>선택 해제</button><button class="fm-btn primary" data-x>닫기</button></div>`,
    (modal, close) => {
      modal.querySelector('[data-x]').onclick = () => close(null);
      modal.querySelector('[data-clear]').onclick = () => close('clear');
    },
  );
  if (act === 'clear') clearSelection();
}

function openView(view) {
  // 검색 결과에서 폴더로 들어가면 검색어를 비운다(폴더 이름 검색어로 봇을 거르지 않게).
  if (tidy.busy) return;
  resetSearch();
  if (ui.view !== view) { ui.folderSort = 'default'; ui.folderLabel = ''; }
  ui.view = view;
  savePrefs();
  render();
}

function clearSearch() {
  resetSearch();
  render();
  if (!isNarrow()) ui.app.querySelector('.fm-top input').focus();
}

function resetSearch() {
  ui.cancelSearch?.();
  ui.query = '';
  ui.app.querySelector('.fm-top input').value = '';
  ui.app.classList.remove('is-search');
}

function goBack() {
  // 휴대폰의 정리 센터는 목록 → 도구 두 단계다.
  if (ui.view === VIEW_TIDY && tidy.open && isNarrow()) { tidyGo(''); return; }
  openView(VIEW_ALL);
}

const ACTIONS = {
  smart: smartDialog,
  tidy: openTidy,
  'search-open': () => { ui.app.classList.add('is-search'); ui.app.querySelector('.fm-top input').focus(); },
  'search-all': () => { const q = ui.query; openView(VIEW_ALL); setQuery(q); },
  unhide: () => { const shown = new Set(ui.visible); for (const id of ui.selected) if (!shown.has(id)) ui.selected.delete(id); syncSelection(); },
  invert: () => { for (const id of new Set(ui.visible)) ui.selected.has(id) ? ui.selected.delete(id) : ui.selected.add(id); ui.anchor = null; syncSelection(); },
  'roster-retry': () => { rosterStart(orderBotIds(ui.order)).then(() => { render(true); startLoadAllIfWanted(); }).catch(toastError); renderChrome(); },
  settings: () => openSettings(),
  'clear-search': () => clearSearch(),
  'save-folder-sort': () => saveFolderSort(),
  back: () => goBack(),
  'load-all': () => loadAllNames(),
  close: async () => { if (ui.reorder && !(await cancelReorder())) return; closeManager(); },
  'folder-more': () => {
    if (matchMedia('(max-width:760px)').matches) { folderMoreSheet(); return; }
    const r = ui.app.querySelector('.fm-filterbar [data-act="folder-more"]')?.getBoundingClientRect();
    openFolderMenu(ui.view, r ? r.right - 190 : 40, r ? r.bottom + 6 : 40);
    ui.menuAt = 0; // 버튼으로 연 메뉴는 길게 누르기 뒤의 클릭 무시 시간을 두지 않는다
  },
  'show-selection': () => showSelection(),
  'sort-folders': () => sortFoldersDialog(),
  undo: () => undo(),
  'undo-top': () => undo(),
  check: () => runCheck(),
  reload: () => reload(),
  sidebar: () => openSettings('side'),
  reorder: () => { if (tidy.busy || ui.reorder) return; if ([VIEW_STARS, VIEW_TIDY].includes(ui.view) || isLabelView(ui.view)) openView(VIEW_ALL); return startReorder(); },
  'reorder-save': () => finishReorder(),
  'reorder-cancel': () => cancelReorder(),
  'select-all': () => selectAllVisible(),
  move: () => pickAndMove([...ui.selected]),
  'new-folder': () => newFolderFromSelection(),
  clear: () => clearSelection(),
  'create-folder': () => createFolderFlow(),
  'pending-make': () => makePendingFolder(),
  'pending-make-top': () => makePendingFolder(),
  'pending-cancel': () => cancelPendingFolder(),
  'update-info': () => openUpdateInfo(),
  'fav-view': () => openView(VIEW_STARS),
  'fav-selected': () => favToggleSelected(),
  'fav-folder-toggle': () => favFolderToggle(),
  'fav-folder-rename': () => shortcutRename(),
  'fav-folder-image': () => shortcutImage(),
  palette: () => openPalette(),
  wizard: () => openWizard(),
  reorg: () => openReorg(),
  dups: () => openDuplicates(),
  archive: () => openArchive(),
  snapshots: () => openSnapshots(),
  icons: () => openBatchIcons(),
  stats: () => openStats(),
  'cleanup-end': () => cleanupEnd('정리 폴더를 없앴습니다'),
  'label-new': () => editLabelDialog(null),
  'label-edit': () => { const d = labelDef(ui.view.slice(VIEW_LABEL.length)); if (d) editLabelDialog(d); },
  'tag-selected': () => openLabelPicker([...ui.selected]),
};

function bindEvents(root) {
  const app = ui.app;
  const search = app.querySelector('.fm-search input');
  const runSearch = debounce(() => { if (!ui.app) return; const q = search.value.trim().toLowerCase(); if (q === ui.query) return; if (q && ui.view === VIEW_TIDY) ui.view = VIEW_ALL; ui.query = q; render(); }, 140);
  ui.cancelSearch = runSearch.cancel;
  search.addEventListener('input', () => {
    search.closest('.fm-search')?.classList.toggle('has-val', !!search.value);
    runSearch();
  });
  root.addEventListener('input', (e) => {
    if (e.target.matches('.fm-find-folder')) { manage.filter = e.target.value; filterRail(); }
  });
  root.addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches('[data-fsort]')) { ui.folderSort = t.value; renderMain(true); }
    else if (t.matches('[data-label-sort]')) { labelUi.sort = t.value; savePrefs(); renderMain(true); }
    else if (t.matches('[data-fav-sort]')) { fav.sort = t.value; savePrefs(); renderMain(true); }
  });
  search.addEventListener('keydown', (e) => {
    if(e.key==='Enter' && !e.isComposing && !ui.reorder) setQuery(search.value);
    if (e.key === 'Enter' && !e.isComposing && ui.query && !ui.reorder) {
      const cmds = PALETTE_CMDS.filter(([, , t]) => t.toLowerCase().includes(ui.query));
      const fHits = ui.view === VIEW_ALL ? currentModel().folders.filter((f) => (f.name || '').toLowerCase().includes(ui.query)) : [];
      if (cmds.length === 1 && !ui.visible.length && !fHits.length) { e.preventDefault(); ACTIONS[cmds[0][0]]?.(); }
      else if (fHits.length === 1 && !ui.visible.length && !cmds.length) { e.preventDefault(); openView(fHits[0].id); }
    }
  });

  root.addEventListener('click', (e) => {
    if (Date.now() - drag.droppedAt < 120) return; // 끌어 놓은 그 손짓이 만든 click 은 무시
    if (Date.now() - (ui.menuAt || 0) < 450) return; // 길게 눌러 메뉴를 연 그 손짓의 click 도 무시
    const t = e.target;
    if (t.closest('.fm-pane')) return; // 정리 도구는 스스로 처리한다
    const fmore = t.closest('[data-fmore]');
    if (fmore) {
      e.stopPropagation();
      if (!ui.reorder) {
        const r = fmore.getBoundingClientRect();
        openFolderMenu(fmore.dataset.fmore, r.right - 180, r.bottom + 4);
        ui.menuAt = 0;
      }
      return;
    }
    const smart=t.closest('[data-smart]');
    if(smart)return useSmart(+smart.dataset.smart);
    const term=t.closest('[data-term]');
    if(term)return setQuery(termsOf(ui.query).filter((_,i)=>i!==+term.dataset.term).join(' '));
    const task = t.closest('[data-task]');
    if (task) { tidyFind(task.dataset.task)[4](); return; }
    const to = t.closest('[data-to]');
    if (to) { if (!to.disabled) moveTo(to.dataset.to); return; }
    const flab = t.closest('[data-flab]');
    if (flab) { ui.folderLabel = flab.dataset.flab; renderMain(true); return; }
    const act = t.closest('[data-act]');
    if (act && !act.disabled) {
      ACTIONS[act.dataset.act]?.();
      return;
    }
    const disp = t.closest('[data-display]');
    if (disp) { ui.display = disp.dataset.display; savePrefs(); renderChrome(); return; }
    const open = t.closest('[data-open]');
    if (open) { openView(open.dataset.open); return; }
    const nav = t.closest('.fm-nav[data-view], .fm-ftile[data-view], .fm-qchip[data-view]');
    if (nav) { const inRail = !!nav.closest('.fm-rail'); openView(inRail && nav.dataset.view === ui.view && ui.view !== VIEW_ALL && !ui.query ? VIEW_ALL : nav.dataset.view); if (inRail) ui.app.querySelector(`.fm-rail [data-view="${CSS.escape(nav.dataset.view)}"]`)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); return; }
    const retry = t.closest('[data-retry]');
    if (retry) { rosterRetry([retry.dataset.retry]); return; }
    const more = t.closest('[data-more]');
    if (more) { if (!ui.reorder) { const r = more.getBoundingClientRect(); openCardMenu(more.dataset.more, r.right - 180, r.bottom + 4); ui.menuAt = 0; } return; }
    const star = t.closest('[data-star]');
    if (star) { if (!ui.reorder) favToggleStar(star.dataset.star); return; }
    const tag = t.closest('[data-tag]');
    if (tag) { if (!ui.reorder) openLabelPicker([tag.dataset.tag]); return; }
    if (t.closest('[data-label-fold]')) { labelUi.fold = !labelUi.fold; renderRail(); ui.app.querySelector('.fm-rail [data-label-fold]:not([hidden])')?.focus({ preventScroll: true }); return; }
    const loc = t.closest('[data-locate]');
    if (loc) { if (!ui.reorder) locateBot(loc.dataset.locate); return; }
    const card = t.closest('.fm-card');
    if (card) toggleCard(card.dataset.id, e.shiftKey);
  });

  // 폴더 메뉴: 오른쪽 클릭(안드로이드는 길게 누르면 contextmenu 도 온다) + 터치 길게 누르기(아이폰용).
  root.addEventListener('contextmenu', (e) => {
    const fid = !ui.reorder && folderOf(e.target);
    const cardEl = !fid && !ui.reorder && e.target.closest?.('.fm-card');
    if (cardEl && roster.chars.get(cardEl.dataset.id)) {
      e.preventDefault();
      if (Date.now() - (ui.menuAt || 0) < 450) return;
      const cr = e.clientX || e.clientY ? null : cardEl.getBoundingClientRect();
      openCardMenu(cardEl.dataset.id, cr ? cr.left + 8 : e.clientX, cr ? cr.bottom : e.clientY);
      return;
    }
    if (!fid) return;
    e.preventDefault();
    if (Date.now() - (ui.menuAt || 0) < 450) return;
    const r = e.clientX || e.clientY ? null : e.target.getBoundingClientRect();
    openFolderMenu(fid, r ? r.left + 8 : e.clientX, r ? r.bottom : e.clientY);
  });
  let press = null;
  const cancelPress = () => { if (press) { clearTimeout(press.timer); press = null; } };
  root.addEventListener('pointerdown', (e) => {
    cancelPress();
    if (e.pointerType === 'mouse' || ui.reorder) return;
    const fid = folderOf(e.target);
    const cid = !fid && !e.target.closest?.('button') ? e.target.closest?.('.fm-card')?.dataset.id : null;
    if (!fid && !cid) return;
    press = { x: e.clientX, y: e.clientY, timer: setTimeout(() => { press = null; if (fid) openFolderMenu(fid, e.clientX - 20, e.clientY + 12); else openCardMenu(cid, e.clientX - 20, e.clientY + 12); }, 520) };
  });
  root.addEventListener('pointermove', (e) => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) cancelPress(); });
  ['pointerup', 'pointercancel', 'scroll'].forEach((t) => root.addEventListener(t, cancelPress, true));

  root.addEventListener('keydown', (e) => {
    // 순서 편집 중 키보드로 옮기기: 화살표로 한 칸 앞·뒤(봇·폴더 모두). 끌기와 같은 배치 연산을 쓴다.
    if (ui.reorder && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key) && e.target.closest?.('.fm-card, [data-folder]')) {
      e.preventDefault();
      keyboardMove(e.target.closest('.fm-card, [data-folder]'), e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1);
      return;
    }
    if ((e.key === ' ' || e.key === 'Enter') && e.target.classList?.contains('fm-card')) {
      e.preventDefault();
      toggleCard(e.target.dataset.id, e.shiftKey);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && e.target.tagName !== 'INPUT' && !ui.reorder) { e.preventDefault(); undo(); }
  });

  bindDrag(root);
  if (!ui.escBound) {
    ui.escBound = true;
    // 포커스가 문서 본문에 있어도 받도록 문서 전체에서 듣는다. 대화상자가 열려 있으면 그쪽이 먼저 처리한다.
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k' && ui.app && !drag.active && !document.querySelector('.fm-modal-back')) { e.preventDefault(); openPalette(); return; }
      if (e.key !== 'Escape' || !ui.app || document.querySelector('.fm-modal-back') || drag.active) return;
      if (ui.pending) cancelPendingFolder();
      else if (ui.selected.size) clearSelection();
      else if (ui.app.classList.contains('is-search')) clearSearch();
      else if (ui.view !== VIEW_ALL && !ui.reorder && e.target.tagName !== 'INPUT') goBack();
    });
  }
}

let fmOpen = false;

// 플러그인 창(iframe)은 문서 뿌리의 color-scheme 이 리스 화면 뿌리와 정확히 같아야 배경이 투명하게 그려진다.
// 다르면 브라우저가 불투명한 바탕(흰색/검은색)을 칠한다. 순정 리스는 뿌리에 color-scheme 을 두지 않고(=light 와 같음),
// 해적판은 리스 테마 종류(dark/light)를 둔다. 해적판은 backgroundModels API 가 객체로 있어 구분된다.
async function matchHostColorScheme() {
  let type = 'dark';
  try { const c = await Risuai.getColorScheme(); type = (c?.scheme?.type || c?.type) === 'light' ? 'light' : 'dark'; } catch {}
  let fork = false;
  try { fork = typeof Risuai.backgroundModels === 'object' && Risuai.backgroundModels !== null; } catch {}
  document.documentElement.style.colorScheme = type === 'light' ? 'light' : fork ? 'dark' : 'normal';
}

async function openManager() {
  if (fmOpen) return;
  fmOpen = true;
  updPillRemove();
  ui.session = (ui.session || 0) + 1;
  try {
    await loadPrefs();
    await shortcutReloadStores();
    ui.order = await readOrder();
    // 사이드바 즐겨찾기 폴더: 사이드바에서 고친 것·다른 기기 변경을 맞추고(꺼져 있는데 남아 있으면 지운다) 감시를 시작한다.
    // 1.0.8 전부터 최근 대화 폴더를 켜 둔 경우에도 기본 아이콘을 넣는다.
    if (plusStore.state.recent.on) await shortcutIconEnsure('recent');
    try { if (await saver.syncShortcut() === 'written') ui.order = await readOrder(); } catch (err) { console.log('[risu-folder-master] 즐겨찾기 폴더 맞추기 실패: ' + errorText(err)); }
    shortcutPollStart();
    if (shortcutAnyOn()) shortcutGuard();
    recentWatchStart();
    await labelSeenLoad();
    await snapLoad();
    snapCheckExternal(ui.order);
    saver.onCommitted = (label, next) => { try { snapPush('auto', label, next); } catch {} };
    roster.onUpdate = onRosterUpdate;
    ui.grid = await loadGrid();
    ui.selected.clear();
    ui.pending = null;
    ui.reorder = null;
    ui.query = '';
    manage.filter = '';
    Object.assign(tidy, { open: false, close: null, busy: false });
    ui.folderLabel=''; ui.folderSort='default';
    await matchHostColorScheme();
    document.body.innerHTML = `<style>${APP_CSS}${FEATURE_CSS}${FAV_CSS}${PLUS_CSS}${REORG_CSS}${MANAGE_CSS}${TIDY_CSS}</style>${shellHtml()}`;
    ui.app = document.querySelector('.fm-app');
    saver.onBusy = (busy) => ui.app?.classList.toggle('is-busy', busy);
    bindEvents(document.querySelector('.fm-root'));
    render();
    await Risuai.showContainer('fullscreen');
    // 폴더 재정리 분석이 도는 중이거나 끝났으면 위쪽 표시를 내리고 창 안에서 알린다.
    rzPillUpdate();
    if (rz.last?.unseen && !rz.run) { rz.last.unseen = false; toast(rzLastText(), { error: !!rz.last.failed, ms: 8000, action: { label: '열기', run: () => openReorg() } }); }
    else if (rz.run) toast(`AI 재정리 분석 중 · ${rz.run.text}`, { ms: 5000, action: { label: '보기', run: () => openReorg() } });
    clearSidebarMark(rootDoc); // 지난 '찾기' 강조는 새로 열면 지운다(그 사이 순서가 바뀌었을 수 있다)
    rosterStart(orderBotIds(ui.order)).then(() => { render(true); startLoadAllIfWanted(); }).catch((err) => toastError(err));
    // 예전 판이 customCSS에 남긴 그리드 블록은 여기서 옮긴다(db 권한을 이미 받은 시점).
    migrateLegacyGrid().then(async (grid) => {
      if (!grid) return;
      ui.grid = await loadGrid();
      renderChrome();
      if (sidebarEnabled(ui.grid)) await applyGrid(ui.grid);
      toast('예전 사이드바 배열 설정을 새 방식으로 옮겼습니다');
    }).catch((err) => console.log('[risu-folder-master] 옛 그리드 정리 실패: ' + errorText(err)));
  } catch (err) {
    fmOpen = false;
    console.log('[risu-folder-master] 열기 실패: ' + errorText(err));
    try {
      document.body.innerHTML = `<style>${APP_CSS}</style><div class="fm-root"><div class="fm-modal"><h3>폴더 마스터를 열지 못했습니다</h3><p class="fm-desc">${esc(errorText(err))}</p><div class="fm-modal-actions"><button class="fm-btn primary" id="fm-fail">닫기</button></div></div></div>`;
      document.getElementById('fm-fail').onclick = () => closeManager();
      await Risuai.showContainer('fullscreen');
    } catch {}
  }
}

function closeManager() {
  closeFolderMenu();
  ui.cancelSearch?.();
  fmOpen = false;
  ui.session = (ui.session || 0) + 1;
  ui.locating = false;
  endDrag();
  rosterStop();
  ui.observer?.disconnect();
  ui.observer = null;
  ui.cardObserver?.disconnect();
  ui.cardObserver = null;
  ui.app = null;
  tidy.close?.(null);
  tidyCountSoon.cancel();
  avatars.clear();
  document.body.innerHTML = '';
  Risuai.hideContainer();
  rzPillUpdate();
}
