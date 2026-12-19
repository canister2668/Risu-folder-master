// 새 버전 알림. RisuAI는 설정 → 플러그인 화면을 열 때만 업데이트를 확인하므로, 켜질 때 직접 확인해 알린다.
// 공개판(업데이트 주소가 있는 빌드)만 확인한다. 반나절에 한 번 GitHub 의 package.json 버전을 읽고(이 기기에 기억),
// 더 높으면 새 버전마다 한 번 메인 화면에 알림을 띄우고, 폴더 마스터 창의 버전 표시를 눌러 업데이트 방법을 보게 한다.

const UPD_KEY = 'risuFolderMaster.update';
const UPD_EVERY = 12 * 3600 * 1000;
const UPD_PILL_XID = 'risu-folder-master-update';
const UPD_PILL_CSS = `[x-id="${UPD_PILL_XID}"]{position:fixed;bottom:16px;left:50%;transform:translateX(-50%);z-index:2147483000;max-width:calc(100vw - 24px);box-sizing:border-box;padding:10px 16px;border-radius:14px;background:rgba(22,24,31,.95);color:#eef0f5;font:600 12.5px/1.45 system-ui,-apple-system,sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.35);border:1px solid rgba(124,140,255,.55);cursor:pointer;user-select:none;white-space:nowrap}
[x-id="${UPD_PILL_XID}"] small{margin-left:8px;font-weight:500;opacity:.7}`;
const upd = { latest: '', pill: null, doc: null, click: null, timer: null };

function updUrl() {
  return globalThis.FM_UPDATE_URL_OVERRIDE || FM_UPDATE_URL;
}

// a 가 b 보다 높은 버전인지(숫자 세 칸 비교).
function versionNewer(a, b) {
  const num = (v) => String(v || '').split('.').map((x) => parseInt(x, 10) || 0);
  const x = num(a);
  const y = num(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

async function updFetchLatest() {
  const url = updUrl().replace(/dist\/[^/]+$/, 'package.json');
  const res = await Risuai.nativeFetch(url, { method: 'GET' });
  if (!res || !res.ok) return '';
  const j = JSON.parse(await res.text());
  return typeof j.version === 'string' && /^\d+\.\d+\.\d+$/.test(j.version) ? j.version : '';
}

async function updCheck() {
  if (!updUrl()) return;
  let store = null;
  try { store = await Risuai.getLocalPluginStorage(); } catch {}
  let saved = null;
  try { saved = await store?.getItem(UPD_KEY); } catch {}
  saved = saved && typeof saved === 'object' ? { ...saved } : {};
  let latest = typeof saved.latest === 'string' ? saved.latest : '';
  if (!saved.at || Date.now() - saved.at > UPD_EVERY) {
    try { latest = (await updFetchLatest()) || latest; } catch {}
    saved.at = Date.now();
    saved.latest = latest;
  }
  upd.latest = versionNewer(latest, FM_VERSION) ? latest : '';
  if (upd.latest && saved.shown !== upd.latest) {
    saved.shown = upd.latest;
    if (!ui.app) await updPillShow();
  }
  try { await store?.setItem(UPD_KEY, saved); } catch {}
  updBadge();
}

// 폴더 마스터 창의 버전 표시.
function updVersionHtml() {
  return upd.latest
    ? `<button class="fm-ver new" type="button" data-act="update-info" title="새 버전 ${esc(upd.latest)}이 있습니다. 눌러서 업데이트 방법 보기">v${FM_VERSION} → ${esc(upd.latest)}</button>`
    : `<span class="fm-ver">v${FM_VERSION}</span>`;
}

function updBadge() {
  const el = document.querySelector('.fm-brand .fm-ver');
  if (el) el.outerHTML = updVersionHtml();
}

function openUpdateInfo() {
  return openModal(
    `<h3 id="fm-dialog-title">새 버전 ${esc(upd.latest || '')}</h3>
     <p class="fm-desc">지금 쓰는 버전은 ${FM_VERSION}입니다.
RisuAI 설정 → 플러그인에서 「Risu 폴더 마스터」의 업데이트 버튼을 누르면 새 버전으로 바뀝니다.
업데이트 버튼이 보이지 않으면 GitHub(canister2668/Risu-folder-master)의 dist/risu-folder-master.plugin.js 를 받아 다시 설치하세요. 폴더·그림·기록은 그대로 남습니다.</p>
     <div class="fm-modal-actions"><button class="fm-btn primary" data-x>확인</button></div>`,
    (modal, close) => { modal.querySelector('[data-x]').onclick = () => close(null); },
  );
}

// 메인 화면 아래쪽 알림. 누르면 폴더 마스터를 열어 업데이트 방법을 보이고, 20초 뒤 저절로 내린다.
async function updPillShow() {
  try {
    const doc = upd.doc || rootDoc || (await Risuai.getRootDocument());
    if (!doc) return;
    upd.doc = doc;
    await setRootStyle(doc, UPD_PILL_XID + '-css', UPD_PILL_CSS);
    const el = await doc.createElement('div');
    await el.setAttribute('x-id', UPD_PILL_XID);
    const body = await doc.querySelector('body');
    await (body || doc).appendChild(el);
    await el.setInnerHTML(`📁 Risu 폴더 마스터 새 버전 ${esc(upd.latest)}<small>눌러서 보기</small>`);
    upd.pill = el;
    upd.click = await el.addEventListener('click', updPillClick);
    upd.timer = setTimeout(() => { updPillRemove(); }, 20000);
  } catch {}
}

async function updPillRemove() {
  clearTimeout(upd.timer);
  const el = upd.pill;
  upd.pill = null;
  if (!el) return;
  try { if (upd.click) await el.removeEventListener('click', upd.click); } catch {}
  upd.click = null;
  try { await el.remove(); } catch {}
  try { if (upd.doc) await setRootStyle(upd.doc, UPD_PILL_XID + '-css', ''); } catch {}
}

async function updPillClick(ev) {
  const el = upd.pill;
  if (!el || !ev) return;
  let r = null;
  try { r = await el.getBoundingClientRect(); } catch {}
  if (!r || ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) return;
  await updPillRemove();
  await openManager();
  openUpdateInfo();
}
