// 검색은 현재 불러온 메타데이터만 사용한다. 저장 조건에는 봇 목록을 복제하지 않는다.
const manage = { smart: [], fields: {}, target: '', folded: false, filter: '' };
let locations = new Map();
function indexLocations(model) {
  locations = new Map();
  for (const f of model.folders) for (const id of f.data) locations.set(id, f.name);
}
function termsOf(q) {
  return q.match(/(?:[^\s"]|"[^"]*")+/g) || [];
}
function compileSearch(q) {
  const terms = /(?:^|\s)(라벨|이름|폴더|제작자|미사용):/.test(q) ? termsOf(q) : [q];
  return terms.map((t) => {
    const m = t.match(/^(라벨|이름|폴더|제작자|미사용):(.+)$/);
    return m ? [m[1], m[2].replace(/^"|"$/g, '')] : ['', t];
  });
}
let activeTerms = [];
function matches(id) {
  if (!ui.query) return true;
  const c = roster.chars.get(id);
  return activeTerms.every(([k, v]) => {
    if (!v) return false;
    if (k === '미사용')
      return /^\d+일?$/.test(v) && !!c?.last && Date.now() - c.last >= parseInt(v, 10) * 86400000;
    if (k === '폴더') return (locations.get(id) ?? '폴더 밖').toLowerCase().includes(v);
    if (k === '제작자') return !!c?.creator?.toLowerCase().includes(v);
    if (k !== '라벨' && botName(id).toLowerCase().includes(v)) return true;
    if (k === '이름') return false;
    const labels = labelsOf(labelStore.state, id).map((x) => labelDef(x)?.name || '');
    if (labelIsNew(id)) labels.push('새로 받음');
    return labels.some((n) => n.toLowerCase().replace(/\s/g, '').includes(v.replace(/\s/g, '')));
  });
}
function setQuery(value) {
  ui.cancelSearch?.();
  const input = ui.app.querySelector('.fm-top input');
  input.value = value;
  ui.query = value.trim().toLowerCase();
  render(true);
}
function smartRail() {
  if (ui.reorder) return '';
  return manage.smart
    .map(
      (s, i) =>
        `<button class="fm-nav" data-smart="${i}" title="${esc(s.query)}">${icon('sparkle')}<span class="fm-nav-name">${esc(s.name)}</span></button>`,
    )
    .join('');
}
function manageBar() {
  if (ui.reorder) return '';
  const terms = termsOf(ui.query);
  return `<div class="fm-manage">
    ${terms.map((t, i) => `<button class="fm-fchip on" data-term="${i}">${esc(t)} ×</button>`).join('')}
    <button data-act="smart">${icon('sparkle')} 스마트 폴더</button>
    <button data-act="split">${icon('sidebar')} ${manage.target ? '분할 닫기' : '분할 보기'}</button>
    <button data-act="invert">선택 반전</button></div>`;
}
async function smartDialog() {
  const scope = ui.view;
  const query = await openModal(
    `<h3>스마트 폴더</h3>
    <p class="fm-note">현재 위치에서 검색합니다. 공백이 있는 값은 따옴표로 묶으세요. 미사용은 대화 기록이 있는 봇만 계산합니다.</p>
    <input class="fm-condition" placeholder='라벨:진행중 미사용:30일' value="${esc(ui.query)}">
    <div class="fm-manage">${['이름:', '폴더:', '라벨:', '제작자:', '미사용:30일'].map((t) => `<button data-add="${t}">+ ${t}</button>`).join('')}</div>
    <div class="fm-report">${manage.smart.map((s, i) => `<p><button class="fm-link" data-use="${i}">${esc(s.name)} · ${esc(s.query)}</button> <button class="fm-btn" data-remove="${i}">삭제</button></p>`).join('')}</div>
    <div class="fm-modal-actions"><button class="fm-btn" data-x>취소</button><button class="fm-btn" data-find>검색</button><button class="fm-btn primary" data-store>조건 저장</button></div>`,
    (m, close) => {
      const input = m.querySelector('input');
      input.focus();
      m.onclick = (e) => {
        const d = e.target.closest('button')?.dataset;
        if (!d) return;
        if (d.add) {
          input.value = (input.value.trim() + ' ' + d.add).trim();
          input.focus();
          return;
        }
        if (d.remove != null) {
          close({ remove: +d.remove });
          return;
        }
        if (d.use != null) {
          close({ use: +d.use });
          return;
        }
        if (d.x != null) return close(null);
        if (input.value.trim()) close({ value: input.value.trim(), store: d.store != null });
      };
      input.onkeydown = (e) => {
        if (e.key === 'Enter' && !e.isComposing) m.querySelector('[data-find]').click();
      };
    },
  );
  if (!query) return;
  if (query.remove != null) {
    if (await askConfirm('스마트 폴더 삭제', '저장한 검색 조건만 삭제합니다.')) {
      manage.smart.splice(query.remove, 1);
      savePrefs();
      render(true);
    }
    return;
  }
  if (query.use != null) return useSmart(query.use);
  if (query.store) {
    const name = await askText('스마트 폴더 이름', { confirm: '저장' });
    if (!name) return;
    manage.smart.push({ name, query: query.value, scope });
    savePrefs();
  }
  setQuery(query.value);
}
function useSmart(i) {
  const s = manage.smart[i];
  if (!s) return;
  if (![VIEW_ALL, VIEW_STARS, ROOT].includes(s.scope) && !isLabelView(s.scope) && !folderById(s.scope))
    return toast('저장한 위치가 사라졌습니다');
  openView(s.scope);
  if (ui.view !== s.scope) return toast('저장한 위치가 사라졌습니다');
  setQuery(s.query);
}
function destRow(id) {
  return `<div class="fm-dest-row" data-id="${esc(id)}">${avatarHtml(roster.chars.get(id), id)}<span>${esc(botName(id) || '불러오는 중…')}</span></div>`;
}
function splitPanel() {
  const f = folderById(manage.target);
  if (!f || ui.reorder) return '';
  const existing = new Set(f.data);
  const incoming = [...ui.selected].filter((id) => !existing.has(id));
  const list = (ids) => ids.map(destRow).join('');
  return `<aside class="fm-dest"><button class="fm-btn" data-act="destination">${icon('folder')}${esc(f.name)} ▾</button>
    <p>현재 ${f.data.length}개 → ${f.data.length + incoming.length}개</p>
    <button class="fm-btn primary" data-act="send" ${incoming.length ? '' : 'disabled'}>이동 미리보기</button>
    <h4>이동 예정 · ${incoming.length}</h4>${list(incoming)}<h4>기존 봇</h4>${list(f.data)}</aside>`;
}
async function chooseDestination() {
  const id = await pickFolder('오른쪽에 열 폴더', { mode: 'go' });
  if (id) {
    manage.target = id;
    render(true);
  }
}
function moveState(ids, target) {
  const model = currentModel();
  const visible = new Set(ui.visible);
  const set = new Set(ids);
  const empty = model.folders.filter(
    (f) => f.id !== target && f.data.length && f.data.every((id) => set.has(id)),
  );
  return { empty, visible };
}
function moveDetail(ids, target) {
  const { empty, visible } = moveState(ids, target);
  return `<div class="fm-detail">${ids.map((id) => `<div>${esc(botName(id) || id)} · ${esc(locations.get(id) ?? '폴더 밖')} ${visible.has(id) ? '' : '<strong class="fm-warn">숨김</strong>'}</div>`).join('')}</div>
    ${empty.length ? `<label class="fm-warn"><input type="checkbox" data-empty-ok ${manage.fields.autoEmpty ? 'checked' : ''}> 빈 폴더 자동 정리 허용 · ${empty.map((f) => esc(f.name)).join(', ')}</label>` : ''}`;
}
function allowEmpty(modal) {
  const check = modal.querySelector('[data-empty-ok]');
  if (!check || check.checked) return true;
  check.focus();
  toast('빈 폴더는 유지할 수 없습니다. 정리를 허용하거나 이동을 취소하세요');
  return false;
}
async function reviewedMove(target, ids = [...ui.selected], single = false) {
  const dest = target === ROOT ? { data: currentModel().root, name: '폴더 밖' } : folderById(target);
  if (!dest) return;
  const existing = new Set(dest.data);
  const moving = ids.filter((id) => !existing.has(id));
  if (!moving.length) return toast('이미 같은 위치입니다');
  const expect = JSON.stringify(ui.order);
  const ok = await openModal(
    `<h3>이동 미리보기</h3><p>${esc(dest.name)} · ${dest.data.length}개 → ${dest.data.length + moving.length}개</p>${moveDetail(moving, target)}
    <div class="fm-modal-actions"><button class="fm-btn" data-x>취소</button><button class="fm-btn primary" data-apply>${moving.length}개 이동</button></div>`,
    (m, close) => {
      m.querySelector('[data-x]').onclick = () => close(false);
      m.querySelector('[data-apply]').onclick = () => allowEmpty(m) && close(true);
    },
  );
  if (
    ok &&
    (await save(
      `${moving.length}개 → ${dest.name}`,
      (o) => (target === ROOT ? moveBotsToRoot(o, moving) : moveBotsToFolder(o, moving, target)),
      { expect },
    )) &&
    !single
  )
    clearSelection();
}
async function selectionSheet() {
  const actions = [
    ['show-selection', '선택만 보기'],
    ['unhide', '숨긴 선택 해제'],
    ['move', '폴더로 옮기기'],
    ['to-root', '폴더 밖으로'],
    ['new-folder', '새 폴더'],
    ['tag-selected', '라벨'],
    ['fav-selected', '즐겨찾기'],
    ['clear', '선택 해제'],
  ];
  const a = await openModal(
    `<h3>선택 작업 · ${ui.selected.size}개</h3><div class="fm-sheet">${actions.map(([k, t]) => `<button class="fm-btn" data-choice="${k}">${t}</button>`).join('')}</div>`,
    (m, close) => {
      m.onclick = (e) => {
        if (e.target.dataset.choice) close(e.target.dataset.choice);
      };
    },
  );
  if (a) ACTIONS[a]();
}
function filterRail() {
  for (const b of ui.app.querySelectorAll('.fm-rail [data-folder]')) {
    b.hidden =
      !ui.reorder &&
      !matchMedia('(max-width:760px)').matches &&
      (manage.folded || !b.textContent.toLowerCase().includes(manage.filter.toLowerCase()));
  }
}
function updateHidden() {
  const seen = new Set(ui.visible);
  const n = [...ui.selected].filter((id) => !seen.has(id)).length;
  const count = ui.app.querySelector('.fm-count');
  count.textContent = count.textContent.replace(/ · 숨김 \d+개$/, '') + (n ? ' · 숨김 ' + n + '개' : '');
  ui.app.querySelector('[data-act="unhide"]').hidden = !n;
}
const MANAGE_CSS = `
.fm-manage{display:flex;align-items:center;gap:5px;flex-wrap:wrap}
.fm-manage button,.fm-find-folder,.fm-condition{border:1px solid var(--line-2);background:var(--surface);color:var(--text-2);font-size:12px;padding:6px 9px;border-radius:9px;display:inline-flex;gap:5px;align-items:center;max-width:100%;overflow-wrap:anywhere}
.fm-manage button:hover,.fm-manage button.on{color:var(--accent-2);background:var(--accent-bg)}
.fm-filterbar{max-height:22vh;overflow:auto}
.fm-find-folder,.fm-condition{margin:6px 0;min-width:0;flex:none}
.fm-condition{width:100%;font-size:15px;padding:12px}
.fm-split{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:16px}
.fm-dest{position:sticky;top:0;align-self:start;background:var(--panel);padding:14px;border:1px solid var(--line);border-radius:13px;max-height:50vh;overflow:auto}
.fm-dest-row{display:flex;align-items:center;gap:10px;padding:8px;background:var(--surface);margin-top:5px;border-radius:10px;overflow-wrap:anywhere}
.fm-dest-row .fm-av{width:32px;height:32px;flex:none}
.fm-dest h4{margin:15px 0 8px;color:var(--accent-2)}
.fm-dest p{margin:10px 0}
.fm-app.has-selection .fm-scroll{padding-bottom:155px}
body:has(.has-selection) .fm-toast{top:10px;bottom:auto;pointer-events:none}
body:has(.has-selection) .fm-toast button{pointer-events:auto}
.fm-dest .fm-btn{max-width:100%;overflow:hidden}
.fm-detail{max-height:18vh;overflow:auto;overflow-wrap:anywhere}
.fm-sheet{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.fm-sheet .fm-btn{height:44px}
.fm-selbar{flex-wrap:wrap;justify-content:center;width:max-content}
.fm-selbar .fm-sheet-open{display:none}
@media(max-width:760px){
.fm-rail .fm-find-folder{display:none}
.fm-selbar{width:auto}
.fm-split{display:flex;flex-direction:column-reverse}
.fm-dest{position:static;max-height:30vh}
.fm-selbar .fm-norm:not(.fm-sheet-open){display:none}
.fm-selbar .fm-sheet-open{display:inline-flex}
.fm-modal-back:has(.fm-sheet){align-items:flex-end;padding:0}
.fm-modal:has(.fm-sheet){width:100%;border-radius:16px 16px 0 0}
}
`;
function confirmNewMove(ids, name) {
  const { empty, visible } = moveState(ids, null);
  if (!empty.length && ids.every((id) => visible.has(id))) return true;
  const detail = moveDetail(ids, null);
  return openModal(
    `<h3>새 폴더 · ${esc(name)}</h3>${detail}
    <div class="fm-modal-actions"><button class="fm-btn" data-x>취소</button><button class="fm-btn primary" data-apply>만들기</button></div>`,
    (m, close) => {
      m.querySelector('[data-x]').onclick = () => close(false);
      m.querySelector('[data-apply]').onclick = () => allowEmpty(m) && close(true);
    },
  );
}
