// 글씨 아이콘 기록. 빈 종이판에 글씨를 써서 만든 폴더 그림이 어느 종이판에서 왔는지 기억한다.
// 그래서 나중에 그림 바꾸기의 "글씨 바꾸기"나 폴더 이름 바꾸기에서 글씨만 다시 쓸 수 있다.
// 기록: img[그림 경로] = { k: 내장 템플릿 slug } 또는 { b: 빈 종이판 에셋 경로, r: 종이 위치(0~1 비율) }, s: 지금 글씨.
// 서버 플러그인 저장소에 두어 기기끼리 같이 쓴다.

const SIGNS_KEY = 'risuFolderMaster.signs';
const SIGNS_MAX = 400;

function signsBoxes(r) {
  return Array.isArray(r) ? r.filter((b) => Array.isArray(b) && b.length === 4 && b.every((n) => typeof n === 'number' && n >= 0 && n <= 1) && b[2] > b[0] && b[3] > b[1]) : [];
}

function signsNorm(v) {
  const img = {};
  const src = v && typeof v === 'object' && v.img && typeof v.img === 'object' ? v.img : {};
  for (const [path, e] of Object.entries(src)) {
    if (!path || !e || typeof e !== 'object') continue;
    const s = typeof e.s === 'string' ? e.s : '';
    if (typeof e.k === 'string' && e.k) { img[path] = { k: e.k, s }; continue; }
    const r = signsBoxes(e.r);
    if (typeof e.b === 'string' && e.b && r.length) img[path] = { b: e.b, r, s };
  }
  return { img };
}

function signsApply(state, op) {
  const img = { ...state.img };
  if (op.del) delete img[op.del];
  if (op.path && op.entry) { delete img[op.path]; img[op.path] = op.entry; }
  const keys = Object.keys(img);
  for (const k of keys.slice(0, Math.max(0, keys.length - SIGNS_MAX))) delete img[k];
  return { img };
}

const signStore = createSyncStore(SIGNS_KEY, signsNorm, signsApply);
// 그림 경로 → 글씨를 다시 쓸 수 있는 템플릿(없으면 null).
function signTplFor(path) {
  const e = path ? signStore.state.img[path] : null;
  if (!e) return null;
  if (e.k) {
    const t = TEMPLATES.find((x) => x.slug === e.k);
    return t && t.editable !== false ? { ...t, text: e.s || t.sign || t.name } : null;
  }
  return { slug: '@cur', name: e.s || '지금 그림', signs: e.r, blank: e.b, text: e.s, mine: true };
}

// 템플릿과 글씨로 기록할 값. 완성형(글씨를 못 바꾸는) 템플릿은 기록하지 않는다.
function signEntry(tpl, text) {
  if (!tpl || tpl.editable === false) return null;
  if (tpl.blank) return { b: tpl.blank, r: tpl.signs, s: text };
  return { k: tpl.slug, s: text };
}

function signRemember(path, tpl, text) {
  const entry = signEntry(tpl, text);
  if (!path || !entry) return Promise.resolve();
  return signStore.change({ path, entry }).catch(() => {});
}

// 이름을 종이판 글씨로 줄인다(입력칸과 같이 공백 포함 SIGN_MAX 자).
function signTextFrom(name) {
  return [...(name || '').trim()].slice(0, SIGN_MAX).join('').trim();
}

// 글씨만 다시 써서 새 에셋으로 저장한다. 결과: 새 그림 경로.
async function signRewrite(tpl, text) {
  const canvas = await composeSign(tpl, text);
  const path = await Risuai.saveAsset(await canvasBytes(canvas));
  if (!path) throw new Error('그림을 저장하지 못했습니다');
  await signRemember(path, tpl, text);
  return path;
}
