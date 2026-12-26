// 폴더 재정리(1.4.0): AI가 봇 소개를 읽어 시리즈·원작·형식·배경 장르를 붙이고, 그 분류로 폴더를 새로 짜거나 바꾼다.
// 모델 호출은 플러그인 API v3 runLLMModel(보조 모델 otherAx 또는 메인 모델) 하나만 쓴다. 코어 패치 없음.
// 분류는 이 기기(getLocalPluginStorage)에만 저장하고, 새 봇이나 소개가 바뀐 봇만 다시 묻는다.
// 적용은 기존 save 경로라 되돌리기가 되고, 적용 직전 배치를 「배치 기록」에 고정 기록으로 남긴다.

const REORG_PROFILE_KEY = 'risuFolderMaster.profiles';
const REORG_OPTS_KEY = 'risuFolderMaster.reorg';
const REORG_DEFAULTS = { axes: ['series', 'ip', 'format', 'genre'], off: [], min: 2, fanAll: true, genreSet: 'broad', model: 'otherAx', locked: [] };

const rz = { profiles: new Map(), loaded: false, opts: { ...REORG_DEFAULTS }, run: null, last: null, listeners: new Set() };

async function reorgLoad() {
  if (rz.loaded) return;
  try {
    rz.profiles = profilesFromStore(await ui.prefs?.getItem(REORG_PROFILE_KEY));
    const o = await ui.prefs?.getItem(REORG_OPTS_KEY);
    if (o && typeof o === 'object') {
      const axes = Array.isArray(o.axes) ? o.axes.filter((a) => REORG_AXES.includes(a)) : [];
      rz.opts = {
        ...REORG_DEFAULTS,
        axes: [...axes, ...REORG_AXES.filter((a) => !axes.includes(a))],
        off: Array.isArray(o.off) ? o.off.filter((a) => REORG_AXES.includes(a)) : [],
        min: [2, 3, 5].includes(o.min) ? o.min : 2,
        fanAll: o.fanAll !== false,
        genreSet: o.genreSet === 'fine' ? 'fine' : 'broad',
        model: o.model === 'model' ? 'model' : 'otherAx',
        locked: Array.isArray(o.locked) ? o.locked.filter((x) => typeof x === 'string') : [],
      };
    }
  } catch {}
  rz.loaded = true;
}

function reorgSaveProfiles() {
  // 지금 배치에 있는 봇만 남겨 지운 봇 기록이 쌓이지 않게 한다.
  try { ui.prefs?.setItem(REORG_PROFILE_KEY, profilesToStore(rz.profiles, orderBotIds(ui.order))); } catch {}
}

function reorgSaveOpts() {
  try { ui.prefs?.setItem(REORG_OPTS_KEY, rz.opts); } catch {}
}

// 분류 요청 전에 소개 발췌가 필요하다. 기기 캐시에는 발췌가 없으므로 그런 봇은 다시 읽는다.
// 폴더 마스터를 닫아도 이어지도록 창 세대(roster.gen)와 상관없이 직접 읽는다(동시 요청 3개 제한은 같이 씀).
async function reorgEnsureBrief(ids, onTick, stopped) {
  const need = ids.filter((id) => typeof roster.chars.get(id)?.brief !== 'string');
  if (!need.length) return;
  if (roster.mode === 'full') {
    onTick('봇 소개 읽는 중', 0);
    const db = await readDatabase(['characters']);
    rosterFill(Array.isArray(db.characters) ? db.characters : []);
    return;
  }
  if (roster.mode !== 'single') throw new Error('봇 정보를 읽을 방법을 확인하지 못했습니다. 폴더 마스터를 닫았다 다시 열어 주세요');
  const todo = [...need];
  let n = 0;
  const one = async (id) => {
    await rosterAcquire();
    try {
      const c = await Risuai.getCharacterFromIndex(id);
      if (c && c.chaId === id) roster.chars.set(id, summarizeCharacter(c));
      else if (c === null || c === undefined) roster.missing.add(id);
    } catch {} finally { rosterRelease(); }
  };
  const worker = async () => {
    while (todo.length && !stopped()) {
      await one(todo.shift());
      n++;
      onTick(`봇 소개 읽는 중 ${n} / ${need.length}`, n / need.length);
    }
  };
  onTick(`봇 소개 읽는 중 0 / ${need.length}`, 0);
  await Promise.all(Array.from({ length: Math.min(ROSTER_LIMIT, need.length) }, worker));
  rosterSaveSoon();
}

// 스트리밍 응답(플러그인 제공 모델 등)은 끝까지 읽어 글로 만든다. 조각은 누적 글({"0": 지금까지})이거나 문자열이다.
async function reorgReadStream(stream) {
  const rd = stream.getReader();
  let acc = '';
  let last = '';
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    if (typeof value === 'string') acc += value;
    else if (value && typeof value === 'object') {
      const v = value['0'] ?? Object.values(value).find((x) => typeof x === 'string');
      if (typeof v === 'string') last = v;
    }
  }
  return last || acc;
}

async function reorgCallModel(messages) {
  if (typeof Risuai.runLLMModel !== 'function') throw new Error('이 RisuAI에서는 플러그인이 모델을 부를 수 없습니다(runLLMModel 없음)');
  const r = await Risuai.runLLMModel({ mode: rz.opts.model, messages, allowPlugins: true });
  if (r && r.type === 'success' && typeof r.result === 'string') return r.result;
  if (r && r.type === 'streaming' && r.result && typeof r.result.getReader === 'function') return reorgReadStream(r.result);
  const why = r && typeof r.result === 'string' ? r.result.replace(/\s+/g, ' ').slice(0, 160) : `응답 없음${r && r.type ? ` (${r.type})` : ''}`;
  throw new Error(`모델 호출 실패: ${why}`);
}

const REORG_BUSY_RE = /429|rate.?limit|resource.?exhausted|quota|overload|too many|unavailable|503|502|timeout|timed out/i;

// ids 를 작은 묶음으로 분류한다. 묶음마다 저장하므로 중간에 멈춰도 한 만큼은 남는다.
//  · 응답이 일부만 오거나(길이 제한) 아무것도 못 받으면(차단·빈 응답) 그 묶음을 반으로 나눠 다시 묻는다(1개까지).
//  · 429·과부하 같은 오류는 잠시 쉬었다가 같은 묶음을 다시 묻는다.
//  · 다 돈 뒤 실패한 봇은 잠시 뒤 한 번 더 작은 묶음으로 묻는다.
async function reorgAnalyze(ids, onTick, stopped) {
  await reorgEnsureBrief(ids, onTick, stopped);
  let done = 0;
  const failedIds = [];
  const errors = [];
  const noteErr = (m) => { if (m && !errors.includes(m)) { errors.push(m); if (errors.length > 3) errors.shift(); } };
  const total = ids.length;
  const sleep = async (ms) => { const end = Date.now() + ms; while (Date.now() < end && !stopped()) await new Promise((r) => setTimeout(r, 250)); };
  const tick = () => onTick(`AI 분류 중 ${done} / ${total}${failedIds.length ? ` · 실패 ${failedIds.length}` : ''}`, (done + failedIds.length) / total, errors[errors.length - 1] || '');
  const chunk = (list, size) => { const out = []; for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size)); return out; };
  const runQueue = async (queue) => {
    while (queue.length) {
      if (stopped()) return;
      const raw = queue.shift();
      const batch = raw.filter((id) => roster.chars.get(id));
      for (const id of raw) if (!batch.includes(id)) { failedIds.push(id); noteErr('봇 정보를 읽지 못함'); }
      if (!batch.length) continue;
      tick();
      const items = batch.map((id) => { const c = roster.chars.get(id); return { name: c.name, creator: c.creator, tags: c.tags, brief: c.brief || '' }; });
      let got = new Map();
      let busy = 0;
      let hard = false; // 호출 자체가 실패(키·권한 등): 나눠 물어도 소용없다
      for (let attempt = 0; attempt < 4 && !got.size; attempt++) {
        if (stopped()) return;
        try {
          const text = await reorgCallModel(reorgPrompt(items, reorgKnownNames(rz.profiles)));
          hard = false;
          got = reorgParse(text, batch.length);
          if (!got.size) { noteErr(text.trim() ? '응답에서 분류를 찾지 못함' : '빈 응답'); break; }
        } catch (err) {
          const m = err?.message || String(err);
          if (/runLLMModel 없음/.test(m)) throw err;
          noteErr(m);
          hard = true;
          if (REORG_BUSY_RE.test(m) && busy < 3) { busy++; tick(); await sleep(8000 * busy); attempt--; continue; }
          if (attempt >= 1) break;
        }
      }
      const missing = [];
      batch.forEach((id, k) => {
        const p = got.get(k + 1);
        if (!p) { missing.push(id); return; }
        const c = roster.chars.get(id);
        rz.profiles.set(id, { ...p, h: briefHash(c.name, c.brief || '') });
        done++;
      });
      if (got.size) reorgSaveProfiles();
      if (!missing.length) continue;
      if (batch.length > 1 && !hard) queue.unshift(...chunk(missing, Math.ceil(batch.length / 2)));
      else failedIds.push(...missing);
      tick();
    }
  };
  await runQueue(chunk(ids, REORG_BATCH));
  // 실패한 봇은 잠시 쉬었다가 한 번 더(일시 오류 대비).
  if (failedIds.length && done && !stopped()) {
    const again = failedIds.splice(0).filter((id) => roster.chars.get(id));
    onTick(`실패한 봇 ${again.length}개 다시 묻기 전 잠시 쉬는 중`, (done) / total, errors[errors.length - 1] || '');
    await sleep(10000);
    await runQueue(chunk(again, 5));
  }
  if (!done && errors.length) throw new Error(errors[errors.length - 1]);
  return { done, failed: failedIds.length, err: failedIds.length ? errors.join(' / ') : '' };
}

// 분석은 창과 따로 돈다. 창이나 폴더 마스터를 닫아도 계속되고, 그동안 RisuAI 화면 위쪽에 진행 막대를 띄운다.
// 끝나면 「완료」 표시를 남기고, 누르면 폴더 마스터의 재정리 창을 연다. 「중단」을 누를 때만 멈춘다.
function reorgRunning() { return !!rz.run; }

function reorgNotify() {
  for (const f of [...rz.listeners]) { try { f(); } catch {} }
  rzPillUpdate();
}

async function reorgStartRun(ids) {
  if (rz.run || !ids.length) return;
  rz.run = { text: '준비 중', frac: 0, stop: false, total: ids.length };
  rz.last = null;
  reorgNotify();
  try {
    const r = await reorgAnalyze(ids, (t, f, e) => { if (rz.run) { rz.run.text = t; if (typeof f === 'number') rz.run.frac = Math.max(0, Math.min(1, f)); if (e !== undefined) rz.run.err = e; reorgNotify(); } }, () => !rz.run || rz.run.stop);
    rz.last = { done: r.done, failed: r.failed, err: r.err, stopped: !!rz.run?.stop };
  } catch (err) {
    rz.last = { done: 0, failed: ids.length, err: err?.message || String(err) };
  }
  rz.last.unseen = true;
  rz.run = null;
  reorgNotify();
  if (!rz.listeners.size && ui.app) {
    rz.last.unseen = false;
    rzPillUpdate();
    toast(rzLastText(), { error: !!rz.last.failed, ms: 6000, action: { label: '열기', run: () => openReorg() } });
  }
}

function rzLastText() {
  const L = rz.last;
  if (!L) return '';
  if (!L.done && L.err) return `AI 분석 실패: ${L.err}`;
  return `${L.stopped ? 'AI 분석 멈춤' : 'AI 분석 완료'} · ${L.done}개${L.failed ? ` · 실패 ${L.failed}` : ''}`;
}

// ── RisuAI 화면 위 진행 표시(메인 문서, mainDom 권한) ──
// v3 SafeElement 의 클릭 리스너는 문서 전체에 붙고 좌표만 오므로 상자 영역을 직접 비교한다.
// CSS는 setInnerHTML(DOMPurify)을 거치므로 꺾쇠·앰퍼샌드를 쓰지 않는다.
const RZ_PILL_XID = 'risu-folder-master-progress';
const RZ_PILL_CSS = `[x-id="${RZ_PILL_XID}"]{position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:2147483000;width:300px;max-width:calc(100vw - 24px);box-sizing:border-box;padding:9px 14px 10px;border-radius:14px;background:rgba(22,24,31,.95);color:#eef0f5;font:600 12.5px/1.45 system-ui,-apple-system,sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.12);cursor:pointer;user-select:none}
[x-id="${RZ_PILL_XID}"] .fmrz-row{display:flex;gap:8px;align-items:center;justify-content:space-between}
[x-id="${RZ_PILL_XID}"] .fmrz-row small{font-weight:500;opacity:.7;white-space:nowrap}
[x-id="${RZ_PILL_XID}"] .fmrz-track{margin-top:7px;height:5px;border-radius:99px;background:rgba(255,255,255,.15);overflow:hidden}
[x-id="${RZ_PILL_XID}"] .fmrz-fill{height:100%;border-radius:99px;background:#7c8cff}
[x-id="${RZ_PILL_XID}"].fmrz-ok .fmrz-fill{background:#46c08a}
[x-id="${RZ_PILL_XID}"].fmrz-bad .fmrz-fill{background:#e0a03c}`;
const rzPill = { el: null, doc: null, click: null, chain: Promise.resolve(), html: '' };

function rzPillHtml() {
  if (rz.run) {
    const pct = Math.round((rz.run.frac || 0) * 100);
    return `<div class="fmrz-row"><span>📁 폴더 재정리 · ${esc(rz.run.stop ? '멈추는 중' : rz.run.text)}</span><small>${pct}%</small></div><div class="fmrz-track"><div class="fmrz-fill" style="width:${pct}%"></div></div>`;
  }
  if (rz.last?.unseen) {
    return `<div class="fmrz-row"><span>📁 ${esc(rzLastText())}</span><small>눌러서 보기</small></div><div class="fmrz-track"><div class="fmrz-fill" style="width:100%"></div></div>`;
  }
  return '';
}

function rzPillUpdate() {
  rzPill.chain = rzPill.chain.then(rzPillSync, rzPillSync);
}

async function rzPillSync() {
  // 폴더 마스터가 열려 있으면 창 안에서 보이므로 위쪽 표시는 내린다.
  const html = ui.app ? '' : rzPillHtml();
  if (html === rzPill.html && (!!rzPill.el === !!html)) return;
  rzPill.html = html;
  try {
    if (!html) { await rzPillRemove(); return; }
    if (!rzPill.doc) rzPill.doc = rootDoc || (await Risuai.getRootDocument());
    const doc = rzPill.doc;
    if (!doc) return;
    if (!rootDoc) rootDoc = doc;
    await setRootStyle(doc, RZ_PILL_XID + '-css', RZ_PILL_CSS);
    if (!rzPill.el) {
      const el = await doc.createElement('div');
      await el.setAttribute('x-id', RZ_PILL_XID);
      const body = await doc.querySelector('body');
      await (body || doc).appendChild(el);
      rzPill.el = el;
      rzPill.click = await el.addEventListener('click', rzPillClick);
    }
    await rzPill.el.setInnerHTML(html);
    const cls = rz.run ? '' : rz.last?.failed ? 'fmrz-bad' : 'fmrz-ok';
    try { await rzPill.el.setClassName(cls); } catch {}
  } catch {}
}

async function rzPillRemove() {
  const el = rzPill.el;
  rzPill.el = null;
  if (!el) return;
  try { if (rzPill.click) await el.removeEventListener('click', rzPill.click); } catch {}
  rzPill.click = null;
  try { await el.remove(); } catch {}
  try { if (rzPill.doc) await setRootStyle(rzPill.doc, RZ_PILL_XID + '-css', ''); } catch {}
}

async function rzPillClick(ev) {
  const el = rzPill.el;
  if (!el || !ev) return;
  let r = null;
  try { r = await el.getBoundingClientRect(); } catch {}
  if (!r || ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) return;
  if (rz.last) rz.last.unseen = false;
  await openManager();
  openReorg();
}

const REORG_GENRE_TEXT = { fantasy: '판타지', 'game-fantasy': '게임 판타지', modern: '현대', school: '학원', sf: 'SF', apocalypse: '아포칼립스', 'horror-mystery': '호러·추리', 'wuxia-eastern': '무협', historical: '역사', 'slice-of-life': '일상', other: '기타' };
const REORG_FORMAT_TEXT = { single: '단일', multi: '여럿', sim: '시뮬' };

function reorgBotTitle(id) {
  const p = rz.profiles.get(id);
  if (!p) return '아직 분석 안 됨';
  return [REORG_FORMAT_TEXT[p.f], REORG_GENRE_TEXT[p.g], p.ip && `원작 ${p.ip}`, p.s && `시리즈 ${p.s}`, ...p.t].filter(Boolean).join(' · ');
}

function reorgMini(id) {
  return miniBot(id).replace('class="fm-minibot"', `class="fm-minibot" title="${esc(reorgBotTitle(id))}"`);
}

const openReorg = tidyTool('reorg', async ({ folderId = null } = {}) => {
  await reorgLoad();
  if (rz.last) rz.last.unseen = false;
  const st = {
    scope: folderId && folderById(folderId) ? 'folder' : 'root',
    folderId,
    picked: null, // null = 모두
    names: new Map(),
  };
  const o = rz.opts;
  const plan = () => planReorg({
    order: ui.order,
    profiles: rz.profiles,
    chars: roster.chars,
    opts: { scope: st.scope, folderId: st.folderId, axes: o.axes.filter((a) => !o.off.includes(a)), min: o.min, fanAll: o.fanAll, genreSet: o.genreSet, locked: o.locked, missing: roster.missing },
  });
  let cur = plan();
  const isOn = (g) => !st.picked || st.picked.has(g.key);
  const seg = (attr, list, val) => `<div class="fm-fav-sort" role="group">${list.map(([k, t]) => `<button data-${attr}="${k}" class="${String(val) === String(k) ? 'on' : ''}" aria-pressed="${String(val) === String(k)}">${t}</button>`).join('')}</div>`;
  const srcFolder = () => (st.folderId ? folderById(st.folderId) : null);

  const analyzeHtml = () => {
    const need = reorgNeeds(cur.targets, roster.chars, rz.profiles);
    const have = cur.targets.length - cur.unknown.length;
    if (rz.run) return `<div class="fm-rz-run"><span class="fm-spin"></span><span data-tick>${esc(rz.run.stop ? '멈추는 중… (지금 묶음이 끝나면 멈춥니다)' : rz.run.text)}</span><span class="fm-spacer"></span><button class="fm-btn fm-sm" data-rz-stop${rz.run.stop ? ' disabled' : ''}>중단</button></div>${rz.run.err ? `<p class="fm-note warn" data-rz-err><small>최근 오류: ${esc(rz.run.err)}</small></p>` : ''}<p class="fm-rz-priv">창이나 폴더 마스터를 닫아도 분석은 계속됩니다. 그동안 RisuAI 화면 위쪽에 진행 막대가 뜨고, 끝나면 완료 표시가 남습니다.</p>`;
    const L = rz.last;
    const lastNote = !L ? '' : L.done || L.failed ? `<p class="fm-note${L.failed ? ' warn' : ''}">${L.stopped ? '분석을 멈췄습니다. ' : ''}이번에 분류한 봇 ${L.done}개${L.failed ? ` · 분류하지 못한 봇 ${L.failed}개 — 「AI로 분석」을 다시 누르면 그 봇만 다시 묻습니다` : ''}${L.err ? `<br><small>${esc(L.err)}</small>` : ''}</p>` : '';
    return `<div class="fm-rz-an">
      <div class="fm-rz-an-t"><b>분석 ${have} / ${cur.targets.length}</b><small>${need.length ? `새 봇·소개가 바뀐 봇 ${need.length}개는 아직 분류가 없거나 낡았습니다` : '대상 봇을 모두 분석했습니다'}</small></div>
      <button class="fm-btn${need.length ? ' primary' : ''} fm-sm" data-rz-run="need"${need.length ? '' : ' disabled'}>${icon('sparkle')}AI로 분석${need.length ? ` ${need.length}개` : ''}</button>
      <button class="fm-btn ghost fm-sm" data-rz-run="all"${cur.targets.length ? '' : ' disabled'}>모두 다시</button>
    </div>
    <div class="fm-rz-line"><span>쓸 모델</span>${seg('rz-model', [['otherAx', '보조 모델'], ['model', '메인 모델']], o.model)}</div>
    ${lastNote}`;
  };

  const rulesHtml = () => {
    const rows = o.axes.map((a, i) => {
      const on = !o.off.includes(a);
      return `<div class="fm-rz-axis${on ? '' : ' off'}"><button class="fm-lrow ${on ? 'on' : ''}" data-rz-axis="${a}" role="checkbox" aria-checked="${on}" aria-label="${REORG_AXIS_TEXT[a]} 쓰기"><span class="fm-cb"></span></button>
        <i>${i + 1}</i><b>${REORG_AXIS_TEXT[a]}</b><small>${{ series: '같은 시리즈 봇이 여럿이면 그 시리즈 폴더', ip: '같은 원작 봇이 여럿이면 원작 폴더', format: '캐릭터 하나와 대화하는 봇은 「단일봇」', genre: '나머지는 배경 장르 폴더' }[a]}</small>
        <button class="fm-btn ghost fm-icon fm-sm" data-rz-up="${a}" ${i ? '' : 'disabled'} aria-label="${REORG_AXIS_TEXT[a]} 위로">${icon('up')}</button></div>`;
    }).join('');
    return `<div class="fm-rz-axes">${rows}</div>
      <div class="fm-rz-line"><span>따로 폴더를 만들 최소 봇 수</span>${seg('rz-min', [[2, '2개'], [3, '3개'], [5, '5개']], o.min)}</div>
      <div class="fm-rz-line"><span>장르 폴더</span>${seg('rz-genre', [['broad', '크게(현대·판타지·SF·무협·역사)'], ['fine', '자세히']], o.genreSet)}</div>
      <div class="fm-rz-line"><span>원작 봇이 적으면 「2차창작」에 모으기</span>${favSwitchHtml(o.fanAll, 'data-rz-fan', '원작 봇 모으기')}</div>
      ${st.scope === 'all' ? `<div class="fm-rz-line top"><span>고정할 폴더<small>손대지 않고 그대로 둡니다</small></span><div class="fm-rz-locks">${currentModel().folders.map((f) => `<button class="fm-chip${o.locked.includes(f.id) ? ' on' : ''}" data-rz-lock="${esc(f.id)}" aria-pressed="${o.locked.includes(f.id)}">${esc(f.name || '이름 없음')} <small>${f.data.length}</small></button>`).join('')}</div></div>` : ''}`;
  };

  const groupHtml = (g) => {
    const on = isOn(g);
    const f = g.folderId ? folderById(g.folderId) : null;
    const thumb = f ? folderThumb(f) : `<span class="fm-thumb" style="--c:${FOLDER_HEX.default}">${icon('plus')}</span>`;
    const title = f ? f.name || '이름 없음' : st.names.get(g.key) || g.title;
    const badge = g.mode === 'new' ? '새 폴더' : g.mode === 'reuse' ? (reorgKey(f?.name) === reorgKey(g.title) ? '다시 채움' : `「${g.title}」로 변환`) : '있는 폴더에 추가';
    const moved = g.ids.length - (g.stay || 0);
    return `<section class="fm-wz${on ? '' : ' off'}"><div class="fm-wz-h"><button class="fm-lrow ${on ? 'on' : ''}" data-rz-pick="${esc(g.key)}" role="checkbox" aria-checked="${on}" aria-label="이 폴더 쓰기"><span class="fm-cb"></span></button>${thumb}
      <div class="fm-wz-t"><b>${esc(title)} <small>(${esc(badge)})</small></b><small>봇 ${g.ids.length}개${g.stay ? ` · 그대로 ${g.stay} · 옮김 ${moved}` : ''}</small></div>
      ${f ? '' : `<button class="fm-btn ghost fm-icon" data-rz-name="${esc(g.key)}" title="새 폴더 이름 바꾸기" aria-label="새 폴더 이름 바꾸기">${icon('edit')}</button>`}<span class="fm-why">${esc(g.why)}</span></div>
      <div class="fm-minis">${g.ids.slice(0, 6).map(reorgMini).join('')}${g.ids.length > 6 ? `<span class="fm-minibot more">+${g.ids.length - 6}개 더</span>` : ''}</div></section>`;
  };

  const previewHtml = () => {
    if (!cur.targets.length) return `<div class="fm-empty">${st.scope === 'root' ? '폴더 밖 봇이 없습니다' : '대상 봇이 없습니다'}</div>`;
    if (cur.unknown.length === cur.targets.length) return '<div class="fm-empty">먼저 「AI로 분석」을 눌러 봇을 분류해 주세요</div>';
    const parts = [];
    parts.push(cur.groups.map(groupHtml).join('') || '<div class="fm-empty">이 기준으로는 바꿀 것이 없습니다</div>');
    const drop = cur.removed;
    if (drop.length) {
      const out = rzRootCount();
      parts.push(`<p class="fm-note warn">지워지는 폴더 ${drop.length}개: ${esc(drop.slice(0, 8).map((r) => `${r.name || '이름 없음'}(${r.n})`).join(', '))}${drop.length > 8 ? ` 외 ${drop.length - 8}개` : ''}${out ? ` · 어디에도 안 들어가는 봇 ${out}개는 폴더 밖으로 나옵니다` : ''}</p>`);
    }
    if (cur.left.length) parts.push(`<details class="fm-rz-left"><summary>그대로 두는 봇 ${cur.left.length}개 <small>(맞는 묶음이 없거나 너무 작음)</small></summary><div class="fm-minis">${cur.left.slice(0, 40).map(reorgMini).join('')}${cur.left.length > 40 ? `<span class="fm-minibot more">+${cur.left.length - 40}개 더</span>` : ''}</div></details>`);
    if (cur.unknown.length) parts.push(`<p class="fm-note">아직 분석하지 않은 봇 ${cur.unknown.length}개는 계획에서 빠지고 자리를 지킵니다.</p>`);
    return parts.join('');
  };

  // 지워지는 폴더에서 어느 묶음에도 안 들어가 폴더 밖으로 나오는 봇 수.
  const rzRootCount = () => {
    const into = new Set(cur.groups.filter(isOn).flatMap((g) => g.ids));
    const gone = new Set(cur.removed.map((r) => r.id));
    let n = 0;
    for (const f of currentModel().folders) if (gone.has(f.id)) for (const id of f.data) if (!into.has(id)) n++;
    return n;
  };

  const summary = () => {
    const use = cur.groups.filter(isOn);
    const fresh = use.filter((g) => g.mode === 'new').length;
    const moved = use.reduce((n, g) => n + g.ids.length - (g.stay || 0), 0);
    if (!use.length && !cur.removed.length) return '바꿀 것이 없습니다';
    return [fresh && `새 폴더 ${fresh}개`, moved && `봇 ${moved}개 옮김`, cur.removed.length && `폴더 ${cur.removed.length}개 지움`].filter(Boolean).join(' · ') || '바꿀 것이 없습니다';
  };

  const scopes = [['root', '폴더 밖 봇만'], ['all', '모든 폴더 다시 만들기']];
  if (srcFolder()) scopes.push(['folder', `「${srcFolder().name || '폴더'}」 나누기`]);

  const act = await openModal(
    `<h3 id="fm-dialog-title">${icon('sparkle')} AI 재정리</h3>
     <p class="fm-desc">AI가 봇 소개를 읽고 시리즈·원작·형식·배경 장르를 붙입니다. 그 분류로 폴더를 새로 만들거나 기존 폴더를 바꿉니다. 적용 전 바뀌는 내용을 보여 주고, 적용한 뒤에는 「되돌리기」나 「배치 기록」으로 돌아갈 수 있습니다.</p>
     <div class="fm-rz-line"><span>범위</span>${seg('rz-scope', scopes, st.scope)}</div>
     <div class="fm-rz-sec"><h4>1. 봇 분석</h4><div data-rz-an></div><p class="fm-rz-priv">분석하면 봇 이름·제작자·태그와 소개·설명 앞부분이 지금 RisuAI에 설정된 모델 API로 보내집니다. 분류 결과는 이 기기에만 저장합니다.</p></div>
     <div class="fm-rz-sec"><h4>2. 정리 기준 <small>위에 있는 기준이 먼저입니다</small></h4><div data-rz-rules></div></div>
     <div class="fm-rz-sec"><h4>3. 미리보기</h4><div class="fm-wzs" data-rz-prev></div></div>
     <div class="fm-modal-actions"><span class="fm-count-note" data-sum></span><span class="fm-spacer"></span><button class="fm-btn" data-x>닫기</button><button class="fm-btn primary" data-ok>적용</button></div>`,
    (modal, close) => {
      modal.classList.add('fm-big', 'fm-rz');
      const box = (k) => modal.querySelector(`[data-rz-${k}]`);
      const sync = (full = true) => {
        cur = plan();
        // 기준을 바꾸면 묶음이 달라지므로 고른 것을 처음(모두)으로 되돌린다.
        if (full) st.picked = null;
        rerender(box('an'), analyzeHtml());
        if (full) rerender(box('rules'), rulesHtml());
        rerender(box('prev'), previewHtml());
        lazyAvatars(box('prev'));
        modal.querySelector('[data-sum]').textContent = summary();
        modal.querySelector('[data-ok]').disabled = !!rz.run || (!cur.groups.some(isOn) && !cur.removed.length);
        modal.querySelectorAll('[data-rz-scope]').forEach((b) => { const on = b.dataset.rzScope === st.scope; b.disabled = !!rz.run; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      };
      const runAnalysis = (which) => {
        const ids = which === 'all' ? cur.targets.filter((id) => !roster.missing.has(id)) : reorgNeeds(cur.targets, roster.chars, rz.profiles);
        reorgStartRun(ids);
        sync(false);
      };
      // 분석 진행을 창에 이어 붙인다. 글자만 바뀌면 그 칸만, 끝나면 전체를 다시 그린다.
      let wasRunning = reorgRunning();
      let shownErr = rz.run?.err || '';
      const onRun = () => {
        if (!modal.isConnected) return;
        const el = modal.querySelector('[data-tick]');
        if (rz.run && wasRunning && el && (rz.run.err || '') === shownErr) { el.textContent = rz.run.stop ? '멈추는 중… (지금 묶음이 끝나면 멈춥니다)' : rz.run.text; return; }
        wasRunning = reorgRunning();
        shownErr = rz.run?.err || '';
        sync(!rz.run);
      };
      (rz.listeners ||= new Set()).add(onRun);
      modal.addEventListener('fm-close', () => rz.listeners.delete(onRun));
      modal.addEventListener('click', async (e) => {
        const t = e.target.closest('button');
        if (!t || t.disabled) return;
        const d = t.dataset;
        if (d.rzScope) { if (rz.run) return; st.scope = d.rzScope; st.picked = null; sync(); }
        else if (d.rzRun) runAnalysis(d.rzRun);
        else if ('rzStop' in d) { if (rz.run) { rz.run.stop = true; onRun(); } }
        else if (d.rzModel) { o.model = d.rzModel; reorgSaveOpts(); sync(false); }
        else if (d.rzAxis) { o.off = o.off.includes(d.rzAxis) ? o.off.filter((a) => a !== d.rzAxis) : [...o.off, d.rzAxis]; reorgSaveOpts(); sync(); }
        else if (d.rzUp) { const i = o.axes.indexOf(d.rzUp); if (i > 0) { [o.axes[i - 1], o.axes[i]] = [o.axes[i], o.axes[i - 1]]; reorgSaveOpts(); sync(); } }
        else if (d.rzMin) { o.min = Number(d.rzMin); reorgSaveOpts(); sync(); }
        else if (d.rzGenre) { o.genreSet = d.rzGenre; reorgSaveOpts(); sync(); }
        else if ('rzFan' in d) { o.fanAll = !o.fanAll; reorgSaveOpts(); sync(); }
        else if (d.rzLock) { o.locked = o.locked.includes(d.rzLock) ? o.locked.filter((x) => x !== d.rzLock) : [...o.locked, d.rzLock]; reorgSaveOpts(); sync(); }
        else if (d.rzPick) {
          if (!st.picked) st.picked = new Set(cur.groups.map((g) => g.key));
          st.picked.has(d.rzPick) ? st.picked.delete(d.rzPick) : st.picked.add(d.rzPick);
          sync(false);
        } else if (d.rzName) {
          const g = cur.groups.find((x) => x.key === d.rzName);
          const name = g && await askText('새 폴더 이름', { value: st.names.get(g.key) || g.title, confirm: '바꾸기' });
          if (name) st.names.set(g.key, name);
          sync(false);
        }
      });
      modal.querySelector('[data-x]').onclick = () => close(null);
      modal.querySelector('[data-ok]').onclick = () => close({ apply: true });
      sync();
    },
    { tool: true },
  );
  if (!act?.apply) return;
  const picked = st.picked ? new Set(st.picked) : null;
  const names = new Map(st.names);
  const optsNow = { scope: st.scope, folderId: st.folderId, axes: o.axes.filter((a) => !o.off.includes(a)), min: o.min, fanAll: o.fanAll, genreSet: o.genreSet, locked: o.locked, missing: roster.missing };
  try { snapPush('manual', '폴더 재정리 전', ui.order); } catch {}
  let skipped = 0;
  await save(`폴더 재정리: ${summary()}`, (order) => {
    // 저장 직전 최신 배치로 계획을 다시 세운다(그 사이 다른 곳에서 바뀌었어도 지금 배치 기준으로 적용).
    const p = planReorg({ order, profiles: rz.profiles, chars: roster.chars, opts: optsNow });
    const res = applyReorg(order, p, { picked, names });
    skipped = res.skipped;
    return res.order;
  });
  if (skipped) toast(`그 사이 지워진 폴더 ${skipped}개에 넣을 묶음은 건너뛰었습니다`, { error: true, ms: 5000 });
});

const REORG_CSS = `
/* 폴더 재정리 */
.fm-rz .fm-desc{margin-bottom:12px}
.fm-rz-sec{margin:14px 0 0;padding-top:12px;border-top:1px solid var(--line)}
.fm-rz-sec h4{font-size:13px;font-weight:750;margin:0 0 9px}.fm-rz-sec h4 small{font-weight:400;color:var(--muted);font-size:11.5px;margin-left:6px}
.fm-rz-line{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:0 0 9px;font-size:12.5px;color:var(--text-2)}
.fm-rz-line.top{align-items:flex-start}
.fm-rz-line>span small{display:block;color:var(--muted);font-size:11px}
.fm-rz-an{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:10px 12px;border-radius:12px;background:var(--surface);border:1px solid var(--line-2);margin-bottom:9px}
.fm-rz-an-t{flex:1;min-width:180px}.fm-rz-an-t b{display:block;font-size:13px}.fm-rz-an-t small{color:var(--muted);font-size:11.5px}
.fm-rz-run{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;background:var(--accent-bg);border:1px solid var(--accent-line);margin-bottom:9px;font-size:12.5px}
.fm-spin{width:14px;height:14px;border-radius:50%;border:2px solid var(--accent-line);border-top-color:var(--accent);animation:fm-spin .8s linear infinite;flex:none}
@keyframes fm-spin{to{transform:rotate(360deg)}}
.fm-rz-priv{font-size:11px;color:var(--muted);margin:2px 0 0;line-height:1.5}
.fm-rz-axes{display:grid;gap:6px;margin-bottom:10px}
.fm-rz-axis{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:11px;background:var(--surface);border:1px solid var(--line);font-size:12.5px}
.fm-rz-axis.off{opacity:.5}
.fm-rz-axis .fm-lrow{padding:3px}
.fm-rz-axis i{font-style:normal;width:18px;height:18px;border-radius:50%;display:grid;place-items:center;font-size:10.5px;background:var(--surface-3);color:var(--text-2);flex:none}
.fm-rz-axis b{flex:none}
.fm-rz-axis small{flex:1;min-width:0;color:var(--muted);font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-rz-locks{display:flex;flex-wrap:wrap;gap:5px;justify-content:flex-end;max-width:70%}
.fm-chip{padding:3px 10px;border-radius:999px;border:1px solid var(--line-2);background:var(--surface);font-size:11.5px;color:var(--text-2)}
.fm-chip small{color:var(--muted)}
.fm-chip.on{background:var(--accent-bg);border-color:var(--accent-line);color:var(--text);font-weight:650}
.fm-rz-left{padding:9px 12px;border-radius:12px;background:var(--surface);border:1px solid var(--line);font-size:12px}
.fm-rz-left summary{cursor:pointer;margin-bottom:6px}.fm-rz-left summary small{color:var(--muted)}
@media (max-width:640px){.fm-rz-axis small{display:none}.fm-rz-locks{max-width:100%;justify-content:flex-start}}
`;
