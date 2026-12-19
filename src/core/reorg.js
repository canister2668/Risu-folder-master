// 폴더 재정리(1.4.0)의 순수 연산: 봇 소개 발췌, AI 분류 요청문·응답 해석, 재정리 계획, 계획 적용.
// 호스트 API를 부르지 않는다. chars 는 roster.chars 와 같은 Map(id → { name, creator, tags, brief? }).
// profiles 는 Map(id → { f, g, ip, s, t, h }) — f 형식, g 배경 장르, ip 원작, s 시리즈, t 태그, h 발췌 지문.

const REORG_FORMATS = ['single', 'multi', 'sim'];
const REORG_GENRES = ['fantasy', 'game-fantasy', 'modern', 'school', 'sf', 'apocalypse', 'horror-mystery', 'wuxia-eastern', 'historical', 'slice-of-life', 'other'];
// 배경 장르 → 폴더 이름. 'broad' 는 배경 시대로 크게, 'fine' 은 장르 그대로.
const REORG_GENRE_NAMES = {
  broad: { fantasy: '판타지', 'game-fantasy': '판타지', modern: '현대물', school: '현대물', 'slice-of-life': '현대물', 'horror-mystery': '현대물', sf: 'SF', apocalypse: 'SF', 'wuxia-eastern': '무협', historical: '시대극·대체역사' },
  fine: { fantasy: '판타지', 'game-fantasy': '게임 판타지', modern: '현대물', school: '학원물', 'slice-of-life': '일상', 'horror-mystery': '호러·추리', sf: 'SF', apocalypse: '아포칼립스', 'wuxia-eastern': '무협', historical: '시대극·대체역사' },
};
const REORG_AXES = ['series', 'ip', 'format', 'genre'];
const REORG_AXIS_TEXT = { series: '시리즈', ip: '원작', format: '단일 캐릭터', genre: '배경 장르' };
const REORG_BATCH = 20; // 응답 길이 제한에 걸리지 않게 작게. 잘려 빠진 봇은 더 작은 묶음으로 다시 묻는다.
const BRIEF_NOTE = 200;
const BRIEF_DESC = 260;

// 소개글·설명에서 CBS·HTML·마크다운 군더더기를 빼고 앞부분만 남긴다.
function briefClean(s, max) {
  let t = typeof s === 'string' ? s : '';
  if (!t) return '';
  t = t.replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/\{\{[\s\S]*?\}\}/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[#*_`>|~=-]{2,}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return [...t].slice(0, max).join('');
}

// 캐릭터 원본 → 분류용 발췌(제작자 소개 + 설명). 첫 메시지는 메뉴 코드가 많아 쓰지 않는다.
function briefOf(c) {
  if (!c || typeof c !== 'object') return '';
  const note = briefClean(c.creatorNotes ?? c.creator_notes, BRIEF_NOTE);
  const desc = briefClean(c.desc ?? c.description, BRIEF_DESC);
  return [note && `소개: ${note}`, desc && `설명: ${desc}`].filter(Boolean).join(' / ');
}

// 발췌가 바뀌었는지 볼 짧은 지문.
function briefHash(name, brief) {
  const s = `${name || ''}\u0001${brief || ''}`;
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

// 시리즈·원작 이름 비교용 열쇠(공백·기호·대소문자 무시).
function reorgKey(s) {
  return String(s || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
}

function profileNorm(raw, h = '') {
  if (!raw || typeof raw !== 'object') return null;
  const f = REORG_FORMATS.includes(raw.f) ? raw.f : 'single';
  const g = REORG_GENRES.includes(raw.g) ? raw.g : 'other';
  const str = (v, n) => (typeof v === 'string' ? v.normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, n) : '');
  let ip = str(raw.ip, 40);
  if (/^(오리지널|original|none|없음|n\/a|-)$/i.test(ip)) ip = '';
  let s = str(raw.s, 40);
  if (/^(없음|none|n\/a|-)$/i.test(s) || (s && reorgKey(s) === reorgKey(ip))) s = '';
  const t = (Array.isArray(raw.t) ? raw.t : []).map((x) => str(x, 16)).filter(Boolean).slice(0, 3);
  const out = { f, g, ip, s, t, h: typeof raw.h === 'string' ? raw.h : h };
  if (raw.x === true) out.x = true; // 이야기 봇이 아님(빈 봇·로어북 보관·도구): 어떤 폴더에도 넣지 않는다
  return out;
}

function profilesFromStore(saved) {
  const out = new Map();
  const by = saved && typeof saved === 'object' && saved.by && typeof saved.by === 'object' ? saved.by : {};
  for (const [id, p] of Object.entries(by)) { const n = profileNorm(p); if (n) out.set(id, n); }
  return out;
}

function profilesToStore(map, keepIds) {
  const keep = keepIds ? new Set(keepIds) : null;
  const by = {};
  for (const [id, p] of map) if (!keep || keep.has(id)) by[id] = p;
  return { v: 1, by };
}

// 분석이 필요한 봇: 분류가 없거나, 지금 발췌가 있고 그 지문이 달라진 봇.
function reorgNeeds(ids, chars, profiles) {
  return ids.filter((id) => {
    const p = profiles.get(id);
    if (!p) return true;
    const c = chars.get(id);
    return !!(c && typeof c.brief === 'string' && p.h && p.h !== briefHash(c.name, c.brief));
  });
}

// 같은 작품·시리즈 이름을 묶음 사이에서 똑같이 쓰도록, 이미 나온 이름을 많이 쓴 순으로 건넨다.
function reorgKnownNames(profiles, max = 60) {
  const count = new Map();
  for (const p of profiles.values()) for (const n of [p.ip, p.s]) if (n) count.set(n, (count.get(n) || 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, max).map(([n]) => n);
}

function reorgPrompt(items, known = []) {
  const system = [
    'You sort RisuAI character bots into folders. For each bot you get a number, its name, creator, tags and a short excerpt of its creator notes and description (mostly Korean).',
    'Return ONLY a JSON array, one object per bot, no prose, no code fence: [{"i":1,"f":"single","g":"modern","ip":"","s":"","t":["로맨스"]}]',
    'f (format): "single" = one main character to talk to; "multi" = a small fixed cast; "sim" = simulator or world bot (many NPCs, game system, open scenarios).',
    `g (setting genre), exactly one of: ${REORG_GENRES.join(', ')}. game-fantasy = status window, dungeon, hunters, game isekai. modern = present day. school = present-day school life is the core. historical = real history or alternate history. other = cannot tell or a tool/empty bot.`,
    'ip: the source work in its common Korean name when the bot is fan work of an existing anime, game, novel or franchise (e.g. 블루 아카이브, 단간론파, 우마무스메); "" for original bots.',
    's: the name of an original world or series only when the text clearly names one shared by several bots of the same creator; otherwise "".',
    't: at most 3 short Korean tags for mood or theme.',
    'x: true only when the bot is not a story or character at all (empty shell, lorebook holder, helper tool); otherwise omit it.',
    'Judge from the text. Do not guess a franchise from a generic name. Keep names consistent: if a work or series below matches, copy that exact spelling.',
  ].join('\n');
  const lines = items.map((it, n) => {
    const parts = [`${n + 1}. ${it.name || '이름 없음'}`];
    if (it.creator) parts.push(`제작자: ${it.creator}`);
    if (it.tags && it.tags.length) parts.push(`태그: ${it.tags.slice(0, 8).join(', ')}`);
    if (it.brief) parts.push(it.brief);
    return parts.join(' | ');
  });
  const user = `${known.length ? `Known works/series: ${known.join(', ')}\n\n` : ''}Bots:\n${lines.join('\n')}`;
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

// 모델 응답 → Map(번호 → 분류). 생각 블록·코드 울타리·앞뒤 말은 무시한다.
// 응답이 최대 길이에서 잘려 배열이 닫히지 않아도, 끝까지 쓴 객체는 하나씩 살린다.
function reorgParse(text, count) {
  const out = new Map();
  const s = String(text || '').replace(/<(think|thinking|thoughts)>[\s\S]*?<\/\1>/gi, ' ');
  // 모델이 흔히 틀리는 JSON: 따옴표 없는 키(x:true), 끝 쉼표.
  const fix = (t) => t.replace(/([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:/g, '$1"$2":').replace(/,\s*([\]}])/g, '$1');
  const parse = (t) => { try { return JSON.parse(t); } catch { try { return JSON.parse(fix(t)); } catch { return null; } } };
  const take = (raw, k) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
    const i = Number.isInteger(Number(raw.i)) && raw.i !== null && raw.i !== '' ? Number(raw.i) : k;
    if (!i || i < 1 || i > count || out.has(i)) return;
    const p = profileNorm(raw);
    if (p) out.set(i, p);
  };
  const a = s.indexOf('[');
  const b = s.lastIndexOf(']');
  if (a >= 0 && b > a) {
    const arr = parse(s.slice(a, b + 1));
    if (Array.isArray(arr)) { arr.forEach((raw, k) => take(raw, k + 1)); if (out.size) return out; }
  }
  // 객체 하나씩: {"i":3,...}. 번호가 있는 객체만 쓴다(순서로 짐작하지 않는다).
  for (const m of s.matchAll(/\{[^{}]*\}/g)) {
    const raw = parse(m[0]);
    if (raw && raw.i !== undefined) take(raw, 0);
  }
  return out;
}

// 재정리 계획.
// input: { order, profiles, chars, opts }
//  opts.scope   : 'root'(폴더 밖 봇만) | 'all'(고정하지 않은 폴더를 모두 다시 만들기) | 'folder'(opts.folderId 한 폴더 나누기)
//  opts.axes    : 쓸 기준의 우선순위(REORG_AXES 중 일부)
//  opts.min     : 시리즈·원작·새 폴더를 따로 만들 최소 봇 수(기본 2)
//  opts.fanAll  : 원작 봇이 min 보다 적으면 「2차창작」 한 폴더에 모은다
//  opts.genreSet: 'broad' | 'fine'
//  opts.locked  : 손대지 않을 폴더 id 목록(scope 'all')
//  opts.missing : 지워진 봇 id(대상에서 뺌)
// 결과: { groups:[{ key, kind, title, ids, folderId, mode:'new'|'reuse'|'add', why }], removed:[{ id, name, n }], left:[id], unknown:[id], targets:[id] }
function planReorg({ order, profiles, chars, opts = {} }) {
  const axes = (opts.axes || REORG_AXES).filter((a) => REORG_AXES.includes(a));
  const min = Math.max(2, Number(opts.min) || 2);
  const genreNames = REORG_GENRE_NAMES[opts.genreSet] || REORG_GENRE_NAMES.broad;
  const locked = new Set(opts.locked || []);
  const folders = order.filter(isFolder);
  const where = new Map();
  for (const f of folders) for (const id of f.data) if (!where.has(id)) where.set(id, f.id);
  const rootIds = order.filter((x) => typeof x === 'string');
  let targets;
  let open; // 새로 짜는 폴더(이 폴더의 봇은 모두 대상이고, 계획에 안 쓰이면 지운다)
  if (opts.scope === 'all') {
    open = folders.filter((f) => !locked.has(f.id));
    targets = [...open.flatMap((f) => f.data), ...rootIds];
  } else if (opts.scope === 'folder') {
    open = folders.filter((f) => f.id === opts.folderId);
    targets = open.length ? [...open[0].data] : [];
  } else {
    open = [];
    targets = [...rootIds];
  }
  // 지워진 것으로 확인된 봇(빈 자리)은 대상에서 뺀다.
  const gone = opts.missing instanceof Set ? opts.missing : new Set(opts.missing || []);
  targets = [...new Set(targets)].filter((id) => !gone.has(id));
  const unknown = targets.filter((id) => !profiles.get(id));
  const known = targets.filter((id) => profiles.get(id));
  const count = { series: new Map(), ip: new Map() };
  const title = { series: new Map(), ip: new Map() };
  for (const id of known) {
    const p = profiles.get(id);
    for (const [ax, v] of [['series', p.s], ['ip', p.ip]]) {
      const k = reorgKey(v);
      if (!k) continue;
      count[ax].set(k, (count[ax].get(k) || 0) + 1);
      if (!title[ax].has(k)) title[ax].set(k, v);
    }
  }
  // 1) 봇마다 기준 순서대로 첫 번째로 맞는 묶음을 고른다.
  const pick = new Map();
  const bucket = new Map();
  const put = (id, key, kind, t, why) => {
    pick.set(id, key);
    if (!bucket.has(key)) bucket.set(key, { key, kind, title: t, ids: [], why });
    bucket.get(key).ids.push(id);
  };
  for (const id of known) {
    const p = profiles.get(id);
    if (p.x) continue;
    for (const ax of axes) {
      if (ax === 'series') {
        const k = reorgKey(p.s);
        if (k && count.series.get(k) >= min) { put(id, 'series:' + k, 'series', title.series.get(k), '같은 시리즈'); break; }
      } else if (ax === 'ip') {
        const k = reorgKey(p.ip);
        if (!k) continue;
        if (count.ip.get(k) >= min) { put(id, 'ip:' + k, 'ip', title.ip.get(k), '같은 원작'); break; }
        if (opts.fanAll !== false) { put(id, 'ip:*', 'ip', '2차창작', '원작 있음'); break; }
      } else if (ax === 'format') {
        if (p.f === 'single') { put(id, 'format:single', 'format', '단일봇', '단일 캐릭터'); break; }
      } else if (ax === 'genre') {
        const t = genreNames[p.g];
        if (t) { put(id, 'genre:' + reorgKey(t), 'genre', t, '배경 장르'); break; }
      }
    }
  }
  // 2) 묶음마다 이어 쓸 기존 폴더를 찾는다. 이름이 같으면 그 폴더.
  //    모두 다시 만들 때는 이름이 달라도 지금 봇 과반이 이미 들어 있는 폴더를 이어 쓴다(「변환」: 이름·색·그림 유지).
  const usable = opts.scope === 'all' ? folders.filter((f) => !locked.has(f.id)) : folders;
  const taken = new Set();
  const groups = [...bucket.values()].sort((a, b) => b.ids.length - a.ids.length || a.title.localeCompare(b.title, 'ko'));
  const isOpen = new Set(open.map((f) => f.id));
  const assign = (g, f) => { taken.add(f.id); g.folderId = f.id; g.mode = isOpen.has(f.id) ? 'reuse' : 'add'; g.from = f.name || ''; };
  // 2-1) 이름이 같은 폴더를 먼저 모두 정한다(다른 묶음이 과반으로 먼저 가져가지 않게).
  for (const g of groups) {
    const f = usable.find((x) => !taken.has(x.id) && reorgKey(x.name) === reorgKey(g.title));
    if (f) assign(g, f);
  }
  // 2-2) 모두 다시 만들 때: 그 폴더 봇의 과반이 이 묶음으로 오면 이어 쓴다(「변환」).
  if (opts.scope === 'all') {
    for (const g of groups) {
      if (g.folderId) continue;
      const tally = new Map();
      for (const id of g.ids) { const w = where.get(id); if (w && isOpen.has(w) && !taken.has(w)) tally.set(w, (tally.get(w) || 0) + 1); }
      const best = [...tally].sort((a, b) => b[1] - a[1])[0];
      const bf = best && folders.find((x) => x.id === best[0]);
      if (bf && best[1] * 2 > bf.data.length) assign(g, bf);
    }
  }
  // 2-3) 이름이 겹치는 폴더(SF ↔ SF 판타지). 짧은 쪽이 2글자 이상일 때만.
  for (const g of groups) {
    if (g.folderId) continue;
    const k = reorgKey(g.title);
    const f = usable.find((x) => {
      if (taken.has(x.id)) return false;
      const n = reorgKey(x.name);
      return n && Math.min([...n].length, [...k].length) >= 2 && (n.includes(k) || k.includes(n));
    });
    if (f) assign(g, f);
  }
  for (const g of groups) if (!g.folderId) { g.folderId = null; g.mode = 'new'; }
  // 3) 새 폴더로 만들기엔 작은 묶음은 풀어 둔다(그 봇들은 자리에 남는다). 이미 그 폴더에 있는 봇은 「옮김」에서 뺀다.
  const left = [];
  const kept = [];
  for (const g of groups) {
    if (g.mode === 'new' && g.ids.length < min) { left.push(...g.ids); continue; }
    const f = g.folderId ? folders.find((x) => x.id === g.folderId) : null;
    g.stay = f ? g.ids.filter((id) => f.data.includes(id)).length : 0;
    if (g.stay === g.ids.length && opts.scope !== 'all') continue; // 바뀌는 것이 없다
    kept.push(g);
  }
  for (const id of known) if (!pick.has(id)) left.push(id);
  // 4) 모두 다시 만들 때, 이어 쓰지 않는 폴더는 지운다. 그 안에 남는 봇은 폴더 밖으로 나온다.
  //    한 폴더 나누기에서는 원래 폴더를 지우지 않는다(남는 봇은 그대로 둔다).
  const reused = new Set(kept.filter((g) => g.mode === 'reuse').map((g) => g.folderId));
  const removed = opts.scope === 'all' ? open.filter((f) => !reused.has(f.id)).map((f) => ({ id: f.id, name: f.name || '', n: f.data.length })) : [];
  return { groups: kept, removed, left, unknown, targets };
}

// 계획 적용. picked: 쓸 묶음 key 집합, names: key → 새 이름, dropRemoved: 다시 짜는 폴더 지우기.
// 이어 쓰는 폴더의 이름은 바꾸지 않는다(색·그림·이름 그대로, 봇만 바뀜). 묶음에 안 쓰인 대상 봇은 자리에 둔다.
function applyReorg(order, plan, { picked, names = new Map(), dropRemoved = true } = {}) {
  let out = cloneOrder(order);
  const live = new Set(orderBotIds(out));
  const use = plan.groups.filter((g) => !picked || picked.has(g.key));
  // 이어 쓰는 폴더부터 채운다. 그래야 그 폴더 봇이 다른 묶음으로 빠져 잠시 비어도 폴더가 사라지지 않는다.
  const ordered = [...use.filter((g) => g.folderId), ...use.filter((g) => !g.folderId)];
  let skipped = 0;
  for (const g of ordered) {
    if (g.folderId) {
      const f = findFolder(out, g.folderId)?.folder;
      if (!f) { skipped++; continue; }
      const ids = g.ids.filter((id) => live.has(id) && !f.data.includes(id));
      if (ids.length) out = moveBotsToFolder(out, ids, g.folderId);
    } else {
      const ids = g.ids.filter((id) => live.has(id));
      if (ids.length) out = createFolder(out, names.get(g.key) || g.title, ids).order;
    }
  }
  if (dropRemoved) for (const r of plan.removed) if (findFolder(out, r.id)) out = deleteFolder(out, r.id);
  return { order: dropEmptyFolders(out), skipped };
}
