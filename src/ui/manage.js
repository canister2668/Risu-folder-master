// 검색은 현재 불러온 메타데이터만 사용한다. 저장 조건에는 봇 목록을 복제하지 않는다.
const manage = { smart: [], fields: {}, filter: '' };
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
  if (ui.view === VIEW_TIDY) ui.view = VIEW_ALL;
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
// 옮기면 봇이 하나도 남지 않는 폴더. RisuAI는 빈 폴더를 지운다.
function emptiedBy(ids, target) {
  const set = new Set(ids);
  return currentModel().folders.filter((f) => f.id !== target && f.data.length && f.data.every((id) => set.has(id)));
}
async function okToEmpty(ids, target) {
  const empty = emptiedBy(ids, target);
  if (!empty.length || manage.fields.autoEmpty) return true;
  const names = empty.slice(0, 5).map((f) => `「${f.name || '이름 없음'}」`).join(', ') + (empty.length > 5 ? ` 외 ${empty.length - 5}개` : '');
  return askConfirm('폴더가 비게 됩니다', `${names}에 남는 봇이 없습니다. RisuAI는 빈 폴더를 지우므로 폴더도 함께 사라집니다. 되돌리기로 돌아올 수 있습니다.`, { confirm: '옮기기' });
}
function filterRail() {
  const q = manage.filter.trim().toLowerCase();
  for (const b of ui.app.querySelectorAll('.fm-rail [data-folder]'))
    b.hidden = !ui.reorder && !!q && !b.querySelector('.fm-nav-name').textContent.toLowerCase().includes(q);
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
.fm-manage button,.fm-condition{border:1px solid var(--line-2);background:var(--surface);color:var(--text-2);font-size:12px;padding:6px 9px;border-radius:9px;display:inline-flex;gap:5px;align-items:center;max-width:100%;overflow-wrap:anywhere}
.fm-manage button:hover{color:var(--accent-2);background:var(--accent-bg)}
.fm-condition{width:100%;margin:6px 0;font-size:15px;padding:12px}
`;
