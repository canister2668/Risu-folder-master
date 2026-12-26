//@name risu_folder_master
//@display-name 📁 Risu 폴더 마스터 v1.5.1
//@api 3.0
//@version 1.5.1
//@update-url https://raw.githubusercontent.com/canister2668/Risu-folder-master/main/dist/risu-folder-master.plugin.js

// Risu 폴더 마스터 v1.5.1 — RisuAI 봇 폴더 관리 + 사이드바 여러 열 배열
// 소스: https://github.com/canister2668/Risu-folder-master (이 파일은 scripts/build.mjs 가 만든다. 직접 고치지 말 것)
//
// Copyright (C) 2026 Canister
// SPDX-License-Identifier: GPL-3.0-only
// 이 프로그램은 GNU General Public License 3판으로 배포합니다. 보증은 없습니다. 전문: 저장소의 LICENSE
// RisuAI(https://github.com/kwaroran/RisuAI, GPL-3.0, Copyright (C) Kwaroran)의 플러그인 API v3를 씁니다.
// RisuAI 공식 플러그인이 아니며, RisuAI 개발자와 관계없습니다.
(() => {
'use strict';
const FM_VERSION = "1.5.1";
const FM_UPDATE_URL = "https://raw.githubusercontent.com/canister2668/Risu-folder-master/main/dist/risu-folder-master.plugin.js";

// ── src/core/util.js ──
// 공용 도우미.

function esc(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

function debounce(fn, ms) {
  let timer = null;
  const run = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => { timer = null; fn(...args); }, ms);
  };
  run.cancel = () => { clearTimeout(timer); timer = null; };
  return run;
}

function errorText(err) {
  return (err && err.message) || String(err);
}

function timeAgo(ts) {
  if (!ts) return null;
  const diff = Date.now() - ts;
  let short;
  if (diff < 60e3) short = '방금';
  else if (diff < 3600e3) short = `${Math.floor(diff / 60e3)}분 전`;
  else if (diff < 86400e3) short = `${Math.floor(diff / 3600e3)}시간 전`;
  else if (diff < 30 * 86400e3) short = `${Math.floor(diff / 86400e3)}일 전`;
  else short = new Date(ts).toLocaleDateString('ko-KR', { year: '2-digit', month: 'short', day: 'numeric' });
  return { short, full: new Date(ts).toLocaleString('ko-KR') };
}

function imageMime(bytes) {
  const b = bytes;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif';
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  if (b.length >= 12 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) {
    const brand = String.fromCharCode(b[8], b[9], b[10], b[11]);
    if (brand === 'avif' || brand === 'avis') return 'image/avif';
  }
  return '';
}

function toBytes(raw) {
  if (raw instanceof Uint8Array) return raw;
  if (ArrayBuffer.isView(raw)) return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  return null;
}

// ── src/core/order.js ──
// characterOrder 순수 연산. 호스트 API를 부르지 않으므로 node 테스트에서 그대로 불러 쓴다.
// RisuAI의 characterOrder 항목은 봇 chaId 문자열 또는 { id, name, data, color, imgFile, img } 폴더다.
// 폴더 안 폴더는 없다. 봇이 0개인 폴더는 RisuAI가 저장 시 지우므로 남기지 않는다.

const FOLDER_COLORS = ['default', 'red', 'yellow', 'green', 'blue', 'indigo', 'purple', 'pink'];

function isFolder(item) {
  return typeof item === 'object' && item !== null && !Array.isArray(item);
}

function newFolderId() {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

// 저장 데이터를 고칠 수 있는 사본으로 만든다. 폴더의 알 수 없는 필드도 그대로 둔다.
function cloneOrder(order) {
  return (Array.isArray(order) ? order : []).map((item) =>
    isFolder(item) ? { ...item, data: Array.isArray(item.data) ? item.data.filter((id) => typeof id === 'string') : [] } : item,
  );
}

function orderBotIds(order) {
  const ids = [];
  for (const item of Array.isArray(order) ? order : []) {
    if (typeof item === 'string') ids.push(item);
    else if (isFolder(item) && Array.isArray(item.data)) for (const id of item.data) if (typeof id === 'string') ids.push(id);
  }
  return ids;
}

function orderFolderIds(order) {
  return (Array.isArray(order) ? order : []).filter(isFolder).map((f) => f.id || '');
}

function findFolder(order, folderId) {
  const index = order.findIndex((item) => isFolder(item) && item.id === folderId);
  return index < 0 ? null : { folder: order[index], index };
}

function requireFolder(order, folderId) {
  const ref = findFolder(order, folderId);
  if (!ref) throw new Error('폴더를 찾을 수 없습니다. 다른 곳에서 바뀌었을 수 있으니 새로고침해 주세요');
  return ref;
}

// 저장 직전 검사. 위반하면 저장하지 않는다.
function validateOrder(order) {
  if (!Array.isArray(order)) throw new Error('순서 데이터가 배열이 아닙니다');
  const seen = new Set();
  for (const item of order) {
    if (typeof item === 'string') continue;
    if (!isFolder(item)) throw new Error('알 수 없는 순서 항목이 있어 저장을 취소했습니다');
    if (!item.id) throw new Error('ID가 없는 폴더가 있어 저장을 취소했습니다');
    if (seen.has(item.id)) throw new Error(`폴더 ID가 겹칩니다(${item.id})`);
    seen.add(item.id);
    if (!Array.isArray(item.data) || item.data.length === 0) {
      throw new Error(`빈 폴더는 RisuAI가 지웁니다: ${item.name || '이름 없음'}`);
    }
  }
  return order;
}

function sameMembers(a, b) {
  const x = [...a].sort();
  const y = [...b].sort();
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

// 봇들을 원래 자리에서 빼낸다. 비게 된 폴더는 지우지 않고 남긴다(호출한 쪽이 결정).
function detachBots(order, ids) {
  const set = new Set(ids);
  const out = [];
  for (const item of order) {
    if (typeof item === 'string') {
      if (!set.has(item)) out.push(item);
    } else if (isFolder(item)) {
      out.push({ ...item, data: item.data.filter((id) => !set.has(id)) });
    } else out.push(item);
  }
  return out;
}

function dropEmptyFolders(order) {
  return order.filter((item) => !isFolder(item) || item.data.length > 0);
}

function uniqueIds(ids) {
  return [...new Set(ids.filter((id) => typeof id === 'string' && id))];
}

// 폴더 밖 봇은 마지막 폴더 바로 뒤에 넣는다(RisuAI 사이드바에서 폴더 묶음 아래에 보이도록).
function rootInsertIndex(order) {
  let at = 0;
  order.forEach((item, i) => { if (isFolder(item)) at = i + 1; });
  return at;
}

function moveBotsToFolder(order, ids, folderId) {
  const bots = uniqueIds(ids);
  const out = detachBots(order, bots);
  const { folder } = requireFolder(out, folderId);
  folder.data = [...folder.data, ...bots];
  return dropEmptyFolders(out);
}

function moveBotsToRoot(order, ids) {
  const bots = uniqueIds(ids);
  const out = dropEmptyFolders(detachBots(order, bots));
  out.splice(rootInsertIndex(out), 0, ...bots);
  return out;
}

function createFolder(order, name, ids, extra = {}) {
  const title = String(name || '').trim();
  if (!title) throw new Error('폴더 이름을 입력해 주세요');
  const bots = uniqueIds(ids);
  if (!bots.length) throw new Error('새 폴더에 넣을 봇을 먼저 고르세요');
  const out = dropEmptyFolders(detachBots(order, bots));
  const folder = { name: title, data: bots, color: 'default', id: newFolderId(), imgFile: '', ...extra };
  let last = -1;
  out.forEach((item, i) => { if (isFolder(item)) last = i; });
  out.splice(last + 1, 0, folder);
  return { order: out, folder };
}

function updateFolder(order, folderId, patch) {
  const out = cloneOrder(order);
  const { folder } = requireFolder(out, folderId);
  if ('name' in patch) {
    const title = String(patch.name || '').trim();
    if (!title) throw new Error('폴더 이름을 입력해 주세요');
    folder.name = title;
  }
  if ('color' in patch) folder.color = FOLDER_COLORS.includes(patch.color) ? patch.color : 'default';
  if ('imgFile' in patch) {
    folder.imgFile = patch.imgFile || '';
    if (!patch.imgFile) folder.img = '';
  }
  return out;
}

// 폴더를 풀어 안의 봇을 그 자리에 둔다.
function deleteFolder(order, folderId) {
  const out = cloneOrder(order);
  const { folder, index } = requireFolder(out, folderId);
  out.splice(index, 1);
  // 봇은 폴더 밖 맨 앞(마지막 폴더 바로 뒤)에 꺼낸다. 폴더 사이에 끼면 사이드바에서 흩어져 보인다.
  out.splice(rootInsertIndex(out), 0, ...folder.data);
  return out;
}

// 폴더끼리의 순서만 바꾼다. 폴더 밖 봇 자리는 그대로 둔다.
function moveFolder(order, folderId, delta) {
  const out = cloneOrder(order);
  const slots = [];
  out.forEach((item, i) => { if (isFolder(item)) slots.push(i); });
  const pos = slots.findIndex((i) => out[i].id === folderId);
  if (pos < 0) throw new Error('폴더를 찾을 수 없습니다');
  const next = pos + delta;
  if (next < 0 || next >= slots.length) return null;
  const a = slots[pos];
  const b = slots[next];
  [out[a], out[b]] = [out[b], out[a]];
  return out;
}

// 순서 편집 결과(layout)를 저장 데이터에 입힌다.
// layout = { folders: [{ id, data: [...] }], root: [...] }
// 원래 배열에서 폴더 자리·폴더 밖 봇 자리의 패턴을 지켜, 아무것도 안 바꾸면 결과가 같다.
function applyLayout(order, layout) {
  const base = cloneOrder(order);
  const byId = new Map(base.filter(isFolder).map((f) => [f.id, f]));
  const folders = layout.folders.map((f) => {
    const meta = byId.get(f.id);
    if (!meta) throw new Error('편집 중 폴더가 바뀌어 저장을 취소했습니다');
    return { ...meta, data: [...f.data] };
  }).filter((f) => f.data.length > 0);
  const root = [...layout.root];
  const out = [];
  let fi = 0;
  let ri = 0;
  for (const item of base) {
    if (isFolder(item)) { if (fi < folders.length) out.push(folders[fi++]); }
    else if (typeof item === 'string') { if (ri < root.length) out.push(root[ri++]); }
  }
  while (fi < folders.length) out.push(folders[fi++]);
  if (ri < root.length) out.splice(rootInsertIndex(out), 0, ...root.slice(ri));
  if (!sameMembers(orderBotIds(base), orderBotIds(out))) throw new Error('봇 목록이 맞지 않아 저장을 취소했습니다');
  return out;
}

// 점검: 같은 봇이 여러 자리에 있음 / 없는 봇 / 이름이 같은 다른 봇.
function inspectOrder(order, characters) {
  const known = new Map();
  for (const c of characters) if (c && c.chaId) known.set(c.chaId, c);
  const places = new Map();
  for (const item of order) {
    if (typeof item === 'string') places.set(item, [...(places.get(item) || []), null]);
    else if (isFolder(item)) for (const id of item.data) places.set(id, [...(places.get(id) || []), item.name || '이름 없음']);
  }
  const duplicates = [];
  const ghosts = [];
  for (const [id, where] of places) {
    if (where.length > 1) duplicates.push({ id, name: known.get(id)?.name || '(알 수 없음)', where });
    if (!known.has(id)) ghosts.push({ id, where });
  }
  const byName = new Map();
  for (const [id] of places) {
    const c = known.get(id);
    if (!c) continue;
    const key = c.name || '?';
    byName.set(key, [...(byName.get(key) || []), { id, where: places.get(id) }]);
  }
  const sameNames = [...byName].filter(([, list]) => list.length > 1).map(([name, list]) => ({ name, list }));
  return { duplicates, ghosts, sameNames };
}

function removeDuplicates(order) {
  const seen = new Set();
  const out = [];
  for (const item of cloneOrder(order)) {
    if (typeof item === 'string') {
      if (!seen.has(item)) { seen.add(item); out.push(item); }
    } else if (isFolder(item)) {
      item.data = item.data.filter((id) => (seen.has(id) ? false : (seen.add(id), true)));
      out.push(item);
    }
  }
  return dropEmptyFolders(out);
}

function removeGhosts(order, validIds) {
  const valid = new Set(validIds);
  const out = [];
  for (const item of cloneOrder(order)) {
    if (typeof item === 'string') { if (valid.has(item)) out.push(item); }
    else if (isFolder(item)) { item.data = item.data.filter((id) => valid.has(id)); out.push(item); }
  }
  return dropEmptyFolders(out);
}

// ── src/core/shortcut.js ──
// 사이드바 바로가기 폴더(즐겨찾기·최근 대화·라벨). 봇을 복사하지 않고 같은 봇 ID를 한 번 더 적는 폴더다
// (사이드바에서 누르면 같은 봇·같은 채팅이 열린다. RisuAI는 순서 목록의 같은 ID를 자리마다 그리고 지우지 않는다).
// 이 폴더들의 주인은 폴더 마스터다. 내용·이름·그림은 폴더 마스터 설정에서 만들고, 사이드바에서 고친 것은 되돌린다.
// 폴더 마스터의 다른 계산은 모두 이 폴더들을 뺀 순서(base)로 한다. 호스트 API를 부르지 않는 순수 연산이다.

const SHORTCUT_ID = 'risu-folder-master-favorites';
const SHORTCUT_NAME = '⭐ 즐겨찾기';
const RECENT_ID = 'risu-folder-master-recent';
const RECENT_NAME = '🕘 최근 대화';
const LABEL_FOLDER_ID = 'risu-folder-master-label';
// 중복 봇 정리용 임시 폴더(사이드바에서 열었다 닫으면 사라진다).
const CLEANUP_ID = 'risu-folder-master-cleanup';
const CLEANUP_NAME = '🧹 정리 중';
const SHORTCUT_IDS = [SHORTCUT_ID, RECENT_ID, LABEL_FOLDER_ID, CLEANUP_ID];

function isShortcut(item) {
  return isFolder(item) && SHORTCUT_IDS.includes(item.id);
}

// 봇이 들어 있는 곳: 폴더 id, 폴더 밖이면 null, 없으면 undefined.
function botContainer(order, id) {
  for (const item of order || []) {
    if (item === id) return null;
    if (isFolder(item) && !isShortcut(item) && Array.isArray(item.data) && item.data.includes(id)) return item.id;
  }
  return undefined;
}

function dropBotAt(order, id, keepIndex) {
  let n = -1;
  const out = [];
  for (const item of order) {
    if (item === id) { n++; if (n === keepIndex) out.push(item); continue; }
    if (isFolder(item)) {
      const data = item.data.filter((x) => x !== id || ++n === keepIndex);
      if (data.length) out.push(data.length === item.data.length ? item : { ...item, data });
      continue;
    }
    out.push(item);
  }
  return out;
}

// last 의 at 번째 항목을 base 에 다시 넣을 자리: last 에서 그 앞에 있던 항목 중 base 에도 있는 가장 가까운 것 바로 뒤(없으면 맨 앞).
function afterNeighbor(base, last, at) {
  const key = (x) => (isFolder(x) ? 'f:' + x.id : 's:' + x);
  const have = new Map(base.map((x, i) => [key(x), i]));
  for (let i = at - 1; i >= 0; i--) {
    const k = key(last[i]);
    if (have.has(k)) return have.get(k) + 1;
  }
  return 0;
}

// 지난 순서(last)에 있던 폴더가 base 에서 사라졌으면 그 자리 근처에 빈 폴더로 다시 만든다.
// (순정·해적 RisuAI는 빈 폴더를 지운다: 폴더의 마지막 봇을 바로가기 폴더로 끌면 폴더가 없어진다.)
function reviveFolder(base, last, fid) {
  const at = last.findIndex((x) => isFolder(x) && x.id === fid);
  if (at < 0) return null;
  const folder = { ...last[at], data: [] };
  if ('img' in folder && typeof folder.img !== 'string') delete folder.img;
  base.splice(afterNeighbor(base, last, at), 0, folder);
  return folder;
}

// 저장된 순서 → 바로가기 폴더를 뺀 순서. 사이드바·다른 앱 손질로 생긴 흔적을 지난 순서(last, base 모양)를 보고 고친다.
// last 는 기기 사이에 공유하는 기록(risuFolderMaster.home)에서 불러와 새로고침 뒤에도 남는다(store.js).
//  - 원래 자리를 잃고 바로가기 폴더에만 남은 봇: 지난 자리로(폴더가 지워졌으면 다시 만든다), 모르면 폴더 밖 끝으로.
//    PocketRisu 캐릭터 관리자는 끌어 놓을 때 겹친 ID를 앞의 것만 남겨 바로가기 폴더에 든 봇을 모두 원래 폴더에서 뺀다.
//  - 바로가기 폴더에서 끌려 나와 두 번 있게 된 봇: 지난 순서에서 한 번이었으면 지난 자리 하나만 남긴다.
//    지난 순서를 모르면 폴더 안 사본이 딱 하나이고 나머지가 폴더 밖일 때만 폴더 안 것을 남긴다. 그 밖의 겹침은 정리 점검이 알려 준다.
// 지금 한 곳에만 있는 봇은 지난 순서와 달라도 그대로 둔다(사용자가 옮긴 것).
function shortcutBase(raw, last) {
  const order = cloneOrder(raw);
  const scIds = order.filter(isShortcut).flatMap((f) => f.data);
  let base = order.filter((x) => !isShortcut(x));
  const lastIds = last ? orderBotIds(last) : [];
  const counts = new Map();
  for (const id of orderBotIds(base)) counts.set(id, (counts.get(id) || 0) + 1);
  for (const [id, n] of counts) {
    if (n < 2) continue;
    const spots = [];
    for (const item of base) {
      if (item === id) spots.push(null);
      else if (isFolder(item)) for (const x of item.data) if (x === id) spots.push(item.id);
    }
    let keep = -1;
    if (last && lastIds.filter((x) => x === id).length === 1) {
      keep = Math.max(0, spots.indexOf(botContainer(last, id)));
    } else if (!lastIds.includes(id)) {
      const inFolder = spots.filter((s) => s !== null);
      if (inFolder.length === 1) keep = spots.indexOf(inFolder[0]);
    }
    if (keep >= 0) base = dropBotAt(base, id, keep);
  }
  if (scIds.length) {
    const present = new Set(orderBotIds(base));
    for (const id of scIds) {
      if (present.has(id)) continue;
      present.add(id);
      const fid = last ? botContainer(last, id) : undefined;
      let folder = fid ? base.find((x) => isFolder(x) && x.id === fid) : null;
      if (fid && !folder) folder = reviveFolder(base, last, fid);
      if (folder) {
        const at = Math.min(last.find((x) => isFolder(x) && x.id === fid).data.indexOf(id), folder.data.length);
        const data = [...folder.data];
        data.splice(at, 0, id);
        base = base.map((x) => (x === folder ? { ...folder, data } : x));
      } else {
        base.splice(fid === null ? afterNeighbor(base, last, last.indexOf(id)) : base.length, 0, id);
      }
    }
  }
  return base;
}

// base 앞에 바로가기 폴더들을 붙인다. list = [{ id, name, color, imgFile, ids }] (사이드바 위에서부터).
// 순서에 있는 봇이 하나도 없는 폴더는 붙이지 않는다(RisuAI는 빈 폴더를 지운다).
function withShortcuts(base, list) {
  const plainBase = base.filter((x) => !isShortcut(x));
  const live = new Set(orderBotIds(plainBase));
  const out = [];
  for (const sc of list || []) {
    if (!sc || !SHORTCUT_IDS.includes(sc.id) || out.some((f) => f.id === sc.id)) continue;
    const data = [...new Set((sc.ids || []).filter((id) => live.has(id)))];
    if (!data.length) continue;
    const folder = { id: sc.id, name: sc.name || SHORTCUT_NAME, data, color: sc.color || 'yellow', imgFile: sc.imgFile || '' };
    if (!sc.imgFile) folder.img = '';
    if (sc.until) folder.fmUntil = sc.until; // 정리 폴더: 이 시각까지만 유효(다른 기기가 지우지 않게)
    out.push(folder);
  }
  return [...out, ...plainBase];
}

// 즐겨찾기 하나만 쓰던 옛 형태(opts = { on, stars, name, color, imgFile })도 받는다. 배열이면 withShortcuts.
function withShortcut(base, opts) {
  if (Array.isArray(opts)) return withShortcuts(base, opts);
  if (!opts || !opts.on) return withShortcuts(base, []);
  return withShortcuts(base, [{ id: SHORTCUT_ID, name: opts.name || SHORTCUT_NAME, color: opts.color || 'yellow', imgFile: opts.imgFile || '', ids: opts.stars }]);
}

// 저장할 때 바로가기 폴더의 그림 칸(img)은 RisuAI가 채운 값을 그대로 둔다(imgFile 이 같을 때).
function keepShortcutImg(next, raw) {
  for (const now of next.filter(isShortcut)) {
    const old = (raw || []).find((x) => isShortcut(x) && x.id === now.id);
    if (old && old.imgFile === now.imgFile && old.img && now.imgFile) now.img = old.img;
  }
  return next;
}

// ── src/core/plus.js ──
// 1.0.7 기능의 순수 연산: 라벨, 최근 대화 순위, 중복 봇, 정리 마법사 제안, 배치 기록 복원·비교, 보관함 후보, 통계.
// 호스트 API를 부르지 않는다. chars 는 Map(id → { name, last, creator, tags }) 이다(roster.chars 와 같은 모양).

const DAY_MS = 86400e3;

// ── 라벨 ──

const LABEL_COLORS = ['yellow', 'blue', 'green', 'pink', 'purple', 'red', 'indigo', 'default'];
const LABEL_DEFAULTS = [
  { id: 'l-play', name: '진행 중', emoji: '▶', color: 'yellow' },
  { id: 'l-later', name: '나중에 할 것', emoji: '🔖', color: 'blue' },
  { id: 'l-done', name: '엔딩 봄', emoji: '🏁', color: 'green' },
  { id: 'l-love', name: '최애', emoji: '💖', color: 'pink' },
  { id: 'l-light', name: '가볍게', emoji: '☕', color: 'purple' },
];
const LABEL_MAX = 24;
const LABEL_NEW_DAYS = 7;

function labelDefNorm(d) {
  if (!d || typeof d !== 'object' || typeof d.id !== 'string' || !d.id) return null;
  const name = typeof d.name === 'string' ? d.name.trim().slice(0, 24) : '';
  if (!name) return null;
  return {
    id: d.id.slice(0, 40),
    name,
    emoji: typeof d.emoji === 'string' ? [...d.emoji].slice(0, 2).join('') : '',
    color: LABEL_COLORS.includes(d.color) ? d.color : 'default',
  };
}

// 서버에 저장하는 라벨 기록. 처음(저장된 것이 없을 때)은 기본 라벨 5개.
function labelsNorm(v) {
  const o = v && typeof v === 'object' ? v : null;
  const defs = [];
  for (const d of Array.isArray(o?.defs) ? o.defs : LABEL_DEFAULTS) {
    const n = labelDefNorm(d);
    if (n && !defs.some((x) => x.id === n.id) && defs.length < LABEL_MAX) defs.push(n);
  }
  const ids = new Set(defs.map((d) => d.id));
  const tags = {};
  if (o && o.tags && typeof o.tags === 'object') {
    for (const [bot, list] of Object.entries(o.tags)) {
      if (!Array.isArray(list)) continue;
      const clean = [...new Set(list.filter((l) => ids.has(l)))];
      if (clean.length) tags[bot] = clean;
    }
  }
  const opts = o && o.opts && typeof o.opts === 'object' ? o.opts : {};
  return {
    defs,
    tags,
    opts: {
      solo: typeof opts.solo === 'string' && ids.has(opts.solo) ? opts.solo : '',
      finish: typeof opts.finish === 'string' ? (ids.has(opts.finish) ? opts.finish : '') : (ids.has('l-done') ? 'l-done' : ''),
    },
  };
}

// 라벨 바꾸기 연산. 같은 연산을 두 번 적용해도 결과가 같도록 만든다(저장 반영이 늦는 서버에서 다시 얹기 때문).
// op = { t:'set', bot, labels } | { t:'add', bots, label } | { t:'remove', bots, label }
//    | { t:'def', def } (추가·고치기) | { t:'drop', label } | { t:'opt', key, value }
function labelsApply(state, op) {
  const s = labelsNorm(state);
  const solo = s.opts.solo;
  const clearSolo = (except) => {
    for (const [b, list] of Object.entries(s.tags)) if (b !== except && list.includes(solo)) s.tags[b] = list.filter((l) => l !== solo);
  };
  if (op.t === 'set') {
    s.tags[op.bot] = [...new Set((op.labels || []).filter((l) => s.defs.some((d) => d.id === l)))];
    if (solo && s.tags[op.bot].includes(solo) && !op.keepSolo) clearSolo(op.bot);
  } else if (op.t === 'add') {
    for (const b of op.bots || []) s.tags[b] = [...new Set([...(s.tags[b] || []), op.label])];
    if (solo && op.label === solo && (op.bots || []).length === 1) clearSolo(op.bots[0]);
  } else if (op.t === 'remove') {
    for (const b of op.bots || []) if (s.tags[b]) s.tags[b] = s.tags[b].filter((l) => l !== op.label);
  } else if (op.t === 'def') {
    const d = labelDefNorm(op.def);
    if (d) {
      const i = s.defs.findIndex((x) => x.id === d.id);
      if (i >= 0) s.defs[i] = d;
      else if (s.defs.length < LABEL_MAX) s.defs.push(d);
    }
  } else if (op.t === 'drop') {
    s.defs = s.defs.filter((d) => d.id !== op.label);
  } else if (op.t === 'opt') {
    s.opts[op.key] = op.value;
  }
  return labelsNorm(s);
}

function labelsOf(state, bot) {
  return state.tags[bot] || [];
}

// 순서에 없는 봇의 라벨을 지운다(지워진 봇이 쌓이지 않게).
function labelsPrune(state, liveIds) {
  if (!liveIds || !liveIds.length) return state;
  const live = new Set(liveIds);
  const tags = {};
  for (const [b, list] of Object.entries(state.tags)) if (live.has(b)) tags[b] = list;
  return { ...state, tags };
}

// 지워졌다고 확인된 봇의 라벨만 지운다.
function labelsDropBots(state, gone) {
  if (!gone || !gone.size) return state;
  const tags = {};
  for (const [b, list] of Object.entries(state.tags)) if (!gone.has(b)) tags[b] = list;
  return { ...state, tags };
}

// 자동 라벨 「새로 받음」: 폴더 마스터가 처음 본 지 7일이 안 됐고, 아직 대화하지 않은 봇.
// seen = { id: 처음 본 시각 } (첫 실행 때 이미 있던 봇은 0). 대화 여부를 모르면(이름 미확인) 넣지 않는다.
function isNewBot(id, seen, chars, now = Date.now()) {
  const at = seen && seen[id];
  if (!at || now - at > LABEL_NEW_DAYS * DAY_MS) return false;
  const c = chars.get(id);
  return !!c && !c.last;
}

// 처음 보는 봇을 기록한다. 기록이 비어 있으면(첫 실행) 지금 있는 봇은 모두 0(오래된 봇)으로 둔다.
function seenUpdate(seen, ids, now = Date.now()) {
  const first = !seen || !Object.keys(seen).length;
  const out = {};
  for (const id of ids) out[id] = seen && id in seen ? seen[id] : first ? 0 : now;
  return out;
}

// ── 최근 대화 ──

// tracked = [{ id, at }] (폴더 마스터가 본 「봇을 연 시각」), chars 의 last = RisuAI 마지막 대화 시각.
// 둘 중 늦은 시각으로 줄 세운다. live 에 없는 봇·exclude 는 뺀다.
function recentRank(live, tracked, chars, { count = 8, exclude = [] } = {}) {
  const liveSet = live ? new Set(live) : null;
  const skip = new Set(exclude);
  const at = new Map();
  for (const t of tracked || []) if (t && typeof t.id === 'string') at.set(t.id, Math.max(at.get(t.id) || 0, Number(t.at) || 0));
  for (const [id, c] of chars) if (c && c.last) at.set(id, Math.max(at.get(id) || 0, c.last));
  return [...at].filter(([id, t]) => t > 0 && (!liveSet || liveSet.has(id)) && !skip.has(id)).sort((a, b) => b[1] - a[1]).slice(0, count).map(([id]) => id);
}

function recentTrack(list, id, now = Date.now(), cap = 40) {
  return [{ id, at: now }, ...(list || []).filter((t) => t && t.id !== id)].slice(0, cap);
}

// ── 이름 다듬기 ──

function normName(name) {
  return String(name || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

// 중복 비교용: 버전 표기·사본 표시·괄호 꼬리를 떼고 공백·기호를 지운다.
function dupKey(name) {
  let n = normName(name);
  n = n.replace(/[\s_-]*(\(|\[|【)?\s*(사본|복사본|copy|복제)\s*(\d+)?\s*(\)|\]|】)?\s*$/i, '');
  n = n.replace(/[\s_-]*(\(|\[)?\s*v?\d+(\.\d+){1,3}[a-z]?\s*(\)|\])?\s*$/i, '');
  n = n.replace(/[\s_-]*(\(|\[)\s*v\d+\s*(\)|\])\s*$/i, '').replace(/\s+v\d+\s*$/i, '');
  n = n.replace(/[\s\p{P}\p{S}]+/gu, '');
  return n;
}

// 이름이 같거나 비슷한(dupKey 가 같은) 봇 묶음. ignore = 무시한 dupKey 목록.
// 결과: [{ key, same, ids }] — same = 이름이 글자 그대로 모두 같음.
function findDuplicates(ids, chars, ignore = []) {
  const skip = new Set(ignore);
  const groups = new Map();
  for (const id of new Set(ids)) {
    const c = chars.get(id);
    if (!c || !c.name) continue;
    const key = dupKey(c.name);
    if (!key || skip.has(key)) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(id);
  }
  const out = [];
  for (const [key, list] of groups) {
    if (list.length < 2) continue;
    const names = new Set(list.map((id) => normName(chars.get(id).name)));
    const sorted = [...list].sort((a, b) => (chars.get(b).last || 0) - (chars.get(a).last || 0));
    out.push({ key, same: names.size === 1, ids: sorted });
  }
  return out.sort((a, b) => b.ids.length - a.ids.length || a.key.localeCompare(b.key));
}

// ── 정리 마법사 ──

const NAME_SPLIT = /[\s|:·/_~]+/;
// 이름 앞에 흔히 오는 낱말은 묶음 열쇠로 쓰지 않는다.
const NAME_STOP = new Set(['the', 'a', 'an']);
const BRACKET_HEAD = /^\s*[[【(（<〈「『]\s*([^\]】)）>〉」』]{1,20}?)\s*[\]】)）>〉」』]/;

// 이름에서 묶음 열쇠를 뽑는다. 앞 괄호([동방] 레이무 → 동방), 아니면 첫 낱말(버전 표기 제외).
function nameKey(name) {
  const raw = String(name || '').normalize('NFKC').trim();
  const head = BRACKET_HEAD.exec(raw);
  if (head) {
    const k = head[1].trim();
    return k.length >= 2 ? k : '';
  }
  // 이모지·기호뿐인 낱말(🎮, —)과 버전 표기는 건너뛴다.
  for (const w of raw.split(NAME_SPLIT)) {
    const k = w.replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, '');
    if ([...k].length >= 2 && !/^v?\d+(\.\d+)*$/i.test(k) && !NAME_STOP.has(k.toLowerCase())) return k;
  }
  return '';
}

// 열쇠와 맞는 있는 폴더. 이름이 같거나, 낱말 하나가 같거나, 한글·한자처럼 띄어 쓰지 않는 이름이면 앞부분이 같을 때
// (동방 → 동방환유기). 영어는 낱말 단위로만 본다(The → Theater 처럼 엉뚱하게 붙지 않게).
function folderMatch(folders, title) {
  const t = normName(title).replace(/[\s\p{P}\p{S}]+/gu, '');
  if ([...t].length < 2) return null;
  const cjk = /[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(t);
  for (const f of folders) {
    const words = normName(f.name).split(/[\s\p{P}\p{S}]+/u).filter(Boolean);
    const n = words.join('');
    if (!n) continue;
    if (n === t || words.includes(t) || (cjk && [...n].length >= 2 && (n.startsWith(t) || t.startsWith(n)))) return f;
  }
  return null;
}

// rootIds(폴더 밖 봇)를 묶어 폴더를 제안한다. mode = 'name' | 'creator' | 'tag'.
// 결과: [{ key, title, ids, folderId, why }] — folderId 가 있으면 있는 폴더에 넣는다.
function suggestGroups(rootIds, chars, folders, mode) {
  const known = rootIds.filter((id) => chars.get(id)?.name);
  const buckets = new Map();
  const put = (key, title, id) => {
    const k = normName(key);
    if (!k) return;
    if (!buckets.has(k)) buckets.set(k, { title, ids: [] });
    const b = buckets.get(k);
    if (!b.ids.includes(id)) b.ids.push(id);
  };
  if (mode === 'creator') {
    for (const id of known) { const cr = String(chars.get(id).creator || '').trim(); if (cr) put(cr, cr, id); }
  } else if (mode === 'tag') {
    const count = new Map();
    for (const id of known) for (const t of new Set((chars.get(id).tags || []).map((x) => String(x).trim()).filter(Boolean))) count.set(normName(t), (count.get(normName(t)) || 0) + 1);
    const tags = [...count].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const taken = new Set();
    for (const [tag] of tags) {
      const ids = known.filter((id) => !taken.has(id) && (chars.get(id).tags || []).some((x) => normName(x) === tag));
      if (ids.length < 2) continue;
      const shown = (chars.get(ids[0]).tags || []).find((x) => normName(x) === tag) || tag;
      for (const id of ids) { taken.add(id); put(tag, String(shown).trim(), id); }
    }
  } else {
    for (const id of known) { const k = nameKey(chars.get(id).name); if (k) put(k, k, id); }
  }
  const why = { name: (t) => `이름 「${t}」`, creator: (t) => `제작자 ${t}`, tag: (t) => `태그 「${t}」` }[mode] || ((t) => t);
  const out = [];
  for (const [key, b] of buckets) {
    const f = folderMatch(folders, b.title);
    if (b.ids.length < 2 && !f) continue;
    out.push({ key, title: f ? f.name : b.title, ids: b.ids, folderId: f ? f.id : null, why: why(b.title) });
  }
  return out.sort((a, b) => b.ids.length - a.ids.length || a.title.localeCompare(b.title, 'ko'));
}

// ── 배치 기록 ──

// snap 배치로 되돌린다. 지금 순서에 없는 봇(그 사이 지워진 봇)은 빼고, snap 에 없는 봇(그 사이 들어온 봇)은
// 폴더 밖 맨 뒤에 둔다. 폴더 이름·색·그림은 snap 것을 쓴다. 빈 폴더는 남기지 않는다.
function restoreOrder(current, snap) {
  const live = new Set(orderBotIds(current));
  const used = new Set();
  const out = [];
  for (const item of cloneOrder(snap)) {
    if (typeof item === 'string') {
      if (live.has(item) && !used.has(item)) { used.add(item); out.push(item); }
    } else if (isFolder(item)) {
      const data = item.data.filter((id) => live.has(id) && !used.has(id) && (used.add(id), true));
      if (data.length) out.push({ ...item, data });
    }
  }
  for (const id of orderBotIds(current)) if (!used.has(id)) { used.add(id); out.push(id); }
  return out;
}

// a → b 에서 바뀐 것 요약.
function diffOrders(a, b) {
  const fa = new Map(cloneOrder(a).filter(isFolder).map((f) => [f.id, f]));
  const fb = new Map(cloneOrder(b).filter(isFolder).map((f) => [f.id, f]));
  const where = (order) => {
    const m = new Map();
    for (const item of cloneOrder(order)) {
      if (typeof item === 'string') { if (!m.has(item)) m.set(item, ''); } else if (isFolder(item)) for (const id of item.data) if (!m.has(id)) m.set(id, item.id);
    }
    return m;
  };
  const wa = where(a);
  const wb = where(b);
  let moved = 0;
  for (const [id, at] of wb) if (wa.has(id) && wa.get(id) !== at) moved++;
  return {
    foldersAdded: [...fb.values()].filter((f) => !fa.has(f.id)).map((f) => f.name || '이름 없음'),
    foldersRemoved: [...fa.values()].filter((f) => !fb.has(f.id)).map((f) => f.name || '이름 없음'),
    renamed: [...fb.values()].filter((f) => fa.has(f.id) && (fa.get(f.id).name || '') !== (f.name || '')).map((f) => [fa.get(f.id).name || '이름 없음', f.name || '이름 없음']),
    moved,
    botsAdded: [...wb.keys()].filter((id) => !wa.has(id)).length,
    botsRemoved: [...wa.keys()].filter((id) => !wb.has(id)).length,
  };
}

function sameOrder(a, b) {
  return JSON.stringify(cloneOrder(a)) === JSON.stringify(cloneOrder(b));
}

// ── 보관함·통계 ──

// 오래 대화하지 않은 봇(마지막 대화 시각을 아는 봇만). finished = 「엔딩 봄」 같은 라벨이 붙어 날짜와 상관없이 넣을 봇.
// 결과: [{ id, days, finished }] 오래된 순(finished 먼저).
function archiveCandidates(order, chars, { days = 60, archiveId = '', keep = [], finished = [], now = Date.now() } = {}) {
  const skip = new Set(keep);
  const fin = new Set(finished);
  const inArchive = new Set(archiveId ? (order.find((x) => isFolder(x) && x.id === archiveId)?.data || []) : []);
  const out = [];
  for (const id of new Set(orderBotIds(order))) {
    if (skip.has(id) || inArchive.has(id)) continue;
    const c = chars.get(id);
    if (!c) continue;
    const age = c.last ? Math.floor((now - c.last) / DAY_MS) : null;
    if (fin.has(id)) out.push({ id, days: age, finished: true });
    else if (age !== null && age >= days) out.push({ id, days: age, finished: false });
  }
  return out.sort((a, b) => (b.finished - a.finished) || (b.days ?? -1) - (a.days ?? -1));
}

// 폴더별 통계. active = 최근 30일 안에 대화한 봇.
function folderStats(order, chars, { now = Date.now(), activeDays = 30 } = {}) {
  const act = (id) => { const c = chars.get(id); return !!(c && c.last && now - c.last <= activeDays * DAY_MS); };
  const rows = [];
  const root = [];
  for (const item of cloneOrder(order)) {
    if (isFolder(item)) rows.push({ id: item.id, name: item.name || '이름 없음', color: item.color, total: item.data.length, active: item.data.filter(act).length });
    else if (typeof item === 'string') root.push(item);
  }
  const all = [...new Set(orderBotIds(order))];
  let oldest = null;
  for (const id of all) { const c = chars.get(id); if (c && c.last && (!oldest || c.last < oldest.last)) oldest = { id, last: c.last }; }
  const top = rows.filter((r) => r.active).sort((a, b) => b.active - a.active)[0] || null;
  return {
    total: all.length,
    folders: rows.length,
    active: all.filter(act).length,
    root: { total: root.length, active: root.filter(act).length },
    known: all.filter((id) => chars.has(id)).length,
    rows,
    top,
    oldest,
  };
}

// ── 기타 설정(서버) ──

function plusNorm(v) {
  const o = v && typeof v === 'object' ? v : {};
  const r = o.recent && typeof o.recent === 'object' ? o.recent : {};
  const l = o.labelFolder && typeof o.labelFolder === 'object' ? o.labelFolder : {};
  const a = o.archive && typeof o.archive === 'object' ? o.archive : {};
  const cl = o.cleanup && typeof o.cleanup === 'object' ? o.cleanup : {};
  const str = (x, n = 300) => (typeof x === 'string' ? x.slice(0, n) : '');
  return {
    recent: {
      on: r.on === true,
      count: [5, 8, 12].includes(r.count) ? r.count : 8,
      noStars: r.noStars === true,
      first: r.first === 'favorites' ? 'favorites' : 'recent',
      name: str(r.name, 80),
      imgFile: str(r.imgFile),
    },
    labelFolder: { lid: str(l.lid, 40), name: str(l.name, 80), imgFile: str(l.imgFile) },
    cleanup: { imgFile: str(cl.imgFile) },
    archive: {
      on: a.on !== false,
      days: [30, 60, 90].includes(a.days) ? a.days : 60,
      folderId: str(a.folderId, 80),
      snooze: Number(a.snooze) > 0 ? Number(a.snooze) : 0,
    },
    dupIgnore: Array.isArray(o.dupIgnore) ? [...new Set(o.dupIgnore.filter((x) => typeof x === 'string' && x))].slice(-200) : [],
  };
}

// op = { k: 'recent'|'labelFolder'|'archive'|'cleanup', set: {...} } | { k: 'dupIgnore', add: [...] }
function plusApply(state, op) {
  const s = plusNorm(state);
  if (op.k === 'dupIgnore') s.dupIgnore = [...s.dupIgnore, ...(op.add || [])];
  else if (s[op.k] && op.set) s[op.k] = { ...s[op.k], ...op.set };
  return plusNorm(s);
}

function recentNorm(v) {
  const list = Array.isArray(v?.list) ? v.list.filter((t) => t && typeof t.id === 'string' && Number(t.at) > 0).map((t) => ({ id: t.id, at: Number(t.at) })) : [];
  return { list: list.slice(0, 40) };
}

// op = { id, at }
function recentApply(state, op) {
  return { list: recentTrack(recentNorm(state).list, op.id, op.at) };
}

// ── src/core/reorg.js ──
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

// ── src/core/store.js ──
// 호스트(RisuAI) 읽기·쓰기. 저장은 한 줄로 세워 차례로 하고, 매번 최신 데이터 위에서 고친다.

const HISTORY_LIMIT = 20;

// 즐겨찾기 바로가기 폴더(core/shortcut.js) 상태. last = 마지막으로 확인한 base(사이드바 손질 복구 기준).
const shortcutState = { last: null, dbOk: false };

// last 는 서버 플러그인 저장소에도 남긴다(risuFolderMaster.home). 메모리에만 두면 새로고침 직후 복구 기준이 없어,
// 그사이 원래 자리를 잃은 봇(PocketRisu 캐릭터 관리자 끌기 등)이 폴더 밖으로 나갔다.
// 기록은 봇이 빠졌거나 두 번 있을 때만 쓰인다(shortcutBase). 한 곳에만 있는 봇은 기록과 달라도 지금 자리가 맞다.
const HOME_KEY = 'risuFolderMaster.home';
const HOME_SAVE_MS = 1500;
const homeState = { loading: null, saved: '', timer: null };

function homeLoad() {
  if (!homeState.loading) {
    homeState.loading = (async () => {
      try {
        const v = await Risuai.pluginStorage.getItem(HOME_KEY);
        if (v && typeof v === 'object' && Array.isArray(v.order)) {
          const order = cloneOrder(v.order);
          homeState.saved = JSON.stringify(order);
          if (!shortcutState.last) shortcutState.last = order;
        }
      } catch {}
    })();
  }
  return homeState.loading;
}

// 폴더 그림 칸(img)은 RisuAI가 채운 긴 값일 수 있어 짧을 때만 남긴다(다시 만들 때는 imgFile 이 기준).
function homeTrim(order) {
  return cloneOrder(order).map((x) => {
    if (!isFolder(x) || typeof x.img !== 'string' || x.img.length <= 2048) return x;
    const { img, ...rest } = x;
    return rest;
  });
}

function homeSave() {
  clearTimeout(homeState.timer);
  homeState.timer = setTimeout(async () => {
    homeState.timer = null;
    if (!shortcutState.last) return;
    const order = homeTrim(shortcutState.last);
    const text = JSON.stringify(order);
    if (text === homeState.saved) return;
    try {
      await Risuai.pluginStorage.setItem(HOME_KEY, { at: Date.now(), order });
      homeState.saved = text;
    } catch {}
  }, HOME_SAVE_MS);
}

function setLast(base) {
  shortcutState.last = cloneOrder(base);
  homeSave();
}

function currentShortcutOpts() {
  return typeof shortcutOpts === 'function' ? shortcutOpts() : null;
}

async function readDatabase(keys) {
  const db = await Risuai.getDatabase(keys);
  if (!db) throw new Error('데이터베이스 접근 권한이 필요합니다. 권한 요청 창에서 허용해 주세요');
  shortcutState.dbOk = true;
  return db;
}

// 저장된 그대로(바로가기 폴더 포함). 사이드바와 칸을 맞춰 볼 때만 쓴다.
async function readRawOrder() {
  const db = await readDatabase(['characterOrder']);
  return cloneOrder(db.characterOrder);
}

// 폴더 마스터가 다루는 순서: 바로가기 폴더를 빼고 사이드바 손질 흔적을 고친 것.
async function readOrder() {
  await homeLoad();
  return shortcutBase(await readRawOrder(), shortcutState.last);
}

// base 를 저장할 모양(바로가기 폴더 포함)으로.
function rawFor(base, raw) {
  const list = currentShortcutOpts() || [];
  // 다른 기기가 만든 정리 폴더는 만료 전이면 그대로 둔다(이 기기는 정리 중인지 모른다).
  if (Array.isArray(list) && !list.some((sc) => sc && sc.id === CLEANUP_ID)) {
    const rc = (raw || []).find((x) => isShortcut(x) && x.id === CLEANUP_ID);
    const endedHere = typeof cleanup === 'object' && cleanup.ended.has(Number(rc && rc.fmUntil));
    if (rc && Number(rc.fmUntil) > Date.now() && !endedHere) list.unshift({ id: CLEANUP_ID, name: rc.name, color: rc.color, imgFile: rc.imgFile, ids: rc.data, until: rc.fmUntil });
  }
  return keepShortcutImg(withShortcut(base, list), raw);
}

// 화면에 필요한 가벼운 정보만 남긴다.
function summarizeCharacter(c) {
  const assets = Array.isArray(c.additionalAssets) ? c.additionalAssets.length : 0;
  const modules = Array.isArray(c.modules) ? c.modules.length : 0;
  const creator = typeof c.creator === 'string' && c.creator.trim() ? c.creator.trim() : typeof c.additionalData?.creator === 'string' ? c.additionalData.creator.trim() : '';
  const tagSrc = Array.isArray(c.tags) && c.tags.length ? c.tags : Array.isArray(c.additionalData?.tag) ? c.additionalData.tag : [];
  const tags = tagSrc.filter((t) => typeof t === 'string' && t.trim()).map((t) => t.trim().slice(0, 40)).slice(0, 12);
  return {
    id: c.chaId,
    name: typeof c.name === 'string' && c.name ? c.name : '이름 없음',
    image: typeof c.image === 'string' ? c.image : '',
    group: c.type === 'group',
    last: Number(c.lastInteraction) || 0,
    assets,
    modules,
    version: [c.additionalData?.character_version, c.characterVersion, c.character_version].find(v => typeof v === 'string' && v.trim() && v !== 'undefined')?.slice(0, 40) || '',
    creator: creator.slice(0, 60),
    tags,
    // 폴더 재정리용 소개 발췌. 메모리에만 두고 기기 캐시에는 남기지 않는다(rosterSaveSoon).
    brief: briefOf(c),
  };
}

const saver = {
  queue: Promise.resolve(),
  history: [],
  pending: 0,
  onBusy: () => {},
  onCommitted: () => {},

  run(task) {
    const job = this.queue.then(task);
    this.queue = job.catch(() => {});
    this.pending++;
    this.onBusy(true);
    return job.finally(() => {
      this.pending--;
      if (!this.pending) this.onBusy(false);
    });
  },

  // v3 에는 원자적 비교-쓰기가 없다(읽기와 setDatabaseLite 가 따로 오간다). 완전히 막을 수는 없으므로 창을 좁힌다:
  // 쓰기 직전에 다시 읽어 그 사이 바뀌었으면 최신 값에 같은 작업을 다시 적용하고, 쓴 뒤에는 다시 읽어 결과를 확인한다.
  async writeChecked(before, next) {
    await homeLoad();
    const raw = await readRawOrder();
    const latest = shortcutBase(raw, shortcutState.last);
    if (JSON.stringify(latest) !== JSON.stringify(before)) return 'changed';
    await Risuai.setDatabaseLite({ characterOrder: rawFor(next, raw) });
    const after = await readOrder();
    const ok = JSON.stringify(after) === JSON.stringify(cloneOrder(next));
    if (ok) setLast(next);
    return ok ? 'ok' : 'drift';
  },

  // 바로가기 폴더만 맞춘다(즐겨찾기 변경·사이드바에서 고친 것 되돌리기). 되돌리기 기록은 남기지 않는다.
  // 반환: 'written' | 'same'
  syncShortcut() {
    const job = this.queue.then(async () => {
      await homeLoad();
      const raw = await readRawOrder();
      const base = shortcutBase(raw, shortcutState.last);
      const next = rawFor(base, raw);
      if (JSON.stringify(next) === JSON.stringify(raw)) { setLast(base); return 'same'; }
      validateOrder(next);
      await Risuai.setDatabaseLite({ characterOrder: next });
      setLast(base);
      return 'written';
    });
    this.queue = job.catch(() => {});
    return job;
  },

  // mutate(최신 순서 사본) → 새 순서 | null(변경 없음). 최신 값이 바뀌면 mutate 를 다시 부른다.
  // expect 를 주면(순서 편집) 시작 때 본 값과 다르면 저장하지 않는다.
  commit(label, mutate, expect) {
    return this.run(async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const before = await readOrder();
        if (expect !== undefined && JSON.stringify(before) !== expect) {
          throw new Error('편집하는 동안 다른 곳에서 순서가 바뀌어 저장하지 않았습니다. 새로고침 후 다시 해 주세요');
        }
        const next = await mutate(cloneOrder(before));
        if (!next) return null;
        validateOrder(next);
        if (JSON.stringify(next) === JSON.stringify(before)) return null;
        const result = await this.writeChecked(before, next);
        if (result === 'changed') continue;
        if (result === 'drift') {
          // 쓴 직후 다른 곳에서 또 바뀌었다. 되돌리기 기록은 남기지 않는다(덮어쓸 위험).
          this.warning = '저장 직후 다른 곳에서 순서가 바뀌었습니다. 목록을 확인해 주세요';
          return next;
        }
        this.history.push({ label, before, after: next });
        if (this.history.length > HISTORY_LIMIT) this.history.shift();
        this.onCommitted(label, next);
        return next;
      }
      throw new Error('다른 곳에서 순서가 계속 바뀌고 있어 저장하지 않았습니다. 잠시 뒤 다시 해 주세요');
    });
  },

  takeWarning() {
    const w = this.warning;
    this.warning = null;
    return w;
  },

  undo() {
    return this.run(async () => {
      const entry = this.history[this.history.length - 1];
      if (!entry) return null;
      const result = await this.writeChecked(entry.after, entry.before);
      if (result === 'changed') {
        this.history.length = 0;
        throw new Error('그 뒤에 다른 곳에서 순서가 바뀌어 되돌릴 수 없습니다');
      }
      this.history.pop();
      if (result === 'ok') this.onCommitted(`되돌림: ${entry.label}`, entry.before);
      if (result === 'drift') this.warning = '되돌린 직후 다른 곳에서 순서가 바뀌었습니다. 목록을 확인해 주세요';
      return entry;
    });
  },
};

// 아바타: readImage 결과를 blob URL로 바꿔 캐시한다. 동시에 너무 많이 읽지 않는다.
const avatars = {
  gen: 0,
  cache: new Map(),
  waiting: new Map(),
  active: 0,
  limit: 6,
  backlog: [],

  peek(path) {
    return this.cache.get(path) || null;
  },

  load(path) {
    if (!path) return Promise.resolve(null);
    if (path.startsWith('data:') || path.startsWith('blob:') || path.startsWith('http')) return Promise.resolve(path);
    if (this.cache.has(path)) return Promise.resolve(this.cache.get(path));
    if (this.waiting.has(path)) return this.waiting.get(path);
    const job = new Promise((resolve) => this.backlog.push({ path, resolve }));
    this.waiting.set(path, job);
    this.pump();
    return job;
  },

  pump() {
    while (this.active < this.limit && this.backlog.length) {
      const { path, resolve } = this.backlog.shift();
      const gen = this.gen;
      this.active++;
      this.fetch(path)
        .then((url) => {
          // 정리한 뒤 늦게 온 그림은 캐시에 넣지 않고 바로 버린다.
          if (gen !== this.gen) { if (url && url.startsWith('blob:')) URL.revokeObjectURL(url); resolve(null); return; }
          if (url) this.cache.set(path, url);
          resolve(url);
        })
        .finally(() => { this.waiting.delete(path); this.active--; this.pump(); });
    }
  },

  async fetch(path) {
    try {
      const raw = await Risuai.readImage(path);
      if (typeof raw === 'string') return raw.startsWith('data:') || raw.startsWith('blob:') ? raw : null;
      const bytes = toBytes(raw);
      if (!bytes || !bytes.byteLength) return null;
      return URL.createObjectURL(new Blob([bytes], { type: imageMime(bytes) || 'image/png' }));
    } catch {
      return null;
    }
  },

  // 대기열만 비운다. 캐시는 화면을 다시 열 때 재사용한다.
  cancel() {
    for (const { path, resolve } of this.backlog) { this.waiting.delete(path); resolve(null); }
    this.backlog.length = 0;
  },

  clear() {
    this.gen++;
    this.cancel();
    for (const url of this.cache.values()) if (url.startsWith('blob:')) URL.revokeObjectURL(url);
    this.cache.clear();
  },
};

// ── src/core/syncstore.js ──
// 서버 플러그인 저장소에 두는 작은 기록(기기끼리 같이 씀). 쓸 때는 서버 값을 다시 읽어 이번 변경만 얹는다.
// 해적판은 setItem 이 늦게 반영되어 바로 읽으면 옛 값이 오므로, 반영되지 않은 내 변경을 기억해 읽을 때마다 다시 얹는다.
// 쓸 때마다 값에 쓰기 표시(_w)를 붙이고, 서버 값의 표시가 어느 쓰기인지로 반영 여부를 본다(값이 우연히 같아도 헷갈리지 않게).
// 그 쓰기와 그보다 앞선 쓰기는 반영된 것으로 지우고, 뒤의 변경만 차례대로 다시 얹는다.

const SYNC_PENDING_MS = 60000;

function createSyncStore(key, norm, apply, prune) {
  const st = {
    key,
    state: norm(null),
    saved: null,
    pending: [],
    queue: Promise.resolve(),

    async read() {
      const saved = await Risuai.pluginStorage.getItem(key);
      let state = norm(saved);
      const now = Date.now();
      const mark = saved && typeof saved === 'object' ? saved._w : null;
      let seen = -1;
      if (mark) st.pending.forEach((p, i) => { if (p.mark === mark) seen = i; });
      if (seen >= 0) st.pending.splice(0, seen + 1);
      while (st.pending.length && now - st.pending[0].at > SYNC_PENDING_MS) st.pending.shift();
      for (const { op } of st.pending) state = apply(state, op);
      return { saved, state };
    },

    async load() {
      try {
        const { saved, state } = await st.read();
        st.saved = saved;
        st.state = state;
      } catch {}
      return st.state;
    },

    // 화면은 바로 바꾸고 저장은 줄 세워 한다. after() 는 저장 뒤에 부른다.
    change(op, after) {
      st.state = apply(st.state, op);
      const job = st.queue.then(async () => {
        const { state } = await st.read();
        const next = norm(prune ? prune(apply(state, op)) : apply(state, op));
        const mark = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        st.pending.push({ op, at: Date.now(), mark });
        await Risuai.pluginStorage.setItem(key, { ...next, _w: mark });
        st.state = next;
        if (after) await after();
      });
      st.queue = job.catch(() => {});
      return job;
    },
  };
  return st;
}

// ── src/core/roster.js ──
// 봇 이름·그림 공급. 플러그인 API(v3)만 쓰며 서버에 따라 길을 고른다.
//  single  : getCharacterFromIndex(chaId) — 해적 RisuAI. 한 번에 한 캐릭터(+그 채팅)를 받으므로
//            화면에 보이는 봇만 몇 개씩 읽고, 읽은 요약은 이 기기에 저장해 다음에 바로 쓴다.
//            전체를 미리 읽지 않는다(봇이 수백 개면 서버 부담이 크다). 필요하면 rosterAll.
//  full    : getDatabase(['characters']) — 공식 RisuAI. 캐릭터가 메모리에 있어 빠르다.
//  unknown : 판별 실패. 아무것도 읽지 않고 지워짐 판정도 하지 않는다(저장된 이름만 보여 주고 다시 시도를 띄운다).
// 해적판의 getDatabase(['characters'])는 모든 캐릭터와 채팅을 차례로 받아 봇이 많으면 끝나지 않으므로,
// 공식판이라는 확실한 증거가 있을 때만 full 로 간다.

const ROSTER_CACHE_KEY = 'risuFolderMaster.roster';
const ROSTER_LIMIT = 3;

const roster = {
  mode: null,
  chars: new Map(),
  missing: new Set(),
  failed: new Set(),
  fetched: new Set(), // 이번에 창을 연 뒤 서버에서 실제로 확인한 봇
  ids: [],
  queue: [],
  queued: new Set(),
  active: 0, // 실제로 나가 있는 요청 수(세대와 무관하게, 끝날 때만 줄인다)
  gen: 0,
  store: null,
  saveTimer: null,
  waiters: [],
  countsChanged: false,
  onUpdate: () => {},

  resolved(id) {
    return this.chars.has(id) || this.missing.has(id);
  },

  // 이번에 서버에서 실제로 확인했는지(기기 캐시만 있는 것은 확인 전으로 본다).
  verified(id) {
    if (this.mode === 'full') return this.resolved(id);
    return this.fetched.has(id) && !this.failed.has(id);
  },

  unknown() {
    let n = 0;
    for (const id of this.ids) if (!this.resolved(id)) n++;
    return n;
  },

  pending() {
    return this.queue.length + this.active;
  },
};

function rosterSetIds(ids) {
  roster.ids = [...new Set(ids)];
}

function rosterFill(list) {
  roster.chars.clear();
  for (const c of list) if (c && typeof c.chaId === 'string' && c.chaId) roster.chars.set(c.chaId, summarizeCharacter(c));
  const before = roster.missing.size;
  roster.missing = new Set(roster.ids.filter((id) => !roster.chars.has(id)));
  if (before !== roster.missing.size) roster.countsChanged = true;
}

// 판별: 숫자 0번 캐릭터를 읽고, 그 chaId 문자열로 다시 읽어 본다.
//  같은 캐릭터가 오면 해적판(single), 던지지 않고 빈 값이면 공식판(full), 던지거나 판단이 안 서면 unknown.
async function rosterProbe() {
  let first;
  try { first = await Risuai.getCharacterFromIndex(0); } catch { return { mode: 'unknown' }; }
  if (!first || typeof first.chaId !== 'string') return { mode: 'unknown' };
  let again;
  try { again = await Risuai.getCharacterFromIndex(first.chaId); } catch { return { mode: 'unknown' }; }
  if (again && again.chaId === first.chaId) return { mode: 'single', sample: again };
  if (again === null || again === undefined) return { mode: 'full' };
  return { mode: 'unknown' };
}

async function rosterLoadCache() {
  try {
    roster.store = await Risuai.getLocalPluginStorage();
    const saved = await roster.store.getItem(ROSTER_CACHE_KEY);
    if (saved && typeof saved === 'object') {
      for (const [id, c] of Object.entries(saved)) if (c && typeof c.name === 'string') roster.chars.set(id, { ...c, id });
    }
  } catch {}
}

function rosterSaveSoon() {
  if (!roster.store || roster.saveTimer) return;
  roster.saveTimer = setTimeout(() => {
    roster.saveTimer = null;
    // 지금 폴더 배치(characterOrder)에 있는 봇만 남긴다. 지운 봇·빠진 봇은 저장에서 떨어져 계속 쌓이지 않는다.
    const keep = roster.ids.length ? new Set(roster.ids) : null;
    const out = {};
    for (const [id, c] of roster.chars) if (!keep || keep.has(id)) { const { brief, ...rest } = c; out[id] = rest; }
    try { roster.store.setItem(ROSTER_CACHE_KEY, out); } catch {}
  }, 1500);
}

// single 응답 해석: 같은 봇이면 있음, 빈 값이면 없음, 다른 봇이 오면 실패(지워짐으로 보지 않는다).
function rosterApply(id, c) {
  roster.fetched.add(id);
  const wasMissing = roster.missing.has(id);
  if (c && c.chaId === id) {
    roster.failed.delete(id);
    roster.chars.set(id, summarizeCharacter(c));
    roster.missing.delete(id);
  } else if (c === null || c === undefined) {
    roster.failed.delete(id);
    roster.chars.delete(id);
    roster.missing.add(id);
  } else {
    roster.failed.add(id);
  }
  if (wasMissing !== roster.missing.has(id)) roster.countsChanged = true;
  rosterSaveSoon();
}

// 창을 열 때마다: 이번 확인 기록을 비우고(저장된 이름은 그대로), 쓸 길을 정한다.
async function rosterStart(ids) {
  const gen = ++roster.gen;
  rosterSetIds(ids);
  roster.queue = [];
  roster.queued.clear();
  roster.fetched.clear();
  roster.failed.clear();
  if (!roster.store) await rosterLoadCache();
  if (gen !== roster.gen) return;
  if (roster.mode === null || roster.mode === 'unknown') {
    let probe = { mode: 'unknown' };
    for (let attempt = 0; attempt < 3 && probe.mode === 'unknown'; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 800));
      probe = await rosterProbe();
      if (gen !== roster.gen) return;
    }
    roster.mode = probe.mode;
    if (probe.sample) rosterApply(probe.sample.chaId, probe.sample);
  }
  if (roster.mode === 'full') {
    const db = await readDatabase(['characters']);
    if (gen !== roster.gen) return;
    rosterFill(Array.isArray(db.characters) ? db.characters : []);
  }
  rosterNotify(roster.ids);
}

function rosterEnqueue(ids, front) {
  if (roster.mode !== 'single') return;
  const fresh = ids.filter((id) => !roster.fetched.has(id) && !roster.queued.has(id));
  for (const id of fresh) roster.queued.add(id);
  if (front) roster.queue.unshift(...fresh);
  else roster.queue.push(...fresh);
  rosterPump();
  if (fresh.length) rosterNotify([]);
}

// 화면에 보이는 봇: 저장된 적 없는 것부터 앞에, 이번에 아직 확인 안 한 것도 뒤이어 다시 읽는다.
function rosterWant(ids) {
  if (roster.mode !== 'single') return;
  rosterEnqueue(ids.filter((id) => roster.chars.has(id)), true);
  rosterEnqueue(ids.filter((id) => !roster.chars.has(id)), true);
}

// 재확인 같은 직접 요청도 같은 동시 요청 제한(3개) 안에서 돈다. 슬롯은 실제 요청이 끝날 때만 돌려준다.
const slotWaiters = [];
function rosterAcquire() {
  if (roster.active < ROSTER_LIMIT) { roster.active++; return Promise.resolve(); }
  return new Promise((resolve) => slotWaiters.push(resolve));
}
function rosterRelease() {
  const next = slotWaiters.shift();
  if (next) next(); // 슬롯을 그대로 넘긴다
  else roster.active--;
}

function rosterPump() {
  const gen = roster.gen;
  while (roster.active < ROSTER_LIMIT && !slotWaiters.length && roster.queue.length) {
    const id = roster.queue.shift();
    roster.active++;
    Risuai.getCharacterFromIndex(id)
      .then((c) => { if (gen === roster.gen) rosterApply(id, c); })
      .catch(() => { if (gen === roster.gen) { roster.fetched.add(id); roster.failed.add(id); } })
      .finally(() => {
        rosterRelease();
        if (gen === roster.gen) {
          roster.queued.delete(id);
          rosterNotify([id]);
        }
        rosterPump();
      });
  }
  if (!roster.queue.length && !roster.active) {
    for (const w of roster.waiters.splice(0)) w('done');
  }
}

function rosterNotify(ids) {
  try { roster.onUpdate(ids); } catch {}
}

// 점검처럼 모든 봇이 필요할 때. single 이면 이번에 확인 안 한 봇(실패한 봇 포함)을 모두 읽는다.
// 결과: 'done' | 'cancelled'
async function rosterAll() {
  if (roster.mode === 'full') { await rosterStart(roster.ids); return 'done'; }
  if (roster.mode !== 'single') return 'cancelled';
  for (const id of roster.ids) if (roster.failed.has(id)) { roster.failed.delete(id); roster.fetched.delete(id); }
  rosterEnqueue(roster.ids, false);
  if (!roster.queue.length && !roster.active) return 'done';
  return new Promise((resolve) => roster.waiters.push(resolve));
}

// 창을 닫으면 대기열을 버린다. 나가 있는 요청은 끝나게 두되 결과는 버린다. 캐시는 남긴다.
function rosterStop() {
  roster.gen++;
  roster.queue = [];
  roster.queued.clear();
  for (const w of roster.waiters.splice(0)) w('cancelled');
}

// 기다리는 요청만 버린다(이미 시작한 요청은 끝나게 둔다).
function rosterCancelQueue() {
  for (const id of roster.queue) roster.queued.delete(id);
  roster.queue = [];
  for (const w of roster.waiters.splice(0)) w('cancelled');
  rosterNotify([]);
}

// 실패한 봇만 다시 읽는다(자동 반복 재시도는 하지 않는다).
function rosterRetry(ids) {
  for (const id of ids) { roster.failed.delete(id); roster.fetched.delete(id); }
  rosterEnqueue(ids, true);
}

// 이 봇들이 있는지 알아야 할 때. single 이면 모르는 것만 앞당겨 읽고 기다린다. 창을 닫으면 멈춘다.
async function rosterResolve(ids, timeoutMs = 30000) {
  if (roster.mode !== 'single') return;
  const gen = roster.gen;
  const start = Date.now();
  for (;;) {
    if (gen !== roster.gen) return;
    const unknown = ids.filter((id) => !roster.resolved(id) && !roster.failed.has(id));
    if (!unknown.length || Date.now() - start > timeoutMs) return;
    rosterEnqueue(unknown, true);
    await new Promise((r) => setTimeout(r, 150));
  }
}

// 지우기 직전 재확인. 대기열을 거치지 않고 이번 호출에서 직접 다시 읽어, 이번 응답으로
// 없음이 확인된 봇만 missing 으로 돌려준다. 시간이 넘었거나 실패한 봇은 failed 로 돌려준다(지우지 않음).
async function rosterVerify(ids, timeoutMs = 60000) {
  const out = { missing: [], present: [], failed: [] };
  const gen = roster.gen;
  if (roster.mode === 'full') {
    const db = await readDatabase(['characters']);
    if (gen !== roster.gen) { out.failed.push(...ids); return out; }
    const have = new Set((Array.isArray(db.characters) ? db.characters : []).map((c) => c && c.chaId));
    for (const id of ids) (have.has(id) ? out.present : out.missing).push(id);
    return out;
  }
  if (roster.mode !== 'single') { out.failed.push(...ids); return out; }
  const deadline = Date.now() + timeoutMs;
  const todo = [...ids];
  const one = async (id) => {
    await rosterAcquire();
    let timer = null;
    const request = Risuai.getCharacterFromIndex(id);
    request.catch(() => {}).finally(rosterRelease); // 기한이 지나도 실제 요청이 끝날 때 슬롯을 돌려준다
    try {
      const c = await Promise.race([request, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), Math.max(1, deadline - Date.now())); })]);
      if (gen !== roster.gen) { out.failed.push(id); return; } // 창을 닫았으면 결과를 쓰지 않는다
      if (c && c.chaId === id) out.present.push(id);
      else if (c === null || c === undefined) out.missing.push(id);
      else out.failed.push(id);
      rosterApply(id, c);
    } catch { out.failed.push(id); }
    finally { clearTimeout(timer); }
  };
  const worker = async () => {
    while (todo.length) {
      const id = todo.shift();
      if (Date.now() > deadline || gen !== roster.gen) { out.failed.push(id); continue; }
      await one(id);
    }
  };
  await Promise.all(Array.from({ length: Math.min(ROSTER_LIMIT, ids.length) }, worker));
  return out;
}

// ── src/sidebar/grid.js ──
// RisuAI 왼쪽 사이드바를 여러 열로 펼친다.
// 설정은 플러그인 저장소(서버 동기화)에 두고, 플러그인이 켜질 때마다 메인 문서 <head>에 별도 style을 넣는다.
// customCSS는 쓰지 않는다. 테마 프리셋 플러그인 등이 customCSS를 통째로 바꾸면 함께 지워졌기 때문이다(v3.07까지의 문제).
// style 내용은 v3 setInnerHTML 의 DOMPurify를 거치므로 CSS에 < > & 를 쓰지 않는다(직계 자식 선택자 금지).

const GRID_KEY = 'risuFolderMaster.sidebarGrid';
const GRID_STYLE_XID = 'risu-folder-master-sidebar-grid';
const SIDEBAR_CELL_REM = 4.5;
// 정리할 때 다시 권한을 묻지 않도록 한 번 얻은 메인 문서를 기억한다.
let rootDoc = null;
const GRID_MODES = ['off', 'all', 'folder'];
// 사이드바 스크롤 칸: 해적판은 .rs-sidebar-scroll, 공식판은 이름표 없이 같은 클래스 조합이다.
const SIDEBAR_SCROLL = '.rs-sidebar .rs-sidebar-scroll, .rs-sidebar .flex.grow.w-full.flex-col.overflow-y-auto';
const LEGACY_GRID_RE = /\/\* \[sidebar-grid-start\] \*\/[\s\S]*?\/\* \[sidebar-grid-end\] \*\//g;

function normalizeGrid(value) {
  const v = value && typeof value === 'object' ? value : {};
  return {
    mode: GRID_MODES.includes(v.mode) ? v.mode : 'off',
    cols: clamp(parseInt(v.cols, 10) || 2, 2, 5),
    align: v.align === true,
    motion: v.motion === true,
    borderless: v.borderless === true,
  };
}

function gridLabel(grid) {
  if (grid.mode === 'all') return `항상 ${grid.cols}열`;
  if (grid.mode === 'folder') return `폴더 열면 ${grid.cols}열`;
  return '기본 1열' + (grid.align || grid.motion || grid.borderless ? ' · 꾸미기' : '');
}

function sidebarEnabled(grid) {
  return grid.mode !== 'off' || grid.align || grid.motion || grid.borderless;
}

// 배열과 꾸미기는 독립적이다. 공식판에는 rs-sidebar-scroll 이름표가 없다.
function buildSidebarDecorationCSS(grid) {
  const cell = SIDEBAR_CELL_REM;
  const scroll = ':is(.rs-sidebar-scroll,.flex.grow.w-full.flex-col.overflow-y-auto)';
  const root = `.rs-sidebar:has(${scroll})`;
  const box = `${root} ${scroll} .p-1.flex-col.py-1.mt-1.rounded-lg.relative`;
  const item = '.group.relative.flex.items-center.px-2';
  const menuTarget = ':is(.rs-sidebar-menu-popover,:is(.border-b-selected,.border-t-selected) .absolute.w-20.min-w-20.flex.flex-col.items-center)';
  const menu = `${root} ${menuTarget}`;
  const toggle = `${root} button.flex.h-8.min-h-8.w-14.min-w-14`;
  const css = [];
  if (grid.align) {
    css.push(
      `${root}{align-items:flex-start!important}`,
      `${root} ${scroll}{align-items:flex-start!important}`,
      `${root} ${scroll} ${item}{width:${cell}rem!important;min-width:${cell}rem!important;box-sizing:border-box!important;justify-content:center!important;flex-shrink:0!important;margin:.25rem 0!important}`,
      `${box}{row-gap:.5rem!important;padding-top:.5rem!important;padding-bottom:.5rem!important;margin-top:.35rem!important;margin-bottom:.35rem!important}`,
      `${root} ${scroll} .flex.flex-col.items-center.gap-2.px-2{width:${cell}rem!important;min-width:${cell}rem!important;box-sizing:border-box!important;align-items:center!important;padding-top:.25rem!important;padding-bottom:.25rem!important}`,
      `${toggle}{align-self:flex-start!important;margin-left:.75rem!important;margin-right:auto!important;flex-shrink:0!important}`,
    );
    // 단열 중심은 5rem 레일에 맞추고, 다열은 기존 셀 폭 계산을 따른다.
    if (grid.mode !== 'all') css.push(
      `${root} ${scroll} ${item}{margin-left:.25rem!important}`,
      `${box} ${item}{margin-left:0!important}`,
      `${root} ${scroll} .flex.flex-col.items-center.gap-2.px-2{margin-left:.25rem!important}`,
    );
  }
  if (grid.borderless) css.push(
    `${root} ${scroll} ${item} .avatar.border{border-color:transparent!important;box-shadow:none!important}`,
    `${box} .absolute.top-0.left-1.border.w-full.h-full.rounded-lg.z-0{border-color:transparent!important}`,
  );
  if (grid.motion) css.push(
    `@media (prefers-reduced-motion:no-preference){`,
    `${root}{transition:width .25s cubic-bezier(.25,1,.5,1),min-width .25s cubic-bezier(.25,1,.5,1)!important}`,
    `${box}{animation:fm-sidebar-folder-open .2s ease-out!important}`,
    `${menu}{transform-origin:top center;animation:fm-sidebar-menu-open .2s ease-out!important}`,
    `${menu}.bottom-full{transform-origin:bottom center;animation-name:fm-sidebar-menu-open-bottom!important}`,
    `${toggle} svg{transition:transform .2s ease!important}`,
    `${root}:has(${menuTarget}) button.flex.h-8.min-h-8.w-14.min-w-14 svg{transform:rotate(90deg)!important}`,
    `@keyframes fm-sidebar-folder-open{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:translateY(0)}}`,
    `@keyframes fm-sidebar-menu-open{from{opacity:0;transform:translateY(-8px) scaleY(.96)}to{opacity:1;transform:translateY(0) scaleY(1)}}`,
    `@keyframes fm-sidebar-menu-open-bottom{from{opacity:0;transform:translateY(8px) scaleY(.96)}to{opacity:1;transform:translateY(0) scaleY(1)}}`,
    `}`,
  );
  return css.join('\n');
}

// 사이드바 칸 하나 = 아바타 56px + 좌우 여백 = 4.5rem.
// 칸 사이의 드롭 자리(.h-4.min-h-4.w-14)는 폭 0으로 겹쳐 두어 열을 밀지 않으면서 끌어 놓기 자리로 남긴다.
function buildGridCSS(grid) {
  const decoration = buildSidebarDecorationCSS(grid);
  if (grid.mode === 'off') return decoration;
  const cell = SIDEBAR_CELL_REM;
  const width = (grid.cols * cell + 1.25).toFixed(2) + 'rem';
  // 해적판은 .rs-sidebar-scroll, 공식판은 같은 칸에 이름표가 없어 클래스 조합으로 함께 잡는다.
  const scroll = ':is(.rs-sidebar-scroll,.flex.grow.w-full.flex-col.overflow-y-auto)';
  const box = `${scroll} .p-1.flex-col.py-1.mt-1.rounded-lg.relative`;
  const row = 'flex-direction:row!important;flex-wrap:wrap!important;justify-content:flex-start!important;align-content:flex-start!important;align-items:center!important';
  const item = '.group.relative.flex.items-center.px-2';
  const gap = '.h-4.min-h-4.w-14';
  const gapRule = '{width:.5rem!important;min-width:.5rem!important;height:3.5rem!important;min-height:3.5rem!important;margin:0 -.25rem!important;position:relative!important;z-index:1!important}';
  const itemRule = `{width:${cell}rem!important;min-width:${cell}rem!important;justify-content:center!important}`;
  const sidebarRule = `{width:${width}!important;min-width:${width}!important;max-width:none!important;flex-shrink:0!important}`;
  const lines = [decoration, `/* folder-master sidebar grid: ${grid.mode} ${grid.cols} */`];
  if (grid.mode === 'all') {
    lines.push(
      `.rs-sidebar.rs-sidebar${sidebarRule}`,
      `.rs-sidebar ${scroll}{${row};padding:0 .25rem!important}`,
      `.rs-sidebar ${scroll} ${item}${itemRule}`,
      `.rs-sidebar ${scroll} ${gap}${gapRule}`,
      `.rs-sidebar ${box}{${row};flex:0 0 100%!important;width:100%!important;max-width:none!important}`,
      `.rs-sidebar ${scroll} .flex.flex-col.items-center.gap-2.px-2{flex:0 0 100%!important}`,
    );
  } else {
    const boxWidth = (grid.cols * cell + 0.5).toFixed(2) + 'rem';
    lines.push(
      `.rs-sidebar.rs-sidebar:has(${box})${sidebarRule}`,
      `.rs-sidebar ${box}{${row};width:${boxWidth}!important;max-width:none!important;flex:0 0 auto!important}`,
      `.rs-sidebar ${box} ${item}${itemRule}`,
      `.rs-sidebar ${box} ${gap}${gapRule}`,
    );
  }
  return lines.join('\n');
}

async function loadGrid() {
  try {
    return normalizeGrid(await Risuai.pluginStorage.getItem(GRID_KEY));
  } catch {
    return normalizeGrid(null);
  }
}

async function saveGrid(grid) {
  const value = normalizeGrid(grid);
  await Risuai.pluginStorage.setItem(GRID_KEY, value);
  return value;
}

// v3 querySelectorAll 은 iframe 너머의 SafeClassArray(length()·at())를 돌려준다. 보통 배열로 바꾼다.
async function remoteList(list) {
  if (!list) return [];
  if (Array.isArray(list)) return list;
  const n = await list.length();
  const out = [];
  for (let i = 0; i < n; i++) out.push(await list.at(i));
  return out;
}

// 메인 문서에 style을 넣거나 뺀다. 권한이 없으면 false.
// 메인 문서 <head>의 x-id style 하나를 만들거나 고치거나(css 가 비면) 지운다.
async function setRootStyle(doc, xid, css) {
  const list = await remoteList(await doc.querySelectorAll(`style[x-id="${xid}"]`));
  if (!css) {
    for (const el of list) await el.remove();
    return;
  }
  let style = list.shift();
  for (const extra of list) await extra.remove();
  if (!style) {
    style = await doc.createElement('style');
    await style.setAttribute('x-id', xid);
    const head = await doc.querySelector('head');
    await (head || doc).appendChild(style);
  }
  await style.setInnerHTML(css);
}

// 반환: 'ok' | 'nosidebar'(지금 사이드바가 안 보여 구조를 확인 못 함) | 'nostructure'(알아볼 수 없는 구조) | false(권한 없음)
async function applyGrid(grid) {
  const doc = await Risuai.getRootDocument();
  if (!doc) return false;
  rootDoc = doc;
  await setRootStyle(doc, GRID_STYLE_XID, buildGridCSS(grid));
  if (!sidebarEnabled(grid)) return 'ok';
  if (!(await doc.querySelector('.rs-sidebar'))) return 'nosidebar';
  return (await doc.querySelector(SIDEBAR_SCROLL)) ? 'ok' : 'nostructure';
}



async function removeGridStyle() {
  try {
    const doc = rootDoc;
    if (!doc) return;
    for (const el of await remoteList(await doc.querySelectorAll(`style[x-id="${GRID_STYLE_XID}"]`))) await el.remove();
  } catch {}
}

// v3.07(그리고 옛 sidebar_grid 플러그인)이 customCSS에 남긴 블록을 설정으로 옮기고 지운다.
// db 권한이 필요하므로 관리 화면을 열 때 부른다.
async function migrateLegacyGrid() {
  const db = await Risuai.getDatabase(['customCSS']);
  const css = db && typeof db.customCSS === 'string' ? db.customCSS : '';
  const blocks = css.match(LEGACY_GRID_RE);
  if (!blocks) return null;
  const meta = blocks[blocks.length - 1].match(/sg-(?:enabled:(0|1)\s+)?mode:(folder|all)\s+cols:([2-5])/);
  let grid = null;
  if (meta) {
    const enabled = meta[1] === undefined ? true : meta[1] === '1';
    grid = normalizeGrid({ mode: enabled ? meta[2] : 'off', cols: meta[3] });
  }
  const stored = await Risuai.pluginStorage.getItem(GRID_KEY);
  if (grid && !stored) await saveGrid(grid);
  const cleaned = css.replace(LEGACY_GRID_RE, '').replace(/\n{3,}/g, '\n\n').trimEnd();
  // 쓰기 직전에 다시 읽어 그 사이 테마 등이 customCSS 를 바꿨으면 이번엔 건드리지 않는다(다음에 열 때 다시 시도).
  const again = await Risuai.getDatabase(['customCSS']);
  if (!again || again.customCSS !== css) return grid;
  await Risuai.setDatabaseLite({ customCSS: cleaned });
  return grid;
}

// 시작할 때는 플러그인 저장소만 읽는다(db 권한 창을 띄우지 않음). 꺼져 있으면 메인 문서 권한도 묻지 않는다.
async function startSidebarGrid() {
  const grid = await loadGrid();
  if (sidebarEnabled(grid)) {
    try { await applyGrid(grid); } catch (err) { console.log('[risu-folder-master] 사이드바 그리드 적용 실패: ' + errorText(err)); }
  }
  return grid;
}

// ── src/sidebar/locate.js ──
// 사이드바에서 찾기. 플러그인 API로는 봇을 열 수 없으므로, 관리 화면을 닫고
// RisuAI 사이드바에서 그 봇(닫힌 폴더 안이면 그 폴더)을 화면에 띄워 강조한다.
// 사이드바는 characterOrder 순서대로 그려지므로(없는 봇은 빠짐) 순서를 맞춰 대상을 고른다.
// 닫힌 폴더 안의 봇은 폴더를 열었을 때 강조되도록 CSS를 미리 걸어 둔다.
// 강조 CSS도 v3 setInnerHTML(DOMPurify)을 거치므로 < > & 를 쓰지 않는다.

const LOCATE_STYLE_XID = 'risu-folder-master-locate';
const LOCATE_ATTR = 'x-fm-locate';
const LOCATE_MS = 30000;

let locateTimer = null;

// 대상 봇은 굵은 테두리, 닫힌 폴더는 얇은 테두리로 구분한다(깜빡이지 않음).
function locateCSS(token, childIndex) {
  const strong = 'outline:3px solid #8f9bff!important;outline-offset:2px!important;border-radius:14px!important';
  const soft = 'outline:1px solid #8f9bff!important;outline-offset:2px!important;border-radius:14px!important';
  const rules = [`[${LOCATE_ATTR}="${token}"]{${childIndex === null ? strong : soft}}`];
  // 닫힌 폴더 안의 봇: 폴더가 열리면 바로 뒤에 붙는 상자 안 몇 번째 칸인지로 강조한다.
  // 상자 자식 순서 = [배경, 사이 칸, 봇, 사이 칸, 봇, ...] → k번째 봇은 (3 + 2k)번째 자식.
  if (childIndex !== null) {
    rules.push(`[${LOCATE_ATTR}="${token}"] + .rounded-lg.relative .group.relative:nth-child(${3 + 2 * childIndex}){${strong}}`);
  }
  return rules.join('\n');
}

// 사이드바 맨 위 단계의 칸 목록: [{ el, box }] (box = 그 칸이 열린 폴더면 바로 뒤의 봇 상자)
async function sidebarTopItems(doc) {
  const scroll = await doc.querySelector(SIDEBAR_SCROLL);
  if (!scroll) return null;
  const kids = await remoteList(await scroll.getChildren());
  const items = [];
  for (const el of kids) {
    if (await el.hasClass('group')) items.push({ el, box: null });
    else if (await el.hasClass('rounded-lg') && items.length) items[items.length - 1].box = el;
  }
  return items;
}

async function boxItems(box) {
  const kids = await remoteList(await box.getChildren());
  const out = [];
  for (const el of kids) if (await el.hasClass('group')) out.push(el);
  return out;
}

// 대상 칸을 고른다. 반환: { el, folderClosed, childIndex } 또는 { error, mismatch }.
async function findSidebarTarget(doc, order, target, exists) {
  const top = order.filter((item) => isFolder(item) || (typeof item === 'string' && exists(item)));
  const items = await sidebarTopItems(doc);
  if (!items) return { error: '사이드바를 찾지 못했습니다. 사이드바를 연 뒤 다시 해 주세요' };
  if (items.length !== top.length) return { error: '사이드바 목록이 폴더 마스터와 맞지 않습니다. 새로 불러온 뒤 다시 해 주세요', mismatch: true };
  if (target.folder === null) {
    const i = top.findIndex((item) => item === target.id);
    if (i < 0) return { error: '사이드바에서 그 봇을 찾지 못했습니다' };
    return { el: items[i].el, folderClosed: false, childIndex: null };
  }
  const fi = top.findIndex((item) => isFolder(item) && item.id === target.folder);
  if (fi < 0) return { error: '사이드바에서 그 폴더를 찾지 못했습니다' };
  const folder = top[fi];
  if (target.id === null) return { el: items[fi].el, folderClosed: false, childIndex: null };
  const inside = folder.data.filter(exists);
  const k = inside.indexOf(target.id);
  if (k < 0) return { error: '사이드바에서 그 봇을 찾지 못했습니다' };
  if (!items[fi].box) return { el: items[fi].el, folderClosed: true, childIndex: k };
  const bots = await boxItems(items[fi].box);
  if (bots.length !== inside.length) return { error: '폴더 안 목록이 폴더 마스터와 맞지 않습니다. 새로 불러온 뒤 다시 해 주세요', mismatch: true };
  return { el: bots[k], folderClosed: false, childIndex: null };
}

async function markSidebarTarget(doc, found) {
  const token = String(Date.now());
  for (const old of await remoteList(await doc.querySelectorAll(`[${LOCATE_ATTR}]`))) await old.setAttribute(LOCATE_ATTR, '0');
  await found.el.setAttribute(LOCATE_ATTR, token);
  await setRootStyle(doc, LOCATE_STYLE_XID, locateCSS(token, found.folderClosed ? found.childIndex : null));
  try { await found.el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch {}
  clearTimeout(locateTimer);
  locateTimer = setTimeout(() => { setRootStyle(doc, LOCATE_STYLE_XID, '').catch(() => {}); }, LOCATE_MS);
}

// 정리 중에 새 권한 창을 띄우지 않도록, 이미 얻은 메인 문서가 있을 때만 지운다.
async function clearSidebarMark(doc) {
  clearTimeout(locateTimer);
  if (!doc) return;
  try { await setRootStyle(doc, LOCATE_STYLE_XID, ''); } catch {}
}

// ── src/ui/icons.js ──
// 24px 선 아이콘. currentColor로 칠한다.

const ICON_PATHS = {
  folder: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.5h7.5A2.5 2.5 0 0 1 21 10v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  inbox: '<path d="M4 13.5 6.2 6.3A2 2 0 0 1 8.1 5h7.8a2 2 0 0 1 1.9 1.3L20 13.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M4 13.5h4.5l1.5 2h4l1.5-2H20"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
  tiles: '<rect x="3.5" y="5" width="7.5" height="5" rx="1.5"/><rect x="13" y="5" width="7.5" height="5" rx="1.5"/><rect x="3.5" y="14" width="7.5" height="5" rx="1.5"/><rect x="13" y="14" width="7.5" height="5" rx="1.5"/>',
  list: '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="5" cy="6.5" r="1"/><circle cx="5" cy="12" r="1"/><circle cx="5" cy="17.5" r="1"/>',
  sidebar: '<rect x="3.5" y="4" width="17" height="16" rx="2.5"/><path d="M9.5 4v16"/><path d="M5.8 8h1.6M5.8 11h1.6M5.8 14h1.6"/>',
  move: '<path d="M7 4v16M7 4 4 7M7 4l3 3M17 20V4M17 20l-3-3M17 20l3-3"/>',
  more: '<circle cx="5.5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18.5" cy="12" r="1.4"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  locate: '<circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 2-2 0-1.6-1.3-2-1.3-3.3 0-1 .8-1.7 1.8-1.7H17a4 4 0 0 0 4-4c0-3.9-4-7-9-7z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.7"/><path d="m20.5 16-5-5-9 8.5"/>',
  up: '<path d="m6 14 6-6 6 6"/>',
  down: '<path d="m6 10 6 6 6-6"/>',
  unfold: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.5h7.5A2.5 2.5 0 0 1 21 10v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/><path d="m9.5 14.5 5-5M14.5 14.5l-5-5"/>',
  out: '<path d="M14 5h4.5A1.5 1.5 0 0 1 20 6.5v11a1.5 1.5 0 0 1-1.5 1.5H14"/><path d="M10 16.5 5.5 12 10 7.5M5.5 12H15"/>',
  scan: '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M8 12h8"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.5-4.5L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.5 4.5L20 16"/><path d="M20 20v-4h-4"/>',
  grip: '<circle cx="9" cy="6.5" r="1.2"/><circle cx="15" cy="6.5" r="1.2"/><circle cx="9" cy="12" r="1.2"/><circle cx="15" cy="12" r="1.2"/><circle cx="9" cy="17.5" r="1.2"/><circle cx="15" cy="17.5" r="1.2"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z"/>',
  chat: '<path d="M5 18.5 4 21l3.5-1.5A8.5 8 0 1 0 5 18.5z"/>',
  puzzle: '<path d="M10 4h4v2.5a1.5 1.5 0 0 0 3 0V4h3v6h-2.5a1.5 1.5 0 0 0 0 3H20v7h-6v-2.5a1.5 1.5 0 0 0-3 0V20H4v-7h2.5a1.5 1.5 0 0 0 0-3H4V4z"/>',
  users: '<circle cx="9" cy="8.5" r="3.5"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M15.5 5.2a3.5 3.5 0 0 1 0 6.6M21 20a6 6 0 0 0-3.5-5.5"/>',
  select: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  tag: '<path d="M3.5 12.2V5a1.5 1.5 0 0 1 1.5-1.5h7.2a1.5 1.5 0 0 1 1.1.4l7.3 7.3a1.5 1.5 0 0 1 0 2.1l-7.2 7.2a1.5 1.5 0 0 1-2.1 0l-7.4-7.2a1.5 1.5 0 0 1-.4-1.1z"/><circle cx="8.3" cy="8.3" r="1.5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  history: '<path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5"/><path d="M4 4v4.5h4.5"/><path d="M12 8v4l2.8 1.8"/>',
  wand: '<path d="m4 20 11-11"/><path d="m13 7 4 4"/><path d="M17.5 3v3M16 4.5h3M20 9v2.5M18.7 10.2h2.6M9.5 3.5v2M8.5 4.5h2"/>',
  chart: '<path d="M4 20h16"/><rect x="5.5" y="11" width="3" height="6.5" rx="1"/><rect x="10.5" y="6.5" width="3" height="11" rx="1"/><rect x="15.5" y="13.5" width="3" height="4" rx="1"/>',
  box: '<path d="M3.5 8 12 4l8.5 4-8.5 4z"/><path d="M3.5 8v8.5L12 20.5l8.5-4V8"/><path d="M12 12v8.5"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/>',
  command: '<path d="M9 9h6v6H9z"/><path d="M9 9V6.5A2.5 2.5 0 1 0 6.5 9H9zM15 9V6.5A2.5 2.5 0 1 1 17.5 9H15zM9 15v2.5A2.5 2.5 0 1 1 6.5 15H9zM15 15v2.5a2.5 2.5 0 1 0 2.5-2.5H15z"/>',
  sort: '<path d="M4 7h16M4 12h11M4 17h6"/>',
  sparkle: '<path d="M12 3.5 13.8 10l6.7 2-6.7 2L12 20.5 10.2 14l-6.7-2 6.7-2z"/>',
};

function icon(name, cls = '') {
  return `<svg class="fm-i ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[name] || ''}</svg>`;
}

// RisuAI 메뉴에 쓰는 컬러 아이콘.
const MENU_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="#8ea2ff" stroke="#5b6ee8" stroke-width="1.6" stroke-linejoin="round"><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.5h7.5A2.5 2.5 0 0 1 21 10v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/></svg>';

// ── src/ui/styles.js ──
// 관리 화면 CSS. 플러그인 iframe 안에서만 쓰인다.
// 모바일 GPU 부담 때문에 backdrop-filter·큰 blur 그림자는 쓰지 않는다.

const FOLDER_HEX = {
  default: '#4b556b',
  red: '#c23b4a',
  yellow: '#b58020',
  green: '#239454',
  blue: '#2f63de',
  indigo: '#524cd1',
  purple: '#863bd4',
  pink: '#c73a82',
};

const FOLDER_HEX_DARK = {
  default: '#313847',
  red: '#85232e',
  yellow: '#7d5612',
  green: '#166337',
  blue: '#1e429c',
  indigo: '#363191',
  purple: '#592391',
  pink: '#8a2358',
};

const COLOR_NAMES = {
  default: '기본', red: '빨강', yellow: '노랑', green: '초록', blue: '파랑', indigo: '남색', purple: '보라', pink: '분홍',
};

const APP_CSS = `
:root{
  --root-scrim:rgba(5,7,12,.7);
  --modal-scrim:rgba(4,6,11,.68);
  --bg:#0c0f15;--panel:#11151e;--surface:#171c27;--surface-2:#1e2534;--surface-3:#262f42;
  --line:rgba(255,255,255,.075);--line-2:rgba(255,255,255,.13);--line-strong:rgba(255,255,255,.21);
  --shine:rgba(255,255,255,.055);
  --text:#eef1f8;--text-2:#c4cbd9;--muted:#8b95ab;--faint:#5e687e;
  --accent:#6c7cff;--accent-2:#92a0ff;--accent-bg:rgba(108,124,255,.15);--accent-line:rgba(108,124,255,.42);
  --button-text:#ffffff;
  --gold:#f5c542;--gold-bg:rgba(245,197,66,.12);--gold-line:rgba(245,197,66,.32);
  --ok:#3cd495;--ok-bg:rgba(60,212,149,.13);--ok-line:rgba(60,212,149,.32);
  --warn:#f0b354;--warn-bg:rgba(240,179,84,.11);--warn-line:rgba(240,179,84,.30);
  --danger:#f46677;--danger-bg:rgba(244,102,119,.14);--danger-line:rgba(244,102,119,.36);
  --info-bg:rgba(108,124,255,.11);--info-line:rgba(108,124,255,.28);
  --banner-bg:#161d3a;--banner-line:#324080;
  --toast-bg:#212838;--toast-err-bg:#381a22;
  --logo-bg:linear-gradient(135deg,#5e6eff 0%,#8b5cf6 100%);
  --shadow-app:0 26px 64px rgba(0,0,0,.55),0 0 0 1px rgba(255,255,255,.07);
  --shadow-pop:0 16px 38px rgba(0,0,0,.54),0 0 0 1px rgba(255,255,255,.10);
  --shadow-card:0 1px 2px rgba(0,0,0,.22);
  --radius:13px;
}
/* 뿌리(html)의 color-scheme 은 리스 화면과 맞춰야 플러그인 창 배경이 투명하다(app.js matchHostColorScheme).
   테마의 밝음·어두움은 body 에 둔다. */
body{color-scheme:dark}
*{box-sizing:border-box;margin:0;padding:0}
html,body{height:100%;background:transparent;overflow:hidden}
body{font:13px/1.45 "Pretendard Variable",Pretendard,-apple-system,BlinkMacSystemFont,"Segoe UI","Apple SD Gothic Neo","Noto Sans KR",sans-serif;color:var(--text);-webkit-font-smoothing:antialiased;font-feature-settings:"tnum" on}
button,input,select{font:inherit;color:inherit}
button{cursor:pointer;background:none;border:0}
button:disabled{cursor:default;opacity:.42}
:focus-visible{outline:2px solid var(--accent-2);outline-offset:2px}
input[type="search"]::-webkit-search-cancel-button{display:none;-webkit-appearance:none}
.fm-i{width:17px;height:17px;flex:none}
.fm-root{position:fixed;inset:0;display:grid;place-items:center;padding:24px;background:var(--root-scrim)}
.fm-app{user-select:none;-webkit-user-select:none;position:relative;width:min(1160px,100%);height:min(840px,100%);display:flex;flex-direction:column;background:var(--bg);border:1px solid var(--line-2);border-radius:20px;overflow:hidden;box-shadow:var(--shadow-app)}

/* 상단 바: 한 줄에 제목·검색·정리 센터·되돌리기·설정 */
.fm-top{display:flex;align-items:center;gap:8px;height:56px;flex:none;padding:0 12px 0 14px;border-bottom:1px solid var(--line);background:var(--panel)}
.fm-brand{flex:none}
.fm-app:not(.is-home) :is(.fm-logo,.fm-brand){display:none}
.fm-logo{flex:none;width:32px;height:32px;border-radius:11px;display:grid;place-items:center;color:var(--button-text);background:var(--logo-bg);box-shadow:inset 0 1px 0 rgba(255,255,255,.24),0 3px 10px rgba(0,0,0,.22)}
.fm-logo .fm-i{width:18px;height:18px}
.fm-ver{padding:0 5px;border-radius:5px;background:var(--surface-2);font-size:10px;font-weight:650}
.fm-ver.new{border:0;color:#fff;background:var(--accent,#7c8cff);cursor:pointer;font:inherit;font-size:10px;font-weight:700}

.fm-search{position:relative;flex:1;min-width:140px;max-width:440px}
.fm-top .fm-search{flex:0 1 330px;margin-left:auto}
.fm-top .fm-search-open{display:none}
.fm-tidy-btn em{min-width:18px;height:18px;padding:0 5px;border-radius:9px;display:grid;place-items:center;font-style:normal;font-size:11px;font-weight:750;background:var(--warn);color:var(--bg)}
.fm-tidy-btn.on{border-color:var(--accent-line);background:var(--accent-bg);color:var(--text)}
.fm-search>.fm-i{position:absolute;left:11px;top:50%;transform:translateY(-50%);color:var(--faint);width:15px;height:15px;pointer-events:none}
.fm-search input{user-select:text;-webkit-user-select:text;width:100%;height:36px;padding:0 36px 0 34px;border-radius:11px;border:1px solid var(--line-2);background:var(--bg);outline:none;box-shadow:inset 0 1px 2px rgba(0,0,0,.12);transition:border-color .14s,box-shadow .14s}
.fm-top .fm-search input{padding-right:58px}
.fm-search.has-val input,.fm-search:focus-within input{padding-right:36px}
.fm-search input:focus{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-bg)}
.fm-search input::placeholder{color:var(--faint)}
.fm-search-clear{position:absolute;right:7px;top:50%;transform:translateY(-50%);width:22px;height:22px;border-radius:6px;display:none;place-items:center;color:var(--muted);background:var(--surface)}
.fm-search-clear:hover{background:var(--surface-2);color:var(--text)}
.fm-search-clear .fm-i{width:13px;height:13px}
.fm-search.has-val .fm-search-clear{display:grid}
.fm-search.has-val .fm-kbd{display:none}
.fm-spacer{flex:1}

.fm-seg{display:inline-flex;padding:3px;gap:2px;border-radius:10px;background:var(--bg);border:1px solid var(--line)}
.fm-seg button{width:30px;height:28px;border-radius:7px;display:grid;place-items:center;color:var(--muted);transition:background-color .12s,color .12s}
.fm-seg button:hover{color:var(--text)}
.fm-seg button.on{background:var(--surface-2);color:var(--text);box-shadow:inset 0 1px 0 var(--shine),var(--shadow-card)}

.fm-btn{height:34px;padding:0 11px;border-radius:10px;display:inline-flex;align-items:center;gap:6px;background:var(--surface);border:1px solid var(--line-2);box-shadow:inset 0 1px 0 var(--shine),var(--shadow-card);color:var(--text-2);white-space:nowrap;font-size:12.5px;font-weight:600;transition:background-color .12s,border-color .12s,color .12s}
.fm-btn:hover:not(:disabled){background:var(--surface-2);border-color:var(--line-strong);color:var(--text)}
.fm-btn.primary{background:var(--accent);border-color:var(--accent);color:var(--button-text);box-shadow:inset 0 1px 0 rgba(255,255,255,.22),0 2px 8px rgba(0,0,0,.18)}
.fm-btn.primary:hover:not(:disabled){filter:brightness(1.08)}
.fm-btn.danger{color:var(--danger);border-color:var(--danger-line);background:var(--danger-bg);box-shadow:none}
.fm-btn.danger:hover:not(:disabled){filter:brightness(1.08)}
.fm-btn.ghost{background:transparent;border-color:transparent;box-shadow:none;color:var(--muted)}
.fm-btn.ghost:hover:not(:disabled){background:var(--surface);color:var(--text)}
.fm-btn.on{border-color:var(--accent-line);background:var(--accent-bg);color:var(--text)}
.fm-icon{width:34px;padding:0;justify-content:center}


[hidden]{display:none!important}
.fm-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.fm-only-mobile{display:none!important}

.fm-busy{display:none;align-items:center;gap:6px;color:var(--muted);font-size:12px}
.fm-app.is-busy .fm-busy{display:inline-flex}
.fm-loading{display:none;align-items:center;gap:6px;color:var(--muted);font-size:12px;white-space:nowrap}
.fm-app.is-loading .fm-loading{display:inline-flex}
.fm-loading:disabled{opacity:1;cursor:default}
.fm-loading.warn{color:var(--warn);cursor:pointer}
.fm-loading.warn::before{background:var(--warn);animation:none}
.fm-loading::before{content:"";width:8px;height:8px;border-radius:50%;background:var(--ok);animation:fm-pulse 1s ease-in-out infinite}
.fm-card.loading .fm-name{color:var(--faint)}
.fm-busy::before{content:"";width:8px;height:8px;border-radius:50%;background:var(--accent);animation:fm-pulse 1s ease-in-out infinite}
@keyframes fm-pulse{50%{opacity:.25}}

/* 순서 편집 · 새 폴더 선택 배너 */
.fm-banner,.fm-pend-banner{display:none;align-items:center;gap:10px;padding:9px 16px;background:var(--banner-bg);border-bottom:1px solid var(--banner-line);color:var(--text)}
.fm-app.is-reorder .fm-banner{display:flex}
.fm-app.is-pending:not(.is-reorder) .fm-pend-banner{display:flex}
.fm-banner p,.fm-pend-banner p{flex:1;font-size:12.5px;color:var(--text-2)}
.fm-banner b,.fm-pend-banner b{color:var(--text);font-weight:700}

/* 본문: 좌측 레일 + 메인 */
.fm-body{flex:1;display:grid;grid-template-columns:250px minmax(0,1fr);min-height:0}
.no-rail .fm-body{grid-template-columns:minmax(0,1fr)}
.no-rail .fm-rail-col{display:none}
.fm-rail-col{display:flex;flex-direction:column;min-height:0;border-right:1px solid var(--line);background:var(--panel)}
.fm-rail{flex:1;min-height:0;overflow:auto;padding:10px 9px 16px;overscroll-behavior:contain;display:flex;flex-direction:column;gap:2px}
.fm-rail-label{display:flex;align-items:center;justify-content:space-between;padding:13px 8px 5px;font-size:11px;font-weight:700;letter-spacing:.04em;color:var(--muted)}
.fm-nav{position:relative;width:100%;min-height:38px;padding:5px 8px;border-radius:10px;display:grid;grid-template-columns:28px minmax(0,1fr) auto;align-items:center;gap:9px;text-align:left;color:var(--text-2);font-weight:550;transition:background-color .12s,color .12s}
.fm-nav:hover{background:var(--surface);color:var(--text)}
.fm-nav.on{background:var(--surface-2);color:var(--text);font-weight:650;box-shadow:inset 0 1px 0 var(--shine),var(--shadow-card)}
.fm-nav.on::before{content:"";position:absolute;left:0;top:8px;bottom:8px;width:3px;border-radius:0 3px 3px 0;background:var(--accent)}
.fm-nav-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-nav-count{min-width:22px;height:19px;padding:0 6px;border-radius:99px;display:grid;place-items:center;font-size:11px;font-weight:600;color:var(--muted);background:var(--bg)}
.fm-nav.on .fm-nav-count{background:var(--accent-bg);color:var(--accent-2)}
/* 봇을 고른 동안: 왼쪽 목록이 옮길 곳이 된다 */
.is-moving .fm-rail-col{background:linear-gradient(var(--accent-bg),var(--accent-bg)),var(--panel)}
.fm-rail-hd{padding:12px 14px 3px}
.fm-rail-hd b{display:block;font-size:13.5px;font-weight:700}
.fm-rail-hd small{font-size:11.5px;color:var(--muted)}
.fm-nav.fm-to{cursor:pointer}
.fm-nav.fm-to:hover:not(:disabled){background:var(--accent);color:var(--button-text)}
.fm-nav.fm-to:hover:not(:disabled) .fm-nav-count{background:transparent;color:inherit;font-weight:700}
.fm-nav.fm-to:disabled{opacity:.5;cursor:default;background:none}
.fm-nav.fm-to u{display:none;text-decoration:none}
.fm-nav.fm-to:is(:hover,:focus-visible) u{display:inline}
.fm-nav.fm-to .fm-nav-count{display:block;line-height:19px}
.fm-find-folder{flex:none;height:32px;margin:9px 9px 0;padding:0 10px;border-radius:9px;border:1px solid var(--line-2);background:var(--bg);outline:none;user-select:text;-webkit-user-select:text}
.fm-find-folder:focus{border-color:var(--accent)}
.fm-find-folder::placeholder{color:var(--faint)}
.is-reorder .fm-find-folder{display:none}
.fm-nav.empty .fm-nav-name{color:var(--faint);text-decoration:line-through}

/* 폴더 썸네일 (이니셜 폴더 탭 · 스마트 콜라주 · 그림) */
.fm-thumb{position:relative;width:28px;height:28px;border-radius:8px;display:grid;place-items:center;overflow:hidden;color:#fff;background:var(--c,#4b556b);box-shadow:inset 0 1px 0 rgba(255,255,255,.16)}
.fm-thumb .fm-i{width:15px;height:15px}
.fm-thumb img{width:100%;height:100%;object-fit:cover;display:block}
.fm-thumb.plain{background:var(--surface-2);color:var(--muted);box-shadow:none}
.fm-nav.on .fm-thumb.plain{background:var(--accent-bg);color:var(--accent-2)}
.fm-thumb.fm-ini{background:linear-gradient(148deg,var(--c,#4b556b) 0%,var(--c2,#313847) 100%);font-size:12.5px;font-weight:800;line-height:1;letter-spacing:-.02em}
.fm-thumb.fm-ini::before{content:"";position:absolute;left:0;top:0;right:0;height:28%;background:linear-gradient(180deg,rgba(255,255,255,.20),transparent);pointer-events:none}
.fm-ftile .fm-thumb.fm-ini::after,.fm-head .fm-thumb.fm-ini::after{content:"";position:absolute;left:8px;top:7px;width:18px;height:3.5px;border-radius:99px;background:rgba(255,255,255,.34);pointer-events:none}
.fm-head .fm-thumb.fm-ini{font-size:18px}
.fm-head .fm-thumb.fm-ini::after{left:6px;top:5px;width:13px;height:3px}

/* 스마트 콜라주 모자이크 (빈 회색 칸 ZERO!) */
.fm-thumb.fm-mosaic{display:grid;place-items:stretch;gap:2px;padding:3px;background:var(--surface-3);box-shadow:inset 0 1px 0 rgba(255,255,255,.10)}
.fm-thumb.fm-mosaic.c2{grid-template-columns:1fr 1fr;grid-template-rows:1fr}
.fm-thumb.fm-mosaic.c3{grid-template-columns:1.15fr 1fr;grid-template-rows:1fr 1fr}
.fm-thumb.fm-mosaic.c3>i:first-child{grid-row:1 / 3}
.fm-thumb.fm-mosaic.c4{grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr}
.fm-mosaic>i{position:relative;display:block;border-radius:5px;overflow:hidden;background:var(--surface-2)}
.fm-mosaic>i img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.fm-nav .fm-thumb.fm-mosaic{padding:2px;gap:1.5px;border-radius:8px}
.fm-nav .fm-mosaic>i{border-radius:2.5px}

.fm-nav .fm-grip{display:none;color:var(--faint)}
.fm-app.is-reorder .fm-nav[data-folder]{cursor:grab}
.fm-app.is-reorder .fm-nav[data-folder] .fm-nav-count{display:none}
.fm-app.is-reorder .fm-nav[data-folder] .fm-grip{display:block}

/* 메인 영역 */
.fm-main{position:relative;display:flex;flex-direction:column;min-height:0;min-width:0;background:var(--bg)}
.fm-head{display:flex;align-items:center;gap:10px;min-width:0;flex:0 1 auto}
.is-tidy .fm-head,.fm-app:not(.is-home) .fm-head{flex:1 1 auto}
.fm-head .fm-thumb{width:34px;height:34px;border-radius:10px;flex:none}
.fm-head .fm-thumb .fm-i{width:17px;height:17px}
.fm-back{flex:none;margin-left:-6px;color:var(--text-2)}
.fm-back .fm-i{width:20px;height:20px}
.fm-head-text{min-width:0;display:flex;align-items:baseline;gap:9px}
.fm-head-text h2{font-size:16.5px;font-weight:750;letter-spacing:-.02em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.fm-head-text p{font-size:12px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:0 1000 auto}

/* 제목 아래 한 줄: 왼쪽은 거르기, 오른쪽은 동작 */
.fm-filterbar{flex:none;display:flex;align-items:flex-start;justify-content:space-between;gap:8px 14px;flex-wrap:wrap;padding:11px 20px 3px}
.fm-filterbar:empty{display:none}
.fm-bar-l,.fm-bar-r{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0}
.fm-bar-r{margin-left:auto}
.fm-bar-r .fm-btn{height:32px}
.fm-touch{display:none}
.fm-qchip{height:32px;display:inline-flex;align-items:center;gap:7px;padding:0 12px;border-radius:99px;border:1px solid var(--line-2);background:var(--surface);color:var(--text-2);font-size:12.5px;font-weight:600;white-space:nowrap;transition:background-color .12s,color .12s}
.fm-qchip:hover{background:var(--surface-2);color:var(--text)}
.fm-qchip .fm-i{width:14px;height:14px;color:var(--muted)}
.fm-qchip b{font-weight:600;color:var(--muted)}
.fm-qchip i{width:8px;height:8px;border-radius:50%;background:var(--lc,var(--muted))}
.fm-sel{position:relative;display:inline-flex;align-items:center;flex:none}
.fm-sel select{appearance:none;-webkit-appearance:none;height:32px;padding:0 28px 0 12px;border-radius:99px;border:1px solid var(--line-2);background:var(--surface);color:var(--text);font-size:12.5px;font-weight:600;cursor:pointer}
.fm-sel option{background:var(--surface);color:var(--text)}
.fm-sel .fm-i{position:absolute;right:9px;width:13px;height:13px;color:var(--muted);pointer-events:none}
.fm-fchip{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:99px;font-size:12.5px;font-weight:600;color:var(--muted);background:var(--surface);border:1px solid var(--line);white-space:nowrap;flex:none;transition:background-color .12s,border-color .12s,color .12s}
.fm-fchip:hover{background:var(--surface-2);color:var(--text)}
.fm-fchip.on{background:var(--accent-bg);border-color:var(--accent-line);color:var(--text)}
.fm-fchip i{width:8px;height:8px;border-radius:50%;background:var(--lc,var(--muted));flex:none}
.fm-save-order{height:32px;padding:0 12px;border-radius:99px;font-size:12.5px;font-weight:650;color:var(--accent-2);background:var(--accent-bg);border:1px solid var(--accent-line);white-space:nowrap;flex:none}
.fm-save-order:hover{filter:brightness(1.1)}

.fm-scroll{flex:1;min-height:0;overflow:auto;padding:12px 20px 104px;overscroll-behavior:contain}
.fm-section{margin-bottom:22px;content-visibility:auto;contain-intrinsic-size:auto 240px}
.fm-section-head{display:flex;align-items:center;gap:8px;margin:2px 0 11px;min-width:0}
.fm-section-head .fm-dot{width:8px;height:8px;border-radius:3px;background:var(--c,var(--muted));flex:none}
.fm-section-head h3{font-size:13px;font-weight:700;letter-spacing:-.01em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-section-head>span:not(.fm-fav-ic){font-size:11px;font-weight:650;color:var(--muted);padding:1px 7px;border-radius:99px;background:var(--surface);border:1px solid var(--line)}
.fm-section-head button{margin-left:auto;font-size:12px;color:var(--muted);padding:3px 8px;border-radius:7px;font-weight:600}
.fm-section-head button:hover{background:var(--surface);color:var(--text)}
.fm-section-head .fm-more-link{color:var(--accent-2);font-weight:650}
.fm-section-head .fm-more-link:hover{background:var(--accent-bg)}
.fm-empty{padding:34px 14px;text-align:center;color:var(--muted);border:1px dashed var(--line-2);border-radius:var(--radius);background:var(--panel)}

/* 폴더 타일 (리디자인 카드형 + 얼굴 안 가리는 하단 메타 + hover ⋯ 버튼) */
.fm-folders{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:9px}
.fm-ftile{position:relative;display:flex;flex-direction:column;align-items:center;gap:7px;padding:12px 7px 10px;border-radius:15px;background:var(--surface);border:1px solid var(--line);box-shadow:inset 0 1px 0 var(--shine),var(--shadow-card);text-align:center;transition:background-color .12s,border-color .12s,transform .12s}
.fm-ftile:hover{background:var(--surface-2);border-color:var(--line-strong);transform:translateY(-1px)}
.fm-ftile .fm-thumb{width:64px;height:64px;border-radius:16px;box-shadow:0 5px 12px rgba(0,0,0,.20),inset 0 1px 0 rgba(255,255,255,.16)}
.fm-ftile .fm-thumb .fm-i{width:27px;height:27px}
.fm-ftile .fm-thumb.fm-ini{font-size:24px}
.fm-ftile-text{width:100%;min-width:0}
.fm-ftile-text b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12.5px;font-weight:650;line-height:1.3;color:var(--text)}
.fm-fcount{display:block;font-size:11px;font-weight:500;color:var(--muted);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fm-ftile-more{position:absolute;top:6px;right:6px;width:22px;height:22px;border-radius:7px;display:grid;place-items:center;color:var(--muted);background:var(--bg);border:1px solid var(--line-2);opacity:0;transition:opacity .12s,color .12s,background-color .12s}
.fm-ftile-more .fm-i{width:13px;height:13px}
.fm-ftile:hover .fm-ftile-more,.fm-ftile:focus-within .fm-ftile-more,.fm-ftile-more:focus-visible{opacity:1}
.fm-ftile-more:hover{background:var(--surface-3);color:var(--text)}
.fm-app.is-reorder .fm-ftile-more{display:none}
.fm-ftile .fm-grip{display:none;position:absolute;top:6px;left:6px;width:14px;height:14px;color:var(--faint)}
.fm-app.is-reorder .fm-ftile{cursor:grab}
.fm-app.is-reorder .fm-ftile .fm-grip{display:block}
.fm-ftile.fm-new{background:transparent;border:1px dashed var(--line-strong);box-shadow:none;color:var(--muted)}
.fm-ftile.fm-new .fm-thumb{background:var(--surface);color:var(--muted);box-shadow:none}
.fm-ftile.fm-new b{color:var(--text-2)}
.fm-ftile.empty b{color:var(--faint);text-decoration:line-through}
.fm-ftile.fm-drop-before{box-shadow:-3px 0 0 -1px var(--accent)}
.fm-ftile.fm-drop-after{box-shadow:3px 0 0 -1px var(--accent)}

/* 봇 카드 (데스크톱 컴팩트 <=50px 높이 계약 유지 + 선명한 위계) */
.fm-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(254px,1fr));gap:7px;min-height:46px;border-radius:var(--radius)}
.view-list .fm-grid{grid-template-columns:minmax(0,1fr);gap:4px}
.fm-card{position:relative;display:grid;grid-template-columns:36px minmax(0,1fr) auto;align-items:center;gap:10px;padding:5px 5px 5px 6px;border-radius:12px;background:var(--surface);border:1px solid var(--line);box-shadow:inset 0 1px 0 var(--shine),var(--shadow-card);cursor:pointer;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;transition:border-color .12s,background-color .12s}
.fm-card:hover{background:var(--surface-2);border-color:var(--line-2)}
.fm-card.fav-card{border-color:var(--gold-line);background:linear-gradient(90deg,var(--gold-bg) 0%,var(--surface) 32%)}
.fm-card.fav-card:hover{border-color:var(--gold)}
.fm-av-wrap{position:relative;width:36px;height:36px;flex:none}
.fm-av{position:relative;width:36px;height:36px;border-radius:9px;overflow:hidden;display:grid;place-items:center;background:var(--surface-2);color:var(--muted);font-size:13.5px;font-weight:750;box-shadow:inset 0 0 0 1px rgba(255,255,255,.08)}
.fm-av img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;pointer-events:none}
.fm-txt{min-width:0}
.fm-name{font-size:13px;font-weight:650;letter-spacing:-.01em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:1.3}
.fm-meta{display:flex;align-items:center;flex-wrap:nowrap;overflow:hidden;gap:6px;font-size:11px;color:var(--muted);min-height:16px;margin-top:1px}
.fm-meta span{display:inline-flex;align-items:center;gap:3px;white-space:nowrap}
.fm-meta .fm-i{width:11px;height:11px;color:var(--faint)}
.view-tiles .fm-meta .fm-extra,.view-grid .fm-meta .fm-extra{display:none}
.fm-card.ghost-bot .fm-name{color:var(--danger)}
.fm-tick{position:absolute;right:-4px;bottom:-4px;z-index:2;width:17px;height:17px;border-radius:50%;display:grid;place-items:center;background:var(--bg);border:1.5px solid var(--line-strong);color:transparent;opacity:0;transition:opacity .12s}
.fm-tick .fm-i{width:10px;height:10px;stroke-width:3}
.fm-card:hover .fm-tick,.has-selection .fm-tick{opacity:1}
.fm-card.sel{border-color:var(--accent);background:var(--accent-bg);box-shadow:inset 0 0 0 1px var(--accent-line)}
.fm-card.sel .fm-av{box-shadow:0 0 0 1.5px var(--accent)}
.fm-card.sel .fm-tick{opacity:1;background:var(--accent);border-color:var(--bg);color:var(--button-text)}

.view-list .fm-card{grid-template-columns:30px minmax(0,1fr) auto;padding:4px 6px 4px 6px}
.view-list .fm-av-wrap,.view-list .fm-av{width:30px;height:30px;font-size:12px;border-radius:8px}
.view-list .fm-txt{display:flex;align-items:center;gap:14px}
.view-list .fm-name{flex:1;min-width:0}
.view-list .fm-meta{flex:none;margin-top:0}

.fm-acts{display:flex;align-items:center;gap:1px}
.fm-more{width:28px;height:28px;border-radius:8px;display:grid;place-items:center;color:var(--faint);transition:background-color .12s,color .12s}
.fm-more .fm-i{width:16px;height:16px}
.fm-card:hover .fm-more,.fm-more:focus-visible{color:var(--text)}
.fm-more:hover{background:var(--bg);color:var(--text)}
.fm-app.is-reorder .fm-more,.fm-app.is-locating .fm-more{pointer-events:none;opacity:.3}

/* 격자 보기(기본): 첫 화면 폴더 타일과 같은 모양. 그림 위, 이름 아래 */
.view-grid .fm-grid{grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:9px}
.view-grid .fm-grid .fm-card{display:flex;flex-direction:column;align-items:center;gap:7px;padding:12px 7px 10px;border-radius:15px;text-align:center}
.view-grid .fm-grid .fm-av-wrap,.view-grid .fm-grid .fm-av{width:72px;height:72px;border-radius:16px;font-size:24px}
.view-grid .fm-grid .fm-txt{width:100%}
.view-grid .fm-grid .fm-name{font-size:12.5px}
.view-grid .fm-grid .fm-meta{justify-content:center;margin-top:2px}
.view-grid .fm-grid .fm-tick{width:20px;height:20px}
.view-grid .fm-grid .fm-acts{display:contents}
.view-grid .fm-grid .fm-star,.view-grid .fm-grid .fm-more{position:absolute;top:4px;width:26px;height:26px}
.view-grid .fm-grid .fm-star{left:4px}
.view-grid .fm-grid .fm-more{right:4px}
@media (hover:hover){
  .view-grid .fm-grid .fm-more{opacity:0}
  .view-grid .fm-grid .fm-card:hover .fm-more,.view-grid .fm-grid .fm-card:focus-within .fm-more{opacity:1}
}

.fm-main .fm-note{margin:2px 0 14px}
.fm-warn{color:var(--warn)}
.fm-card.failed .fm-name{color:var(--warn)}
.fm-card:focus-visible{outline:2px solid var(--accent-2);outline-offset:1px}
.fm-count{padding:0 10px 0 6px;font-weight:750;font-size:12.5px;color:var(--accent-2);white-space:nowrap;border-radius:8px;min-height:32px}
.fm-count:hover{background:var(--accent-bg)}
.fm-modal.fm-pick-modal{width:min(620px,100%);padding:0;display:flex;flex-direction:column;overflow:hidden}
.fm-pick-modal>*{flex:none}
.fm-pick-search{display:block;max-width:none;margin:12px 16px 0}
.fm-pick-search input{height:38px}
.fm-pick-new{margin-top:6px;border-top:1px solid var(--line);border-radius:0 0 10px 10px;padding-top:10px}
.fm-pick-modal .fm-folders{flex:0 1 auto;min-height:0;max-height:none;overflow:auto;margin:0;padding:14px 16px 18px;overscroll-behavior:contain}
.fm-pick:disabled{opacity:.45;transform:none}
.fm-pick-none{grid-column:1/-1}
.fm-ghost-dest{grid-column:1/-1;font-size:11px;font-weight:650;color:var(--accent-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fm-ghost-dest:empty{display:none}
.fm-link{color:var(--accent-2);font-weight:650;text-decoration:underline;text-underline-offset:2px}
.fm-sheet{display:grid;gap:6px;margin-top:8px}
.fm-sheet .fm-btn{height:44px;justify-content:flex-start}
.fm-cmds{display:flex;flex-wrap:wrap;gap:6px}

/* 선택 막대 */
.fm-app:not(.no-rail) .fm-selbar [data-act="move"]{display:none}
.fm-selbar{position:absolute;left:50%;bottom:18px;z-index:30;display:flex;align-items:center;gap:6px;padding:7px 8px 7px 10px;border-radius:16px;background:var(--surface-2);border:1px solid var(--accent-line);box-shadow:var(--shadow-pop);transform:translate(-50%,140%);opacity:0;visibility:hidden;transition:transform .18s ease,opacity .18s,visibility .18s;max-width:calc(100% - 24px)}
.has-selection .fm-selbar{transform:translate(-50%,0);opacity:1;visibility:visible}
.fm-app.is-reorder .fm-selbar{transform:translate(-50%,140%);opacity:0;visibility:hidden}
.fm-selbar .fm-btn{height:32px}
.fm-selbar .fm-pend{display:none}
.is-pending .fm-selbar .fm-pend{display:inline-flex}
.is-pending .fm-selbar .fm-norm{display:none}

/* 끌어 옮기기 */
.fm-app.is-reorder .fm-card{cursor:grab}
.fm-app.is-reorder .fm-tick{display:none}
.fm-dragging{opacity:.3}
.fm-ghost{position:fixed;z-index:100;pointer-events:none;left:0;top:0;width:200px;display:grid;grid-template-columns:36px minmax(0,1fr);align-items:center;gap:9px;padding:6px 9px 6px 6px;border-radius:12px;background:var(--surface-2);border:1px solid var(--accent);box-shadow:var(--shadow-pop)}
.fm-ghost-count{position:absolute;top:-8px;right:-8px;min-width:24px;height:24px;padding:0 7px;border-radius:12px;display:grid;place-items:center;background:var(--accent);color:var(--button-text);font-size:12px;font-weight:700}
.fm-ghost.nav{width:220px;padding:6px 8px;display:grid;grid-template-columns:28px 1fr;gap:9px;align-items:center}
.fm-drop-before{box-shadow:-4px 0 0 -1px var(--accent)}
.fm-drop-after{box-shadow:4px 0 0 -1px var(--accent)}
.view-list .fm-drop-before,.fm-nav.fm-drop-before{box-shadow:0 -3px 0 -1px var(--accent)}
.view-list .fm-drop-after,.fm-nav.fm-drop-after{box-shadow:0 3px 0 -1px var(--accent)}
.fm-drop-into{background:var(--accent-bg)!important;box-shadow:inset 0 0 0 1.5px var(--accent)}
.fm-grid.fm-drop-into{outline:1.5px dashed var(--accent);outline-offset:4px;box-shadow:none}

/* 알림·대화상자 (시맨틱 토큰으로 4테마 통일) */
.fm-toast{position:fixed;left:50%;bottom:96px;z-index:200;transform:translateX(-50%);display:flex;align-items:center;gap:12px;max-width:min(560px,calc(100vw - 24px));padding:10px 12px 10px 16px;border-radius:13px;background:var(--toast-bg);border:1px solid var(--line-2);color:var(--text);box-shadow:var(--shadow-pop);font-weight:600;animation:fm-in .16s ease}
.fm-toast.error{background:var(--toast-err-bg);border-color:var(--danger-line);color:var(--danger)}
.fm-toast button{padding:5px 10px;border-radius:8px;background:var(--accent-bg);border:1px solid var(--accent-line);color:var(--accent-2);font-weight:700;white-space:nowrap}
.fm-toast button:hover{filter:brightness(1.1)}
body:has(.fm-modal-back) .fm-toast{bottom:auto;top:14px}
@keyframes fm-in{from{opacity:0;transform:translate(-50%,8px)}}

.fm-modal-back{position:fixed;inset:0;z-index:150;display:grid;place-items:center;padding:16px}
/* 창 바깥은 --root-scrim 으로 옅게만 덮는다. 대화상자가 떠도 바깥이 더 어두워지지 않게 이 창 안쪽만 덮는다. */
body:has(.fm-modal-back) .fm-app::after{content:"";position:absolute;inset:0;z-index:140;background:var(--modal-scrim)}
.fm-modal{width:min(440px,100%);max-height:calc(100vh - 32px);overflow:auto;padding:18px;border-radius:18px;background:var(--panel);border:1px solid var(--line-2);box-shadow:var(--shadow-pop)}
.fm-modal h3{display:flex;align-items:center;gap:8px;font-size:16px;font-weight:750;letter-spacing:-.015em;margin-bottom:5px}
.fm-modal h3 .fm-i{color:var(--accent-2);width:18px;height:18px}
.fm-modal-hd{display:flex;align-items:center;gap:10px;padding:14px 14px 11px 18px;border-bottom:1px solid var(--line)}
.fm-modal-hd h3{margin:0}
.fm-modal-hd .fm-x{margin-left:auto}
.fm-modal .fm-desc{color:var(--muted);font-size:12.5px;margin-bottom:14px;white-space:pre-line;line-height:1.5}
.fm-modal .fm-sign-row{display:flex;align-items:center;gap:10px;margin:10px 0 6px}.fm-modal .fm-sign-row>span{flex:none;font-size:12.5px;color:var(--muted)}.fm-modal .fm-sign-row>.fm-field{flex:1;min-width:0}
.fm-modal .fm-field{width:100%;height:40px;padding:0 12px;border-radius:10px;border:1px solid var(--line-2);background:var(--bg);outline:none;transition:border-color .14s,box-shadow .14s}
.fm-modal .fm-field:focus{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-bg)}
.fm-modal-actions{display:flex;justify-content:flex-end;align-items:center;gap:8px;margin-top:16px}
.fm-label{display:block;margin:14px 0 7px;font-size:12px;font-weight:700;color:var(--muted)}
.fm-options{display:grid;grid-template-columns:repeat(3,1fr);gap:7px}
.fm-options.cols4{grid-template-columns:repeat(4,1fr)}
.fm-options.cols2{grid-template-columns:repeat(2,1fr)}
.fm-option{min-height:44px;padding:8px 7px;border-radius:11px;border:1px solid var(--line-2);background:var(--surface);color:var(--text-2);font-weight:600;line-height:1.25;transition:background-color .12s,border-color .12s}
.fm-option small{display:block;font-size:10.5px;font-weight:500;color:var(--muted);margin-top:2px}
.fm-option:hover:not(:disabled){border-color:var(--line-strong);background:var(--surface-2)}
.fm-option.on{border-color:var(--accent);background:var(--accent-bg);color:var(--text)}
.fm-note{margin-top:12px;padding:10px 12px;border-radius:11px;background:var(--info-bg);border:1px solid var(--info-line);color:var(--text-2);font-size:12px;line-height:1.5}
.fm-note.warn{background:var(--warn-bg);border-color:var(--warn-line);color:var(--warn)}
.fm-swatches{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.fm-swatch{height:54px;border-radius:12px;border:2px solid transparent;background:var(--c);color:#fff;font-size:12px;font-weight:650;display:grid;place-items:end start;padding:6px 8px;box-shadow:inset 0 1px 0 rgba(255,255,255,.22)}
.fm-swatch.on{border-color:#fff;box-shadow:0 0 0 2px var(--accent)}
.fm-picker{display:grid;gap:4px;max-height:50vh;overflow:auto;margin:0 -4px;padding:0 4px}
.fm-picker .fm-nav{grid-template-columns:28px minmax(0,1fr) auto}
.fm-report{display:grid;gap:10px}
.fm-report section{padding:10px 12px;border-radius:11px;background:var(--surface);border:1px solid var(--line)}
.fm-report h4{font-size:12.5px;margin-bottom:6px}
.fm-report li{list-style:none;font-size:12px;color:var(--muted);padding:2px 0;word-break:break-all}
.fm-report li b{color:var(--text);font-weight:600}

/* 폴더 그림 고르기 */
.fm-modal.fm-wide{width:min(680px,100%);padding:0;display:flex;flex-direction:column;overflow:hidden}
.fm-ip{display:flex;flex-direction:column;min-height:0;max-height:calc(100vh - 32px)}
.fm-ip-head{display:flex;align-items:center;gap:10px;padding:14px 12px 6px 18px}
.fm-ip-head h3{margin:0}
.fm-ip-head small{color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fm-ip-x{margin-left:auto}
.fm-ip-prev{display:flex;align-items:center;gap:14px;padding:6px 18px 14px;border-bottom:1px solid var(--line)}
.fm-ip-pv{display:flex;flex-direction:column;align-items:center;gap:6px;font-size:11px;color:var(--muted)}
.fm-ip-big{width:96px;height:96px;border-radius:15px;overflow:hidden;background:#fff;border:1px solid var(--line-2);display:grid;place-items:center}
.fm-ip-big.empty{background:var(--surface)}
.fm-ip-big img,.fm-ip-big canvas{width:100%;height:100%;display:block;object-fit:cover}
.fm-ip-big .fm-thumb,.fm-ip-sb .fm-thumb{width:100%;height:100%;border-radius:0}
.fm-ip-big .fm-thumb .fm-i{width:34px;height:34px}
.fm-ip-arrow{color:var(--faint);font-size:20px}
.fm-ip-side{margin-left:auto;display:flex;flex-direction:column;gap:6px;font-size:11px;color:var(--muted)}
.fm-ip-sb{display:flex;gap:6px;padding:6px;border-radius:10px;background:var(--bg);border:1px solid var(--line)}
.fm-ip-sb div{width:58px;height:58px;border-radius:10px;overflow:hidden;background:var(--surface)}
.fm-ip-sb img,.fm-ip-sb canvas{width:100%;height:100%;display:block;object-fit:cover}
.fm-ip-tabs{display:flex;gap:4px;padding:10px 12px 0}
.fm-ip-tabs button{padding:8px 13px;border-radius:9px 9px 0 0;color:var(--muted);font-weight:650}
.fm-ip-tabs button.on{background:var(--surface);color:var(--text)}
.fm-ip-body{margin:0 10px;padding:12px;border-radius:0 12px 12px 12px;background:var(--surface);overflow:auto;flex:1;min-height:240px}
.fm-ip-chips{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}
.fm-ip-chips button{padding:4px 11px;border-radius:999px;border:1px solid var(--line-2);color:var(--muted);font-size:12px;font-weight:600}
.fm-ip-chips button.on{background:var(--accent-bg);border-color:var(--accent);color:var(--text)}
.fm-ip-sec{font-size:12px;color:var(--muted);margin:2px 2px 6px;font-weight:650}
.fm-ip-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(82px,1fr));gap:6px;margin-bottom:12px}
.fm-ip-tile{display:flex;flex-direction:column;align-items:center;gap:4px;padding:6px 3px;border-radius:10px;border:1px solid transparent}
.fm-ip-tile:hover{background:var(--surface-2)}
.fm-ip-tile.on{border-color:var(--accent);background:var(--accent-bg)}
.fm-ip-tile img{width:66px;height:66px;border-radius:10px;background:#fff;display:block}
.fm-ip-tile b{font-size:11.5px;font-weight:600}
.fm-ip-edit{position:sticky;bottom:-12px;z-index:1;display:flex;align-items:center;gap:8px;padding:10px;border-radius:11px;background:var(--bg);border:1px solid var(--line-2);box-shadow:0 -8px 16px var(--surface)}
.fm-ip-edit .fm-field{flex:1;min-width:0;height:36px}
.fm-ip-nm{flex:1;min-width:0}.fm-ip-nm b{display:block}.fm-ip-nm small{color:var(--muted);font-size:11.5px}
.fm-ip-hint{font-size:11.5px;color:var(--muted);margin-top:8px}
.fm-ip-drop{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;height:220px;border:1.5px dashed var(--line-strong);border-radius:14px;color:var(--muted);cursor:pointer;text-align:center;padding:0 16px;transition:border-color .14s,background-color .14s}
.fm-ip-drop:hover,.fm-ip-drop.drag-over{border-color:var(--accent);background:var(--accent-bg);color:var(--text)}
.fm-ip-drop b{color:var(--text)}
.fm-ip-drop .fm-i{width:28px;height:28px;color:var(--accent-2)}
.fm-ip-crop{display:flex;gap:16px;align-items:center;flex-wrap:wrap;justify-content:center}
.fm-ip-cropbox{width:220px;height:220px;border-radius:12px;overflow:hidden;position:relative;background:#000;touch-action:none;cursor:grab;flex:none}
.fm-ip-cropbox img{position:absolute;left:0;top:0;transform-origin:0 0;pointer-events:none;max-width:none}
.fm-ip-cropctl{display:flex;flex-direction:column;gap:10px;color:var(--muted);font-size:12px}
.fm-ip-cropctl label{display:flex;flex-direction:column;gap:4px}
.fm-ip-foot{display:flex;align-items:center;gap:8px;padding:12px 14px;border-top:1px solid var(--line)}

/* 컨텍스트 메뉴 */
.fm-ftile,.fm-nav{-webkit-touch-callout:none}
.fm-ctx{position:fixed;z-index:160;min-width:178px;padding:5px;border-radius:13px;background:var(--surface);border:1px solid var(--line-2);box-shadow:var(--shadow-pop)}
.fm-ctx h4{font-size:11.5px;color:var(--muted);font-weight:650;padding:6px 9px 4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:220px;border-bottom:1px solid var(--line);margin-bottom:3px}
.fm-ctx button{display:flex;align-items:center;gap:9px;width:100%;padding:8px 9px;border-radius:8px;text-align:left;color:var(--text-2);font-weight:550}
.fm-ctx button:hover,.fm-ctx button:focus-visible{background:var(--surface-2);color:var(--text)}
.fm-ctx button.danger{color:var(--danger)}

/* 설정 모달 */
.fm-modal.fm-set-modal{width:min(780px,100%);padding:0;display:flex;flex-direction:column;overflow:hidden}
.fm-set{display:grid;grid-template-columns:196px minmax(0,1fr);min-height:0;flex:1;border-bottom:1px solid var(--line)}
.fm-set-tabs{display:flex;flex-direction:column;gap:3px;padding:10px 8px;background:var(--bg);border-right:1px solid var(--line)}
.fm-set-tabs button{display:flex;align-items:center;gap:10px;min-height:38px;padding:6px 10px;border-radius:10px;text-align:left;color:var(--muted);font-weight:600;transition:background-color .12s,color .12s}
.fm-set-tabs button:hover{background:var(--surface);color:var(--text)}
.fm-set-tabs button.on{background:var(--surface-2);color:var(--text);box-shadow:inset 3px 0 var(--accent)}
.fm-set-body{height:min(60vh,470px);overflow:auto;padding:6px 20px 20px;overscroll-behavior:contain}
.fm-set-body .fm-label:first-child{margin-top:12px;font-size:14px;color:var(--text)}
.fm-set-modal .fm-modal-actions{margin:0;padding:12px 18px;background:var(--bg)}
.fm-set-row{display:flex;align-items:center;gap:12px;flex-wrap:nowrap;padding:9px 0;margin:0;border-top:1px solid var(--line)}
.fm-set-row div{flex:1 1 0;min-width:0}
.fm-set-row>.fm-fav-sort,.fm-set-row>.fm-switch,.fm-set-row>.fm-btn{flex:none;max-width:100%}
.fm-set-row>.fm-fav-sort{margin-left:auto}
.fm-set-row b{display:block;font-size:13px;font-weight:650}
.fm-set-row small{display:block;font-size:11.5px;color:var(--muted);line-height:1.45;margin-top:1px}
.fm-set-row.fm-sub-row{border-top:0;padding:4px 0 4px 52px}
.fm-set-row+.fm-chips{margin-top:2px}
.fm-side-set{display:grid;grid-template-columns:minmax(0,1fr) 172px;gap:20px}
.fm-side-set aside{position:sticky;top:12px;align-self:start;display:grid;gap:8px;justify-items:center;padding:12px 8px;border-radius:12px;background:var(--bg);border:1px solid var(--line)}
.fm-side-set aside>b{font-size:12px;color:var(--muted)}
.fm-side-set aside>small{font-size:11.5px;color:var(--muted)}
.fm-side-set .fm-cols{margin-top:7px}
.fm-side-set .fm-sidebar-decor+.fm-note{margin-top:12px}
.fm-sbp{--s:min(38px,calc((152px - (var(--n) - 1) * 6px) / var(--n)));display:grid;grid-template-columns:repeat(var(--n),var(--s));gap:6px;align-content:start;justify-content:center;width:100%;height:300px;overflow:hidden}
.fm-sbp-i>*{width:100%!important;height:100%!important}
.fm-sbp-i{display:block;width:100%;aspect-ratio:1}
.fm-sbp-in{grid-column:1/-1;justify-self:center;display:grid;grid-template-columns:repeat(var(--m),min(34px,calc((140px - (var(--m) - 1) * 5px) / var(--m))));gap:5px;padding:5px;border-radius:9px;border:1px solid var(--line-strong);background:var(--surface)}
.fm-sbp.flat .fm-sbp-in{border-color:transparent}
.fm-sbp .fm-av,.fm-sbp .fm-thumb{border-radius:8px}
.fm-count-note{color:var(--muted);font-size:11.5px}
.fm-set-body .fm-note{margin:0 0 12px}

@media (max-width:760px){
  .fm-only-mobile{display:inline!important}
  .fm-only-desktop{display:none}
  .fm-root{padding:0}
  .fm-app{width:100%;height:100%;border-radius:0;border:0}
  .fm-top{gap:0;padding:0 4px 0 12px}
  .fm-top .fm-btn{height:44px;min-width:40px}
  .fm-top .fm-icon{width:40px}
  .fm-logo{margin-right:9px}
  .fm-brand{margin-left:8px}
  .fm-brand .fm-ver:not(.new){display:none}
  .fm-head,.is-home .fm-head{flex:1 1 auto;gap:8px}
  .fm-head-text{display:block}
  .fm-head-text h2{font-size:16px;line-height:1.25}
  .fm-head-text p{font-size:11.5px}
  .fm-app:not(.is-home) [data-act="settings"]{display:none}
  [data-act="undo-top"]:disabled{display:none}
  .fm-top .fm-search-open{display:inline-flex}
  .fm-tidy-btn{position:relative;padding:0;width:40px;justify-content:center;background:none!important;border-color:transparent!important;box-shadow:none;color:var(--muted)}
  .fm-tidy-btn .fm-text{display:none}
  .fm-tidy-btn em{position:absolute;top:4px;right:1px;min-width:16px;height:16px;padding:0 4px;font-size:10px}
  .is-tidy .fm-top :is(.fm-search-open,.fm-tidy-btn){display:none}
  .fm-top .fm-search{display:none}
  .is-search .fm-top .fm-search{display:block;flex:1;max-width:none;margin:0 4px}
  .is-search .fm-top :is(.fm-logo,.fm-brand,.fm-head-text,.fm-thumb,.fm-search-open,.fm-tidy-btn,[data-act="undo-top"],[data-act="settings"]){display:none}
  .fm-app.is-search .fm-top .fm-head{flex:none}
  .fm-top .fm-search input{height:40px;padding-right:38px;font-size:16px}
  .fm-kbd{display:none!important}
  .is-search .fm-search-clear{display:grid;width:32px;height:32px;right:4px;background:none}
  .fm-busy span,.fm-loading:not(.warn) span{display:none}
  .fm-busy,.fm-loading{padding:0 5px}
  .fm-body{grid-template-columns:minmax(0,1fr)}
  .fm-rail-col{display:none}
  .fm-banner,.fm-pend-banner{padding:8px 12px}
  .fm-filterbar{flex-wrap:nowrap;align-items:center;gap:6px;overflow-x:auto;padding:9px 12px 5px;scrollbar-width:none}
  .fm-filterbar::-webkit-scrollbar{display:none}
  .fm-bar-l,.fm-bar-r{flex:none;flex-wrap:nowrap}
  .fm-bar-l:empty{display:none}
  .fm-bar-r{margin-left:0}
  .fm-bar-r .fm-btn,.fm-qchip,.fm-fchip,.fm-sel select,.fm-save-order{height:38px}
  .fm-sel select{font-size:16px;font-weight:500}
  .fm-selbar [data-act="invert"]{display:none!important}
  .fm-touch{display:inline-flex}
  .fm-seg{display:none}
  .fm-scroll{padding:8px 12px 130px}
  .fm-grid{grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:6px}
  .fm-folders{grid-template-columns:repeat(auto-fill,minmax(82px,1fr));gap:6px}
  .fm-ftile{padding:8px 4px 7px;gap:5px;border-radius:13px}
  .fm-ftile .fm-thumb{width:52px;height:52px;border-radius:13px}
  .fm-ftile .fm-thumb.fm-ini{font-size:20px}
  .fm-ftile-more{display:none}
  .fm-more{width:44px;height:44px}
  .fm-app .fm-selbar [data-act="move"]{display:inline-flex!important;flex:1;justify-content:center}
  .is-pending .fm-selbar [data-act="move"]{display:none!important}
  .fm-selbar{left:10px;right:10px;bottom:10px;transform:translateY(160%);max-width:none;flex-wrap:wrap;gap:5px}
  .fm-selbar .fm-btn{height:44px}
  .fm-selbar .fm-btn:not([data-act="move"]) .fm-text{display:none}
  .fm-selbar .fm-btn:not(.primary):not([data-act="unhide"]):not([data-act="pending-cancel"]){width:44px;padding:0;justify-content:center}
  .has-selection .fm-selbar{transform:none}
  .fm-app.is-reorder .fm-selbar{transform:translateY(160%);opacity:0;visibility:hidden}
  .fm-selbar .fm-count{padding:0 4px}
  .fm-selbar [data-act="unhide"]{order:9;flex:1 1 100%;height:36px;justify-content:center}
  .fm-toast{bottom:84px;width:max-content}
  .fm-modal-back:has(.fm-pick-modal){padding:0;place-items:end stretch}
  .fm-modal.fm-pick-modal{width:100%;max-height:82vh;border-radius:18px 18px 0 0;border-width:1px 0 0}
  .fm-pick-search input{height:44px;font-size:16px}
  .fm-side-set{grid-template-columns:minmax(0,1fr)}
  .fm-side-set aside{position:static;order:-1;justify-self:stretch}
  .fm-sbp{height:150px}
}
@media (max-width:640px){
  .fm-set{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr)}
  .fm-set-tabs{flex-direction:row;overflow-x:auto;border-right:0;border-bottom:1px solid var(--line);padding:8px 10px;scrollbar-width:none}
  .fm-set-tabs::-webkit-scrollbar{display:none}
  .fm-set-tabs button{flex:none;white-space:nowrap;min-height:34px}
  .fm-set-tabs button.on{box-shadow:inset 0 0 0 1px var(--accent);background:var(--accent-bg)}
  .fm-set-tabs button .fm-i{display:none}
  .fm-set-body{height:auto;max-height:none;flex:1;padding:6px 14px 16px}
  .fm-modal.fm-set-modal{height:100%}
  .fm-set-row.fm-sub-row{padding-left:14px}
}
@media (max-width:560px){
  .fm-grid,.view-list .fm-grid{grid-template-columns:minmax(0,1fr);gap:6px}
  .view-tiles .fm-card{grid-template-columns:40px minmax(0,1fr) auto;padding:7px 4px 7px 7px}
  .view-tiles .fm-av-wrap,.view-tiles .fm-av{width:40px;height:40px;border-radius:10px}
  .view-tiles .fm-name{font-size:13.5px}
  .view-tiles .fm-meta{font-size:11.5px}
  .fm-card.fm-drop-before{box-shadow:0 -3px 0 -1px var(--accent)}
  .fm-card.fm-drop-after{box-shadow:0 3px 0 -1px var(--accent)}
  .fm-modal-back:has(.fm-wide){padding:0}
  .fm-modal.fm-wide{width:100%;height:100%;max-height:none;border-radius:0;border:0}
  .fm-ip{max-height:none;height:100%}
  .fm-ip-side{display:none}
  .fm-ip-big{width:80px;height:80px}
  .fm-ip-grid{grid-template-columns:repeat(4,minmax(0,1fr))}
  .fm-ip-tile img{width:100%;height:auto;aspect-ratio:1}
  .fm-ip-body{margin:0 8px}
}
@media (max-width:560px){
  .view-grid .fm-grid{grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px}
  .view-grid .fm-grid .fm-card{padding:12px 6px 9px}
  .view-grid .fm-grid .fm-av-wrap,.view-grid .fm-grid .fm-av{width:62px;height:62px}
  .view-grid .fm-grid .fm-star{left:0;top:2px}
  .view-grid .fm-grid .fm-more{right:0;top:2px}
  .view-grid .fm-card.fm-drop-before{box-shadow:-4px 0 0 -1px var(--accent)}
  .view-grid .fm-card.fm-drop-after{box-shadow:4px 0 0 -1px var(--accent)}
}
@media (max-width:480px){
  .fm-folders{grid-template-columns:repeat(4,minmax(0,1fr))}
}
`;

// ── src/ui/dialogs.js ──
// 알림과 대화상자.

let toastTimer = null;

function toast(message, opts = {}) {
  document.querySelector('.fm-toast')?.remove();
  clearTimeout(toastTimer);
  const el = document.createElement('div');
  el.className = 'fm-toast' + (opts.error ? ' error' : '');
  el.setAttribute('role', 'status');
  const text = document.createElement('span');
  text.textContent = message;
  el.append(text);
  if (opts.action) {
    const btn = document.createElement('button');
    btn.textContent = opts.action.label;
    btn.onclick = () => { el.remove(); opts.action.run(); };
    el.append(btn);
  }
  document.body.append(el);
  toastTimer = setTimeout(() => el.remove(), opts.ms || (opts.action ? 7000 : opts.error ? 4500 : 2400));
}

function toastError(err) {
  toast(errorText(err), { error: true });
}

// body 는 HTML 문자열. setup(modal, close) 에서 이벤트를 단다.
// 열려 있는 동안 뒤 화면은 inert, Tab 은 창 안에서만 돌고, 닫으면 연 버튼으로 포커스를 돌려준다.
function openModal(html, setup, { tool = false } = {}) {
  // 정리 도구는 정리 센터 오른쪽 칸에 그린다(tidy.js).
  if (tool && ui.app && ui.view === VIEW_TIDY) return mountPane(html, setup);
  const opener = document.activeElement;
  const app = document.querySelector('.fm-root');
  const back = document.createElement('div');
  back.className = 'fm-modal-back';
  back.innerHTML = `<div class="fm-modal" role="dialog" aria-modal="true" aria-labelledby="fm-dialog-title">${html}</div>`;
  const modal = back.firstElementChild;
  if (!modal.querySelector('#fm-dialog-title')) modal.querySelector('h3')?.setAttribute('id', 'fm-dialog-title');
  let closed = false;
  const close = (value) => {
    if (closed) return;
    closed = true;
    back.remove();
    document.removeEventListener('keydown', onKey, true);
    if (app && !document.querySelector('.fm-modal-back')) app.inert = false;
    try { if (opener && opener.isConnected) opener.focus(); } catch {}
    modal.dispatchEvent(new CustomEvent('fm-close', { detail: value }));
  };
  const onKey = (e) => {
    // 창 위에 창이 열려 있으면 맨 위 창만 키를 받는다(Esc 한 번에 둘 다 닫히지 않게).
    const backs = document.querySelectorAll('.fm-modal-back');
    if (backs[backs.length - 1] !== back) return;
    if (e.key === 'Escape') { e.stopPropagation(); close(null); return; }
    if (e.key !== 'Tab') return;
    const items = [...modal.querySelectorAll('button:not([disabled]):not([hidden]), input:not([hidden]), [tabindex="0"]')].filter((el) => el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  back.addEventListener('pointerdown', (e) => { if (e.target === back) close(null); });
  document.addEventListener('keydown', onKey, true);
  document.body.append(back);
  if (app) app.inert = true;
  setup(modal, close);
  if (!modal.contains(document.activeElement)) setTimeout(() => { if (!modal.contains(document.activeElement)) modal.querySelector('.primary, button:not([disabled])')?.focus(); }, 0);
  return new Promise((resolve) => modal.addEventListener('fm-close', (e) => resolve(e.detail)));
}

// 목록을 다시 그려도 키보드 포커스·스크롤을 지킨다. 포커스는 같은 data-* 속성을 가진 요소로 돌려준다.
function rerender(box, html) {
  const a = document.activeElement;
  let sel = null;
  if (a && box.contains(a)) {
    const attrs = [...a.attributes].filter((x) => x.name.startsWith('data-'));
    if (attrs.length) sel = attrs.map((x) => `[${x.name}="${CSS.escape(x.value)}"]`).join('');
  }
  const top = box.scrollTop;
  box.innerHTML = html;
  box.scrollTop = top;
  if (!sel) return;
  // 포커스가 있던 줄이 사라졌으면 목록의 첫 버튼, 그것도 없으면 창의 닫기·확인 버튼으로.
  const next = box.querySelector(sel) || box.querySelector('button:not([disabled])') || box.closest('.fm-modal')?.querySelector('[data-x], .primary');
  next?.focus({ preventScroll: true });
}

function askText(title, { value = '', placeholder = '', confirm = '확인', desc = '' } = {}) {
  return openModal(
    `<h3 id="fm-dialog-title">${esc(title)}</h3>${desc ? `<p class="fm-desc">${esc(desc)}</p>` : '<div style="height:10px"></div>'}
     <input class="fm-field" maxlength="80" placeholder="${esc(placeholder)}" value="${esc(value)}">
     <div class="fm-modal-actions"><button class="fm-btn" data-x>취소</button><button class="fm-btn primary" data-ok>${esc(confirm)}</button></div>`,
    (modal, close) => {
      const input = modal.querySelector('input');
      const ok = () => { const v = input.value.trim(); if (v) close(v); else input.focus(); };
      modal.querySelector('[data-x]').onclick = () => close(null);
      modal.querySelector('[data-ok]').onclick = ok;
      input.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); ok(); } };
      setTimeout(() => { input.focus(); input.select(); }, 0);
    },
  );
}

function askConfirm(title, desc, { confirm = '확인', danger = false } = {}) {
  return openModal(
    `<h3 id="fm-dialog-title">${esc(title)}</h3><p class="fm-desc">${esc(desc)}</p>
     <div class="fm-modal-actions"><button class="fm-btn" data-x>취소</button><button class="fm-btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(confirm)}</button></div>`,
    (modal, close) => {
      modal.querySelector('[data-x]').onclick = () => close(false);
      const ok = modal.querySelector('[data-ok]');
      ok.onclick = () => close(true);
      setTimeout(() => ok.focus(), 0);
    },
  ).then((v) => v === true);
}

// ── src/ui/templates-data.js ──
// scripts/build-templates.py 가 만든다. 직접 고치지 말 것.
// 폴더 그림 템플릿 목록: 이름·분류·종이 위치(512 기준 비율)·96px 섬네일.
const TEMPLATES = [{"slug": "fantasy", "name": "판타지", "cat": "장르", "signs": [[0.1719, 0.668, 0.8281, 0.9414]], "thumb": "data:image/webp;base64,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"}, {"slug": "modern", "name": "현대물", "cat": "장르", "signs": [[0.5527, 0.1562, 0.916, 0.9062]], "thumb": "data:image/webp;base64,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"}, {"slug": "sf", "name": "SF", "cat": "장르", "signs": [[0.5059, 0.5117, 0.8691, 0.9355]], "thumb": "data:image/webp;base64,UklGRiAHAABXRUJQVlA4IBQHAABwHgCdASpgAGAAPpU6l0gloyIhLjj9mLASiWMAyujei+mKtAd7U/l19v5x2Oe0n6y/r+HeVKgA/N/7L33ep3381tGgH/L/736PGf9619g/9ct9ac92Lt5UssSxNWV2wMLQumGJtC60E1uKPENFo7jfANgnMVcZSuAhfm4p6FUuq3XCFCthyFM6RKw87ZMmIbQmZOYnr/jiVaGLB187NiS7rn91DUS6QRzG16CwGx5qU1XEYe4zxVK578L65z6U7q6+CPLkzF+wqGC3OFkHK6QxEN39SJtcTKPVytVwX+jfJqfHoQpVoZzg0uRISrFxD4q4HpMLbfUBZJIRCoAA/v12cIGjWypGA/Xd0ZatTShPPNBFbrUjBqZ8gJv8RaHWfgmNkjkKf31tR5dw9fppCYdqXCWin/dV3O0ubGNB9pS1BmHPVi3kJQQSQDQD957Fxy5WjsQeO6o5tZjoEGb8/NB4lfk3rOfPjkuhTCFG27XPspIrqg+FAm6pOeA+8TAxapSEluM3okwQxDL1cIhPmNoJs6ZSbGBB5eKSqcwU0hhoF2b/ooPFFtB0tyCWvm97kyC4UsVYLteEdqfSBmHlALrvCQN0WWv95FakEHG8wFN+ZqTq//CptJexNmCK1sSkk/Xuy+of619HWT4vAymED4OMmfs230VbxOANxNE96Wue3KCv6NM60rUJ9R5XPfCQZYQvxfSDTLAD0SvdGM3Id9+vbu/focUhxQRY4GAGe6V+KPAxYMoOdIzzlawL2BrovSmq2dTJz63AfusODE3HVMEQpafbNKt+E7uKzS45p1mwic5C250+1KRwYcHsRIBvaosnD9u11pztYZkkhpO6PazlamFo7iIJyTWMrpLwMEOfdX3Rh5lbIIBeidkCSDx/He0bIuOEKDVvfmgtL9KpL9LuCR6dFgfX0XCDhZnOGHYiIhyRrLJwsi6zDaPEX7AdEusBmvw+TKTL6mg6NGUPjV5N8of2G9/n9/OJun4tf+Kni9fL+6LZ2s4POBOYlqHi0R6ys1wl2gpqGFn8U66tSR/+GTzVgocK4+YhKjgZrk4hQjp3xtILLmJ1b3LUvmhPQtIC5QV9AYv8M/a9RORwtG94TEDLi/8j4tnfI5X/LfawiP4QogE1Sqk/E6ZZeFqVrRtf3W2I4NY/1pqzeNiZHeXAv6fKUFxPvu4X7e8AMb2Di18w1+eR2231ohBbAPb6BAQrTO6TLtJxuGYE8kZv2zFo6CIBlTxum4O/unJsE8ZkSQr7Tu8OHGaFrDJwCmn9SRZ+6X4wBdsYrVAdNHDhWnkvabgUE6/CQG6y5wWqjBM5iGlbWVqt5/RTy3pkWFvwe12DMCK2U7cUz89pZtxSOSKtg33wE+wpzf1QWOyK/b1V1H071KlA8UmGsRrRA/XwMGrC7Gidq5QIRIx9c/ye8WOiNzMUJTCt7yd/W994xQh+7U9Rp96dcrqbrQtXqA/NO7jqQeyMI8IzpokgYtQajlMABEvxb4GrhOWx9cMiSi1wn1+ecubaA8qlz03YIkX1PmdFUFCXLMG8OO8R67w+xgFvcJ12uUgOr4UkpELd+N6OKH/xi/PsjZ7R6EVYw8QLWfj0/3LzW3CGbt83oglvr2Xb8kS2wsuE1OUg+mR1Ch3ZlfFX8LRfmn+o5/OvjGkh3P/Hj3N2M5Im91kDe+jN3ZTBXfP3aiBxPb9HsHVcKOsbMRheurA7wXrZtuebfHV4A2dmBjr5pO/isZW6HaadxnnIUnujs0SSp4oYK2BoDo7b4tbdLwFCdsse8E61bkwZHyM8swppXLt+Cb5Wt5yckVBMeNzUNCpdyw5V43n26rdfi++8P8LF2aLPPgpeqIG7+RFzjOcKH0PncqIWi57uhjtsBE6ghc7txbjJ1mSzI0Z0zwoA+tEg3yHxJ4OuOXRJPfrxXb2cgWfwQbGgl9P+yw/QM9a02fII/8LDM94SaubA5eVpCnzmArtGmUlMT+Dy5Usw99uM68LnSZTxCnB666yN5RjXAW/mqPXN8jg/7xPOyBRHvjyFRnRnyuZ2UZ58jLg2BPPZgEICmjB1Zz4xtYZezvuQSrFGrmevDxtrcpmb3BYMfe43R9uonhhcEGohWGA3WPtHA7LRR8qOql5XrJUa2LjGfkb5taALZxjQwLu7fQmtj7R6xeNakB5C1uNIiDiir/aYrKXBF+KTbUSVw1mKvtu4/Y/OEaqmKmozrkVdZhYwSqxuXAGUC3t47m29n2dChg24jna0H54hDAQzSXDfmUXKHrMHhMPESW8/WQFmtGnnGZ7wlRL3USk/PsBP+hqdd19edBODJd0ojfxYtfQgvO+jfNgVu0/ajPrJJxFtdpa9CIsBpXQIie3PqJgeoG6b6j4r/jcX+TOEb2BHd+XZJ6r/sbDtBQN/i+ww69EqjOswAAA="}, {"slug": "wuxia", "name": "무협", "cat": "장르", "signs": [[0.084, 0.1758, 0.3711, 0.832]], "thumb": "data:image/webp;base64,UklGRgwJAABXRUJQVlA4IAAJAABwJQCdASpgAGAAPpU6lkgloyIhMdc8+LASiUAZmQqXeh9fSptyrtE3or/SYJftT/i/0z+f/K/knRI+yv97/b/RHv74AXsj/RfMByUIAPzH+tf7Tw6NUTwZ5qXpX/m/Df+0+oB+cf139jP/r8yX1J7BX84/tn/Y4I1z0XQn3cT2QqCpt7VUnr1B+PLw7/eba5wGyZutaUtZtagdznSAz9Gf84az5DabPRIpPI1JvS489E7u+3vG8r6QC+G18tzRw9YcSzccI9T5bLluiKcWXSp8bg69oyEcUyCVprHYwqIl0YEjsfpSx43AKGPONldaB7uH49fy63N0yHjkMY1tGW3gKZagIZfDjNfKLZjQQ4xYGrdingi/8Z4kkSYpNjFe5AaGXwzal6/+euooeRFCDQbMdyEAAAD+/XZwYU7nNukspP2xvlL1JOLYouNfepb1ZNPe7GNoDYlLK77pWtQtbwIzf7x26MpfbzIofBfWBypvjCHfgZpqVVGJylgeDL5mzO1zGSNndt2dTELvJhrkdujKi5Hd+IAda+y1JP/Atin04VL4hAbkCX5hlUbMeWftGMAI/rKXb61BAjzXjj8I3AyAm5YWXr9NdqvsoYKlS/kT/TQqXQGaiMKZkWumYz2e1sLl0xsX7Sto2mdYjxxBFRtg0L/0ZTJj1lXTI6HWTntabcAjVmtSHq5omjpjPt2K+iJkDC+UgXl/vQ5RWhzHEX8eygkeaqwte4/Ge8ygQBkBHOOgZxVHG7oDPdB8DxKL4LNmrbd4IlnvO3x2bgrnPWL2b21sUr11s2toUscu6oA8J5LinLdgrEfS9FAk7maoiK9fDJnO6f9xyxruHaI8lec90MT4my7E7aLWTOWEI6Q/7yqvDQ7LkW+IxageQFPk4mUVSgFbIBhPVFVyobjNbRUlN7MYgnUPeGKS2rWpWoR7ZlhxIAah5RZsy+y56PP2gkdj4JG6LslIQvUYMIFt+KIi0MtXReq+icgVpnZjXfw0xK3a1/DcVFDQ0aBCHnI4njYmpu4xhr/GTDVhd2uznK168BWeWcngfP/5pNsT1l3rvhxTr6H3qTHZoJ3XnEd9P86pm6eEktyDRGeYB/+6xX9owbhDS19XQLcvjyNlC/iVb/cvoFVAsx3cBVt9H/6pngYLedh1zLQTpE8qlUdcho+pN5rtldA6+cujvzATj1fVstQX0DjJ8XAItLnVDxwYgST2HwTlg43Bp4P1cflLAlBQR+Vl5hj83k8A9d8YOz1PQl2UBkfvaGySdb7ntDLH09VFJT2VHkfTK8LtnY2jYysAMxA3sCV8ndilYbqzFs4HDWLlV4GxiiAVrDpoDNFj/2Tx3YW1fjRte0shgEuCrKDq38hFeR7cZnTLNNxEgj01zZtnAVOvIKBwwCyw+B/pC/0bEgBE8oMPPaRA9bHxFMpOFQ5STW5pJAWhZPYIsOWX5buQ2Wfmuu26+OSMh9LA2mRNA2LKdcFSzM8NIJj5AIY/VYrWokpYHXl+wdstNzk62EDnF16UhsKEV5UKnKp4vM/YsEs2nJBN45KOx8+YnAkrJGs3nM7uv0php2U8qQJ0Kbnpb5r8AeoC+KBLHpwzfyGrcpx37RwHFJNn/i9Kh/e2vQ+KaIwT4qkc3u9O6BtE23PQQ88XBZCcoc14cQK9z2mkjy7iyX2UInC927W1tP/anhidzzc3kYsF9RC7Pk7/Om4sPPXmV1pYKNfn+Q9EfX3SMq7Xi7ci0kTISl7EW/I2oh7IUxGrm27Jfpa3qJvbCuXBFPJ/rlwYLu8toVTFXWgffm9sFvFKCuzU7aZwWbMwVHdImzhX6EYjhHaQ0mUbGzcyLQlGYHcz1UEc9xbiqCvptJEdgpYw/Eo4QTP6FIt3/mZMbCrvCwX4TodW57HlctR3ZjoKCHN/o8vu/sc5SKKRaESxy5n/eWih2tukX/v6CTiaAo3OG/7fvdIBrVOYYm3BR6shv9dlnYPM02v7yqSrNvgvqdjWbdnT/VTKJWJHOqxSGsQyI+L1Yly8jOOP3P2ijETJcMm6lf4avpLvC9M8fYar6UfdUlV+1ripQ7kK/dSRjV3f+53GRQSfA8g1EXoglhCv/dCs2abyMN5XTyGdVfyb0C3J56Fs3tZe7sLMTq+yb/RcgApVKm2SM+4cG/kqpLWbvklmbgbLupUKAIOEM+z4FJXdATrqOHVCz/hcv3/4QGOqMLD4gZELeqXwYkedq00NDxDuh74ReIsBtRupi/lfAB9oFBJczQi07vPFcebJsbS5u77tCNi59FM+hi1b790qeRC55c5bSnlUgaaXI88zFkOLG/oQdhA8Y01N9n/H0yYqrr+CbB5XtFOlbN80N6ZDkBa8ZkLuS8w0e0VrQ9Ecjqzyz38YJtqakveNQHj4lsvnHmN10VXAuf/Y4bkRYNPA6cp87CINfPs3khp8npkXCcGQOOCRL9F8o3CluIxDzfMmX3S6BnxNmWxPm6BzPtWpsnW82Yuf/a1TLDIaxsRPoucBGiiIIcbQo2awuz844HcfqoddgamqAJOSkdLDPOy1oq2vwHwSyWJ/Zyd+6XkSP0iG7Z/7qCaMdjqTmY0WhRK49Jc8MHYoxcDT+lUq9W4PwP/rzBeCo80wJg/ToSxlhjyOtTwBQg14Sx7lJ+J7LxfvUaho9u9CM3eofPpJxLBTL/XnU3RGCDZ5F5chVo303UnIjz3f/kFy/yqaDBhb0RFJQkL49exKJeaYqBH6/lB6j7Fp/S/vKCfv9TJz1HONz7x/KEjpZ7+VY1VvXmSlWegRF39S831qoQ9f1fvsEyP0J0Yuyr2sclYoqmr3d7vH5TuZN3ENQw/SegCzDXtrvhv90D1jEtuZQPx19LA9jcSfAlCfnryGqbFN3azzEgmL6fLSRzn6hneAbScUzJYlYsu2h+mBrkMPqLg03VzD388ksVYsIxKfBhW7fmswwZSx2XnPkLKo2bB9g6txxMCcA70NiZ2VRCcHcJDbvwEkeUPLO2Cvgz4wSknFCze2J4F+LK2eORkKTDvISWvgiGVrb12NPWw+7v3S6Mu3hDyHx0VcE9DjL8AA+bIAAAA="}, {"slug": "romance", "name": "로맨스", "cat": "장르", "signs": [[0.1152, 0.6387, 0.8789, 0.9395]], "thumb": "data:image/webp;base64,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"}, {"slug": "school", "name": "학원물", "cat": "장르", "signs": [[0.5625, 0.1973, 0.9199, 0.9102]], "thumb": "data:image/webp;base64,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"}, {"slug": "daily", "name": "일상", "cat": "장르", "signs": [[0.4922, 0.4629, 0.9141, 0.9219]], "thumb": "data:image/webp;base64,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"}, {"slug": "horror", "name": "호러", "cat": "장르", "signs": [[0.25, 0.4902, 0.8457, 0.7734]], "thumb": "data:image/webp;base64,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"}, {"slug": "mystery", "name": "추리", "cat": "장르", "signs": [[0.5234, 0.5195, 0.916, 0.9277]], "thumb": "data:image/webp;base64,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"}, {"slug": "isekai", "name": "이세계", "cat": "장르", "signs": [[0.1523, 0.5117, 0.8281, 0.75]], "thumb": "data:image/webp;base64,UklGRjYIAABXRUJQVlA4ICoIAAAQIgCdASpgAGAAPpU+mEglo6IhLjn8YLASiWYAzBAmsNvrx3YXm3Y3JO8ibyjXmP3zwb8kPtzOdxt9U2ov2b/ufMbvf+GmoF7G3akAH57/We+s1RPBfmu8Vd597BX8y/v//L9UvPv9P+wZ+uTBhmZFU/+Dufsko3xXFEVXeoV7d3rVzPT+/o6JhI6ARjwWkReHVYKO94vyyM/XTGuDUGw3PJowdvnTjd5n1UHshKVZPB31TtXA8D32LSGifXMvbhPu4LiO9Yy+TNjKKdTy/uDL4jJQdn/gAVrQaij6sgjGV12+1bzGlHaSkbKA7VmtBaIn2VKv8/0SwZ+TrXAfhjQRvmJj6tcujIYxVPhSJ5SqhVzqcJJc1RUgAAD+/XZxq9Z4VQgYG6A0D75O39sCAjL6FkS4I0JcFJHeeo0iTVqTQEWquG38zIar8lZyrRVzsFNegtNic8XM6tirl0mfe7nrbcplqMc9Nf1HEo9pwLx7OOcy4hZtGx3Qa5dNF305WlCVC5kZwGSjxKbgJpjlIdJoQKC0PiJKPb7lD3gWMPU4dmhfZd+hnGaLIsDlIssD6LrWe39U6o0rEo///pvNwfYA3P78tLqW8xsOMcWlZzmrT1+S6vCf1vHgfMAZjZfK2dr0noBGlDAEI+HGl0+txl+kPPmCvxBc5TpUMx2FwrLG8WwcDZVy3MOTe5vnkI9usKpBYRsPo3lqkMMq5sU9FWFoyZqOiw4LcO8ZW6Wx1Z8IUFIii9yFnT2Fd4I4KbLxBB7wyZJMNKVQ31h2+M+5uKjQlbmIviMbl4nNoZSNKgXJe+dpsO8pBgpsB/3W5uabVgdRUt/sCnwfzff1l7gnN0KzXylMc7Wn53M2oWiZRpZXuSxPHKmO3RJYxT49S3Esu86eUekrQV/YbQ6NJisr/mFVA1Z41mOapsOCZkDza39IU8nB9CLRls2+JEHMrR+d74FVFTkIutZRuxBsQ+w+rI9tVc/9ys0oATlcsp8UTU3X5N23w2pdPv9quB7/MwvZkYiOqvCelW3OuYvqSqmqVB7HuOUjXnuYgL+B2s7c8O7e+JCUQemdzSwJ9qtiLKZ6dygdOtgDp/F+YZzlAmqOlgf1oolY0OJZk0Dzx/k/+PaRo4OFXCR9ASH717nFVJlZg+lBNHjZdIe6S6g9U+/aohb8C8C0tdwnQUw+fRm6CLDhhMC5A2NoOesVqNq1smaxmBFT/T4A/BJxmlOeN577Y4q1A3vpFuIJdHAZHhBio6Va/vx624MfsvfC76in+9hNZ/da4p8lasETGCP/d52qGqeH+chahRlyobGdQ69FfmgijR0zpGvYfOKjX0H9g/D87xCFuz0Inz59t5GlwjMrPwP6Eqrf/Ffv38opNmconBRVikdXQ8Z6GX1hvbzF+Jfp/mBgv42pN34nUZE9L/szXYEP2x4wGj6i6Y4rwp6MNs8FB9cDO/2lUV+Xk+C1dSu5jAgvzc2RLDjoII1edFR1hOpYahf+NRBZzZXuFguzLxLoekyy4q2FdlbwlAxDdgrFpBgJZRKU/+x5G+OY9S9W2c7q7bs4Px0j1Rzy5cCxgHT2hfyDpaLdqUQKUnsJDd1VbrO59CTZUWCkBvKW+cfkDSom7cu90WCerirHYFLDIHOj5dwgGGGRu4iZG07F4RCK+8okx5MRAYqFM7TugYYEwQQ4gJZgh15AfG8BDIB9TOTbQPJgJgRrVatLCfWHu8Yngix/KFJx0b2g8A7zsBh/a4rqx1zLdOIBpfrLTuovIN3XIm10UcDykxq5vPQ3ZoBUBp/KR+6odBngM84NsSrECqC83hxUJE48VS+c1v3qrEYM9bhH6AyLQNuTntZFk2tJviPBQGMuT7oKjNGJWEnymcPOBEdKCCb7a04DuL9Rv/k2xiFsudxTFyDhJ4yFcqFBrmlJfDbUUX/ih3j/CnzkFmckwRWNA4VZKZJ2KcLPZ4Y/cgkdf21wS7YAIvuQ39kjizzltC0mAyBpjf+7cFnfQ+4+Q/UdNzOMPZdxjSk6fY8X3H96pTIac3VzHUtaN0FCYM2h86OQOCI0ampWf6dcGfTuT0BpQFuF8DVT2louyfgc7UYXu0WNye1CSSo7Znevr+sua86LbOB87fAdcgaBLm0AKLj/QLRaWRkRe4qTs2g+jTaIG22epXd5PIFBnkCsi6Gbsv3juEMIhrN1GfEEbls9ShO2RCe7tzTGtbODtFA+AvBA3lC01qnzkLh7LYeWzGQ8nfyKJSWL8eTDXD399/RWtwA6Vmew5Ggf5RgVaGj9OGE/z1GnhysSRXZq/6dmYiQ6gLI/xVYaNmgKiXK8mLUhS1SGBshvFb0rnentX74yDS/W4jbF1Kc2prqW+FAPzLilns38/PU6jQtpoAqw+pnMj9idvFjY91O0eE/kk/al72J1WlGLH1mczCMS2rJ+5AvBtG/xcWEH6uZPz13+Yg55hGDbRmdvxZ4hKGh0UpsG2KR9cg62KCOuZz1pE5WBPzzDyEOJNIBotAeL16hd6Feij0r8wFXH8B/HMMYiPqZC9JesE5ZWQr9eFzSPVRl+JImenpf2QZlvQ4nQLG+qHzi3zx2gf1YibaKvktbTC6NECEmSERvIbWa8RelkvzJvP3jwogrlQnvDGCZ74pgk4O/TQVedfVkomLdGNztK35nbMgcHdvZjVIsSAexIfvd5RB44Ji6KSgSZE/hKd63Fikjp5n+yHf4DHfaZcz3rgyfTqnTjzH9dzdyrHT6c2fvFi+pnYx1qaD1Lx+kK1kUQQEYz97qhUv+EUAAAAA=="}, {"slug": "althistory", "name": "대체역사", "cat": "장르", "signs": [[0.2422, 0.4727, 0.6523, 0.7969]], "thumb": "data:image/webp;base64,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"}, {"slug": "apocalypse", "name": "종말물", "cat": "장르", "signs": [[0.0977, 0.1387, 0.3867, 0.8711]], "thumb": "data:image/webp;base64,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"}, {"slug": "single", "name": "단일봇", "cat": "형식", "signs": [[0.1777, 0.5352, 0.8359, 0.7871]], "thumb": "data:image/webp;base64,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"}, {"slug": "multi", "name": "멀티봇", "cat": "형식", "signs": [[0.0977, 0.0859, 0.3633, 0.334], [0.3789, 0.0859, 0.6445, 0.334], [0.6602, 0.0859, 0.9258, 0.334]], "thumb": "data:image/webp;base64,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"}, {"slug": "sim", "name": "시뮬봇", "cat": "형식", "signs": [[0.0938, 0.4434, 0.3574, 0.6758], [0.3867, 0.4434, 0.6484, 0.6758], [0.6719, 0.4434, 0.9355, 0.6758]], "thumb": "data:image/webp;base64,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"}, {"slug": "fanwork", "name": "2차창작", "cat": "형식", "signs": [[0.1152, 0.4824, 0.873, 0.7676]], "thumb": "data:image/webp;base64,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"}, {"slug": "original", "name": "오리지널", "cat": "형식", "signs": [[0.1172, 0.668, 0.8887, 0.9414]], "thumb": "data:image/webp;base64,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"}, {"slug": "utility", "name": "유틸도구", "cat": "형식", "signs": [[0.5938, 0.2207, 0.8984, 0.8535]], "thumb": "data:image/webp;base64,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"}, {"slug": "favorite", "name": "즐겨찾기", "cat": "관리", "signs": [[0.0898, 0.4297, 0.5137, 0.8633]], "thumb": "data:image/webp;base64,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"}, {"slug": "kumjil", "name": "쿰질용", "cat": "관리", "signs": [[0.0898, 0.1465, 0.459, 0.9121]], "thumb": "data:image/webp;base64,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"}, {"slug": "wip", "name": "제작중", "cat": "관리", "signs": [[0.1035, 0.5879, 0.8926, 0.8496]], "thumb": "data:image/webp;base64,UklGRloIAABXRUJQVlA4IE4IAAAwIwCdASpgAGAAPpVAl0glpCIhLjj8yLASiWMAybyERV3n4UA+odT3fD4lfbntT6s+P+0z6nvs/LXvj9VvqBev/9VvO4APzX+p/73w3/8X0a+x3mpelnfseh+wH/Lv75+t/sf563qP2DP5z/e+uP6Rzhao3LpA35/KjZvyrt1R6PqYTYlFcBJhqaU29dOkyrH6s+fBQ4PY4IXrujwkFT8CXD/7CnG+srY0yn3nr/NIA2TQ9ulVCFvKR8WhZ16Ng++Wh/CdKPLX1qAt8XAjwZM3B6rQMt3AByoNB6OVqpjySo4Yu+ym/hh0qbocFoFN4o3xrR4gAMitnbfPbfIbAWSKMVD/syXBTvB+7Z+q8tCm3OJWkmAtSmre+OZpmax/YLhgAAD+/XZ5/ij9aZVvsPEXiPC0CB9uFu/P+rzr85djXLXlrtvvCaqt7s10xFsrRSCPn6wOt//Z+uAJGmzBNM8IxBX0AegX7UlrcTqjKkOkxLTZDDXP3iOz8tj+E1agkueH0UBITo+JHIVUEAq6paa1CkIxk/60S1GHDOdV5prNfyp32ipg0JOjMTE9wSl7aqDrWSxm7ruS0kb23AziIH73MirwNOtAxgomLUGpGnUnCKP5mHFYoF2x1TrPhjRfzhh3aNqOf7JLkOB7AtcBvyp60jTVGbngxohNkCB44BUUio307Q/lFBqwBwtI1/jucdZyWp07AHLbGHcfMGzPN7/j0QyCEd91x7UmPJqCc9Azf7jmHbttoa3VV96bPvq0e1TCMcTVLMYacHB8phxubhAKlt1AFKhOnA+v7byUVXSJVnSLlkhIDqEqMuDB5N3yVqz8IUNF61NQqSNwlhkTdSug7r3hWtOqn/ihYYbqZ38X7xAsCM7QVLVwPXZpQ2hSOz7OL4Q/xqCCLTw0o34ATjAGhyeWlQ3mpsTwgPJQWi9jjJxoJU6NgDnUimd/545eezSLGL97rcHgA+35Iue8JkRURHc+0MPecl7Ic0xgMuYapaQEbcCr9x3fuQKhPellBDqvvxaHngOEm5yLDlUriJ6NWm0wITqpmC8HwdgABOpF56/YM21nKP5eLD0edlSkmvzjxfLsLIqQTxbR6nPmYG3vBQsp+zH3sDPeGfAH7VDH/Bz1FdiEsvyi612gfTUd63Tu9/svn8KPS14rD5t8oHfZKMd7m1pAeIzVlqI+MsnK0ZqtW+IWq9ofWB56Dv/VExChybb6E/sAWvKE6zbrLJSrtBUedYQbb0OsxvZOi3d+lMhkmGyRFCfQJzG8GLRtzcLuBX7qe+gbZflhF7Pt2uWl83Lwe6GkT9iPTELJp0ehoxMo5z2l0gR6SITW/6CvDdI7IunwS8qaL4+efTyfZb7UW0xqU/MtfnypPHcrF0u5HWzm6DmWlXgb2jdwig4t4f1lZfa+Hxk7Gu0LR3qkL/GurFoaetl0fJp923BoRiB6MNI8qKtqJfd2ZvN9x6yuBo4uzeKQsclQ9J7Nwuy8iCPaCAdPPlzHsVc/o7RNtZ1NRRwgI3anzAcOgRqMsOqN9seotAu/OydVQLhmVObRCg7SYfjYotUY4Bt3m6hmRNqs/OBQDRo2LxOD9ZaqP6I0YBkgYNf2xS7617wh9WYz5Hmef9l5nxNppWtYFVSjDiGPpS3XMAl5HSK8i1iP/hZI5Ebzo3sDPcECpyXUeMhMUTKAHVaVUN+/xpd4nYI6nQnd1C0Nv/vQiF4Cfm7snyF8i7De4plBRcpAS+S7W8vpPq+0ntwRuhLv0WO2wtXVonrtueA1Gz3uEWU3SajtnP9GwmJiblV5HLVClKLbvLQV/HQ1Zh5tOfuMibiSRdFM+1yUy45RRuGGGzg+yG8xdtiqv4dUnbaHRUTD/hDlsvUz+SmXE3brOAVxEfapJYEws4B5jbtxNjiA7HLCIidEd/HCK364eSmNPaWZUdTF6Pxmr01nPnfEuvW95VR2mVjZ0IvrfbQ0dSXgr82nHmmQENW8tVgwHyWMAtu6br9iD43CX1GNRGZ3U2Jy2vF9NbffBqDzeqJvrltJlI2E0FBfk28hPsgkql1+CdiXqx7L7ohip1f+nWUT7GGp91lQJzhDdF8zyioQEWpO5J/Wbcvx9SSsSikAjRpxYgqrGBp7BYYhZe248sWpXFr8+0JypeOJneMDjFDGi+b1SUmEAd2Wa+T4ji/iSZEjYdaHLO3czqYB39rqui5MNKMOxjyaaGC+qWp7kL7q4qqxrwO4uyA+gJew1Nd2b94z5IIxquSb1wyfBdBsjup+5Js6knAcErytYV8KL5cH4jUqiscmdm1jYV+xSYWqM9buq1mPr/rsZbO/d7WXzV9W2n/0N8fdrMEJiKFSBHSzbkreTmfuOWGAClKv5H4ad+XQSIntP7PRoV2x8M/4fKEsKqvBzmXrbuIE6h5P9ITSDS/Hm3eKIGCPTEev+X+NJWtNUCkqKQeGqLcAeRmMK/qgx64uSODDvkKKG+KnqLyh+xfjuVnIZjJoEhCaFQ56NZnP3o3u58C7IEXrVpI0PVRqW9g0w9NKcfjePsn4OtdQmv3MS4ntFYRyfQ6jxYr9mq6VwgIyZOdQWHNodYY69wiZrhT969fBK4kUSS9BYcEicjAXtLE4oxLHjmhgpClnaVs9PB1w6+UeInpENKYGh5Gq87ghOvbV+HTVaA+lU2hevHFISMMEtyu4sZG/od6mSh6Y4Bh1P/JLR5iVPEOYHBM7cdNkrpfhpQrqNV+y+rLOgueVb9++OfwutCC3sFeGNRLnPK3WM0My59+4fMUdKtZ6bP35AYz/K1SJbVyW8bg2KXiU0XFLNq8QyzDqtnzBWprST7TocdZMsAAAAA=="}, {"slug": "test", "name": "테스트", "cat": "관리", "signs": [[0.5273, 0.3672, 0.9375, 0.791]], "thumb": "data:image/webp;base64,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"}, {"slug": "archive", "name": "보관함", "cat": "관리", "signs": [[0.6094, 0.1797, 0.9414, 0.8633]], "thumb": "data:image/webp;base64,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"}, {"slug": "unsorted", "name": "미분류", "cat": "관리", "signs": [[0.293, 0.4648, 0.6758, 0.8789]], "thumb": "data:image/webp;base64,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"}, {"slug": "recent", "name": "최근 대화", "cat": "관리", "signs": [[0.5488, 0.2441, 0.9277, 0.916]], "thumb": "data:image/webp;base64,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"}, {"slug": "cleanup", "name": "정리 중", "cat": "관리", "signs": [[0.0898, 0.2188, 0.418, 0.9238]], "thumb": "data:image/webp;base64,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"}, {"slug": "argon", "name": "아르곤", "cat": "아르곤", "signs": [[0.0766, 0.4258, 0.5136, 0.866]], "sign": "아르곤", "thumb": "data:image/webp;base64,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"}, {"slug": "argon-done", "name": "아르곤 작업완료", "cat": "아르곤", "signs": [[0.0837, 0.4729, 0.5455, 0.8955]], "sign": "작업완료", "thumb": "data:image/webp;base64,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"}, {"slug": "argon-rest", "name": "아르곤 휴식중", "cat": "아르곤", "signs": [[0.0805, 0.508, 0.5949, 0.941]], "sign": "휴식중", "thumb": "data:image/webp;base64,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"}, {"slug": "argon-shy", "name": "아르곤 부끄러움", "cat": "아르곤", "signs": [[0.0766, 0.4258, 0.5128, 0.866]], "sign": "부끄러움", "thumb": "data:image/webp;base64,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"}, {"slug": "argon-once", "name": "아르곤 이번만이에요", "cat": "아르곤", "signs": [[0.0789, 0.4226, 0.5104, 0.8644]], "sign": "이번만이에요", "thumb": "data:image/webp;base64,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"}, {"slug": "argon-room", "name": "아르곤 달달루방", "cat": "아르곤", "signs": [[0.059, 0.429, 0.5064, 0.8708]], "sign": "달달루방", "thumb": "data:image/webp;base64,UklGRooIAABXRUJQVlA4IH4IAAAQIwCdASpgAGAAPpE0lEgloqIhM5l9ILASCWQA0AfW8cP0Hzocjbs87z6JeiF9W70AOl0/w3+usTrFfzv/EpKpwf18fecMPxz1AvY+782b9ALup3/upN4J9FPD2+lewB/PP8b6NOgl6u9hH9ct9AdQa+LxXAzze37iYuOE2y0QXYAtB3Qnh+tMXHMenekX4bzVaM29YEsdbs2T0Y7RoGgP1Wi8QhTMI0KaqlJwyT2hXDLRHsb2Waapn0tde7Yxu+QSmcFYErKyI43D51jDpuCfkz9lnppOEoI8yJIG9rS+faaY0VUw/ZxGUzmSlsFqbi5GgjIV2y0c/om8uuLrwyGtyRfjchjuibHK7IYr6kur/hYf6m3M8bSVw8VZt0/W5g+gAP79a5BExC0q32ibM11jGzI2T7iWERxKfIgN5UWsxn65ORFJZ9VFjvB/r/n8kuB7raQS0SfjoTGfeNhMCxjEBp04CMUSEGvg7vppwLf7Wh3FyTOtmAfrTv+h1123q73kIAiKHGCCOok1RYlNSnVp4iCFZwBPiUmrCsXDaxOAvb3LP1bprCDdNaaJzBZdJ0abTBeJfbVX3fQuIBePDVMc9TP/H/KX7J6HPX2bEKuQClD6EttnOHuXgMYdg/uj0eOdzaPUzHu1ScYL+Cy5iX7Edxv9OHqbhK6QvalXIXzlWN84FZo521A4mvnBhoa7YCfzVHhfdvA31M5IfMOxhkHjx2XgPhylOft+WVHWCD6YTER6hWdV4OxU/C4sKqH9f+f1/IXvzBB9oruaz0Imd5nHo2CP/fEQjAXECtUXort18JWLRH8Hb8S7O6j86hxOhgwS3upHXo/9DixM073YshdFpyWOUK+9j2HBYNt1mBxqSxGXDUgTw8lF76hrwy7TwZ7TPPWmzroAbkEygE5DfEco6hw9Pyqm4uOD9f0zrIY62cgEob/voeYe+VgSnh9Kf9c08UY6UYoVxE8/+HNBz/yEzy5s2RvivTGoPFT/prbgICM+YHlNY/ievQHcoaLXfoDBd+AcPoRB9wC/vHZslrRH1dc8nG4Y3UYjE9Iv4aV//SuB3/YJzXi6croXnK+OEXBIV9eMVY4HpLLWsjt48zrZnOUa5pnP3efSJ99MaTX/br5MO0w/NSvjO69leR96KQ4A4uGgI0bD39/Yun5UOSFH5xoI5vLzKkMeH4TEV50yHJRoia1qY5NePnnLEv4h+Y6K8fS6rIk1CaugaTl2bJ/CQRZnnmUW32u7cmS/36HdUuZb+Syt/aCJ1HiFGAFVSS0T5GdISE1fVs5BIn2Qq6aK9YzrhjMtOaeBVrPJjkqMlY18tMJv58Tak0raRRhkVfRL/QVlL6iFiJSF181LYHVORA1F8dL/eYSjftbLKOv4uO6dghiOT0fGbiCyq0NNxryR6Ztfmltx2h26okNR4Xh+afoISZ0+AHuVbuMaUwmViO7jm8m58NcUUMoRr0F6vpjnBEhN2KXkkB/L7ncLKdHzwDhDs1QpbkbCvD9e3ROJIDbqOFLptDV4b9uJiR/UrHhcJCR6ryKfBHWVM+ajb4PYcwAdcsYdWHyn1d2CeX4vEzPH3vEmrywWrHv1gPAl7Gj8AINPc333Bf/F2qofWfwaJut/VH7rLngK7+w36rdFBFPgHLhnh7nSihSyBoNtvNsLpzzTPmPVi8pxv41zNEM2a2eu44vhczdUm7YKEZGPu3/ayyuexmZ+j5M1CfruIG2CVyaHfu7mpEwyPGq6KiL9+f7nkG/GqV9Rv50LJRZqZvIgKHzFyuTscZsv8OQhNwL5F4G+GyXHh0g4L9f+iqBQZD2hzSHITiDOqa7TgwX9g4OgR82okA7u5ARpkdZNqHFw+uillop6+wBsgxpeIQBZyVSlOrB7dwbUGCCKgQpaPJEVBzJCUyTla37fGvxoFCWHnlgLUquyK77dMjniOzb4eq/mf/F+pzbFPSIN/ueLhApGMymkzSwswtCsiy1UlRPeQiDQlp8LhjjW9RtESCtT9WADEfFmO5sbfGCaQjfFB7KzKSaLZithxKkiUOzHdokZFtNBmhNNnx6fjl42tdM2zBn1pL1nWrtG6tR/P/55bRHonCcB0nu0av78hJyfu9i5uDhrTRqo/1h/7Du+c580NJBXXaHEf9DLs1xWouFu3UEckU38XnXRSw0v+cb/0ZZ84UcrgiihBrGbGZg54PCE8rtQl+NUyTTeoDX+m0vkBN/Mtv7XRUR6sfKeEPFNNMfrCWoGOX+rsP6r+U8fb8YeNNpBmR04AzHkWHzVmr+RdaLej+//02V9D2/1CKv1S3BGgk+ILyVoHgLTEuhc//RSZ8FjhysVjor+BDUdA7JxYduXv4D95Ywdb3lEbVCDMVgd6/HU6mQ62JfMZZjawYEq62x2P38lmelw4rjy/rcrsa0ENmG9f+YEy05WTsea/9DbbQtVq3oRRJDs9RaUnbRt6DSF7HNRX2Vs6yvP1bvjhD3xMDvT8/R8cBFJQLkeuKUMRnZTAMhbXkv79fpC5TP2uH80FXNrXdtDs4TSimC967vk5bQh2ZeMF4pm+RL1zHR1q9XRHd3O6Om6t3EFXR5S360jpzy5jnGvkUWS194sw9b7USl6B2ddloso4b8Lip0lvJtYrCeNFhkQH3DQI3oV/MgJuBeQXhVCX9n2Un7vUZ2ibZah7v9h8/W854AmTTYD03fkHfMFvkD6xVX8S3qdedvfCubv+0l78B+w5ihWmcbkbh55YWfk1y4na/F/JX57ebvtAWb+nerFjzO5IzbKulu0hwNIBVXmvgNgTkm95FvUUXRQ+g3jB4oJS51jGcesTytJIf18ih7tiqwK3cER5zRlkqwteKtiwd3Pq5QDMfSKNMiLUs/PM1Cb2AYiyMD6mfxAKgWk6f9EKAAAAA=="}, {"slug": "work-bluearchive", "name": "블루 아카이브", "cat": "작품", "signs": [[0.166, 0.6621, 0.834, 0.9443]], "sign": "블루 아카이브", "thumb": "data:image/webp;base64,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"}, {"slug": "work-fate", "name": "Fate", "cat": "작품", "signs": [[0.1631, 0.6631, 0.832, 0.9453]], "sign": "Fate", "thumb": "data:image/webp;base64,UklGRkIHAABXRUJQVlA4IDYHAADwIQCdASpgAGAAPpU8lkgloyIhLxeNcLASiUAaO6uH88Dvbe8+Rpse80/5HJnWO/5nwl8e/riTUcF9av23sC7L/h1qBex/8vvkIAPzX+wf77jD+w3ml8XbQA/m/+P9FrPR9R+wR+vHW99GxVfHNL9Iao9SWuPrwn29FcrDrhCVDzjW/veZM9r7Gp/4lr8GIND1cqACuPjysOfY0jZ+U7gOCNuVbwWBWQReVkCpbmgCufxjstoK/hhHd4wm6dm7lf37QBl61rrCna+G+ZShfMEG5OM7ZvB8nELuGUGJOllKzqigw2a/1Txs6Hqlz41agKh6F6HP9xpOuFlIywngixkQ3/kIL/TI8z0rX/huj71X7zOhWePrleAAAP78PR7IaVjBlFvNS1islFskUPUeW1SJ4Bd1QFk5jTv5wyrpKUm+4xDoXN6lT0S/7ESGKXbiy5uYXqhh+stViQcBND5K+1UMB986CvuRyfvyH9QxkjxP1QDmQJf1dx7z/ywltjZ5PHJsmIiWEYJo2b47L3Cw4xProY/spz+jeoftiTtEJepRS1Adxq6MHXR7hsdtb2NpnPS3GT5a+RFQJI8Azs5XnsNutZQt8VK7dyS6NiHnT6hYV98EXSOX1ELxxorbwAuldzRcp2Kb8MbOtw10YZll1+1LVU9AXTPpBF0GLPaXYtd+Uo7PmwLxSlCZE6ke0y0pQ9kkk3klWlP8wXKXpe2DY/3Oeb0VKtvF9LyHxxP39HSPz4E2ToDTMab/HvQIwsQdWk4iT871g+NOcZqRMx51q6/OcmVP91N0n7kKvu2/z6OsYbfDH6qs4RGkSWnaIx8BTft47pvlPF8Spc0y5EP+D01fY2t02p7AjITxfSwuThsHMGg8ICjN57+WSIW3Sw0qF++iq5BKtIbvWiuG6GKNlD+hVzjUdSmzDcq1igFXHcQiOLne0D/D32peTnpQzOsi2PQrKjmEN2Snkmpw/4FVRkDtk4DHu3kzUBhImvoCXpd2ES+j94cVfoNGUH1NvinrKSIo9Isjm1DBJq9G4OEOa3p583GfsUK86tv85E9JoFDjOxKmwDXgicCMK/LJUwvrojxz0Gxe5KK/uvxJ+CQ0O714mTbcx2SOW9esCl9JCN0Pk4GQMn+WIrJuAeupsK6HZtQg8CMExh5v7pwjLu4//hBX4S9BVJFmW1IfPSDOwtT5I/5JsCrpcH3r2PXq/Lfi9N5qBi11X2rvoetfh2FV5P2U0jtY2Z1BIX2WYdZPW1p/Qs3OXsL0kzB/pK7mB4ryBX6nnVHnwTrb6bQsRsru7KwGw/6WQjs5t3fXVI76chsLNg/rKNyOfaAOhZ50ivAYnv8vICqF3rQvqOM+4Ly4WNr60rrWJtjwF6JaHacqW5XZezHCbQJhqQAioovb6fH/f8H8Ioof2Oylrfpb0tdrNk2r1uvKD4E086nB2/LUDKkIMuS4lSmzqVbdp+ri0IPzFK9gUCFzk5C8+uTiutUANlFVtYYoTtGoslhrWEdje71Jc4KQh8Oi5pmwadQ1coDWHf88XzVkJmraad2HVnWCOQzUyGLN+udj1XAUl1DXMuY41KwoTjrcBPtfpJEK/CDT65VwQSJrBVbEnIdbTgsBFOWEVg6iA0+pCNeI4Dyh6IvWL42M9Rr9Ho03fm7CbtFKBiby4Ll3erav5oE6ax43Sh+qTfl+6X19r9f/JEeIYvEV7oWCJzcTTQ2uq8MUlT6aVsmHQKSm/Z9oaVRK9KIaYYZQWuiRKhrqjZ4TGACeKFowhAVaBiAhkYIIeRg8gHpZELo26TsDgJpDKCac4tjRHJOmG1syIFca1LStreCCWZ9PpRy9js2xn5pT6EdRh3ff73xm9qw537UyhmpBt90jl08tyssHtMbkGc97B8a9aC1VLfqoniN3eRZZ/2y6sjW7P7tM4PYVOdpBj47dJuXMDXM/UiIEW0yN5Cj+WYKkpNFOUOv0VKg3V0oJwIuIWT68v/0NEG4HlGlr5gwlS1ed5D47yWyv/QoWvUh83EanDNIqz5j+ogHAmG97IzY+XJR0wsVtbvt9EqybK5G5MO0CM/hSMLZtDsqlZz93+boqwAC9xe+f0oZ3Rt4Mi4/uvqW57O45c8VGZ9+VzMcBYdUiHTIL+iO6P4yWb/6jD/38nczbaVL70cqjRY1gQMluqjIeQElgfrJG1hrX8Sg26oybxc7l+9j0tBxM6tuMK9yHPscXWFd95hvXvXsvRvs/1R18VQcuiBm1hGPsKksMNkNIMqDqOrM0A8FAa612AXzeL/Mq5wOOw1Q8B5f6jzoCyQ62VBCJpwa+IFouarC6CSwnqZqDbn5SaAziuU/HJqGsp2CrlLwzjXKn3FvNTqXa5Q0LcJKAWfM6pAYbsf+BqL42SheTuCe+SPQwI1n1ZxAsgWt7LcV5B5VR9zzQ56G7IlnT0H4lTAWc6D7JAw3ageLmeNgjeXmwAAAA"}, {"slug": "work-touhou", "name": "동방", "cat": "작품", "signs": [[0.1582, 0.6572, 0.8418, 0.9512]], "sign": "동방", "thumb": "data:image/webp;base64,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"}, {"slug": "work-starrail", "name": "스타레일", "cat": "작품", "signs": [[0.1553, 0.6475, 0.8438, 0.9492]], "sign": "스타레일", "thumb": "data:image/webp;base64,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"}, {"slug": "work-elderscrolls", "name": "엘더스크롤", "cat": "작품", "signs": [[0.1836, 0.5527, 0.8154, 0.8594]], "sign": "엘더스크롤", "thumb": "data:image/webp;base64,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"}, {"slug": "work-projectmoon", "name": "프로젝트 문", "cat": "작품", "signs": [[0.1562, 0.6211, 0.8428, 0.9482]], "sign": "프로젝트 문", "thumb": "data:image/webp;base64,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"}, {"slug": "work-exit8", "name": "8번 출구", "cat": "작품", "signs": [[0.1348, 0.6113, 0.8662, 0.9395]], "sign": "8번 출구", "thumb": "data:image/webp;base64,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"}, {"slug": "work-heroaca", "name": "히로아카", "cat": "작품", "signs": [[0.1592, 0.6465, 0.8398, 0.9502]], "sign": "히로아카", "thumb": "data:image/webp;base64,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"}, {"slug": "work-maple", "name": "메이플", "cat": "작품", "signs": [[0.1162, 0.5771, 0.8857, 0.9375]], "sign": "메이플", "thumb": "data:image/webp;base64,UklGRlwHAABXRUJQVlA4IFAHAACwIQCdASpgAGAAPpU4l0iloyIhLVu7yLASiWQAz1gI/M8pP833UNnt1+dp9JH+u3zreha9S/J+G/ji9re1PKZZ645uTjACwu7CjUPMC9g/qvfZal96V/ueOgoCfnb/pfar8j2fB6k9g39b/S76oBse1OzPuV8MxNhJHPScnBshDWDbcg7N5yZe6mfBcT70HtkSmXMRgOEON3Wl20XNTaO5BvF/h0z3hpHwJYB4hsUfUmm1ZeYHo8ea5H58mK3LDiXnHZhV+jJo1osoLLcWFT+fJxzJBVVQ7tuVvN7oU1j95boVIyKpuZws1yRvWj6ki0ptnGfLkjatrLJtD4k4AKRK8vgB8e305NaAxfWawsaF/C7w1suAAAD+/SujK+xoIwT7m3GPylZswQ9Mje3Fqt+GMjY4fz/80JxGILbaVTx//S88+W+UnCcBy6uAQCI3a0ouof8TlgYzyrU4bwyDvOFDMG4/8m5C/1kp9JtNSU4R2tn9CDbV0/7tNwDr54SyP16lXu6AFx/Om6mkSrrysW3boR9tsaKRubJD7lYMaQOcITjmXCj2qh4UcocNBQyzJa6NO6TzdJeMddGQPzkx/oQbcsEV6+JEqscil43nfzfkACYYZ8gbnN61Ts/rx3P3cY/d66sMfJAR+G0TBE1iB8q8WgM5ExFxvPJ2WUgrbU7SHtk94jcmc1pb9fnbTdjxXlKPXwPgFCohODuhnKEBEtOWT6ujX4MtC547BIzyJUZ0C6KD6LOR1w7ZBM9MeYc+QnUO5vro0mXZPC/eRZdXcRWs8wwYpl2Oelk8S2T5MbcN0c57THsqK3q7dbfIwex6vVNd5o3V6K/GdAcMRZH1+MPgJ5S0NKLLWQ9AudgUq/ubBcINATsrffZIe7JYZ5PkWTDDukR+oTXu8CTjGlooXM2sKVSdJJ9El6KkPO5vesEXwrv8YLL6fHKmbnsw1V7yufHbC87+UjKvqt19WFdStg/1a+e/M+MFLxQd9eKOA8x0f0jYYYKAlaqFJzYD7fJ5yeaNFzexUDVV9Xa5och5cVv8/sA5HjS4S+Va6EPPucsN+dwE1nm+cDPB7bmkRr3N3XZPpTfT+gbnOT6phdg/OIb90JWhDz9zKJghMoM226NTZeZESsVnHg3bvv63Q3x7i0dmU6z5pRejsBl0nS4bQS/HKB/SvLRbJ+sd0xBkq8r344NDAbCcqn/h9U4NXp3vLQlB08FYkC9/Zg6LvtuCixMzLhHYKjxuG0EuliqsgnSKYhH+eWwcCRaGZ6IjiQUb91zNp5ZaolIEFkKPU+W/foRBVO7PoJXcY5PYOwD/41qaIHGU6AnLnr9wZ1wtbc+9R50gkiauL+j4zxlh/V1ipI4ndOuGcK61QbkefGaCQFwY1ofuVGMN2kKus+n3Yjsl572poHAx5S8WZF/z5TcToZgveDjNvKPxS5scsRwepnYdWMzBBXfBpU4/udIGIY9MS226CTeVsW4KAq6np6f5Lyf6/DAMPq9nVv+OOhRMDsyMNESy1yt+/N5Uok4PMP3LhZbmqZ0pLL2EIPWYA85dMVDspHcovDYi/QuBWcBiZkuVFRz2s2Nn44Teb813rZsltqIfuNWDr+X2gsFjg5fymm+2DuHNGj7feRlfPczx8LYk7DQ2QybqTO3FrM9AN3IfHVkrBQV6sw1EmjTM359J1uj6uEcPxUmJi8xErTU21gIJ/zsX/mrljei14p5xJPVLYZfTTwex22NVkca3uo/7hEy2YbKbQtKZAjQAcrA54DuO9mfDPIu+ZhpuMK+DeAnteRHiEzfY+IyNn75duR3gMAwak6rnw5/yyUfVIyS60qeMdhecvhNAmtW5UM7zCPVtxvkpLIozPE5TsKYzhKE82sS1f74ofwL3cXs9j2PLJuspT+HY2g/bTfEyY0EgcTXWCr/97q8PImPgeoWQiVobjGHRwghWUnbEz8rc8TFQZA+727VdDQW6qefydZkj9f5CFeuRokVYXFojs7UPVkh0JdQspHLXkfT6UOCiGVFGVu9azspPx+w89yid7uRfhTd1N5J7ZjrmiuLa9yEPfx9xzAPyQebze7Im/poQBKFzARVFHYbDyebbXEsnCFsWTx81udo33rl+RD7XtFMF256ftC1YO+9mlSkV1GzlyzKvmVyseZOM9SKvZa7t8Ip1Q7CkOwMHlPYg+6zypnO9wKCt1904/UNIo31DcWgB4FGTwbH9j/1gp1c/DcxupEymtwBhJ6Zc5D7W5H+0aM8Oh/vfylKv5YELWHgpO20jZidTk/pPvtTr+zdLs/bUlXVAKp//J3A08m3Tu0oXQPmPGKtxEO+V1OPWt/GDiL4ek50Qtvla+Q9meemixJ9oo0qcHLupgfqT6EN68CfYlnM7qT1Jp3+HsHkIkmJ4etdz178eiSdoplO7xfo3UCfiFkv+/xV9ItQbRG+qNMMk2Gzvlw0ylHXADM8CMoE0lW3uNiQhUQXStfyhRJe688AIMoNY1vm4AAA="}, {"slug": "work-arknights", "name": "명일방주", "cat": "작품", "signs": [[0.166, 0.6641, 0.835, 0.9453]], "sign": "명일방주", "thumb": "data:image/webp;base64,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"}, {"slug": "work-oregairu", "name": "내청코", "cat": "작품", "signs": [[0.1562, 0.668, 0.8438, 0.9521]], "sign": "내청코", "thumb": "data:image/webp;base64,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"}, {"slug": "work-koihime", "name": "연희무쌍", "cat": "작품", "signs": [[0.1523, 0.6318, 0.8398, 0.9385]], "sign": "연희무쌍", "thumb": "data:image/webp;base64,UklGRr4JAABXRUJQVlA4ILIJAABwKACdASpgAGAAPpE4k0gloyGhM5oraLASCUAZALXJWNuhzwGmbbzr/u7AW/AfjJ5v+EH2P7YcfnpzzN/kv4N/X+Vnen8GdQL2RuooAPzj+s/rt5Bmo14D/4PuAfrH/w/K08Jnzf2APyr/3v8F7sX9n/8f9R6A/qL/2+4X+t3pte0f0ZTyDCCxgf0hsLoc0EDZJXau1CY1vl+w3zrLdoGSe4zT7wqXG91B3xgUgBtwkNrSLBkmZBo08bZXnf71vG9EaWjVBgLOBaHcf+TFKoaes0mDyJldHoo4jsUXEUmK++mFWXp+ZAlXlxpgZZ0NRmtKNNWyVsWNUgBicfYtXYAJt2izMQ2d+2AKxBdteC7UDxYR5tcQtedrpFfEQ7vOijMCMqtBgFP5pG2lk2+h8X/CBVdcBpdgLDYH21Qz72cILSDhN2oBCak1YYdVAAD+/i8t1wawQOSBxDwJ2U+wukaurLOFusfCjjG2mVfh7hv1poHtiW5O8Q2V1oRPqClUX7VKd+nJEVnn/nCZaw04pTQukdEvcYvK8dGd55gOz5b3gk0qIej5OrdNIz3SEweyGKjv5CiccVW91tF2EVGqgbvHcRSW5VtbWjvQPg8hN2pKezhgZgF0+GiymsPQ4hUOwWRedAepFgv27hWk46sorwreJafYD5gPrPaGJNbBV2Hk+Uelb4C+BXEF7/6+C4M9/uZAPYFHqs1+OYlXanXRx/zULpvYzwZvgay2d7GXk4g+6vADcKA7j8jWTOV5C0vRUneq3GO3tW4eDwkgJqdQ46KXDh+5+5aU74JX+8Eg8jg5binI8wzEUlhTBoi49xGu3pST+f0WrM0ODiVrzP05QY4+0ApFg+QEUrO+hpLjcUCusxRI2w+zDRkD9QP0uURiTj6lwhBaWnXUVoUtFvk5ULcbFAYIkYjb+EgTGAqx9SuykrfmQpMneUr1/QFCGF1MAZJqf5rL3ez/9UmBQjTNZfP0Vyc5TzYGpDfn69bc2QBWCmRwyrYMR64wQmk91hHsDTe0oJn5WFc0mTliNhGnMrolxVWyUfzXGOdvJtpR0zzp66/6bkfi+Fa86u29e1r9MKnHJEw0bfXcsMXoNUljqHvh7Udnncwn9aninGXizs9hO+u0u6n/vlHaPVG+GuxsDHoc44xN9EjWcpBJDdhnx1ynY2GEf4sdBTKP6uw+lYc7LwtmzHQqbmEfzgApMMzDVRJbvZ2JlcOJfc4Q95i5lg+k5M9kcJCe77NtZydX5MWi3T3g5wLhetjO1Pky7G73EPIOysX2mAwt/vr9f0bfv1QWbTuQeNxLksWtwa3jz/ahFgUjB4CDlVYUlnMzcapkRaGBBR3lFBFbap4C33l81utuRhFMUkO+3pKvVaBS/3tAdwsArlA4hkb2Z5+ImpnYkH02vneAmyzOMsEYaabqCQZvgUMP3Ts769S2COkt3yRbJ5xSzk5BPAIQODW5hfzKkdoLpQbZv/m1qWgSDSPwIEXx8txrkLI6lUpUD1KzOzedccSuyv+IOR/6evcj+79Z1Rv+3CEw2x3dhAmM5WvQxNGLxYfjv9gVg8RYUMcF5amuIgt2zAi7c5+QKjIWSjgM5jmKJEeEigmV3p89RxlCvyQ5TS3/17yKrOvArWzu9D5w/aGT3N+aUmTWEC/E3j1e2JXPhcAqPHNGnU2Ikzo+nxfzDQcLIyQrPOi4QXarQR/5VmMa3Tt+ybNLHiomyupa1B9snmRoe5Lx3phYODhNadwjRITo7yvXwkJcghzPU00meL0g36mVDOmbZboq1Xcky01BBxHPeuuixEuee+Dg/sHXvVuj3gJ12Ao1E/8pur/mLUOVdpjJY3UgrRB5JguJJYY6z69vYkiY+LyEoVIR/P90ughFLpzhPFxd/R/7+0Psmwo41viJbUAQzPyK7dgB1oSmtuAI9g2deQ2ytZsXBsEG70ae7WPHYI00Nzi3fA4Zcd6MXu4creRvqcbJobDM30D1bWE04HtPlcWkzjT9Y+3S1F/9v0/4oQGJCW4eEFIDOHoSR8iSeaACg9ex4O5u0/Wnn/KzA9e27m2yjIfS1BbPq7OXchMor9yWumALJjiyAL2PIQ3zco1UaNp3qEMJtt0OaY1xKqTU6LlDIhw9pr7QbJzz2RRbdczHtXuYp2c9Tu327jILmC2v72ytjrPTAtUzQWDObOdVpuWlxoxOvMV7n7audM6lCKI1xtPV+YCl0vn7rmssNLfwwNUYyonC8aCQQ0R9L1l8lkyJVRfJp2CDrJLdwCNDgkuwtbrbQfDONCqwp1LQSLV+QtYW/LU3YO6dCnLz/6ZGyrlfPQQ/7UBxCfVpf6Oql8gQZLLu/dL8B+/6jqMqLXdi/D2fFnu3pUA8RNvTuh8N7VPoEGgwI6f2fgNamrj/riyFHaxsCxTMjVmX1XSSLsFbUBWhaQwdrcx19QlaXj1QhnJELeDz/UG4sLNJbpwJ8ina+AovpA/Aezt0ixgel13Zfu4+DHZV0qiQG4a1nudre8hBXEoizh9IjbcBO5Iu7UMIJ42PC8uuVnmrEGUjLhmxMzxtCnwQnc0gL9WARmZ/Tfa8085Gn+MbxQmd8KnBx6eG2Cv6UMfOfi6stN12oWw8JBEfSMpK3emlX8oWlQIC71H2yw0QaTmGYft+/bnb+bRxeENM6j8z0mi8n+ULwaqP/De/DDATUbMBYITxSFw55XxEf6JVPcTaT+e9FsUjbjRF+nCfFA0b2SIaAQWNJlNWbONrGb7+cO7lFIDtYRqdd8ZRq5l8cVF3kaBApeGSb2FLWKxWHvKmp/zlbr/0dkr1QkfJ7KqghyOKRasA/Ad7j8xzYd49iIk4tr66quHSTs/BQj7sbuNPRljd/ali37sbxvFgEXjhmMNAeA+D7NGS7kZnjQYslfSPBIaSj2d+NZxPGeHLn5nHRKG03U/+OXcRhSXPTEO7AbP61i//zX3fqsHis4/5H2TfRTJncn4d3ffOY2VEN+iC09CxtNFknFNxDy7p2G5lmE/+yysUuBBcqxG+oqinvh8CZ3KAJn0hGxpCZZigp6eCLRrN0u3r4cEfnqcHCccHlrq6eEGoUcy+OZP7NfNBi7s1S67gLWo3G+NXZkmTQ8tb9zuhO68KL+kyhfpQ7fWa/qv+nF8aOcmXtkMn7Fx0X5t8VMXauFX32x6yvWJcdLXcLSYfMWPK+r7G2hu9hIwVeY9SJzn8JbomFsMsAj5ACgY/At6tiDA0hcAGb3qMxJp2wAG2rkPT2YAjEiFONx+/yqypt/L0rcQ84/5iUsv1ByLXBJRUWPdWQQQOxZ7Biq4AAAAA"}, {"slug": "work-genshin", "name": "원신", "cat": "작품", "signs": [[0.1621, 0.6572, 0.8379, 0.9414]], "sign": "원신", "thumb": "data:image/webp;base64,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"}, {"slug": "work-tsukihime", "name": "월희", "cat": "작품", "signs": [[0.1504, 0.6221, 0.8506, 0.9199]], "sign": "월희", "thumb": "data:image/webp;base64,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"}, {"slug": "work-konosuba", "name": "코노스바", "cat": "작품", "signs": [[0.166, 0.6543, 0.8311, 0.9414]], "sign": "코노스바", "thumb": "data:image/webp;base64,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"}, {"slug": "work-zeronotsukaima", "name": "제로의 사역마", "cat": "작품", "signs": [[0.1514, 0.6436, 0.8486, 0.9336]], "sign": "제로의 사역마", "thumb": "data:image/webp;base64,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"}, {"slug": "work-pantystocking", "name": "팬스가", "cat": "작품", "signs": [[0.1318, 0.6279, 0.8652, 0.9453]], "sign": "팬스가", "thumb": "data:image/webp;base64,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"}, {"slug": "work-hololive", "name": "홀로라이브", "cat": "작품", "signs": [[0.1533, 0.6465, 0.8408, 0.9404]], "sign": "홀로라이브", "thumb": "data:image/webp;base64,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"}];

// ── src/ui/defaulticons.js ──
// scripts/build-templates.py 가 만든다. 직접 고치지 말 것.
// 사이드바 「최근 대화」·「정리 중」 폴더의 기본 아이콘(256px).
const DEFAULT_ICONS = {"recent": "data:image/webp;base64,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", "cleanup": "data:image/webp;base64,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"};

// ── src/ui/iconpicker.js ──
// 폴더 그림 고르기. 세 가지 길이 있다.
//   템플릿: 내장 섬네일로 고르고, 적용할 때만 GitHub에서 512px 그림을 받아 RisuAI 에셋으로 저장한다.
//   글씨 바꾸기: 그 템플릿의 빈 종이판을 받아 캔버스에 글씨를 다시 쓴다.
//   내 그림: 사용자가 고른 그림을 정사각으로 잘라 512px로 저장한다.
// 저장된 그림은 RisuAI 에셋이라 플러그인을 지우거나 GitHub에 닿지 않아도 그대로 남는다.

const TEMPLATE_BASE = 'https://raw.githubusercontent.com/canister2668/Risu-folder-master/main/templates/';
const TEMPLATE_CATS = ['전체', '장르', '형식', '관리', '작품', '아르곤'];
const SIGN_FONT = 'FMSign';
const SIGN_INK = '#282030';
const SIGN_MAX = 8;
const tplFiles = new Map();
let signFont = null;

function templateBase() {
  return globalThis.FM_TEMPLATE_BASE || TEMPLATE_BASE;
}

async function fetchTemplateFile(file) {
  if (tplFiles.has(file)) return tplFiles.get(file);
  const job = (async () => {
    const url = templateBase() + file;
    // 플러그인 iframe 은 CSP 로 fetch 가 막혀 있어 nativeFetch 만 쓴다. 옵션을 비우면 일부 판에서 내부 오류가 난다.
    let res = null;
    try { res = await Risuai.nativeFetch(url, { method: 'GET' }); } catch { res = null; }
    if (!res || !res.ok) throw new Error('템플릿 그림을 받지 못했습니다. 인터넷 연결을 확인해 주세요');
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (!bytes.byteLength) throw new Error('템플릿 그림이 비어 있습니다');
    return bytes;
  })();
  tplFiles.set(file, job);
  job.catch(() => tplFiles.delete(file));
  return job;
}

function bytesToImage(bytes) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([bytes], { type: imageMime(bytes) || 'image/png' }));
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('그림을 열지 못했습니다')); };
    img.src = url;
  });
}

// 글꼴을 못 받으면 기기의 굵은 고딕으로 쓴다.
function loadSignFont() {
  if (!signFont) {
    signFont = fetchTemplateFile('font.ttf')
      .then(async (bytes) => {
        const face = new FontFace(SIGN_FONT, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
        await face.load();
        document.fonts.add(face);
        return `"${SIGN_FONT}"`;
      })
      .catch(() => { signFont = null; return '"Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif'; });
  }
  return signFont;
}

// 종이 하나에 글씨를 가장 크게 넣는다. 세로 종이는 세로쓰기를 먼저 본다.
function fitSignText(ctx, box, text, family) {
  const [x0, y0, x1, y1] = box;
  const w = x1 - x0;
  const h = y1 - y0;
  const pad = 0.08;
  const chars = [...text.replace(/\s+/g, '')];
  if (!chars.length) return;
  const cands = [];
  if (chars.length <= 5 && h / w > 1.2) cands.push({ lines: chars });
  cands.push({ lines: [text.trim()], spread: chars.length >= 3 && chars.length <= 4 && w / h > 1.8 });
  const words = text.trim().split(/\s+/);
  if (words.length >= 2) {
    // 띄어쓰기가 있으면 가운데에 가장 가까운 칸에서 나눈다(블루 아카이브 → 블루 / 아카이브).
    let cut = 1;
    let gap = Infinity;
    for (let i = 1; i < words.length; i++) {
      const d = Math.abs(words.slice(0, i).join('').length - words.slice(i).join('').length);
      if (d < gap) { gap = d; cut = i; }
    }
    cands.push({ lines: [words.slice(0, cut).join(' '), words.slice(cut).join(' ')] });
  } else if (chars.length >= 3) { const m = Math.ceil(chars.length / 2); cands.push({ lines: [chars.slice(0, m).join(''), chars.slice(m).join('')] }); }
  let best = null;
  for (const c of cands) {
    let lo = 4;
    let hi = Math.floor(h);
    while (lo < hi) {
      const s = Math.ceil((lo + hi + 1) / 2);
      ctx.font = `${s}px ${family}`;
      const lw = Math.max(...c.lines.map((l) => ctx.measureText(l).width));
      if (lw <= w * (1 - 2 * pad) && s * c.lines.length * 1.04 <= h * (1 - 2 * pad)) lo = s; else hi = s - 1;
    }
    if (!best || lo > best.size) best = { ...c, size: lo };
  }
  ctx.font = `${best.size}px ${family}`;
  ctx.fillStyle = SIGN_INK;
  ctx.textBaseline = 'middle';
  const n = best.lines.length;
  const lh = best.size * 1.04;
  const top = y0 + h / 2 - (lh * (n - 1)) / 2;
  best.lines.forEach((line, i) => {
    if (best.spread && n === 1) {
      const cs = [...line];
      const tw = cs.reduce((a, c) => a + ctx.measureText(c).width, 0);
      const gap = (w * 0.84 - tw) / Math.max(1, cs.length - 1);
      let x = x0 + w * 0.08;
      ctx.textAlign = 'left';
      for (const c of cs) { ctx.fillText(c, x, top); x += ctx.measureText(c).width + gap; }
    } else {
      ctx.textAlign = 'center';
      ctx.fillText(line, x0 + w / 2, top + i * lh);
    }
  });
}

// 카드가 여러 장이면 글자를 고르게 나눈다(4자→2·1·1). 글자가 카드보다 적으면 남는 카드는 비운다.
function splitAcrossCards(text, n) {
  const ch = [...text.replace(/\s+/g, '')];
  const parts = [];
  if (ch.length < n) {
    const off = Math.floor((n - ch.length) / 2);
    for (let i = 0; i < n; i++) parts.push(ch[i - off] || '');
    return parts;
  }
  let k = 0;
  for (let i = 0; i < n; i++) {
    const c = Math.floor(ch.length / n) + (i < ch.length % n ? 1 : 0);
    parts.push(ch.slice(k, k + c).join(''));
    k += c;
  }
  return parts;
}

// 내 종이판(에셋)은 RisuAI 에서 읽고, 내장 템플릿은 GitHub 에서 받는다.
async function readAssetBytes(path) {
  const raw = await Risuai.readImage(path);
  if (typeof raw === 'string') {
    const m = /^data:[^,]*;base64,(.*)$/.exec(raw);
    if (m) return Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0));
    if (raw.startsWith('blob:') || raw.startsWith('data:')) return new Uint8Array(await (await fetch(raw)).arrayBuffer());
  }
  const bytes = toBytes(raw);
  if (!bytes || !bytes.byteLength) throw new Error('종이판 그림을 읽지 못했습니다');
  return bytes;
}

async function composeSign(tpl, text) {
  const blank = tpl.blank ? readAssetBytes(tpl.blank) : fetchTemplateFile(`blank/${tpl.slug}.webp`);
  const [bytes, family] = await Promise.all([blank, loadSignFont()]);
  const img = await bytesToImage(bytes);
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, 512, 512);
  const boxes = tpl.signs.map((r) => r.map((v) => v * 512));
  if (boxes.length > 1) {
    splitAcrossCards(text, boxes.length).forEach((part, i) => { if (part) fitSignText(ctx, boxes[i], part, family); });
  } else {
    fitSignText(ctx, boxes[0], text, family);
  }
  return c;
}

function canvasBytes(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(async (blob) => {
      if (!blob) { reject(new Error('그림을 만들지 못했습니다')); return; }
      resolve(new Uint8Array(await blob.arrayBuffer()));
    }, 'image/webp', 0.9);
  });
}

// 폴더 이름과 글자가 겹치는 템플릿을 추천한다.
function templateScore(tpl, name) {
  const n = (name || '').replace(/\s+/g, '');
  if (!n) return 0;
  if (tpl.name === n) return 3;
  if (n.includes(tpl.name) || tpl.name.includes(n)) return 2;
  return [...tpl.name].filter((c) => n.includes(c)).length >= 2 ? 1 : 0;
}

// 정사각 자르기. 상자 크기는 화면에 맞춰 정하고, 저장은 512px.
function makeCropper(img, box) {
  const base = box / Math.min(img.naturalWidth, img.naturalHeight);
  const m = {
    img, z: 1, x: 0, y: 0,
    scale() { return base * this.z; },
    clamp() {
      const s = this.scale();
      this.x = Math.min(0, Math.max(box - img.naturalWidth * s, this.x));
      this.y = Math.min(0, Math.max(box - img.naturalHeight * s, this.y));
    },
    apply() { this.clamp(); img.style.transform = `translate(${this.x}px,${this.y}px) scale(${this.scale()})`; },
    zoom(z) {
      const c = box / 2;
      const s0 = this.scale();
      this.z = z;
      const s1 = this.scale();
      this.x = c - ((c - this.x) * s1) / s0;
      this.y = c - ((c - this.y) * s1) / s0;
      this.apply();
    },
    canvas() {
      const c = document.createElement('canvas');
      c.width = c.height = 512;
      const s = this.scale();
      c.getContext('2d').drawImage(img, -this.x / s, -this.y / s, box / s, box / s, 0, 0, 512, 512);
      return c;
    },
  };
  m.x = (box - img.naturalWidth * base) / 2;
  m.y = (box - img.naturalHeight * base) / 2;
  return m;
}

// 결과: { path } | { reset: true } | null
function openImagePicker(folder) {
  const st = { tab: 'tpl', cat: '전체', sel: null, editing: false, text: '', mine: null, busy: false, seq: 0 };
  const name = folder.name || '';
  // 지금 그림이 글씨 아이콘이면 맨 앞에 두고 글씨만 바꿀 수 있게 한다.
  const cur = signTplFor(folder.imgFile);
  const findTpl = (slug) => (slug === '@cur' ? cur : TEMPLATES.find((x) => x.slug === slug));
  const tile = (t) => `<button class="fm-ip-tile${st.sel === t ? ' on' : ''}" data-tpl="${t.slug}" title="${esc(t.name)}"><img src="${t.thumb || ''}" alt=""${t.mine ? ' data-cur-img' : ''}><b>${esc(t.mine ? '지금 그림' : t.name)}</b></button>`;
  return openModal(
    `<div class="fm-ip">
      <div class="fm-ip-head"><h3 id="fm-dialog-title">폴더 그림</h3><small>${esc(name || '이름 없는 폴더')}</small>
        <button class="fm-btn ghost fm-icon fm-ip-x" data-x aria-label="닫기">${icon('close')}</button></div>
      <div class="fm-ip-prev">
        <div class="fm-ip-pv"><div class="fm-ip-big" data-cur>${folderThumb(folder, 'fm-ip-thumb')}</div><span>지금</span></div>
        <span class="fm-ip-arrow">→</span>
        <div class="fm-ip-pv"><div class="fm-ip-big empty" data-new></div><span data-new-label>바꿀 그림</span></div>
        <div class="fm-ip-side"><span>사이드바 크기</span><div class="fm-ip-sb"><div data-sb-cur>${folderThumb(folder, 'fm-ip-thumb')}</div><div data-sb-new></div></div></div>
      </div>
      <div class="fm-ip-tabs" role="tablist"><button data-tab="tpl" class="on" role="tab">템플릿</button><button data-tab="mine" role="tab">내 그림</button></div>
      <div class="fm-ip-body" data-body></div>
      <div class="fm-ip-foot">
        <button class="fm-btn ghost" data-reset ${folder.imgFile ? '' : 'disabled'}>기본 아이콘으로</button><span class="fm-spacer"></span>
        <button class="fm-btn" data-x>취소</button><button class="fm-btn primary" data-apply disabled>적용</button>
      </div>
    </div>`,
    (modal, close) => {
      modal.classList.add('fm-wide');
      const body = modal.querySelector('[data-body]');
      const applyBtn = modal.querySelector('[data-apply]');
      // 지금 그림(에셋)을 읽어 큰 칸과 사이드바 칸에 보인다.
      const curThumbs = [...modal.querySelectorAll('[data-cur] .fm-thumb, [data-sb-cur] .fm-thumb')];
      const lazy = curThumbs[0]?.dataset.src;
      if (lazy) avatars.load(lazy).then((src) => {
        if (!src) return;
        curThumbs.forEach((el) => { const i = new Image(); i.src = src; el.replaceChildren(i); });
        if (cur) { cur.thumb = src; modal.querySelectorAll('[data-cur-img]').forEach((i) => { i.src = src; }); }
      });

      const putNew = (node, label) => {
        const big = modal.querySelector('[data-new]');
        const sb = modal.querySelector('[data-sb-new]');
        big.classList.toggle('empty', !node);
        big.replaceChildren();
        sb.replaceChildren();
        if (node) {
          big.append(node);
          const small = document.createElement('canvas');
          small.width = small.height = 116;
          if (node.tagName === 'CANVAS') small.getContext('2d').drawImage(node, 0, 0, 116, 116);
          else { const i = new Image(); i.src = node.src; sb.append(i); }
          if (node.tagName === 'CANVAS') sb.append(small);
        }
        modal.querySelector('[data-new-label]').textContent = label || '바꿀 그림';
        applyBtn.disabled = !node || st.busy;
      };

      const refreshNew = async () => {
        const seq = ++st.seq;
        if (st.tab === 'mine') { putNew(st.mine ? st.mine.canvas() : null); return; }
        if (!st.sel) { putNew(null); return; }
        if (!st.editing) { const i = new Image(); i.src = st.sel.thumb; putNew(i, st.sel.name); return; }
        modal.querySelector('[data-new-label]').textContent = '그리는 중…';
        try {
          const c = await composeSign(st.sel, st.text || ' ');
          if (seq === st.seq) putNew(c, '글씨 바꿈');
        } catch (err) {
          if (seq !== st.seq) return;
          toastError(err);
          st.editing = false;
          renderBody();
          refreshNew();
        }
      };
      const refreshSoon = debounce(refreshNew, 140);

      const renderTpl = () => {
        const list = TEMPLATES.filter((t) => st.cat === '전체' || t.cat === st.cat);
        const rec = TEMPLATES.map((t) => [t, templateScore(t, name)]).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([t]) => t);
        const edit = !st.sel ? '<p class="fm-ip-hint">템플릿을 고르면 위에 미리 보입니다. 글씨 바꾸기를 지원하는 그림은 폴더 이름으로 바꿀 수 있어요.</p>'
          : st.sel.editable === false
            ? `<div class="fm-ip-editbar"><div><b>${esc(st.sel.name)}</b><small>문구가 포함된 완성형 아이콘입니다. 적용을 눌러 사용하세요.</small></div></div>`
          : st.editing
            ? `<div class="fm-ip-edit"><input class="fm-field" data-text maxlength="${SIGN_MAX}" placeholder="종이에 쓸 글자" aria-label="종이에 쓸 글자"><button class="fm-btn" data-orig>원래 글씨</button></div>
               <p class="fm-ip-hint">빈 종이판에 새로 씁니다. 종이 모양에 맞춰 줄과 크기를 자동으로 맞춥니다(최대 ${SIGN_MAX}자).</p>`
            : `<div class="fm-ip-edit"><div class="fm-ip-nm"><b>${esc(st.sel.name)}</b><small>템플릿 그대로 쓰거나 글씨를 바꿀 수 있어요</small></div><button class="fm-btn" data-edit>${icon('edit')}글씨 바꾸기</button></div>`;
        body.innerHTML = `<div class="fm-ip-chips">${TEMPLATE_CATS.map((c) => `<button data-cat="${c}" class="${c === st.cat ? 'on' : ''}">${c}</button>`).join('')}</div>
          ${cur && st.cat === '전체' ? `<div class="fm-ip-sec">지금 그림 · 글씨만 바꿀 수 있어요</div><div class="fm-ip-grid">${tile(cur)}</div>` : ''}
          ${rec.length && st.cat === '전체' ? `<div class="fm-ip-sec">"${esc(name)}"에 어울리는 템플릿</div><div class="fm-ip-grid">${rec.map(tile).join('')}</div><div class="fm-ip-sec">전체 ${TEMPLATES.length}</div>` : ''}
          <div class="fm-ip-grid">${list.map(tile).join('')}</div>${edit}`;
        const input = body.querySelector('[data-text]');
        if (input) {
          input.value = st.text;
          input.oninput = () => { st.text = [...input.value].slice(0, SIGN_MAX).join(''); refreshSoon(); };
          setTimeout(() => { input.focus(); input.select(); });
        }
      };

      const loadUserFile = async (file, resetEl) => {
        if (!file) return;
        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          if (!['image/png', 'image/jpeg', 'image/webp'].includes(imageMime(bytes))) throw new Error('PNG·JPG·WebP 그림만 쓸 수 있습니다');
          const img = await bytesToImage(bytes);
          st.mine = makeCropper(img, 220);
          renderMine();
          refreshNew();
        } catch (err) { toastError(err); if (resetEl) resetEl.value = ''; }
      };

      const renderMine = () => {
        if (!st.mine) {
          body.innerHTML = `<label class="fm-ip-drop"><input type="file" accept="image/png,image/jpeg,image/webp" hidden>${icon('image')}<b>그림 고르기 또는 끌어다 놓기</b><span>PNG · JPG · WebP · 정사각으로 잘라 512px로 저장합니다</span></label>`;
          const drop = body.querySelector('.fm-ip-drop');
          const input = drop.querySelector('input');
          input.onchange = (e) => loadUserFile(e.target.files && e.target.files[0], e.target);
          drop.ondragenter = drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('drag-over'); };
          drop.ondragleave = (e) => { if (!drop.contains(e.relatedTarget)) drop.classList.remove('drag-over'); };
          drop.ondrop = (e) => {
            e.preventDefault();
            drop.classList.remove('drag-over');
            loadUserFile(e.dataTransfer?.files?.[0], input);
          };
          return;
        }
        body.innerHTML = `<div class="fm-ip-crop"><div class="fm-ip-cropbox" data-crop></div>
          <div class="fm-ip-cropctl"><label>확대<input type="range" data-zoom min="1" max="4" step="0.01" value="${st.mine.z}"></label>
          <span>끌어서 위치를 맞추세요</span><button class="fm-btn" data-other>${icon('image')}다른 그림</button></div></div>`;
        const box = body.querySelector('[data-crop]');
        box.append(st.mine.img);
        st.mine.apply();
        body.querySelector('[data-zoom]').oninput = (e) => { st.mine.zoom(+e.target.value); refreshSoon(); };
        body.querySelector('[data-other]').onclick = () => { st.mine = null; renderMine(); refreshNew(); };
        let pull = null;
        box.onpointerdown = (e) => { pull = { x: e.clientX, y: e.clientY, ox: st.mine.x, oy: st.mine.y }; box.setPointerCapture(e.pointerId); };
        box.onpointermove = (e) => { if (!pull) return; st.mine.x = pull.ox + e.clientX - pull.x; st.mine.y = pull.oy + e.clientY - pull.y; st.mine.apply(); };
        box.onpointerup = box.onpointercancel = () => { if (pull) { pull = null; refreshNew(); } };
      };

      const renderBody = () => {
        modal.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === st.tab));
        if (st.tab === 'tpl') renderTpl(); else renderMine();
      };

      body.addEventListener('click', (e) => {
        const cat = e.target.closest('[data-cat]');
        if (cat) { st.cat = cat.dataset.cat; renderTpl(); return; }
        const t = e.target.closest('[data-tpl]');
        if (t) {
          const tpl = findTpl(t.dataset.tpl);
          if (st.sel !== tpl) {
            st.sel = tpl;
            st.editing = !!(tpl && tpl.mine);
            if (st.editing) st.text = tpl.text || signTextFrom(name);
          }
          renderTpl(); refreshNew(); return;
        }
        if (e.target.closest('[data-edit]') && st.sel?.editable !== false) { st.editing = true; st.text = signTextFrom(name) || st.sel.sign || st.sel.name; renderTpl(); refreshNew(); return; }
        if (e.target.closest('[data-orig]')) {
          if (st.sel?.mine) { st.text = st.sel.text || ''; renderTpl(); refreshNew(); return; }
          st.editing = false; renderTpl(); refreshNew();
        }
      });
      modal.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { st.tab = b.dataset.tab; renderBody(); refreshNew(); }; });
      modal.querySelectorAll('[data-x]').forEach((b) => { b.onclick = () => close(null); });
      modal.querySelector('[data-reset]').onclick = () => close({ reset: true });
      applyBtn.onclick = async () => {
        if (st.busy) return;
        st.busy = true;
        applyBtn.disabled = true;
        applyBtn.textContent = '저장 중…';
        try {
          let bytes;
          if (st.tab === 'mine') bytes = await canvasBytes(st.mine.canvas());
          else if (st.editing) bytes = await canvasBytes(await composeSign(st.sel, st.text || ' '));
          else bytes = await fetchTemplateFile(`${st.sel.slug}.webp`);
          const path = await Risuai.saveAsset(bytes);
          if (!path) throw new Error('그림을 저장하지 못했습니다');
          if (st.tab === 'tpl') await signRemember(path, st.sel, st.editing ? (st.text || ' ') : (st.sel.sign || st.sel.name));
          close({ path });
        } catch (err) {
          toastError(err);
          st.busy = false;
          applyBtn.disabled = false;
          applyBtn.textContent = '적용';
        }
      };
      renderBody();
    },
  );
}

// ── src/ui/signs.js ──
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

// ── src/ui/favorites.js ──
// 즐겨찾기: 봇 별표와 폴더 고정, 사이드바 바로가기 폴더 설정.
// 서버 플러그인 저장소에 두어 기기끼리 같이 쓴다. 1.0.3~1.0.4 는 기기 저장소(risuFolderMaster.extras)에 있었으므로
// 서버에 아직 없으면 처음 한 번 옮긴다.
// 쓸 때는 서버 값을 다시 읽어 이번 변경만 얹는다(다른 기기에서 넣은 별표를 덮어쓰지 않게).
// 바로가기 폴더(core/shortcut.js)를 켜면 별표가 바뀔 때마다 사이드바 폴더도 맞춘다.

const FAV_KEY = 'risuFolderMaster.favorites';
const FAV_LEGACY_KEY = 'risuFolderMaster.extras';
const FAV_SORTS = [['added', '추가한 순'], ['recent', '최근 대화'], ['name', '이름']];
const FAV_HOME_MAX = 12;
const FAV_POLL_MS = 4000;
const SHORTCUT_GUARD_XID = 'risu-folder-master-favorites-guard';
const PLUGIN_NAME = 'risu_folder_master';
const fav = { stars: [], pins: [], folder: favFolderNorm(null), sort: 'added' };
let favQueue = Promise.resolve();
let favPollTimer = null;
let favPollIdle = false;
// 해적판은 setItem 이 서버에 늦게 반영되어 바로 읽으면 옛 값이 온다. 아직 반영 안 된 내 변경을 기억해 읽을 때마다 다시 얹는다.
const favPending = [];
const FAV_PENDING_MS = 60000;

function favNorm(v) {
  return Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' && x))] : [];
}

function favFolderNorm(v) {
  const o = v && typeof v === 'object' ? v : {};
  return {
    on: o.on === true,
    name: typeof o.name === 'string' ? o.name.slice(0, 80) : '',
    imgFile: typeof o.imgFile === 'string' ? o.imgFile : '',
  };
}

function favRecord(v) {
  const o = v && typeof v === 'object' ? v : {};
  return { stars: favNorm(o.stars), pins: favNorm(o.pins), folder: favFolderNorm(o.folder) };
}

// 즐겨찾기 바로가기 폴더 한 칸(sidebarplus.js 의 shortcutOpts 가 최근 대화·라벨 폴더와 함께 모은다).
function favShortcutItem() {
  return fav.folder.on ? { id: SHORTCUT_ID, name: fav.folder.name || SHORTCUT_NAME, color: 'yellow', imgFile: fav.folder.imgFile, ids: fav.stars } : null;
}

function favReflected(state, op) {
  if (op.key === 'folder') return Object.entries(op.set).every(([k, v]) => state.folder[k] === favFolderNorm({ ...state.folder, [k]: v })[k]);
  return (op.add || []).every((id) => state[op.key].includes(id)) && (op.remove || []).every((id) => !state[op.key].includes(id));
}

// 서버 값 + 아직 반영되지 않은 내 변경.
async function favRead() {
  const saved = await Risuai.pluginStorage.getItem(FAV_KEY);
  let state = favRecord(saved);
  const now = Date.now();
  for (let i = favPending.length - 1; i >= 0; i--) {
    if (now - favPending[i].at > FAV_PENDING_MS || favReflected(state, favPending[i].op)) favPending.splice(i, 1);
  }
  for (const { op } of favPending) state = favApply(state, op);
  return { saved, state };
}

async function favLoad() {
  try {
    const { saved, state } = await favRead();
    if (saved && typeof saved === 'object') {
      Object.assign(fav, state);
      return;
    }
    const legacy = await ui.prefs?.getItem(FAV_LEGACY_KEY);
    Object.assign(fav, favRecord({ stars: legacy?.stars, pins: legacy?.pins }));
    if (fav.stars.length || fav.pins.length) await Risuai.pluginStorage.setItem(FAV_KEY, favRecord(fav));
  } catch {}
}

// 지금 순서에 없는 봇·폴더는 뺀다(지워진 봇, 다른 곳에서 삭제한 폴더).
function favPrune(state) {
  if (!ui.order.length) return state;
  const bots = new Set(orderBotIds(ui.order));
  const folders = new Set(ui.order.filter(isFolder).map((f) => f.id));
  return { ...state, stars: state.stars.filter((id) => bots.has(id)), pins: state.pins.filter((id) => folders.has(id)) };
}

// op = { key: 'stars'|'pins', add?, remove? } | { key: 'folder', set }
function favApply(state, op) {
  if (op.key === 'folder') return { ...state, folder: favFolderNorm({ ...state.folder, ...op.set }) };
  const list = state[op.key].filter((id) => !op.remove?.includes(id));
  for (const id of op.add || []) if (!list.includes(id)) list.push(id);
  return { ...state, [op.key]: list };
}

function favChange(op) {
  Object.assign(fav, favApply(fav, op));
  render(true);
  favQueue = favQueue.then(async () => {
    const { state } = await favRead();
    const next = favPrune(favApply(state, op));
    favPending.push({ op, at: Date.now() });
    await Risuai.pluginStorage.setItem(FAV_KEY, next);
    Object.assign(fav, next);
    if (shortcutState.dbOk && (shortcutAnyOn() || op.key === 'folder')) await saver.syncShortcut();
    await shortcutGuard();
  }).catch((err) => toast('즐겨찾기를 저장하지 못했습니다: ' + errorText(err), { error: true })).then(() => render(true));
  return favQueue;
}

// ── 사이드바 바로가기 폴더 ──

// 사이드바에서 바로가기 폴더(맨 위 폴더들)를 끌 수 없게 한다. Chromium 계열만 막히고, 오른쪽 클릭 메뉴(이름·색·그림)는
// 막을 수 없으므로 그 밖의 손질은 syncShortcut 이 되돌린다. CSS 는 DOMPurify 를 거치므로 < > & 를 쓰지 않는다.
function shortcutGuardCSS(count = 1) {
  return SIDEBAR_SCROLL.split(',').map((sel) => {
    const top = `${sel.trim()} .group:not(.z-10):nth-child(-n+${count} of .group)`;
    return `${top},${top} *,${top} + .rounded-lg *{-webkit-user-drag:none!important}\n${top} + .rounded-lg .h-4{pointer-events:none!important}`;
  }).join('\n');
}

async function shortcutGuard() {
  const count = shortcutCount();
  try {
    const doc = count ? await Risuai.getRootDocument() : rootDoc;
    if (!doc) return;
    rootDoc = doc;
    await setRootStyle(doc, SHORTCUT_GUARD_XID, count ? shortcutGuardCSS(count) : '');
  } catch {}
}

// 창을 한 번 연 뒤(DB 권한을 이미 받은 뒤)에만 돈다. 다른 기기에서 바꾼 즐겨찾기도 다시 읽어 맞춘다.
function shortcutPollStart() {
  // 모두 꺼져 있어도 쉬는 상태로 시작한다(다른 기기에서 켜면 알아채도록). 데이터 권한을 받은 뒤에만.
  if (favPollTimer || !shortcutState.dbOk) return;
  favPollIdle = !shortcutAnyOn();
  let idle = 0;
  favPollTimer = setInterval(async () => {
    try {
      // 모두 꺼져 있으면 설정만 가끔(약 30초마다) 다시 읽는다. 다른 기기에서 다시 켜면 여기서 알아챈다.
      if (favPollIdle && ++idle % 8) return;
      Object.assign(fav, (await favRead()).state);
      await shortcutReloadStores();
      recentWatchSync();
      if (!shortcutAnyOn()) {
        if (!favPollIdle) { favPollIdle = true; await saver.syncShortcut(); await shortcutGuard(); }
        return;
      }
      if (favPollIdle) { favPollIdle = false; idle = 0; }
      if (await saver.syncShortcut() === 'written') { await shortcutGuard(); if (ui.app) { ui.order = await readOrder(); render(true); } }
    } catch {}
  }, FAV_POLL_MS);
}

function shortcutPollStop() {
  clearInterval(favPollTimer);
  favPollTimer = null;
  favPollIdle = false;
}

async function shortcutStartup() {
  await favLoad();
  await shortcutReloadStores();
  await cleanupResume();
  await homeLoad();
  if (shortcutAnyOn()) {
    // 켜질 때 한 번 맞춘다. 꺼져 있던 동안 원래 자리를 잃은 봇을 저장된 기록(home)으로 되돌리고, 감시도 바로 시작한다.
    try { await saver.syncShortcut(); } catch {}
    await shortcutGuard();
    shortcutPollStart();
  }
  recentWatchStart();
}

// 플러그인을 지우거나 끌 때 바로가기 폴더를 지운다. RisuAI는 목록에서 먼저 빼고 플러그인을 다시 불러오므로,
// 이때 목록에 켜진 채로 남아 있으면 단순 다시 불러오기(업데이트·다른 플러그인 변경)라 그대로 둔다.
// 호스트가 정리를 1초까지만 기다리므로 권한 창이 필요하면(3일 지남) 정리하지 못할 수 있다. 확실히 지우려면 먼저 옵션을 끈다.
async function shortcutUnloadCleanup() {
  shortcutPollStop();
  recentWatchStop();
  if (!shortcutAnyOn()) return;
  const db = await Risuai.getDatabase(['plugins', 'characterOrder']);
  if (!db) return;
  const me = (Array.isArray(db.plugins) ? db.plugins : []).find((p) => p && p.name === PLUGIN_NAME);
  if (me && me.enabled !== false) return;
  // 지우거나 끄는 경우: 정리 폴더 기록도 지운다(다시 켰을 때 없는 폴더를 지켜보지 않게).
  try { await (await Risuai.getLocalPluginStorage()).setItem('risuFolderMaster.cleanup', null); } catch {}
  const raw = cloneOrder(db.characterOrder);
  if (!raw.some(isShortcut)) return;
  await Risuai.setDatabaseLite({ characterOrder: shortcutBase(raw, shortcutState.last) });
}

async function shortcutToggle(on) {
  if (on && !fav.stars.length) toast('즐겨찾는 봇이 생기면 사이드바 맨 위에 폴더가 생깁니다');
  await favChange({ key: 'folder', set: { on } });
  if (shortcutAnyOn()) shortcutPollStart(); // 모두 끄면 감시는 저절로 쉬는 상태가 된다(다른 기기에서 다시 켜면 알아챔)
  toast(on ? '사이드바 맨 위에 즐겨찾기 폴더를 만들었습니다' : '사이드바 즐겨찾기 폴더를 지웠습니다');
}

async function shortcutRename() {
  const name = await askText('사이드바 즐겨찾기 폴더 이름', { value: fav.folder.name || SHORTCUT_NAME, confirm: '바꾸기' });
  if (!name) return;
  await favChange({ key: 'folder', set: { name: name === SHORTCUT_NAME ? '' : name } });
}

async function shortcutImage() {
  const result = await openImagePicker({ name: (fav.folder.name || SHORTCUT_NAME).replace(/^[^\p{L}\p{N}]+/u, ''), imgFile: fav.folder.imgFile, color: 'yellow' });
  if (!result) return;
  await favChange({ key: 'folder', set: { imgFile: result.reset ? '' : result.path } });
  toast(result.reset ? '즐겨찾기 폴더 그림을 기본으로 되돌렸습니다' : fav.folder.on ? '즐겨찾기 폴더 그림을 바꿨습니다(사이드바에도 적용)' : '즐겨찾기 폴더 그림을 바꿨습니다(사이드바 폴더를 켜면 적용)');
}

function favIsStar(id) { return fav.stars.includes(id); }
function favIsPin(fid) { return fav.pins.includes(fid); }

function favToggleStar(id) {
  const on = favIsStar(id);
  favChange({ key: 'stars', [on ? 'remove' : 'add']: [id] });
  toast(on ? `"${botName(id) || '봇'}" 즐겨찾기 해제` : `"${botName(id) || '봇'}" 즐겨찾기에 추가`);
}

function favToggleSelected() {
  const ids = [...ui.selected];
  if (!ids.length) { toast('즐겨찾기에 넣을 봇을 먼저 선택하세요'); return; }
  const remove = ids.every(favIsStar);
  favChange({ key: 'stars', [remove ? 'remove' : 'add']: ids });
  toast(`${ids.length}개 봇 즐겨찾기 ${remove ? '해제' : '추가'}`);
}

function favTogglePin(fid) {
  const on = favIsPin(fid);
  favChange({ key: 'pins', [on ? 'remove' : 'add']: [fid] });
  toast(on ? '폴더 고정을 해제했습니다' : '즐겨찾기에 폴더를 고정했습니다');
}

// 별표한 봇(지금 순서에 있는 것만)을 정렬 기준대로.
function favStarIds() {
  const live = new Set(orderBotIds(ui.order));
  const ids = fav.stars.filter((id) => live.has(id));
  if (fav.sort === 'recent') {
    const last = (id) => roster.chars.get(id)?.last || 0;
    return ids.map((id, i) => [id, i]).sort((a, b) => last(b[0]) - last(a[0]) || a[1] - b[1]).map(([id]) => id);
  }
  if (fav.sort === 'name') {
    return ids.map((id, i) => [id, i, botName(id)]).sort((a, b) => (!a[2]) - (!b[2]) || a[2].localeCompare(b[2], 'ko') || a[1] - b[1]).map(([id]) => id);
  }
  return ids;
}

function favPinnedFolders(model) {
  return fav.pins.map((id) => model.folders.find((f) => f.id === id)).filter(Boolean);
}

function favFolderName(id) {
  const f = ui.order.find((x) => isFolder(x) && x.data.includes(id));
  return f ? f.name || '이름 없음' : '폴더 밖';
}

function favStarButton(id) {
  const on = favIsStar(id);
  const label = on ? '즐겨찾기 해제' : '즐겨찾기에 추가';
  return `<button class="fm-star${on ? ' on' : ''}" data-star="${esc(id)}" aria-pressed="${on}" title="${label}" aria-label="${label}">${icon('star')}</button>`;
}

function favRailHtml(model, nav) {
  const pins = favPinnedFolders(model);
  return nav(`data-view="${VIEW_STARS}"`, favIconHtml(), '즐겨찾기', favStarIds().length, ui.view === VIEW_STARS ? ' on' : '')
    + (pins.length ? `<div class="fm-rail-label fm-fav-label"><span>고정한 폴더</span></div>` + pins.map((f) =>
      nav(`data-view="${esc(f.id)}" data-folder="${esc(f.id)}" data-drop="${esc(f.id)}"`, folderThumb(f), f.name || '이름 없음', f.data.length, ui.view === f.id ? ' on' : '')).join('') : '');
}

function favHeadHtml() {
  return titleHtml(favIconHtml(), '즐겨찾는 봇', `${favStarIds().length}개 · 원래 폴더 위치는 그대로`, 'data-fav-menu');
}

function favBar() {
  return [sortSelect('data-fav-sort', FAV_SORTS, fav.sort), selectButtons() + displaySeg()];
}

// 켜기·끄기 스위치. 누르면 바로 바뀐다(확인창 없음).
function favSwitchHtml(on, attrs, label) {
  return `<button class="fm-switch${on ? ' on' : ''}" role="switch" aria-checked="${on}" aria-label="${esc(label)}" title="${esc(label)}" ${attrs}><i></i></button>`;
}

// 즐겨찾기 화면 위: 사이드바 바로가기 폴더 토글·이름·그림.
function favShortcutBarHtml() {
  const on = fav.folder.on;
  const thumb = folderThumb({ imgFile: fav.folder.imgFile, color: 'yellow' });
  return `<div class="fm-fav-bar${on ? ' on' : ''}"><button class="fm-fav-bar-thumb" data-act="fav-folder-image" title="그림 바꾸기" aria-label="즐겨찾기 폴더 그림 바꾸기">${thumb}</button><div class="fm-fav-bar-text"><b>사이드바 즐겨찾기 폴더</b>
    <small>${on ? `RisuAI 사이드바 맨 위 「${esc(fav.folder.name || SHORTCUT_NAME)}」에서 바로 엽니다. 봇은 복사되지 않고 원래 폴더에도 그대로 있습니다. 이 폴더는 여기서만 고칠 수 있고, 사이드바에서 고친 것은 되돌아갑니다.` : '켜면 RisuAI 사이드바 맨 위에 즐겨찾는 봇의 바로가기 폴더가 생깁니다. 봇은 복사되지 않습니다. 플러그인을 지우기 전에 끄면 깔끔하게 정리됩니다.'}</small></div>
    <div class="fm-fav-bar-acts"><button class="fm-btn" data-act="fav-folder-rename">${icon('edit')}<span class="fm-text">이름</span></button><button class="fm-btn" data-act="fav-folder-image">${icon('image')}<span class="fm-text">그림</span></button>
    ${favSwitchHtml(on, 'data-act="fav-folder-toggle"', '사이드바 즐겨찾기 폴더 켜기/끄기')}</div></div>`;
}

// 즐겨찾기 아이콘: 고른 그림이 있으면 그 그림, 없으면 별.
function favIconHtml() {
  return fav.folder.imgFile ? folderThumb({ imgFile: fav.folder.imgFile, color: 'yellow' }) : `<span class="fm-thumb plain fm-fav-ic">${icon('star')}</span>`;
}

function favFolderTitle() {
  return fav.folder.name || SHORTCUT_NAME;
}

// 왼쪽 목록 「즐겨찾기」·즐겨찾기 머리에서 오른쪽 클릭(길게 누르기) 메뉴.
function favMenuItems() {
  return [
    ['fav-image', 'image', '그림 바꾸기'],
    ['fav-rename', 'edit', '이름 바꾸기'],
    ['fav-toggle', 'sidebar', fav.folder.on ? '사이드바 폴더 끄기' : '사이드바 폴더 켜기'],
  ];
}

function runFavMenuAction(act) {
  ({ 'fav-image': shortcutImage, 'fav-rename': shortcutRename, 'fav-toggle': favFolderToggle })[act]?.();
}

function favFolderToggle() {
  return shortcutToggle(!fav.folder.on);
}

// 첫 화면 검색: 별표한 봇 중 맞는 것을 맨 위에.
function favSearchHtml() {
  const hits = favStarIds().filter(matches);
  if (!hits.length) return '';
  return `<section class="fm-section"><div class="fm-section-head"><span class="fm-fav-ic">${icon('star')}</span><h3>즐겨찾기</h3><span>${hits.length}</span></div>${gridHtml(hits, VIEW_STARS, '', false)}</section>`;
}

const FAV_CSS = `
.fm-star{width:26px;height:28px;border-radius:8px;display:grid;place-items:center;color:var(--faint);opacity:1;transition:background-color .12s,color .12s}
.fm-star .fm-i{width:15px;height:15px}
.fm-star.on{color:var(--gold)}
.fm-star.on .fm-i{fill:currentColor}
.fm-star:hover{background:var(--bg);color:var(--gold)}
.fm-app.is-reorder .fm-star{display:none}
.fm-fav-ic,.fm-thumb.fm-fav-ic,.fm-section-head .fm-fav-ic{color:var(--gold);display:inline-grid;place-items:center}
.fm-thumb.fm-fav-ic{background:var(--gold-bg);color:var(--gold)}
.fm-fav-ic .fm-i{fill:currentColor}
.fm-section-head .fm-fav-ic .fm-i{width:14px;height:14px}
.fm-section-head button+button{margin-left:0}
.fm-fav-pin{position:absolute;top:6px;left:6px;width:18px;height:18px;border-radius:6px;display:grid;place-items:center;background:var(--gold-bg);color:var(--gold)}.fm-fav-pin .fm-i{width:11px;height:11px;fill:currentColor}
.fm-fav-sort{display:inline-flex;padding:2px;gap:2px;border-radius:9px;background:var(--bg);border:1px solid var(--line)}
.fm-fav-sort button{font-size:11.5px;font-weight:600;padding:4px 9px;border-radius:7px;color:var(--muted);white-space:nowrap;transition:background-color .12s,color .12s}
.fm-fav-sort button:hover{color:var(--text)}
.fm-fav-sort button.on{background:var(--surface-2);color:var(--text);box-shadow:inset 0 1px 0 var(--shine),var(--shadow-card)}
.fm-meta .fm-fav-where{color:var(--muted);min-width:0;overflow:hidden;text-overflow:ellipsis;flex:0 1 auto}
.fm-fav-bar{display:flex;align-items:center;gap:12px;padding:11px 13px;margin:0 0 14px;border:1px solid var(--line-2);border-radius:13px;background:var(--surface);box-shadow:inset 0 1px 0 var(--shine),var(--shadow-card)}
.fm-fav-bar.on{border-color:var(--gold-line);background:linear-gradient(90deg,var(--gold-bg) 0%,var(--surface) 40%)}
.fm-fav-bar .fm-thumb{flex:none}
.fm-fav-bar-thumb{flex:none;border-radius:10px;padding:0}
.fm-fav-bar-thumb:hover .fm-thumb,.fm-fav-bar-thumb:focus-visible .fm-thumb{outline:2px solid var(--accent);outline-offset:2px}
.fm-fav-bar-text{flex:1;min-width:0;display:grid;gap:3px}
.fm-fav-bar-text b{font-size:13px;font-weight:650}
.fm-fav-bar-text small{font-size:11.5px;color:var(--muted);line-height:1.5}
.fm-fav-bar-acts{display:flex;align-items:center;gap:6px;flex:none}
.fm-switch{position:relative;width:44px;height:26px;border-radius:13px;background:var(--surface-2);border:1px solid var(--line-2);flex:none;transition:background-color .15s,border-color .15s}
.fm-switch i{position:absolute;top:2px;left:2px;width:20px;height:20px;border-radius:50%;background:var(--muted);transition:transform .15s,background-color .15s}
.fm-switch.on{background:var(--accent);border-color:var(--accent)}
.fm-switch.on i{transform:translateX(18px);background:var(--button-text)}
.fm-switch:focus-visible{outline:2px solid var(--accent-2);outline-offset:2px}
.fm-switch:disabled{opacity:.5}
@media (prefers-reduced-motion:reduce){.fm-switch,.fm-switch i{transition:none}}
@media (max-width:560px){.fm-fav-bar{flex-wrap:wrap}.fm-fav-bar-acts{width:100%;justify-content:flex-end}.fm-fav-sort button{padding:4px 7px}}
`;

// ── src/ui/sidebarplus.js ──
// 사이드바 바로가기 폴더 모음(최근 대화·즐겨찾기·라벨)과 「최근 대화」 추적.
// 최근 대화: 4초마다 지금 열린 봇 번호만 확인하고(권한 필요 없음), 바뀌면 그 봇을 「최근에 연 봇」 기록 맨 앞에 둔다.
// 사이드바 폴더에 쓰려면 데이터 권한이 필요하다. 이번 세션에 권한을 받지 않았으면 봇을 바꿀 때 한 번 요청하고,
// 거절되면 이번 세션에는 다시 묻지 않는다(폴더 마스터 창을 열면 다시 맞춘다).

const PLUS_KEY_SERVER = 'risuFolderMaster.plus';
const RECENT_KEY = 'risuFolderMaster.recent';
const RECENT_POLL_MS = 4000;
const plusStore = createSyncStore(PLUS_KEY_SERVER, plusNorm, plusApply);
const recentStore = createSyncStore(RECENT_KEY, recentNorm, recentApply);
const recentWatch = { timer: null, lastIdx: null, busy: false, denied: false };
// 임시 정리 폴더. 새로고침해도 이어지도록 이 기기에 적어 둔다.
const CLEANUP_KEY = 'risuFolderMaster.cleanup';
const CLEANUP_POLL_MS = 1000;
const CLEANUP_MAX_MS = 60 * 60e3;
// ended: 이 기기에서 끝낸 정리 폴더의 만료 시각(다른 기기 폴더로 착각해 되살리지 않게).
const cleanup = { ids: [], timer: null, sawOpen: false, started: 0, busy: false, ended: new Set() };

function labelFolderDef() {
  const lid = plusStore.state.labelFolder.lid;
  return lid ? labelStore.state.defs.find((d) => d.id === lid) || null : null;
}

function recentIds() {
  const r = plusStore.state.recent;
  const live = shortcutState.last ? orderBotIds(shortcutState.last) : null;
  return recentRank(live, recentStore.state.list, roster.chars, { count: r.count, exclude: r.noStars ? fav.stars : [] });
}

function labelFolderIds() {
  const def = labelFolderDef();
  if (!def) return [];
  const tagged = Object.entries(labelStore.state.tags).filter(([, l]) => l.includes(def.id)).map(([b]) => b);
  if (!shortcutState.last) return tagged;
  const set = new Set(tagged);
  return orderBotIds(shortcutState.last).filter((id) => set.has(id));
}

// 사이드바 맨 위에 둘 바로가기 폴더들(위에서부터). store.js 의 rawFor 가 부른다.
function shortcutOpts() {
  const r = plusStore.state.recent;
  const recent = r.on ? { id: RECENT_ID, name: r.name || RECENT_NAME, color: 'blue', imgFile: r.imgFile, ids: recentIds() } : null;
  const favItem = favShortcutItem();
  const list = r.first === 'favorites' ? [favItem, recent] : [recent, favItem];
  // 정리 폴더는 맨 위(사이드바 첫 칸)로. 닫힘 감지가 첫 칸을 본다.
  if (cleanup.ids.length) list.unshift({ id: CLEANUP_ID, name: CLEANUP_NAME, color: 'red', imgFile: plusStore.state.cleanup.imgFile, ids: cleanup.ids, until: cleanup.started + CLEANUP_MAX_MS });
  const def = labelFolderDef();
  if (def) {
    const lf = plusStore.state.labelFolder;
    list.push({ id: LABEL_FOLDER_ID, name: lf.name || `${def.emoji ? def.emoji + ' ' : ''}${def.name}`, color: def.color, imgFile: lf.imgFile, ids: labelFolderIds() });
  }
  return list.filter(Boolean);
}

function shortcutAnyOn() {
  return fav.folder.on || plusStore.state.recent.on || !!labelFolderDef() || cleanup.ids.length > 0;
}

// 지금 사이드바 맨 위에 생길 바로가기 폴더 수(끌기 막기 CSS 용).
function shortcutCount() {
  return shortcutOpts().filter((sc) => {
    if (!shortcutState.last) return sc.ids.length > 0;
    const live = new Set(orderBotIds(shortcutState.last));
    return sc.ids.some((id) => live.has(id));
  }).length;
}

async function shortcutReloadStores() {
  await Promise.all([plusStore.load(), recentStore.load(), labelStore.load()]);
}

// ── 임시 정리 폴더 ──

// 아직 남아 있는(지우지 않은) 정리 대상.
function cleanupLive() {
  const live = new Set(orderBotIds(shortcutState.last || ui.order || []));
  return cleanup.ids.filter((id) => live.has(id));
}

async function cleanupSave() {
  try { await (await Risuai.getLocalPluginStorage()).setItem(CLEANUP_KEY, cleanup.ids.length ? { ids: cleanup.ids, started: cleanup.started } : null); } catch {}
}

// 이 기기의 정리 기록만 지운다(DB는 건드리지 않음).
function cleanupForget() {
  if (cleanup.started) cleanup.ended.add(cleanup.started + CLEANUP_MAX_MS);
  clearInterval(cleanup.timer);
  cleanup.timer = null;
  cleanup.ids = [];
  cleanupSave();
}

function cleanupWatch() {
  clearInterval(cleanup.timer);
  cleanup.sawOpen = false;
  cleanup.sawCheck = 0;
  cleanup.timer = setInterval(cleanupTick, CLEANUP_POLL_MS);
}

async function cleanupStart(ids) {
  await shortcutIconEnsure('cleanup');
  cleanup.ids = [...new Set(ids)];
  cleanup.started = Date.now();
  await cleanupSave();
  if (!(await shortcutResync())) { cleanupForget(); throw new Error('정리 폴더를 만들지 못했습니다. 잠시 뒤 다시 해 주세요'); }
  cleanupWatch();
}

// 시작할 때: 새로고침 전에 쓰던 정리 폴더가 있으면 다시 지켜본다(사이드바에서 열었다 닫으면 사라짐).
async function cleanupResume() {
  try {
    const saved = await (await Risuai.getLocalPluginStorage()).getItem(CLEANUP_KEY);
    if (!saved || !Array.isArray(saved.ids) || !saved.ids.length) return;
    cleanup.ids = saved.ids.filter((x) => typeof x === 'string');
    cleanup.started = Number(saved.started) || Date.now();
    cleanupWatch();
  } catch {}
}

async function cleanupEnd(reason) {
  if (!cleanup.ids.length && !cleanup.timer) return false;
  if (Date.now() < (cleanup.retryAt || 0)) return false;
  const until = cleanup.started + CLEANUP_MAX_MS;
  const ids = cleanup.ids;
  cleanup.ended.add(until);
  cleanup.ids = [];
  // 저장에 실패하면 정리 상태를 되돌려 두고 10초 뒤에 다시 끝내 본다(완료로 보이지 않게).
  if (!(await shortcutResync())) {
    cleanup.ended.delete(until);
    cleanup.ids = ids;
    cleanup.retryAt = Date.now() + 10000;
    cleanup.pendingEnd = reason || ' ';
    return false;
  }
  cleanup.retryAt = 0;
  cleanup.pendingEnd = '';
  clearInterval(cleanup.timer);
  cleanup.timer = null;
  await cleanupSave();
  if (ui.app) { render(true); if (reason) toast(reason); }
  return true;
}

// 사이드바 첫 칸(정리 폴더)이 열렸다가 닫히면 끝낸다. 봇을 다 지웠거나 1시간이 지나도 끝낸다.
async function cleanupTick() {
  if (cleanup.busy) return;
  cleanup.busy = true;
  try {
    // 끝내기가 저장 실패로 미뤄졌으면 10초 뒤 다시 끝낸다.
    if (cleanup.pendingEnd && Date.now() >= (cleanup.retryAt || 0)) { await cleanupEnd(cleanup.pendingEnd.trim()); return; }
    if (Date.now() - cleanup.started > CLEANUP_MAX_MS) {
      // 권한을 아직 안 받았으면 이 기기 기록만 지운다. 폴더는 만료 시각이 지나 다음에 창을 열 때 사라진다.
      if (!shortcutState.dbOk) { cleanupForget(); return; }
      await cleanupEnd('정리 폴더를 1시간이 지나 정리했습니다'); return;
    }
    // 데이터 권한을 이미 받았을 때만 순서를 다시 읽는다(시작 직후 권한 창을 띄우지 않게).
    if (shortcutState.dbOk) {
      try { ui.order = await readOrder(); } catch {}
      if (!cleanupLive().length) { await cleanupEnd('정리할 봇을 모두 지워 정리 폴더를 없앴습니다'); return; }
      // 폴더가 실제로 없으면(플러그인을 껐다 켰거나 다른 곳에서 지움) 사이드바 첫 칸을 정리 폴더로 착각하지 않게 멈춘다.
      let first = null;
      try { first = (await readRawOrder())[0]; } catch {}
      if (first && !(isShortcut(first) && first.id === CLEANUP_ID) && cleanup.sawCheck++ > 2) { await cleanupEnd(''); return; }
    }
    let doc = rootDoc;
    if (!doc) { try { doc = await Risuai.getRootDocument(); rootDoc = doc; } catch { doc = null; } }
    if (!doc) return;
    const items = await sidebarTopItems(doc);
    if (!items || !items.length) return;
    const open = !!items[0].box;
    if (open) cleanup.sawOpen = true;
    else if (cleanup.sawOpen) await cleanupEnd('정리 폴더를 닫아 없앴습니다');
  } catch {} finally { cleanup.busy = false; }
}

// 첫 화면 띠: 정리 폴더를 쓰는 중이면 남은 수와 끝내기 버튼.
function cleanupBannerHtml() {
  if (!cleanup.ids.length) return '';
  const n = cleanupLive().length;
  return `<div class="fm-arch-banner fm-clean-banner"><span class="fm-arch-ic">🧹</span><div><b>사이드바 맨 위 「${CLEANUP_NAME}」 폴더 · 남은 봇 ${n}개</b><small>폴더를 열어 봇을 누르고 RisuAI에서 지우세요. 폴더를 닫으면 사라집니다(봇은 원래 자리 그대로).</small></div>
    <button class="fm-btn" data-act="cleanup-end">정리 끝내기</button></div>`;
}

// ── 최근 대화·정리 폴더 아이콘 ──
// 기본 아이콘은 플러그인에 들어 있다(defaulticons.js). 처음 쓸 때 RisuAI 에셋으로 한 번 저장하고 그 경로를 서버에 기억한다.

const SHORTCUT_ICON = {
  recent: { name: '최근 대화', color: 'blue', store: 'recent' },
  cleanup: { name: '정리 중', color: 'red', store: 'cleanup' },
};

function b64Bytes(dataUrl) {
  const bin = atob(String(dataUrl).split(',')[1] || '');
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function shortcutIconDefault(kind) {
  const src = typeof DEFAULT_ICONS === 'object' ? DEFAULT_ICONS[kind] : '';
  if (!src) return '';
  try { return (await Risuai.saveAsset(b64Bytes(src))) || ''; } catch { return ''; }
}

// 아이콘이 아직 없으면 기본 아이콘을 넣는다.
async function shortcutIconEnsure(kind) {
  const meta = SHORTCUT_ICON[kind];
  if (plusStore.state[meta.store].imgFile) return;
  const path = await shortcutIconDefault(kind);
  if (path) await plusStore.change({ k: meta.store, set: { imgFile: path } }).catch(() => {});
}

// 아이콘 고르기(폴더 그림 창 재사용). 「기본 아이콘으로」는 플러그인 기본 아이콘으로 되돌린다.
async function shortcutIconPick(kind) {
  const meta = SHORTCUT_ICON[kind];
  const cur = plusStore.state[meta.store].imgFile;
  const result = await openImagePicker({ name: meta.name, imgFile: cur, color: meta.color });
  if (!result) return false;
  const path = result.reset ? await shortcutIconDefault(kind) : result.path;
  await plusStore.change({ k: meta.store, set: { imgFile: path || '' } });
  if (shortcutState.dbOk) await shortcutResync();
  toast(result.reset ? `${meta.name} 폴더 아이콘을 기본으로 되돌렸습니다` : `${meta.name} 폴더 아이콘을 바꿨습니다`);
  return true;
}

function shortcutIconButton(kind) {
  const meta = SHORTCUT_ICON[kind];
  const thumb = folderThumb({ imgFile: plusStore.state[meta.store].imgFile, color: meta.color });
  return `<button class="fm-sc-icon" data-sc-icon="${kind}" title="${meta.name} 폴더 아이콘 바꾸기" aria-label="${meta.name} 폴더 아이콘 바꾸기">${thumb}</button>`;
}

// ── 최근 대화 추적 ──

function recentWatchStart() {
  if (recentWatch.timer || !plusStore.state.recent.on) return;
  // 마지막 대화 시각(기기에 저장된 봇 요약)도 순위에 쓴다.
  if (!roster.store) rosterLoadCache().catch(() => {});
  recentWatch.timer = setInterval(recentTick, RECENT_POLL_MS);
  recentTick();
}

// 다른 기기에서 켜고 끈 것까지 맞춘다.
function recentWatchSync() {
  if (plusStore.state.recent.on) recentWatchStart(); else recentWatchStop();
}

function recentWatchStop() {
  clearInterval(recentWatch.timer);
  recentWatch.timer = null;
  recentWatch.lastIdx = null;
}

async function recentTick() {
  if (recentWatch.busy) return;
  if (!plusStore.state.recent.on) { recentWatchStop(); return; }
  recentWatch.busy = true;
  try {
    let idx;
    try { idx = await Risuai.getCurrentCharacterIndex(); } catch { recentWatchStop(); return; }
    if (typeof idx !== 'number' || idx < 0 || idx === recentWatch.lastIdx) return;
    recentWatch.lastIdx = idx;
    const c = await Risuai.getCharacter();
    if (!c || typeof c.chaId !== 'string' || !c.chaId || !plusStore.state.recent.on) return;
    if (recentStore.state.list[0]?.id === c.chaId) return;
    await recentStore.change({ id: c.chaId, at: Date.now() });
    await recentSidebarSync();
  } catch {} finally { recentWatch.busy = false; }
}

async function recentSidebarSync() {
  if (!plusStore.state.recent.on || recentWatch.denied) return;
  try {
    if (await saver.syncShortcut() === 'written') {
      await shortcutGuard();
      if (ui.app) { ui.order = await readOrder(); render(true); }
    }
    shortcutPollStart();
  } catch (err) {
    if (/권한/.test(errorText(err))) recentWatch.denied = true;
  }
}

// ── 설정 창의 바로가기 폴더 칸 ──

function plusSidebarSettingsHtml(d) {
  const seg = (attr, items, cur) => `<div class="fm-fav-sort" role="group">${items.map(([v, t]) => `<button ${attr}="${v}" class="${String(cur) === String(v) ? 'on' : ''}" aria-pressed="${String(cur) === String(v)}">${t}</button>`).join('')}</div>`;
  const labels = labelStore.state.defs;
  return `<span class="fm-label">사이드바 바로가기 폴더</span>
     <p class="fm-note">RisuAI 사이드바 맨 위에 봇의 바로가기 폴더를 둡니다. 봇은 복사되지 않고 원래 폴더에도 그대로 있습니다. 이 폴더들은 폴더 마스터에서만 고칩니다.</p>
     <div class="fm-set-row"><div><b>즐겨찾기 폴더</b><small>즐겨찾는 봇을 사이드바 맨 위에</small></div>${favSwitchHtml(d.fav, 'data-sw="fav"', '사이드바 즐겨찾기 폴더 켜기/끄기')}</div>
     <div class="fm-set-row">${shortcutIconButton('recent')}<div><b>최근 대화 폴더</b><small>최근에 연 봇 순서대로 자동으로 채웁니다. 리스를 열 때나 봇을 바꿀 때 RisuAI가 데이터 권한을 다시 물을 수 있습니다(3일마다). 왼쪽 그림을 누르면 아이콘을 바꿉니다.</small></div>${favSwitchHtml(d.recent, 'data-sw="recent"', '최근 대화 폴더 켜기/끄기')}</div>
     <div class="fm-set-row fm-sub-row" data-recent-only><div><b>보여 줄 개수</b></div>${seg('data-rcount', [[5, '5'], [8, '8'], [12, '12']], d.count)}</div>
     <div class="fm-set-row fm-sub-row" data-recent-only><div><b>즐겨찾기 봇은 빼기</b><small>두 폴더에 같은 봇이 겹치지 않게</small></div>${favSwitchHtml(d.noStars, 'data-sw="noStars"', '최근 대화에서 즐겨찾기 봇 빼기')}</div>
     <div class="fm-set-row fm-sub-row" data-recent-only><div><b>폴더 순서</b></div>${seg('data-rfirst', [['recent', '최근 먼저'], ['favorites', '즐겨찾기 먼저']], d.first)}</div>
     <div class="fm-set-row">${shortcutIconButton('cleanup')}<div><b>정리 폴더 아이콘</b><small>중복 봇 찾기에서 꺼낼 때 사이드바 맨 위에 잠깐 생기는 폴더의 그림입니다.</small></div></div>
     <div class="fm-set-row"><div><b>라벨 폴더</b><small>라벨 하나를 사이드바 맨 위 폴더로 (예: 「진행 중」)</small></div></div>
     <div class="fm-chips" role="group" aria-label="라벨 폴더">${[['', '쓰지 않음'], ...labels.map((l) => [l.id, `${l.emoji ? l.emoji + ' ' : ''}${l.name}`])].map(([v, t]) => `<button data-lfolder="${esc(v)}" class="${d.lfolder === v ? 'on' : ''}" aria-pressed="${d.lfolder === v}">${esc(t)}</button>`).join('')}</div>`;
}

function plusSidebarSettingsBind(modal, d) {
  const sync = () => {
    modal.querySelectorAll('[data-sw]').forEach((b) => { const on = !!d[b.dataset.sw]; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
    modal.querySelectorAll('[data-recent-only]').forEach((el) => el.classList.toggle('dim', !d.recent));
    for (const [attr, key] of [['rcount', 'count'], ['rfirst', 'first']]) modal.querySelectorAll(`[data-${attr}]`).forEach((b) => { const on = String(b.dataset[attr]) === String(d[key]); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    modal.querySelectorAll('[data-lfolder]').forEach((b) => { const on = b.dataset.lfolder === d.lfolder; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  };
  modal.querySelectorAll('[data-sw]').forEach((b) => { b.onclick = () => { d[b.dataset.sw] = !d[b.dataset.sw]; sync(); }; });
  modal.querySelectorAll('[data-rcount]').forEach((b) => { b.onclick = () => { d.count = +b.dataset.rcount; sync(); }; });
  modal.querySelectorAll('[data-rfirst]').forEach((b) => { b.onclick = () => { d.first = b.dataset.rfirst; sync(); }; });
  modal.querySelectorAll('[data-lfolder]').forEach((b) => { b.onclick = () => { d.lfolder = b.dataset.lfolder; sync(); }; });
  modal.querySelectorAll('[data-sc-icon]').forEach((b) => {
    b.onclick = async () => {
      const kind = b.dataset.scIcon;
      await shortcutIconEnsure(kind);
      if (await shortcutIconPick(kind)) { const t = document.createElement('template'); t.innerHTML = shortcutIconButton(kind); b.replaceChildren(...t.content.firstElementChild.childNodes); lazyAvatars(b); }
    };
  });
  lazyAvatars(modal);
  sync();
}

function plusSidebarDraft() {
  const r = plusStore.state.recent;
  return { fav: fav.folder.on, recent: r.on, count: r.count, noStars: r.noStars, first: r.first, lfolder: plusStore.state.labelFolder.lid };
}

// 설정 저장: 바뀐 것만 쓰고 사이드바를 한 번 맞춘다.
async function plusSidebarSave(d) {
  const r = plusStore.state.recent;
  const changed = d.recent !== r.on || d.count !== r.count || d.noStars !== r.noStars || d.first !== r.first || d.lfolder !== plusStore.state.labelFolder.lid;
  if (d.fav !== fav.folder.on) await shortcutToggle(d.fav);
  if (!changed) return;
  await plusStore.change({ k: 'recent', set: { on: d.recent, count: d.count, noStars: d.noStars, first: d.first } });
  await plusStore.change({ k: 'labelFolder', set: { lid: d.lfolder } });
  if (d.recent) { await shortcutIconEnsure('recent'); recentWatchStart(); } else recentWatchStop();
  await shortcutResync();
}

// 바로가기 폴더 설정이 바뀐 뒤: 사이드바에 쓰고, 끌기 막기·감시를 맞춘다.
// 성공하면 true(쓴 것이 없어도 true), 저장에 실패하면 false.
async function shortcutResync() {
  let ok = true;
  try {
    if (await saver.syncShortcut() === 'written' && ui.app) { ui.order = await readOrder(); render(true); }
  } catch (err) { ok = false; toastError(err); }
  await shortcutGuard();
  if (shortcutAnyOn()) shortcutPollStart(); // 모두 끄면 감시는 저절로 쉬는 상태가 된다(다른 기기에서 다시 켜면 알아챔)
  return ok;
}

// ── src/ui/labels.js ──
// 내 라벨: 봇을 쓰는 사람이 붙이는 「나한테 어떤 봇인지」 표시(진행 중·나중에 할 것·엔딩 봄 …).
// 폴더와 따로 쓰는 두 번째 분류다. 서버 플러그인 저장소에 두어 기기끼리 같이 쓴다.
// 자동 라벨 「새로 받음」은 저장하지 않고 그때그때 계산한다(이 기기에서 처음 본 지 7일 안 + 아직 대화 없음).

const LABELS_KEY = 'risuFolderMaster.labels';
const SEEN_KEY = 'risuFolderMaster.seen';
const VIEW_LABEL = 'label:';
const LABEL_NEW = '__new__';
// 정리는 지워졌다고 확인된 봇(roster.missing)만 한다. 열어 둔 화면의 오래된 순서로 정리하면 다른 기기에서 새로 받은 봇의 라벨을 지운다.
const labelStore = createSyncStore(LABELS_KEY, labelsNorm, labelsApply, (s) => labelsDropBots(s, roster.missing));
const labelUi = { seen: {}, sort: 'recent', fold: true }; // 「내 라벨」 칸은 처음엔 접혀 있다

function isLabelView(view) {
  return typeof view === 'string' && view.startsWith(VIEW_LABEL);
}

function labelDef(lid) {
  return labelStore.state.defs.find((d) => d.id === lid) || null;
}

function labelText(d) {
  return `${d.emoji ? d.emoji + ' ' : ''}${d.name}`;
}

function labelHex(d) {
  return FOLDER_HEX[d.color] || FOLDER_HEX.default;
}

// 처음 보는 봇 기록(이 기기). 창을 열 때 부른다.
async function labelSeenLoad() {
  try {
    const saved = await ui.prefs?.getItem(SEEN_KEY);
    const next = seenUpdate(saved && typeof saved === 'object' ? saved : null, orderBotIds(ui.order));
    labelUi.seen = next;
    if (JSON.stringify(next) !== JSON.stringify(saved)) await ui.prefs?.setItem(SEEN_KEY, next);
  } catch {}
}

function labelIsNew(id) {
  return isNewBot(id, labelUi.seen, roster.chars);
}

// 이 라벨이 붙은 봇(지금 순서에 있는 것만). 정렬: 최근 대화순 | 목록 순.
function labelBotIds(lid) {
  const order = orderBotIds(ui.order);
  let ids;
  if (lid === LABEL_NEW) ids = [...new Set(order)].filter(labelIsNew);
  else {
    const set = new Set(Object.entries(labelStore.state.tags).filter(([, l]) => l.includes(lid)).map(([b]) => b));
    ids = [...new Set(order)].filter((id) => set.has(id));
  }
  if (labelUi.sort === 'recent') {
    const last = (id) => roster.chars.get(id)?.last || 0;
    ids = ids.map((id, i) => [id, i]).sort((a, b) => last(b[0]) - last(a[0]) || a[1] - b[1]).map(([id]) => id);
  }
  return ids;
}

function labelChipsHtml(id) {
  const out = labelsOf(labelStore.state, id).map(labelDef).filter(Boolean)
    .map((d) => `<span class="fm-lbl" style="--c:${labelHex(d)}" title="라벨">${esc(labelText(d))}</span>`);
  if (labelIsNew(id)) out.push('<span class="fm-lbl new" title="자동 라벨: 받은 지 7일 안 · 아직 대화 없음">🆕 새로 받음</span>');
  return out.join('');
}

// 좁은 봇 칸용: 최대 2개 마이크로 틴트 필 + 초과분(+N).
function labelDotsHtml(id) {
  const defs = labelsOf(labelStore.state, id).map(labelDef).filter(Boolean);
  const fresh = labelIsNew(id);
  if (!defs.length && !fresh) return '';
  const items = [
    ...defs.map((d) => ({ color: labelHex(d), name: d.name, cls: '' })),
    ...(fresh ? [{ color: '#7b879e', name: '새로 받음', cls: ' new' }] : []),
  ];
  const shown = items.slice(0, 2);
  const more = items.length - shown.length;
  return shown.map((it) => `<span class="fm-lchip${it.cls}" style="--lc:${it.color}" title="라벨: ${esc(it.name)}"><i></i>${esc(it.name)}</span>`).join('')
    + (more > 0 ? `<span class="fm-lchip more" title="${esc(items.slice(2).map((x) => x.name).join(', '))}">+${more}</span>` : '');
}

function labelButtonHtml(id) {
  const n = labelsOf(labelStore.state, id).length;
  return `<button class="fm-tagbtn${n ? ' on' : ''}" data-tag="${esc(id)}" title="라벨" aria-label="라벨 붙이기">${icon('tag')}</button>`;
}

function labelDot(d) {
  return `<span class="fm-thumb plain fm-lbl-dot" style="--c:${labelHex(d)}">${d.emoji ? esc(d.emoji) : '<i></i>'}</span>`;
}

// 왼쪽 목록의 「내 라벨」 칸. 접으면 라벨 줄을 숨기고, 지금 보고 있는 라벨 하나만 남긴다. 창을 열 때마다 접힌 채로 시작한다.
function labelRailHtml(nav) {
  const defs = labelStore.state.defs;
  const fold = labelUi.fold;
  const shown = (view) => !fold || ui.view === view;
  const rows = defs.filter((d) => shown(VIEW_LABEL + d.id)).map((d) => nav(`data-view="${VIEW_LABEL}${esc(d.id)}" data-label="${esc(d.id)}"`, labelDot(d), d.name, labelBotIds(d.id).length, ui.view === VIEW_LABEL + d.id ? ' on' : ''));
  const fresh = labelBotIds(LABEL_NEW).length;
  const toggle = `data-label-fold aria-expanded="${!fold}" title="${fold ? '라벨 펼치기' : '라벨 접기'}"`;
  const dotStrip = fold && defs.length
    ? `<span class="fm-dot-strip" aria-hidden="true">${defs.slice(0, 4).map((d) => `<i style="background:${labelHex(d)}"></i>`).join('')}</span>`
    : '';
  let html = `<div class="fm-rail-label fm-lbl-head"><button class="fm-rail-fold${fold ? ' folded' : ''}" ${toggle}>${icon('down')}<span>내 라벨</span>${dotStrip}${fold ? `<i>${defs.length}</i>` : ''}</button><button class="fm-rail-add" data-act="label-new" title="새 라벨" aria-label="새 라벨">${icon('plus')}</button></div>`
    + rows.join('');
  if (!fold) html += `<div class="fm-rail-label"><span>자동</span></div>`;
  if (shown(VIEW_LABEL + LABEL_NEW)) html += nav(`data-view="${VIEW_LABEL}${LABEL_NEW}"`, '<span class="fm-thumb plain fm-lbl-dot">🆕</span>', '새로 받음', fresh, ui.view === VIEW_LABEL + LABEL_NEW ? ' on' : '');
  return html;
}

function labelHeadHtml() {
  const lid = ui.view.slice(VIEW_LABEL.length);
  const d = lid === LABEL_NEW ? { name: '새로 받음', emoji: '🆕', color: 'default' } : labelDef(lid);
  const n = labelBotIds(lid).length;
  const sub = lid === LABEL_NEW ? `${n}개 · 받은 지 7일 안 됐고 아직 대화하지 않은 봇` : `${n}개 · 여러 폴더의 봇을 모아 봅니다`;
  return titleHtml(labelDot(d), labelText(d), sub, lid === LABEL_NEW ? '' : `data-label="${esc(lid)}"`);
}

function labelBar() {
  const edit = ui.view === VIEW_LABEL + LABEL_NEW ? '' : barBtn('label-edit', 'edit', '라벨 편집');
  return [sortSelect('data-label-sort', [['recent', '최근 대화순'], ['order', '목록 순']], labelUi.sort), selectButtons() + edit + displaySeg()];
}

function labelViewHtml() {
  const lid = ui.view.slice(VIEW_LABEL.length);
  const ids = labelBotIds(lid);
  let html = '';
  if (lid !== LABEL_NEW && plusStore.state.labelFolder.lid === lid) html += `<p class="fm-note">이 라벨은 RisuAI 사이드바 맨 위 바로가기 폴더로도 보입니다.</p>`;
  if (lid === LABEL_NEW && roster.mode === 'single') {
    const unread = orderBotIds(ui.order).filter((id) => !roster.resolved(id)).length;
    if (unread) html += `<p class="fm-note">아직 읽지 않은 봇 ${unread}개는 대화 여부를 몰라 빠져 있습니다. <button class="fm-link" data-act="load-all">모두 읽기</button></p>`;
  }
  const empty = lid === LABEL_NEW ? '새로 받은 봇이 없습니다' : '이 라벨이 붙은 봇이 없습니다. 봇 칸의 ⋯ 메뉴에서 「라벨 붙이기」로 붙입니다';
  return html + gridHtml(ids, ui.view, ui.query ? '맞는 봇이 없습니다' : empty);
}

// ── 라벨 붙이기 ──

// ids 에 라벨을 붙이거나 뗀다. 창은 열린 채로 바로 반영한다.
async function openLabelPicker(ids) {
  ids = [...new Set(ids)];
  if (!ids.length) { toast('라벨을 붙일 봇을 먼저 선택하세요'); return; }
  const title = ids.length === 1 ? (botName(ids[0]) || '봇') : `봇 ${ids.length}개`;
  const rows = () => labelStore.state.defs.map((d) => {
    const have = ids.filter((id) => labelsOf(labelStore.state, id).includes(d.id)).length;
    const state = have === ids.length ? 'on' : have ? 'some' : '';
    return `<button class="fm-lrow ${state}" data-lab="${esc(d.id)}" role="checkbox" aria-checked="${state === 'on' ? 'true' : state === 'some' ? 'mixed' : 'false'}"><span class="fm-cb"></span><span class="fm-lbl" style="--c:${labelHex(d)}">${esc(labelText(d))}</span>${labelStore.state.opts.solo === d.id ? '<small>하나만</small>' : ''}</button>`;
  }).join('');
  await openModal(
    `<h3 id="fm-dialog-title">🏷️ ${esc(title)}</h3><p class="fm-desc">누르면 바로 붙고, 다시 누르면 뗍니다.</p>
     <div class="fm-lrows" data-rows>${rows()}</div>
     <button class="fm-nav fm-pick-new" data-new-label><span class="fm-thumb plain">${icon('plus')}</span><span class="fm-nav-name">새 라벨…</span></button>
     <div class="fm-modal-actions"><button class="fm-btn primary" data-x>완료</button></div>`,
    (modal, close) => {
      const box = modal.querySelector('[data-rows]');
      box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-lab]');
        if (!b) return;
        const lid = b.dataset.lab;
        const all = ids.every((id) => labelsOf(labelStore.state, id).includes(lid));
        if (!all && ids.length > 1 && lid === labelStore.state.opts.solo) { toast('한 봇에만 붙는 라벨이라 봇 하나를 골라 붙여 주세요'); return; }
        labelChange(all ? { t: 'remove', bots: ids, label: lid } : { t: 'add', bots: ids, label: lid });
        rerender(box, rows());
      });
      modal.querySelector('[data-new-label]').onclick = async () => {
        const d = await editLabelDialog(null);
        if (d) { await labelChange({ t: 'add', bots: ids, label: d.id }); rerender(box, rows()); }
      };
      modal.querySelector('[data-x]').onclick = () => close(null);
    },
  );
}

function labelChange(op) {
  const job = labelStore.change(op, async () => {
    if (shortcutState.dbOk && labelFolderDef()) { if (await saver.syncShortcut() === 'written') { ui.order = await readOrder(); await shortcutGuard(); } }
  }).catch((err) => toast('라벨을 저장하지 못했습니다: ' + errorText(err), { error: true })).then(() => { if (ui.app) render(true); });
  if (ui.app) render(true);
  return job;
}

// 라벨 만들기·고치기. 결과: 저장한 라벨 | null. 지우기는 'deleted'.
async function editLabelDialog(def) {
  let color = def ? def.color : LABEL_COLORS[labelStore.state.defs.length % 6];
  const result = await openModal(
    `<h3 id="fm-dialog-title">${def ? '라벨 편집' : '새 라벨'}</h3>
     <div class="fm-lab-edit"><input class="fm-field fm-lab-emoji" maxlength="4" placeholder="🙂" value="${esc(def ? def.emoji : '')}" aria-label="이모지(선택)">
     <input class="fm-field fm-lab-name" maxlength="24" placeholder="라벨 이름 (예: 정주행 중)" value="${esc(def ? def.name : '')}" aria-label="라벨 이름"></div>
     <span class="fm-label">색</span>
     <div class="fm-swatches">${LABEL_COLORS.map((c) => `<button class="fm-swatch${color === c ? ' on' : ''}" style="--c:${FOLDER_HEX[c]}" data-c="${c}">${COLOR_NAMES[c]}</button>`).join('')}</div>
     <div class="fm-modal-actions">${def ? '<button class="fm-btn danger" data-del>라벨 삭제</button><span class="fm-spacer"></span>' : ''}<button class="fm-btn" data-x>취소</button><button class="fm-btn primary" data-ok>${def ? '저장' : '만들기'}</button></div>`,
    (modal, close) => {
      const name = modal.querySelector('.fm-lab-name');
      const emoji = modal.querySelector('.fm-lab-emoji');
      modal.querySelectorAll('[data-c]').forEach((b) => { b.onclick = () => { color = b.dataset.c; modal.querySelectorAll('[data-c]').forEach((x) => x.classList.toggle('on', x === b)); }; });
      const ok = () => {
        const n = name.value.trim();
        if (!n) { name.focus(); return; }
        close({ id: def ? def.id : 'l-' + newFolderId().slice(0, 8), name: n, emoji: emoji.value.trim(), color });
      };
      modal.querySelector('[data-ok]').onclick = ok;
      name.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); ok(); } };
      modal.querySelector('[data-x]').onclick = () => close(null);
      const del = modal.querySelector('[data-del]');
      if (del) del.onclick = () => close('delete');
      setTimeout(() => name.focus(), 0);
    },
  );
  if (!result) return null;
  if (result === 'delete') {
    const n = labelBotIds(def.id).length;
    if (!(await askConfirm(`"${def.name}" 라벨 삭제`, `라벨만 지웁니다. 봇은 그대로이고, 이 라벨이 붙은 봇 ${n}개에서 라벨이 빠집니다.`, { confirm: '삭제', danger: true }))) return null;
    if (plusStore.state.labelFolder.lid === def.id) { await plusStore.change({ k: 'labelFolder', set: { lid: '' } }); }
    await labelChange({ t: 'drop', label: def.id });
    if (ui.view === VIEW_LABEL + def.id) ui.view = VIEW_ALL;
    if (shortcutState.dbOk) await shortcutResync();
    render(true);
    toast('라벨을 지웠습니다');
    return 'deleted';
  }
  if (!def && labelStore.state.defs.length >= LABEL_MAX) { toast(`라벨은 ${LABEL_MAX}개까지 만들 수 있습니다`, { error: true }); return null; }
  await labelChange({ t: 'def', def: result });
  toast(def ? '라벨을 고쳤습니다' : `"${result.name}" 라벨을 만들었습니다`);
  return result;
}

// 왼쪽 목록 라벨에서 오른쪽 클릭(길게 누르기) 메뉴.
function labelMenuItems(lid) {
  const inSidebar = plusStore.state.labelFolder.lid === lid;
  return [
    ['label-edit', 'edit', '이름·색 바꾸기'],
    ['label-sidebar', 'sidebar', inSidebar ? '사이드바 폴더 그만 쓰기' : '사이드바 폴더로 쓰기'],
    ['label-delete', 'close', '라벨 삭제'],
  ];
}

async function runLabelMenuAction(act, lid) {
  const def = labelDef(lid);
  if (!def) return;
  if (act === 'label-edit' || act === 'label-delete') {
    if (act === 'label-delete') {
      const n = labelBotIds(lid).length;
      if (!(await askConfirm(`"${def.name}" 라벨 삭제`, `라벨만 지웁니다. 봇은 그대로이고, 이 라벨이 붙은 봇 ${n}개에서 라벨이 빠집니다.`, { confirm: '삭제', danger: true }))) return;
      if (plusStore.state.labelFolder.lid === lid) await plusStore.change({ k: 'labelFolder', set: { lid: '' } });
      await labelChange({ t: 'drop', label: lid });
      if (ui.view === VIEW_LABEL + lid) ui.view = VIEW_ALL;
      if (shortcutState.dbOk) await shortcutResync();
      render(true);
      return;
    }
    await editLabelDialog(def);
    return;
  }
  if (act === 'label-sidebar') {
    const on = plusStore.state.labelFolder.lid !== lid;
    await plusStore.change({ k: 'labelFolder', set: { lid: on ? lid : '' } });
    await shortcutResync();
    render(true);
    toast(on ? `사이드바 맨 위에 「${labelText(def)}」 바로가기 폴더를 둡니다` : '라벨 사이드바 폴더를 지웠습니다');
  }
}

// ── 설정 창의 라벨 칸 ──

function labelSettingsHtml(d) {
  const chips = (attr, cur) => `<div class="fm-chips" role="group">${[['', '없음'], ...labelStore.state.defs.map((l) => [l.id, labelText(l)])].map(([v, t]) => `<button ${attr}="${esc(v)}" class="${cur === v ? 'on' : ''}" aria-pressed="${cur === v}">${esc(t)}</button>`).join('')}</div>`;
  return `<span class="fm-label">내 라벨</span>
     <div class="fm-set-row"><div><b>한 봇에만 붙는 라벨</b><small>새 봇에 붙이면 이전 봇에서 빠집니다 (예: 「진행 중」은 하나만)</small></div></div>${chips('data-lsolo', d.solo)}
     <div class="fm-set-row"><div><b>보관함 제안에 먼저 넣을 라벨</b><small>오래되지 않았어도 보관함 후보로 올립니다 (예: 「엔딩 봄」)</small></div></div>${chips('data-lfinish', d.finish)}`;
}

function labelSettingsBind(modal, d) {
  const sync = () => {
    for (const [attr, key] of [['lsolo', 'solo'], ['lfinish', 'finish']]) modal.querySelectorAll(`[data-${attr}]`).forEach((b) => { const on = b.dataset[attr] === d[key]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  };
  modal.querySelectorAll('[data-lsolo]').forEach((b) => { b.onclick = () => { d.solo = b.dataset.lsolo; sync(); }; });
  modal.querySelectorAll('[data-lfinish]').forEach((b) => { b.onclick = () => { d.finish = b.dataset.lfinish; sync(); }; });
  sync();
}

async function labelSettingsSave(d) {
  const o = labelStore.state.opts;
  if (d.solo !== o.solo) await labelChange({ t: 'opt', key: 'solo', value: d.solo });
  if (d.finish !== o.finish) await labelChange({ t: 'opt', key: 'finish', value: d.finish });
}

// ── src/ui/tidy.js ──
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

// ── src/ui/tools.js ──
// 1.0.7 도구 창: 배치 기록, 중복 봇, 정리 마법사, 보관함 제안, 폴더 그림 한 번에, 통계, 명령 창(Ctrl+K).
// 모두 기존 저장 경로(save → saver.commit)로 쓰므로 되돌리기·다른 곳 변경 확인이 그대로 적용된다.

const SNAP_KEY = 'risuFolderMaster.snapshots';
const SNAP_AUTO_MAX = 15;
const SNAP_PIN_MAX = 10;
const ARCHIVE_NAME = '📦 보관함';
const ARCHIVE_MIN = 5;
const snaps = { list: [] };

// 이름을 모두 알아야 하는 도구에서: 해적판에서 아직 읽지 않은 봇 수.
function unreadCount(ids) {
  return roster.mode === 'single' ? [...new Set(ids)].filter((id) => !roster.resolved(id)).length : 0;
}

function unreadNote(ids, what) {
  const n = unreadCount(ids);
  return n ? `<p class="fm-note warn">아직 정보를 읽지 않은 봇 ${n}개는 ${esc(what)}에서 빠져 있습니다. <button class="fm-link" data-read-all>모두 읽기</button></p>` : '';
}

// 「모두 읽기」를 누르면 모두 읽은 뒤 같은 도구를 다시 그린다.
function bindReadAll(modal, reopen) {
  const b = modal.querySelector('[data-read-all]');
  if (b) b.onclick = async () => { if (await readAllWithProgress() && modal.isConnected) reopen(); };
}

function miniBot(id) {
  const c = roster.chars.get(id);
  return `<span class="fm-minibot">${avatarHtml(c, id).replace('class="fm-av"', 'class="fm-av sm"')}${esc(botName(id) || '…')}</span>`;
}

function lazyAvatars(root) {
  root.querySelectorAll('[data-src]').forEach(async (el) => {
    const path = el.dataset.src;
    delete el.dataset.src;
    const src = await avatars.load(path);
    if (!src || !el.isConnected) return;
    const img = document.createElement('img');
    img.alt = '';
    img.src = src;
    if (el.classList.contains('fm-thumb')) el.replaceChildren(img); else el.append(img);
  });
}

// ── ③ 배치 기록 ──

async function snapLoad() {
  try {
    const s = await ui.prefs?.getItem(SNAP_KEY);
    snaps.list = Array.isArray(s?.list) ? s.list.filter((e) => e && Array.isArray(e.order) && typeof e.at === 'number') : [];
  } catch { snaps.list = []; }
}

function snapPersist() {
  try { ui.prefs?.setItem(SNAP_KEY, { list: snaps.list }); } catch {}
}

function snapPush(kind, label, order) {
  const entry = { id: newFolderId().slice(0, 8), at: Date.now(), kind, label: String(label || '').slice(0, 80), order: cloneOrder(order) };
  snaps.list.unshift(entry);
  let autos = 0;
  let pins = 0;
  snaps.list = snaps.list.filter((e) => (e.kind === 'manual' ? ++pins <= SNAP_PIN_MAX : ++autos <= SNAP_AUTO_MAX));
  snapPersist();
  return entry;
}

// 창을 열 때: 마지막 기록과 다르면 폴더 마스터 밖에서 바뀐 것이다(다른 플러그인·사이드바에서 직접 바꿈·새 봇).
function snapCheckExternal(order) {
  const latest = snaps.list.find((e) => e.kind !== 'manual') || snaps.list[0];
  if (!latest) { snapPush('auto', '처음 기록', order); return; }
  if (!sameOrder(latest.order, order)) snapPush('external', '바깥에서 바뀜', order);
}

function diffText(d) {
  const parts = [];
  if (d.foldersAdded.length) parts.push(`<span class="p">+ 폴더 ${esc(d.foldersAdded.slice(0, 3).join(', '))}${d.foldersAdded.length > 3 ? ` 외 ${d.foldersAdded.length - 3}` : ''}</span>`);
  if (d.foldersRemoved.length) parts.push(`<span class="m">− 폴더 ${esc(d.foldersRemoved.slice(0, 3).join(', '))}${d.foldersRemoved.length > 3 ? ` 외 ${d.foldersRemoved.length - 3}` : ''}</span>`);
  if (d.renamed.length) parts.push(`<span>이름 ${esc(d.renamed[0][0])} → ${esc(d.renamed[0][1])}${d.renamed.length > 1 ? ` 외 ${d.renamed.length - 1}` : ''}</span>`);
  if (d.moved) parts.push(`<span>봇 ${d.moved}개 옮김</span>`);
  if (d.botsAdded) parts.push(`<span class="p">+ 봇 ${d.botsAdded}</span>`);
  if (d.botsRemoved) parts.push(`<span class="m">− 봇 ${d.botsRemoved}</span>`);
  return parts.join(' · ') || '<span>순서만 바뀜</span>';
}

function snapSummary(order) {
  const folders = order.filter(isFolder);
  return `폴더 ${folders.length}개 · 봇 ${new Set(orderBotIds(order)).size}개`;
}

const openSnapshots = tidyTool('snapshots', async () => {
  try { ui.order = await readOrder(); } catch (err) { toastError(err); return; }
  const kindName = { auto: '', external: '⚠️ ', manual: '📌 ' };
  const rows = () => snaps.list.map((e, i) => {
    const older = snaps.list.slice(i + 1).find(() => true);
    const cur = sameOrder(e.order, ui.order);
    const t = timeAgo(e.at);
    return `<div class="fm-snap${cur ? ' cur' : ''}${e.kind === 'external' ? ' ext' : ''}">
      <div class="fm-snap-text"><b>${kindName[e.kind] || ''}${esc(e.label || '기록')}</b>${cur ? ' <span class="fm-badge">지금과 같음</span>' : ''}<small title="${esc(t.full)}">${esc(t.short)} · ${esc(snapSummary(e.order))}</small>
      <div class="fm-diff">${older ? diffText(diffOrders(older.order, e.order)) : '<span>가장 오래된 기록</span>'}</div></div>
      <div class="fm-snap-acts">${e.kind === 'manual' ? `<button class="fm-btn ghost fm-icon" data-snap-del="${e.id}" title="이 기록 지우기" aria-label="이 기록 지우기">${icon('close')}</button>` : ''}
      <button class="fm-btn" data-snap-view="${e.id}">미리보기</button>${cur ? '' : `<button class="fm-btn" data-snap-go="${e.id}">${icon('undo')}이 배치로</button>`}</div></div>`;
  }).join('') || '<div class="fm-empty">아직 기록이 없습니다</div>';
  const act = await openModal(
    `<h3 id="fm-dialog-title">${icon('history')} 배치 기록</h3>
     <p class="fm-desc">폴더 배치를 바꿀 때마다 이 기기에 자동으로 남깁니다(최근 ${SNAP_AUTO_MAX}개). 폴더 마스터 밖에서 바뀐 것(다른 플러그인, 사이드바에서 직접 고친 것, 새로 받은 봇)도 창을 열 때 알아채 「바깥에서 바뀜」으로 남깁니다.</p>
     <div class="fm-snaps" data-rows>${rows()}</div>
     <p class="fm-note">되돌려도 그 사이에 새로 받은 봇은 지우지 않고 폴더 밖 맨 뒤에 둡니다. 되돌린 뒤 「되돌리기」로 다시 돌아올 수 있습니다.</p>
     <div class="fm-modal-actions"><button class="fm-btn" data-snap-pin>📌 지금 배치 저장</button><span class="fm-spacer"></span><button class="fm-btn primary" data-x>닫기</button></div>`,
    (modal, close) => {
      modal.classList.add('fm-big');
      modal.querySelector('[data-x]').onclick = () => close(null);
      modal.addEventListener('click', async (e) => {
        const go = e.target.closest('[data-snap-go]');
        if (go) { close({ go: go.dataset.snapGo }); return; }
        const view = e.target.closest('[data-snap-view]');
        if (view) { close({ view: view.dataset.snapView }); return; }
        const del = e.target.closest('[data-snap-del]');
        if (del) { snaps.list = snaps.list.filter((x) => x.id !== del.dataset.snapDel); snapPersist(); rerender(modal.querySelector('[data-rows]'), rows()); return; }
        if (e.target.closest('[data-snap-pin]')) close({ pin: true });
      });
    },
    { tool: true },
  );
  if (!act) return;
  if (act.pin) {
    const name = await askText('지금 배치 저장', { placeholder: '예: 정리 끝난 판', confirm: '저장', desc: `손으로 저장한 기록은 자동 기록이 밀려나도 지워지지 않습니다(최대 ${SNAP_PIN_MAX}개).` });
    if (name) { snapPush('manual', name, ui.order); toast('지금 배치를 저장했습니다'); }
    return openSnapshots();
  }
  const entry = snaps.list.find((x) => x.id === (act.go || act.view));
  if (!entry) return;
  if (act.view) return previewSnapshot(entry);
  await restoreSnapshot(entry);
});

async function previewSnapshot(entry) {
  const folders = entry.order.filter(isFolder);
  const loose = entry.order.filter((x) => typeof x === 'string');
  const t = timeAgo(entry.at);
  const go = await openModal(
    `<h3 id="fm-dialog-title">${esc(entry.label || '기록')}</h3><p class="fm-desc">${esc(t.full)} · ${esc(snapSummary(entry.order))}</p>
     <div class="fm-report">${folders.map((f) => `<section><h4><i class="fm-dot" style="--c:${FOLDER_HEX[f.color] || FOLDER_HEX.default}"></i> ${esc(f.name || '이름 없음')} ${f.data.length}</h4><ul><li>${esc(f.data.slice(0, 8).map((id) => botName(id) || '…').join(', '))}${f.data.length > 8 ? ` 외 ${f.data.length - 8}` : ''}</li></ul></section>`).join('')}
     <section><h4>폴더 밖 ${loose.length}</h4></section></div>
     <div class="fm-modal-actions"><button class="fm-btn" data-x>닫기</button>${sameOrder(entry.order, ui.order) ? '' : '<button class="fm-btn primary" data-ok>이 배치로</button>'}</div>`,
    (modal, close) => {
      modal.querySelector('[data-x]').onclick = () => close(false);
      const ok = modal.querySelector('[data-ok]');
      if (ok) ok.onclick = () => close(true);
    },
  );
  if (go) await restoreSnapshot(entry);
  else return openSnapshots();
}

async function restoreSnapshot(entry) {
  const next = restoreOrder(ui.order, entry.order);
  const d = diffOrders(ui.order, next);
  if (sameOrder(next, ui.order)) { toast('지금 배치와 같습니다'); return; }
  const tmp = document.createElement('div');
  tmp.innerHTML = diffText(d);
  if (!(await askConfirm('이 배치로 되돌릴까요?', `「${entry.label}」(${timeAgo(entry.at).short}) 배치로 되돌립니다.\n바뀌는 것: ${tmp.textContent}`, { confirm: '되돌리기' }))) return;
  await save(`배치 복원: ${entry.label}`, (o) => { const n = restoreOrder(o, entry.order); return sameOrder(n, o) ? null : n; });
}

// ── 보관함 (② ⑤ 공용) ──

function archiveFolderId(order = ui.order) {
  const saved = plusStore.state.archive.folderId;
  if (saved && order.some((x) => isFolder(x) && x.id === saved)) return saved;
  const byName = order.find((x) => isFolder(x) && !isShortcut(x) && /^(📦\s*)?보관함$/.test(String(x.name || '').trim()));
  return byName ? byName.id : '';
}

async function archiveMove(ids, label) {
  ids = [...new Set(ids)];
  if (!ids.length) return false;
  let target = '';
  const ok = await save(label || `보관함으로 ${ids.length}개`, (o) => {
    // 창을 열어 둔 사이 지워진 봇은 빼고 옮긴다(없는 봇 자리를 다시 만들지 않게).
    const live = new Set(orderBotIds(o));
    const todo = ids.filter((id) => live.has(id));
    if (!todo.length) return null;
    const fid = archiveFolderId(o);
    if (fid) { target = fid; return moveBotsToFolder(o, todo, fid); }
    const r = createFolder(o, ARCHIVE_NAME, todo);
    target = r.folder.id;
    return r.order;
  });
  // 원래 있던 「보관함」을 쓴 경우도 기억해 두면, 나중에 이름을 바꿔도 보관함으로 알아본다.
  if (ok && target && target !== plusStore.state.archive.folderId) await plusStore.change({ k: 'archive', set: { folderId: target } }).catch(() => {});
  if (ok) ui.selected.clear();
  return ok;
}

// ── ② 중복 봇 ──

const openDuplicates = tidyTool('dups', async () => {
  const ids = orderBotIds(ui.order);
  const groups = findDuplicates(ids, roster.chars, plusStore.state.dupIgnore);
  // 정리할 봇(토글 켬). 처음엔 묶음마다 가장 최근에 대화한 봇 하나만 빼고 모두 켠다.
  const pick = new Set(groups.flatMap((g) => g.ids.slice(1)));
  const ignored = new Set();
  const live = () => groups.filter((g) => !ignored.has(g.key));
  const body = () => {
    if (!live().length) return '<div class="fm-empty">이름이 같거나 비슷한 봇이 없습니다</div>';
    return live().map((g) => {
      const first = roster.chars.get(g.ids[0]);
      return `<section class="fm-dupe"><div class="fm-dupe-h">${avatarHtml(first, g.ids[0])}<div class="fm-dupe-t"><b>${esc(first.name)}</b><small>${g.same ? '이름 같음' : '이름 비슷함'} · ${g.ids.length}개</small></div>
        <button class="fm-dupe-skip" data-dup-ignore="${esc(g.key)}" title="이 묶음은 다음부터 중복으로 보지 않습니다">무시</button></div>
        <div class="fm-dupe-rows">${g.ids.map((id) => {
          const c = roster.chars.get(id);
          const t = timeAgo(c.last);
          const on = pick.has(id);
          const specs = [
            `<span class="fm-spec-chip">제작자 ${esc(c.creator || '미상')}</span>`,
            `<span class="fm-spec-chip">버전 ${esc(c.version || '미상')}</span>`,
            c.modules ? `<span class="fm-spec-chip">모듈 ${c.modules}</span>` : '',
            c.assets ? `<span class="fm-spec-chip">에셋 ${c.assets}</span>` : '',
          ].filter(Boolean).join('');
          return `<div class="fm-dupe-row${on ? ' picked' : ''}">
            <button class="fm-state-pill ${on ? 'del' : 'keep'}" data-dup-pick="${esc(id)}" role="switch" aria-checked="${on}" aria-label="${esc(c.name)} ${on ? '정리 대상' : '유지'}" title="${on ? '누르면 유지로 바꿈' : '누르면 정리 대상으로 바꿈'}">${on ? '× 정리 대상' : '✓ 유지'}</button>
            <div class="fm-dupe-t"><span class="fm-dupe-name">${esc(c.name)}</span><div class="fm-dupe-meta"><span>${esc(favFolderName(id))}</span><span>· ${t ? esc(t.short) : '대화 없음'}</span>${specs}</div></div>
            <button class="fm-btn fm-sm" data-dup-loc="${esc(id)}" title="사이드바에서 찾기" aria-label="${esc(c.name)} 사이드바에서 찾기">${icon('locate')}<span>찾기</span></button></div>`;
        }).join('')}</div></section>`;
    }).join('');
  };
  const picked = () => live().flatMap((g) => g.ids.filter((id) => pick.has(id)));
  const totalBots = () => live().reduce((n, g) => n + g.ids.length, 0);
  const act = await openModal(
    `<h3 id="fm-dialog-title">${icon('copy')} 중복 봇 찾기</h3>
     <p class="fm-desc">이름이 같거나 버전 표기·「사본」만 다른 봇을 묶었습니다.</p>
     <ol class="fm-steps"><li class="on"><b class="fm-step-num"><i>1</i>고르기</b>정리할 봇을 정리 대상으로 표시</li><li><b class="fm-step-num"><i>2</i>꺼내기</b>사이드바 맨 위 「${CLEANUP_NAME}」 폴더로</li><li><b class="fm-step-num"><i>3</i>지우기</b>거기서 확인 후 RisuAI에서 삭제</li></ol>
     <p class="fm-steps-note">정리 폴더는 닫으면 사라지고, 지우지 않은 봇은 원래 자리 그대로입니다.</p>
     ${unreadNote(ids, '중복 찾기')}
     <div class="fm-dupes" data-rows>${body()}</div>
     <div class="fm-modal-actions"><span class="fm-count-note" data-rest></span><span class="fm-spacer"></span><button class="fm-btn" data-x>닫기</button><button class="fm-btn" data-dup-archive>보관함으로</button><button class="fm-btn primary" data-dup-clean>정리 폴더로 꺼내기</button></div>`,
    (modal, close) => {
      modal.classList.add('fm-big', 'fm-dup-modal');
      const rows = modal.querySelector('[data-rows]');
      const sync = () => {
        rerender(rows, body());
        const n = picked().length;
        const keep = Math.max(0, totalBots() - n);
        modal.querySelector('[data-rest]').textContent = totalBots() ? `정리 대상 ${n}개 · 유지 ${keep}개` : '';
        modal.querySelector('[data-dup-archive]').disabled = !n;
        const clean = modal.querySelector('[data-dup-clean]');
        clean.disabled = !n;
        clean.textContent = n ? `정리 폴더로 꺼내기 (${n})` : '정리 폴더로 꺼내기';
        lazyAvatars(rows);
      };
      rows.addEventListener('click', (e) => {
        const k = e.target.closest('[data-dup-pick]');
        if (k) { const id = k.dataset.dupPick; pick.has(id) ? pick.delete(id) : pick.add(id); sync(); return; }
        const ig = e.target.closest('[data-dup-ignore]');
        if (ig) { ignored.add(ig.dataset.dupIgnore); sync(); return; }
        const loc = e.target.closest('[data-dup-loc]');
        if (loc) close({ locate: loc.dataset.dupLoc });
      });
      modal.querySelector('[data-x]').onclick = () => close({ done: true });
      modal.querySelector('[data-dup-archive]').onclick = () => close({ archive: picked() });
      modal.querySelector('[data-dup-clean]').onclick = () => close({ clean: picked() });
      bindReadAll(modal, openDuplicates);
      sync();
    },
    { tool: true },
  );
  if (ignored.size) await plusStore.change({ k: 'dupIgnore', add: [...ignored] }).catch(() => {});
  if (!act) return;
  if (act.locate) { locateBot(act.locate); return; }
  if (act.archive?.length) { await archiveMove(act.archive, `중복 봇 ${act.archive.length}개 → 보관함`); return; }
  if (act.clean?.length) {
    try {
      await cleanupStart(act.clean);
      if (!cleanupLive().length) { toast('꺼낼 봇이 없습니다', { error: true }); return; }
      toast(`사이드바 맨 위 「${CLEANUP_NAME}」 폴더에 ${act.clean.length}개를 꺼냈습니다`, { ms: 4000 });
      closeManager();
    } catch (err) { toastError(err); }
  }
});

// ── ④ 정리 마법사 ──

const openWizard = tidyTool('wizard', async (mode = 'name') => {
  const model = currentModel();
  const groups = suggestGroups(model.root, roster.chars, model.folders, mode);
  const on = new Set(groups.filter((g) => g.ids.length >= 2 || g.folderId).map((g) => g.key));
  const titles = new Map(groups.map((g) => [g.key, g.title]));
  const body = () => groups.map((g) => {
    const f = g.folderId ? model.folders.find((x) => x.id === g.folderId) : null;
    const checked = on.has(g.key);
    const thumb = f ? folderThumb(f) : `<span class="fm-thumb" style="--c:${FOLDER_HEX.default}">${icon('plus')}</span>`;
    return `<section class="fm-wz${checked ? '' : ' off'}"><div class="fm-wz-h"><button class="fm-lrow ${checked ? 'on' : ''}" data-wz="${esc(g.key)}" role="checkbox" aria-checked="${checked}" aria-label="이 제안 쓰기"><span class="fm-cb"></span></button>${thumb}
      <div class="fm-wz-t"><b>${esc(titles.get(g.key))} <small>${f ? '(있는 폴더)' : '(새 폴더)'}</small></b><small>봇 ${g.ids.length}개${f ? ' 추가' : ''}</small></div>
      ${f ? '' : `<button class="fm-btn ghost fm-icon" data-wz-name="${esc(g.key)}" title="새 폴더 이름 바꾸기" aria-label="새 폴더 이름 바꾸기">${icon('edit')}</button>`}<span class="fm-why">${esc(g.why)}</span></div>
      <div class="fm-minis">${g.ids.slice(0, 5).map(miniBot).join('')}${g.ids.length > 5 ? `<span class="fm-minibot more">+${g.ids.length - 5}개 더</span>` : ''}</div></section>`;
  }).join('') || `<div class="fm-empty">${model.root.length ? '묶을 만한 봇을 찾지 못했습니다. 다른 기준을 골라 보세요' : '폴더 밖 봇이 없습니다'}</div>`;
  const summary = () => {
    const picked = groups.filter((g) => on.has(g.key));
    const fresh = picked.filter((g) => !g.folderId).length;
    const bots = picked.reduce((n, g) => n + g.ids.length, 0);
    return picked.length ? `${fresh ? `폴더 ${fresh}개 새로 만들고 ` : ''}봇 ${bots}개 옮김 · 남는 폴더 밖 봇 ${model.root.length - bots}개` : '고른 제안이 없습니다';
  };
  const modes = [['name', '이름'], ['creator', '제작자'], ['tag', '태그']];
  const act = await openModal(
    `<h3 id="fm-dialog-title">${icon('wand')} 폴더 밖 봇 넣기</h3>
     <p class="fm-desc">폴더 밖 봇 ${model.root.length}개를 묶어 폴더를 제안합니다. 체크한 제안만 적용하고, 적용한 뒤에도 「되돌리기」로 한 번에 돌아올 수 있습니다.</p>
     <div class="fm-wz-modes"><span>묶는 기준</span><div class="fm-fav-sort" role="group">${modes.map(([k, t]) => `<button data-wz-mode="${k}" class="${mode === k ? 'on' : ''}" aria-pressed="${mode === k}">${t}</button>`).join('')}</div></div>
     ${unreadNote(model.root, '제안')}
     <div class="fm-wzs" data-rows>${body()}</div>
     <div class="fm-modal-actions"><span class="fm-count-note" data-sum></span><span class="fm-spacer"></span><button class="fm-btn" data-x>취소</button><button class="fm-btn primary" data-ok>적용</button></div>`,
    (modal, close) => {
      modal.classList.add('fm-big');
      const rows = modal.querySelector('[data-rows]');
      const sync = () => { rerender(rows, body()); modal.querySelector('[data-sum]').textContent = summary(); modal.querySelector('[data-ok]').disabled = !groups.some((g) => on.has(g.key)); lazyAvatars(rows); };
      rows.addEventListener('click', async (e) => {
        const t = e.target.closest('[data-wz]');
        if (t) { on.has(t.dataset.wz) ? on.delete(t.dataset.wz) : on.add(t.dataset.wz); sync(); return; }
        const n = e.target.closest('[data-wz-name]');
        if (n) {
          const k = n.dataset.wzName;
          const name = await askText('새 폴더 이름', { value: titles.get(k), confirm: '바꾸기' });
          if (name) titles.set(k, name);
          sync();
        }
      });
      modal.querySelectorAll('[data-wz-mode]').forEach((b) => { b.onclick = () => close({ mode: b.dataset.wzMode }); });
      modal.querySelector('[data-x]').onclick = () => close(null);
      modal.querySelector('[data-ok]').onclick = () => close({ apply: true });
      bindReadAll(modal, () => openWizard(mode));
      sync();
    },
    { tool: true },
  );
  if (!act) return;
  if (act.mode) return openWizard(act.mode);
  const picked = groups.filter((g) => on.has(g.key));
  const fresh = picked.filter((g) => !g.folderId).length;
  let skipped = 0;
  await save(`폴더 밖 봇 넣기: ${fresh ? `새 폴더 ${fresh}개 · ` : ''}봇 ${picked.reduce((n, g) => n + g.ids.length, 0)}개`, (o) => {
    let out = o;
    skipped = 0;
    const loose = new Set(out.filter((x) => typeof x === 'string'));
    for (const g of picked) {
      const ids = g.ids.filter((id) => loose.has(id));
      if (!ids.length) continue;
      if (g.folderId) {
        // 「있는 폴더에 추가」로 확인한 제안인데 그 사이 폴더가 지워졌으면 새로 만들지 않고 건너뛴다.
        if (!findFolder(out, g.folderId)) { skipped++; continue; }
        out = moveBotsToFolder(out, ids, g.folderId);
      } else out = createFolder(out, titles.get(g.key), ids).order;
      for (const id of ids) loose.delete(id);
    }
    return out;
  });
  if (skipped) toast(`그 사이 지워진 폴더 ${skipped}개에 넣을 제안은 건너뛰었습니다`, { error: true, ms: 5000 });
});

// ── ⑤ 보관함 제안 ──

function archiveFinished() {
  const lid = labelStore.state.opts.finish;
  return lid ? Object.entries(labelStore.state.tags).filter(([, l]) => l.includes(lid)).map(([b]) => b) : [];
}

function archiveList(days, folderId) {
  let list = archiveCandidates(ui.order, roster.chars, { days, archiveId: archiveFolderId(), finished: archiveFinished() });
  if (folderId) {
    const set = new Set(folderId === ROOT ? currentModel().root : currentModel().folders.find((f) => f.id === folderId)?.data || []);
    list = list.filter((x) => set.has(x.id));
  }
  return list;
}

const openArchive = tidyTool('archive', async (opts = {}) => {
  let days = plusStore.state.archive.days;
  const folderId = opts.folder || '';
  let picked = null;
  const folderName = folderId ? (folderId === ROOT ? '폴더 밖' : folderById(folderId)?.name || '폴더') : '';
  const act = await openModal(
    `<h3 id="fm-dialog-title">${icon('box')} 보관함으로 옮길 봇${folderName ? ` · ${esc(folderName)}` : ''}</h3>
     <p class="fm-desc">오래 대화하지 않은 봇${labelStore.state.opts.finish ? `과 「${esc(labelText(labelDef(labelStore.state.opts.finish) || { name: '' }))}」 라벨이 붙은 봇` : ''}입니다. 즐겨찾는 봇은 처음엔 체크되어 있지 않습니다. 보관함 폴더가 없으면 「${ARCHIVE_NAME}」를 만듭니다.</p>
     <div class="fm-wz-modes"><span>기준</span><div class="fm-fav-sort" role="group">${[30, 60, 90].map((d) => `<button data-days="${d}">${d}일</button>`).join('')}</div></div>
     ${unreadNote(orderBotIds(ui.order), '후보')}
     <div class="fm-arch-list" data-rows></div>
     <div class="fm-modal-actions"><span class="fm-count-note" data-sum></span><span class="fm-spacer"></span><button class="fm-btn" data-x>취소</button><button class="fm-btn primary" data-ok>보관함으로</button></div>`,
    (modal, close) => {
      modal.classList.add('fm-big');
      const rows = modal.querySelector('[data-rows]');
      let list = [];
      const draw = () => {
        list = archiveList(days, folderId);
        if (!picked) picked = new Set(list.filter((x) => !favIsStar(x.id)).map((x) => x.id));
        for (const id of [...picked]) if (!list.some((x) => x.id === id)) picked.delete(id);
        rerender(rows, list.map((x) => {
          const on = picked.has(x.id);
          const c = roster.chars.get(x.id);
          const why = x.finished ? `${labelText(labelDef(labelStore.state.opts.finish) || { name: '다 봄' })}${x.days !== null ? ` · ${x.days}일 전` : ''}` : `${x.days}일 전`;
          return `<button class="fm-arch-row${on ? ' on' : ''}" data-arch="${esc(x.id)}" role="checkbox" aria-checked="${on}"><span class="fm-cb"></span>${avatarHtml(c, x.id)}<span class="fm-arch-t"><b>${esc(c.name)}</b><small>${esc(why)} · ${esc(favFolderName(x.id))}${favIsStar(x.id) ? ' · ★ 즐겨찾기' : ''}</small></span></button>`;
        }).join('') || `<div class="fm-empty">${days}일 넘게 대화하지 않은 봇이 없습니다</div>`);
        modal.querySelectorAll('[data-days]').forEach((b) => { const on = +b.dataset.days === days; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
        modal.querySelector('[data-sum]').textContent = `${list.length}개 중 ${picked.size}개 선택`;
        const ok = modal.querySelector('[data-ok]');
        ok.disabled = !picked.size;
        ok.textContent = picked.size ? `${picked.size}개 보관함으로` : '보관함으로';
        lazyAvatars(rows);
      };
      rows.addEventListener('click', (e) => {
        const r = e.target.closest('[data-arch]');
        if (!r) return;
        picked.has(r.dataset.arch) ? picked.delete(r.dataset.arch) : picked.add(r.dataset.arch);
        draw();
      });
      modal.querySelectorAll('[data-days]').forEach((b) => { b.onclick = () => { days = +b.dataset.days; picked = null; draw(); }; });
      modal.querySelector('[data-x]').onclick = () => close(null);
      modal.querySelector('[data-ok]').onclick = () => close([...picked]);
      bindReadAll(modal, () => openArchive(opts));
      draw();
    },
    { tool: true },
  );
  // 기준 일수는 실제로 옮겼을 때만 기억한다(둘러보다 취소하면 그대로).
  if (act && act.length && days !== plusStore.state.archive.days) plusStore.change({ k: 'archive', set: { days } }).catch(() => {});
  if (act && act.length) await archiveMove(act, `보관함으로 ${act.length}개`);
});

// ── ⑥ 폴더 그림 한 번에 ──

function templateRank(name) {
  return TEMPLATES.map((t, i) => [t, templateScore(t, name), i]).sort((a, b) => b[1] - a[1] || a[2] - b[2]);
}

const openBatchIcons = tidyTool('icons', async () => {
  const folders = currentModel().folders.filter((f) => !f.imgFile);
  if (!folders.length) return;
  const pick = new Map();
  const on = new Set();
  const alts = new Map();
  for (const f of folders) {
    const ranked = templateRank(f.name);
    const good = ranked.filter((r) => r[1] > 0).map((r) => r[0]);
    const list = [...good, ...TEMPLATES.filter((t) => t.cat === '관리' && !good.includes(t))].slice(0, 4);
    alts.set(f.id, list);
    pick.set(f.id, list[0]);
    if (good.length) on.add(f.id);
  }
  let withText = false;
  const body = () => folders.map((f) => {
    const t = pick.get(f.id);
    const checked = on.has(f.id);
    return `<div class="fm-bi${checked ? '' : ' off'}"><button class="fm-lrow ${checked ? 'on' : ''}" data-bi="${esc(f.id)}" role="checkbox" aria-checked="${checked}" aria-label="${esc(f.name)} 적용"><span class="fm-cb"></span></button>
      <div class="fm-bi-row">${folderThumb(f)}<span class="fm-bi-arrow">→</span><span class="fm-thumb fm-bi-new"><img src="${t.thumb}" alt=""></span></div>
      <b>${esc(f.name || '이름 없음')}</b>
      <div class="fm-bi-alts">${alts.get(f.id).map((a) => `<button class="${a === t ? 'on' : ''}" data-bi-alt="${esc(f.id)}" data-slug="${a.slug}" title="${esc(a.name)}"><img src="${a.thumb}" alt="${esc(a.name)}"></button>`).join('')}</div></div>`;
  }).join('');
  const act = await openModal(
    `<h3 id="fm-dialog-title">${icon('image')} 폴더 그림 한 번에</h3>
     <p class="fm-desc">그림 없는 폴더 ${folders.length}개에 이름에 어울리는 템플릿을 추천합니다. 아래 작은 그림으로 다른 후보를 고를 수 있고, 체크한 폴더만 그림을 받아 저장합니다.</p>
     <div class="fm-set-row"><div><b>글씨도 폴더 이름으로</b><small>종이판이 있는 템플릿은 폴더 이름(8자까지)을 새로 씁니다</small></div>${favSwitchHtml(false, 'data-bi-text', '글씨도 폴더 이름으로')}</div>
     <div class="fm-bis" data-rows>${body()}</div>
     <p class="fm-note" data-progress hidden></p>
     <div class="fm-modal-actions"><span class="fm-count-note" data-sum></span><span class="fm-spacer"></span><button class="fm-btn" data-x>취소</button><button class="fm-btn primary" data-ok>적용</button></div>`,
    (modal, close) => {
      modal.classList.add('fm-big');
      const rows = modal.querySelector('[data-rows]');
      let busy = false;
      const sync = () => {
        rerender(rows, body());
        modal.querySelector('[data-sum]').textContent = `${on.size}개 적용 · 그림 ${on.size}장 받기`;
        modal.querySelector('[data-ok]').disabled = !on.size || busy;
        lazyAvatars(rows);
      };
      rows.addEventListener('click', (e) => {
        if (busy) return;
        const c = e.target.closest('[data-bi]');
        if (c) { on.has(c.dataset.bi) ? on.delete(c.dataset.bi) : on.add(c.dataset.bi); sync(); return; }
        const a = e.target.closest('[data-bi-alt]');
        if (a) { pick.set(a.dataset.biAlt, TEMPLATES.find((t) => t.slug === a.dataset.slug)); on.add(a.dataset.biAlt); sync(); }
      });
      const sw = modal.querySelector('[data-bi-text]');
      sw.onclick = () => { withText = !withText; sw.classList.toggle('on', withText); sw.setAttribute('aria-checked', String(withText)); };
      modal.querySelector('[data-x]').onclick = () => { if (!busy) close(null); };
      modal.querySelector('[data-ok]').onclick = async () => {
        if (busy) return;
        busy = true;
        tidyLock(true);
        sync();
        const prog = modal.querySelector('[data-progress]');
        prog.hidden = false;
        const done = new Map();
        const todo = folders.filter((f) => on.has(f.id));
        try {
          for (const [i, f] of todo.entries()) {
            prog.textContent = `그림 받는 중 ${i + 1} / ${todo.length} · ${f.name || ''}`;
            const t = pick.get(f.id);
            const bytes = withText && t.editable !== false && t.signs?.length
              ? await canvasBytes(await composeSign(t, [...(f.name || '')].slice(0, SIGN_MAX).join('') || t.name))
              : await fetchTemplateFile(`${t.slug}.webp`);
            const path = await Risuai.saveAsset(bytes);
            if (!path) throw new Error('그림을 저장하지 못했습니다');
            done.set(f.id, path);
          }
          close(done);
        } catch (err) {
          toastError(err);
          if (done.size) close(done);
          else { busy = false; prog.hidden = true; sync(); }
        } finally { tidyLock(false); }
      };
      sync();
    },
    { tool: true },
  );
  if (!act || !act.size) return;
  let kept = 0;
  await save(`폴더 그림 ${act.size}개`, (o) => {
    let out = o;
    kept = 0;
    for (const [fid, path] of act) {
      const ref = findFolder(out, fid);
      // 그 사이 다른 곳에서 그림을 넣은 폴더는 덮어쓰지 않는다.
      if (!ref) continue;
      if (ref.folder.imgFile) { kept++; continue; }
      out = updateFolder(out, fid, { imgFile: path });
    }
    return out;
  });
  if (kept) toast(`그 사이 그림이 생긴 폴더 ${kept}개는 그대로 두었습니다`, { ms: 5000 });
});

// ── ⑨ 통계 ──

const openStats = tidyTool('stats', async () => {
  const s = folderStats(ui.order, roster.chars);
  const max = Math.max(1, ...s.rows.map((r) => r.total), s.root.total);
  const bar = (key, name, color, r) => `<button class="fm-stat-row" data-stat="${esc(key)}" title="안 쓴 봇 보기"><span class="fm-stat-n"><i class="fm-dot" style="--c:${color}"></i>${esc(name)}</span>
    <span class="fm-stat-tr"><i class="a" style="width:${(r.active / max) * 100}%"></i><i class="s" style="width:${((r.total - r.active) / max) * 100}%"></i></span><span class="fm-stat-v">${r.active} / ${r.total}</span></button>`;
  const oldest = s.oldest ? `${botName(s.oldest.id) || '…'} (${Math.floor((Date.now() - s.oldest.last) / DAY_MS)}일)` : '—';
  const act = await openModal(
    `<h3 id="fm-dialog-title">${icon('chart')} 통계</h3>
     <div class="fm-stats"><div><small>전체 봇</small><b>${s.total}</b></div><div><small>폴더</small><b>${s.folders}</b></div><div><small>30일 안에 대화</small><b class="ok">${s.active}</b></div><div><small>폴더 밖</small><b class="warn">${s.root.total}</b></div></div>
     ${unreadNote(orderBotIds(ui.order), '통계')}
     <div class="fm-stat-legend"><span><i class="a"></i>30일 안에 대화</span><span><i class="s"></i>안 씀·모름</span><small>막대를 누르면 그 폴더의 오래된 봇을 보관함 후보로 봅니다</small></div>
     <div class="fm-stat-rows">${s.rows.map((r) => bar(r.id, r.name, FOLDER_HEX[r.color] || FOLDER_HEX.default, r)).join('')}${bar(ROOT, '폴더 밖', FOLDER_HEX.default, s.root)}</div>
     <p class="fm-desc fm-stat-foot">가장 많이 쓴 폴더: ${esc(s.top ? s.top.name : '—')} · 가장 오래 묵은 봇: ${esc(oldest)}</p>
     <div class="fm-modal-actions"><button class="fm-btn primary" data-x>닫기</button></div>`,
    (modal, close) => {
      modal.classList.add('fm-big');
      modal.querySelector('[data-x]').onclick = () => close(null);
      modal.querySelectorAll('[data-stat]').forEach((b) => { b.onclick = () => close(b.dataset.stat); });
      bindReadAll(modal, openStats);
    },
    { tool: true },
  );
  if (act) return openArchive({ folder: act });
});

// ── ⑦ 명령 창 ──

const PALETTE_CMDS = [
  ['create-folder', 'plus', '새 폴더'],
  ['reorg', 'sparkle', 'AI 재정리'],
  ['tidy', 'select', '정리 센터'],
  ['wizard', 'wand', '폴더 밖 봇 넣기 (정리 마법사)'],
  ['dups', 'copy', '중복 봇 찾기'],
  ['archive', 'box', '보관함으로 옮기기'],
  ['snapshots', 'history', '배치 기록'],
  ['icons', 'image', '폴더 그림 한 번에'],
  ['stats', 'chart', '통계'],
  ['check', 'scan', '빈 자리·겹침 검사'],
  ['fav-view', 'star', '즐겨찾는 봇'],
  ['reorder', 'move', '순서 편집'],
  ['sidebar', 'sidebar', '사이드바 배열'],
  ['settings', 'gear', '설정'],
  ['sort-folders', 'sort', '폴더 정렬'],
  ['reload', 'refresh', '새로 불러오기'],
];

function paletteBotActions(id) {
  const f = currentModel().folders.find((x) => x.data.includes(id));
  return [
    ['locate', 'locate', '사이드바에서 찾기'],
    ['move', 'folder', '다른 폴더로 옮기기…'],
    ['star', 'star', favIsStar(id) ? '즐겨찾기 해제' : '즐겨찾기에 추가'],
    ['label', 'tag', '라벨 붙이기…'],
    ...(f ? [['open', 'layers', `「${f.name || '폴더'}」 열기`]] : []),
  ];
}

async function openPalette() {
  if (!ui.app || ui.reorder || document.querySelector('.fm-modal-back')) return;
  const st = { q: '', sel: 0, bot: null, items: [] };
  const build = () => {
    const q = st.q.trim().toLowerCase();
    const items = [];
    if (st.bot) {
      for (const [a, i, t] of paletteBotActions(st.bot)) items.push({ kind: 'act', id: a, icon: i, text: t });
      return items;
    }
    const ids = [...new Set(orderBotIds(ui.order))];
    const bots = q ? ids.filter((id) => botName(id).toLowerCase().includes(q)).slice(0, 8) : recentRank(ids, recentStore.state.list, roster.chars, { count: 5 });
    for (const id of bots) items.push({ kind: 'bot', id, text: botName(id) || '…', sub: favFolderName(id) });
    const folders = currentModel().folders.filter((f) => !q || (f.name || '').toLowerCase().includes(q)).slice(0, q ? 5 : 0);
    for (const f of folders) items.push({ kind: 'folder', id: f.id, text: f.name || '이름 없음', sub: `봇 ${f.data.length}개` });
    for (const [a, i, t] of PALETTE_CMDS) if (!q || t.toLowerCase().includes(q)) items.push({ kind: 'cmd', id: a, icon: i, text: t });
    return items;
  };
  const group = { bot: q => (q ? '봇' : '최근 대화'), folder: () => '폴더', cmd: () => '명령', act: () => `「${botName(st.bot) || '봇'}」에 할 일` };
  const draw = (modal) => {
    st.items = build();
    st.sel = Math.max(0, Math.min(st.sel, st.items.length - 1));
    let last = '';
    modal.querySelector('[data-list]').innerHTML = st.items.map((it, i) => {
      const g = group[it.kind](st.q.trim());
      const head = g !== last ? `<div class="fm-pal-g">${esc(g)}</div>` : '';
      last = g;
      const lead = it.kind === 'bot' ? avatarHtml(roster.chars.get(it.id), it.id) : it.kind === 'folder' ? folderThumb(folderById(it.id) || {}) : `<span class="fm-thumb plain">${icon(it.icon)}</span>`;
      return `${head}<div class="fm-pal-op${i === st.sel ? ' on' : ''}" data-i="${i}" role="option" aria-selected="${i === st.sel}">${lead}<b>${esc(it.text)}</b>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}${i === st.sel && it.kind === 'bot' ? '<em>Enter 찾기 · Tab 할 일</em>' : ''}</div>`;
    }).join('') || '<div class="fm-empty">맞는 것이 없습니다</div>';
    modal.querySelector('[data-list] .on')?.scrollIntoView?.({ block: 'nearest' });
    lazyAvatars(modal.querySelector('[data-list]'));
    const input = modal.querySelector('input');
    input.placeholder = st.bot ? `「${botName(st.bot) || '봇'}」에 할 일 · Backspace 뒤로` : '봇·폴더·명령 검색';
  };
  const run = await openModal(
    `<div class="fm-pal"><label class="fm-pal-in">${icon('command')}<input type="text" aria-label="명령 검색" autocomplete="off" spellcheck="false"></label>
     <div class="fm-pal-list" data-list role="listbox"></div>
     <div class="fm-pal-ft"><span>↑↓ 이동</span><span>Enter 실행</span><span>Tab 봇에 할 일</span><span>Esc 닫기</span></div></div>`,
    (modal, close) => {
      modal.classList.add('fm-palette');
      const input = modal.querySelector('input');
      const pick = (i) => {
        const it = st.items[i];
        if (!it) return;
        if (it.kind === 'act') close({ act: it.id, bot: st.bot });
        else close(it);
      };
      input.addEventListener('input', () => { st.q = input.value; st.sel = 0; draw(modal); });
      input.addEventListener('keydown', (e) => {
        if (e.isComposing) return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); st.sel = (st.sel + (e.key === 'ArrowDown' ? 1 : -1) + st.items.length) % Math.max(1, st.items.length); draw(modal); return; }
        if (e.key === 'Enter') { e.preventDefault(); pick(st.sel); return; }
        if (e.key === 'Tab') {
          e.preventDefault();
          const it = st.items[st.sel];
          if (!st.bot && !e.shiftKey && it && it.kind === 'bot') { st.bot = it.id; st.qSaved = st.q; st.q = ''; input.value = ''; st.sel = 0; draw(modal); }
          else if (st.bot && e.shiftKey) { st.bot = null; st.q = st.qSaved || ''; input.value = st.q; st.sel = 0; draw(modal); }
          return;
        }
        if (e.key === 'Backspace' && st.bot && !input.value) { e.preventDefault(); st.bot = null; st.q = st.qSaved || ''; input.value = st.q; st.sel = 0; draw(modal); return; }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); e.stopPropagation(); close(null); }
      });
      modal.querySelector('[data-list]').addEventListener('click', (e) => {
        const op = e.target.closest('[data-i]');
        if (!op) return;
        const it = st.items[+op.dataset.i];
        if (it && it.kind === 'bot' && !st.bot && e.target.closest('em')) { st.bot = it.id; st.q = ''; input.value = ''; st.sel = 0; draw(modal); return; }
        pick(+op.dataset.i);
      });
      draw(modal);
      input.focus(); // 바로 이어 친 글자도 받도록 기다리지 않고 포커스
    },
  );
  if (!run) return;
  if (run.kind === 'cmd') { ACTIONS[run.id]?.(); return; }
  if (run.kind === 'folder') { openView(run.id); return; }
  if (run.kind === 'bot') { locateBot(run.id); return; }
  if (run.act) {
    const id = run.bot;
    if (run.act === 'locate') locateBot(id);
    else if (run.act === 'move') {
      await pickAndMove([id]);
    } else if (run.act === 'star') favToggleStar(id);
    else if (run.act === 'label') openLabelPicker([id]);
    else if (run.act === 'open') { const f = currentModel().folders.find((x) => x.data.includes(id)); if (f) openView(f.id); }
  }
}

const PLUS_CSS = `
.fm-modal.fm-big{width:min(760px,100%)}
.fm-badge{display:inline-block;font-size:11px;font-weight:650;padding:1px 8px;border-radius:999px;background:var(--accent-bg);color:var(--accent-2);vertical-align:1px}
.fm-badge.warn{background:var(--warn-bg);color:var(--warn);border:1px solid var(--warn-line)}
.fm-count-note{font-size:12px;color:var(--muted);white-space:nowrap}
.fm-modal-actions .fm-spacer{flex:1}
.fm-cb{width:16px;height:16px;border-radius:5px;border:1.5px solid var(--line-strong);display:inline-grid;place-items:center;flex:none;background:var(--bg)}
.on>.fm-cb,.fm-lrow.on .fm-cb{background:var(--accent);border-color:var(--accent)}
.on>.fm-cb::after,.fm-lrow.on .fm-cb::after{content:"";width:8px;height:4px;border:2px solid var(--button-text,#fff);border-top:0;border-right:0;transform:translateY(-1px) rotate(-45deg)}
.fm-lrow.some .fm-cb{background:var(--accent-bg);border-color:var(--accent)}
.fm-lrow.some .fm-cb::after{content:"";width:8px;height:2px;background:var(--accent-2)}
.fm-lrows{display:grid;gap:5px;margin-bottom:8px}
.fm-lrow{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:10px;text-align:left;color:var(--text)}
.fm-lrows .fm-lrow{border:1px solid var(--line);background:var(--surface)}
.fm-lrow:hover{background:var(--surface-2)}
.fm-lrow small{margin-left:auto;font-size:11px;color:var(--faint)}

/* 라벨 칩 & 좁은 카드용 마이크로 틴트 필 */
.fm-lbl{display:inline-flex;align-items:center;gap:3px;font-size:10.5px;line-height:16px;padding:0 6px;border-radius:999px;background:color-mix(in srgb,var(--c) 22%,transparent);color:color-mix(in srgb,var(--c) 55%,var(--text));border:1px solid color-mix(in srgb,var(--c) 32%,transparent);white-space:nowrap;font-weight:600}
.fm-lbl.new{--c:#7b879e}
.fm-lrows .fm-lbl{font-size:12px;line-height:20px;padding:0 9px}
.fm-meta .fm-lbls{display:inline-flex;align-items:center;gap:4px;flex:none;max-width:none}
.fm-lchip{display:inline-flex;align-items:center;gap:4px;padding:0 6px 0 5px;line-height:16px;border-radius:999px;font-size:10.5px;font-weight:650;background:color-mix(in srgb,var(--lc,#7b879e) 18%,transparent);color:color-mix(in srgb,var(--lc,#7b879e) 55%,var(--text));border:1px solid color-mix(in srgb,var(--lc,#7b879e) 30%,transparent);white-space:nowrap;flex:none}
.fm-lchip i{width:6px;height:6px;border-radius:50%;background:var(--lc,#7b879e);flex:none}
.fm-lchip.more{padding:0 5px;background:var(--surface-2);color:var(--muted);border-color:var(--line)}
.view-grid .fm-lbls-full,.view-tiles .fm-lbls-full,.view-list .fm-lbls-dots{display:none}

.fm-lbl-dot{color:var(--c);font-size:13.5px}
.fm-lbl-dot i{width:9px;height:9px;border-radius:50%;background:var(--c)}
.fm-sc-icon{flex:none;border-radius:10px;padding:0}
.fm-sc-icon .fm-thumb{width:42px;height:42px;border-radius:11px}
.fm-sc-icon:hover .fm-thumb,.fm-sc-icon:focus-visible .fm-thumb{outline:2px solid var(--accent);outline-offset:2px}
.fm-lbl-head{padding-left:4px}
.fm-rail-fold{display:inline-flex;align-items:center;gap:5px;padding:3px 6px 3px 3px;border-radius:7px;font:inherit;letter-spacing:inherit;color:var(--text-2)}
.fm-rail-fold:hover{background:var(--surface);color:var(--text)}
.fm-rail-fold .fm-i{width:12px;height:12px;transition:transform .15s}
.fm-rail-fold.folded .fm-i{transform:rotate(-90deg)}
.fm-rail-fold>i{font-style:normal;font-weight:650;padding:0 6px;border-radius:999px;background:var(--surface-2);color:var(--muted)}
.fm-dot-strip{display:inline-flex;align-items:center;gap:3px;margin:0 1px}
.fm-dot-strip i{width:6px;height:6px;border-radius:50%;display:block}
.fm-lbl-chip.folded{border:1px dashed var(--line-strong)}
@media (prefers-reduced-motion:reduce){.fm-rail-fold .fm-i{transition:none}}
.fm-rail-add{width:22px;height:22px;border-radius:6px;display:grid;place-items:center;color:var(--muted)}
.fm-rail-add:hover{background:var(--surface-2);color:var(--text)}
.fm-rail-add .fm-i{width:13px;height:13px}
.fm-lab-edit{display:flex;gap:8px;margin-top:10px}
.fm-modal .fm-lab-emoji{width:64px;text-align:center;font-size:18px}
.fm-chips{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 10px}
.fm-chips button{font-size:12px;font-weight:600;padding:5px 11px;border-radius:999px;border:1px solid var(--line-2);color:var(--muted);background:var(--surface)}
.fm-chips button:hover{color:var(--text);border-color:var(--line-strong)}
.fm-chips button.on{border-color:var(--accent);background:var(--accent-bg);color:var(--text);font-weight:650}
.fm-sub-row{padding-left:14px}
.fm-sub-row.dim{opacity:.45}

/* 배치 기록 */
.fm-snaps{display:grid;gap:8px;position:relative;padding-left:18px}
.fm-snaps::before{content:"";position:absolute;left:6px;top:10px;bottom:10px;width:2px;background:var(--line-2)}
.fm-snap{position:relative;display:flex;gap:12px;align-items:center;padding:10px 12px;border-radius:12px;background:var(--surface);border:1px solid var(--line)}
.fm-snap::before{content:"";position:absolute;left:-17px;top:16px;width:10px;height:10px;border-radius:50%;background:var(--bg);border:2px solid var(--accent)}
.fm-snap.cur::before{background:var(--accent)}
.fm-snap.ext::before{border-color:var(--warn)}
.fm-snap-text{flex:1;min-width:0}
.fm-snap-text b{font-size:13px}
.fm-snap-text small{display:block;font-size:11.5px;color:var(--muted)}
.fm-diff{font-size:11.5px;color:var(--muted);margin-top:2px}
.fm-diff .p{color:var(--ok)}.fm-diff .m{color:var(--danger)}
.fm-snap-acts{display:flex;gap:6px;flex:none}

/* 중복 봇 찾기 (유지/정리 대상 필 + 모듈·에셋 비교 스펙) */
.fm-dupes,.fm-wzs{display:grid;gap:10px}
.fm-dupe{border:1px solid var(--line-2);border-radius:14px;overflow:hidden;background:var(--surface)}
.fm-dupe-h{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:10px;padding:10px 13px;background:var(--surface-2)}
.fm-dupe-t{min-width:0}
.fm-dupe-t b,.fm-dupe-t .fm-dupe-name{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:650}
.fm-dupe-h b{font-size:13.5px}
.fm-dupe-h small{display:block;color:var(--warn);font-size:11.5px;font-weight:650}
.fm-dupe-meta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;color:var(--muted);font-size:11.5px;margin-top:2px}
.fm-spec-chip{font-size:10.5px;font-weight:600;padding:0 6px;line-height:17px;border-radius:5px;background:var(--bg);border:1px solid var(--line-2);color:var(--text-2);white-space:nowrap}
.fm-dupe-skip{padding:5px 9px;border-radius:8px;color:var(--muted);font-size:12px;font-weight:600;white-space:nowrap}
.fm-dupe-skip:hover{background:var(--surface-3);color:var(--text)}
.fm-dupe-row{display:grid;grid-template-columns:92px minmax(0,1fr) auto;align-items:center;gap:11px;padding:9px 13px;border-top:1px solid var(--line);font-size:12.5px;transition:background-color .12s}
.fm-dupe-row.picked{background:var(--danger-bg)}
.fm-state-pill{height:26px;padding:0 9px;border-radius:999px;font-size:11px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;white-space:nowrap;border:1px solid transparent;transition:filter .12s}
.fm-state-pill:hover{filter:brightness(1.1)}
.fm-state-pill.keep{background:var(--ok-bg);color:var(--ok);border-color:var(--ok-line)}
.fm-state-pill.del{background:var(--danger-bg);color:var(--danger);border-color:var(--danger-line)}
.fm-steps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;list-style:none;margin:0 0 7px}
.fm-steps li{min-width:0;padding:9px 11px;border-radius:11px;background:var(--surface);border:1px solid var(--line);font-size:11.5px;color:var(--muted);line-height:1.4}
.fm-steps li.on{background:var(--accent-bg);border-color:var(--accent-line)}
.fm-step-num{display:flex;align-items:center;gap:6px;color:var(--text);font-size:12px;font-weight:750;margin-bottom:3px}
.fm-step-num i{font-style:normal;width:18px;height:18px;border-radius:50%;display:grid;place-items:center;font-size:10.5px;background:var(--surface-3);color:var(--text-2);flex:none}
.fm-steps li.on .fm-step-num i{background:var(--accent);color:var(--button-text)}
.fm-steps-note{font-size:11.5px;color:var(--muted);margin:0 0 12px}
.fm-btn.fm-sm{height:28px;padding:0 9px;font-size:11.5px}
.fm-btn.fm-sm .fm-i{width:13px;height:13px}

/* 정리 마법사 */
.fm-wz-modes{display:flex;align-items:center;gap:10px;margin:0 0 12px;font-size:12px;color:var(--muted)}
.fm-wz{padding:11px 13px;border-radius:13px;background:var(--surface);border:1px solid var(--line-2)}
.fm-wz.off{opacity:.55}
.fm-wz-h{display:flex;align-items:center;gap:10px;margin-bottom:8px}
.fm-wz-h .fm-lrow{padding:4px}
.fm-wz-h .fm-thumb{width:38px;height:38px;border-radius:11px}
.fm-wz-t{flex:1;min-width:0}
.fm-wz-t b{display:block;font-size:13.5px}.fm-wz-t b small{font-weight:400;color:var(--muted);font-size:11.5px}
.fm-wz-t>small{display:block;color:var(--muted);font-size:11.5px}
.fm-why{font-size:11px;font-weight:650;color:var(--accent-2);background:var(--accent-bg);padding:2px 8px;border-radius:999px;white-space:nowrap}
.fm-minis{display:flex;flex-wrap:wrap;gap:4px}
/* .fm-mini 는 사이드바 배열 미리보기(styles.js)가 쓰는 이름이라 다른 이름을 쓴다 */
.fm-minibot{display:inline-flex;align-items:center;gap:5px;padding:3px 9px 3px 3px;border-radius:999px;background:var(--surface-2);font-size:11.5px;max-width:180px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.fm-minibot.more{padding:3px 9px;color:var(--muted)}
.fm-av.sm{width:20px;height:20px;border-radius:50%;font-size:9px;flex:none}

/* 보관함 · 정리 배너 */
.fm-arch-banner{display:flex;align-items:center;gap:10px;padding:9px 13px;margin:0 0 16px;border-radius:12px;border:1px solid var(--warn-line);background:var(--warn-bg)}
.fm-arch-banner div{flex:1;min-width:0;display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
.fm-arch-banner b{font-size:12.5px;color:var(--text)}
.fm-arch-banner small{font-size:11.5px;color:var(--muted)}
.fm-arch-banner .fm-link{text-decoration:none;white-space:nowrap}
.fm-arch-ic{color:var(--warn);display:grid}.fm-arch-ic .fm-i{width:17px;height:17px}
.fm-arch-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:6px;max-height:min(52vh,460px);overflow:auto;padding:2px}
.fm-arch-row{display:flex;align-items:center;gap:9px;height:48px;padding:0 10px;border-radius:11px;background:var(--surface);border:1px solid var(--line);text-align:left}
.fm-arch-row.on{border-color:var(--accent);background:var(--accent-bg)}
.fm-arch-t{min-width:0;flex:1}
.fm-arch-t b{display:block;font-size:12.5px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.fm-arch-t small{display:block;font-size:11px;color:var(--muted);overflow:hidden;white-space:nowrap;text-overflow:ellipsis}

/* 폴더 그림 한 번에 */
.fm-bis{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin-top:8px}
.fm-bi{position:relative;padding:10px;border-radius:12px;background:var(--surface);border:1px solid var(--line);text-align:center}
.fm-bi.off{opacity:.55}
.fm-bi>.fm-lrow{position:absolute;top:4px;left:4px;padding:4px}
.fm-bi-row{display:flex;align-items:center;justify-content:center;gap:6px;margin:6px 0}
.fm-bi-row .fm-thumb{width:44px;height:44px;border-radius:12px}
.fm-bi-new{background:transparent;overflow:hidden}
.fm-bi-new img{width:100%;height:100%;object-fit:cover}
.fm-bi-arrow{color:var(--faint)}
.fm-bi b{font-size:12.5px;display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.fm-bi-alts{display:flex;justify-content:center;gap:4px;margin-top:6px}
.fm-bi-alts button{width:26px;height:26px;border-radius:7px;overflow:hidden;border:1px solid var(--line-2);padding:0}
.fm-bi-alts button.on{outline:2px solid var(--accent);outline-offset:1px}
.fm-bi-alts img{width:100%;height:100%;object-fit:cover;display:block}

/* 통계 */
.fm-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:10px 0 12px}
.fm-stats div{padding:10px 12px;border-radius:12px;background:var(--surface);border:1px solid var(--line)}
.fm-stats small{font-size:11.5px;color:var(--muted)}
.fm-stats b{display:block;font-size:22px;margin-top:2px}
.fm-stats b.ok{color:var(--ok)}.fm-stats b.warn{color:var(--warn)}
.fm-stat-legend{display:flex;flex-wrap:wrap;align-items:center;gap:12px;font-size:11.5px;color:var(--muted);margin-bottom:6px}
.fm-stat-legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px;vertical-align:-1px}
.fm-stat-legend small{margin-left:auto;color:var(--faint)}
.fm-stat-rows{display:grid;gap:2px;max-height:min(46vh,420px);overflow:auto}
.fm-stat-row{display:grid;grid-template-columns:140px 1fr 64px;align-items:center;gap:10px;padding:5px 6px;border-radius:8px;text-align:left}
.fm-stat-row:hover{background:var(--surface)}
.fm-stat-n{display:flex;align-items:center;gap:6px;font-size:12px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.fm-stat-tr{display:flex;height:12px;border-radius:4px;overflow:hidden;background:var(--surface-2)}
.fm-stat-tr i{display:block}
.fm-stat-tr .a,.fm-stat-legend .a{background:var(--accent)}
.fm-stat-tr .s,.fm-stat-legend .s{background:var(--line-strong)}
.fm-stat-v{text-align:right;font-size:11.5px;color:var(--muted)}
.fm-stat-foot{margin-top:10px}

/* 명령 창 */
.fm-modal-back:has(.fm-palette){place-items:start center;padding-top:9vh}
.fm-modal.fm-palette{width:min(560px,100%);padding:0;overflow:hidden}
.fm-pal-in{display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid var(--line)}
.fm-pal-in .fm-i{color:var(--faint)}
.fm-pal-in input{flex:1;min-width:0;border:0;outline:none;background:transparent;font-size:15px}
.fm-pal-list{max-height:min(56vh,420px);overflow:auto;padding:4px 0}
.fm-pal-g{font-size:11px;font-weight:700;color:var(--muted);padding:10px 16px 4px}
.fm-pal-op{display:flex;align-items:center;gap:10px;padding:7px 16px;cursor:pointer}
.fm-pal-op.on{background:var(--accent-bg)}
.fm-pal-op .fm-av,.fm-pal-op .fm-thumb{width:26px;height:26px;border-radius:7px;font-size:10px}
.fm-pal-op .fm-thumb .fm-i{width:15px;height:15px}
.fm-pal-op b{font-size:13px;font-weight:600;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.fm-pal-op small{color:var(--muted);font-size:11.5px;white-space:nowrap}
.fm-pal-op em{margin-left:auto;font-style:normal;font-size:11px;color:var(--muted);white-space:nowrap}
.fm-pal-ft{display:flex;flex-wrap:wrap;gap:14px;padding:8px 16px;border-top:1px solid var(--line);font-size:11px;color:var(--muted)}
.fm-kbd{font-size:10.5px;font-weight:650;padding:1px 6px;border-radius:6px;border:1px solid var(--line-2);color:var(--muted);margin-left:4px;background:var(--surface)}
.fm-search .fm-kbd{position:absolute;right:8px;top:50%;transform:translateY(-50%);margin:0;line-height:18px}
.fm-search .fm-kbd:hover{color:var(--text);border-color:var(--accent)}
.fm-search:focus-within .fm-kbd{display:none}

@media (max-width:640px){
  .fm-stats{grid-template-columns:repeat(2,1fr)}
  .fm-stat-row{grid-template-columns:96px 1fr 54px}
  .fm-dupe-row{grid-template-columns:76px minmax(0,1fr) auto;gap:8px;padding:8px 10px}
  .fm-state-pill{padding:0 7px;font-size:10.5px}
  .fm-dupe-row .fm-sm{width:34px;height:34px;padding:0;justify-content:center}
  .fm-dupe-row .fm-sm span{display:none}
  .fm-dup-modal .fm-modal-actions{flex-wrap:wrap}
  .fm-dup-modal .fm-count-note{flex:1 1 100%}
  .fm-dup-modal .fm-modal-actions .fm-spacer{display:none}
  .fm-dup-modal .fm-modal-actions .primary{flex:1;justify-content:center}
  .fm-steps li{padding:7px 8px;font-size:11px}
  .fm-snap{flex-wrap:wrap}.fm-snap-acts{width:100%;justify-content:flex-end}
  .fm-arch-banner{flex-wrap:wrap}
  .fm-arch-banner>div{flex:1 1 calc(100% - 40px)}
  .fm-arch-banner .fm-btn{flex:1 1 0;justify-content:center}
  .fm-arch-banner .fm-link{margin-left:28px}
  .fm-pal-ft{display:none}
}
`;

// 설정 창의 보관함 칸.
function archiveSettingsHtml(d) {
  return `<span class="fm-label">보관함 제안</span>
     <div class="fm-set-row"><div><b>오래된 봇 보관함 제안</b><small>정리 센터 숫자로 알려 주기만 합니다. 자동으로 옮기지 않습니다.</small></div>${favSwitchHtml(d.archOn, 'data-arch-on', '보관함 제안 켜기/끄기')}</div>
     <div class="fm-set-row fm-sub-row" data-arch-only><div><b>기준</b><small>이 기간 넘게 대화하지 않은 봇</small></div><div class="fm-fav-sort" role="group">${[30, 60, 90].map((n) => `<button data-arch-days="${n}">${n}일</button>`).join('')}</div></div>`;
}

function archiveSettingsBind(modal, d) {
  const sync = () => {
    const sw = modal.querySelector('[data-arch-on]');
    sw.classList.toggle('on', d.archOn);
    sw.setAttribute('aria-checked', String(d.archOn));
    modal.querySelectorAll('[data-arch-only]').forEach((el) => el.classList.toggle('dim', !d.archOn));
    modal.querySelectorAll('[data-arch-days]').forEach((b) => { const on = +b.dataset.archDays === d.archDays; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  };
  modal.querySelector('[data-arch-on]').onclick = () => { d.archOn = !d.archOn; sync(); };
  modal.querySelectorAll('[data-arch-days]').forEach((b) => { b.onclick = () => { d.archDays = +b.dataset.archDays; sync(); }; });
  sync();
}

async function archiveSettingsSave(d) {
  const a = plusStore.state.archive;
  if (d.archOn !== a.on || d.archDays !== a.days) await plusStore.change({ k: 'archive', set: { on: d.archOn, days: d.archDays } });
}

// ── src/ui/reorg.js ──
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

// ── src/ui/update.js ──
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

// ── src/ui/manage.js ──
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

// ── src/ui/app.js ──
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

// ── src/ui/drag.js ──
// 끌어 옮기기. 마우스와 터치를 Pointer Events 하나로 처리한다.
// 마우스는 언제나 5px 움직이면 시작하고, 놓으면 바로 저장한다(되돌리기 가능).
// 터치는 길게 누르기가 메뉴라서 순서 편집 중에만 0.3초 길게 눌러 끈다(그 전에 움직이면 스크롤로 둔다).
// 순서 편집 중에는 ui.reorder.layout 만 고치고, 저장은 편집을 끝낼 때 한 번에 한다.

const drag = {
  pending: null,
  active: null,
  ghost: null,
  target: null,
  timer: null,
  raf: 0,
  point: null,
  droppedAt: 0,
  bound: false,
};

function layoutContainer(layout, key) {
  if (key === ROOT) return layout.root;
  return layout.folders.find((f) => f.id === key)?.data || null;
}

function dragIds(card) {
  const id = card.dataset.id;
  if (ui.selected.has(id) && ui.selected.size > 1) return ui.visible.filter((x, i, a) => ui.selected.has(x) && a.indexOf(x) === i);
  return [id];
}

function makeGhost(kind, source, count) {
  const g = document.createElement('div');
  if (kind === 'folder') {
    g.className = 'fm-ghost nav';
    const label = source.querySelector('.fm-nav-name, .fm-ftile-text b');
    g.innerHTML = source.querySelector('.fm-thumb').outerHTML + `<span class="fm-nav-name">${esc(label.textContent)}</span>`;
  } else {
    g.className = 'fm-ghost';
    g.innerHTML = source.querySelector('.fm-av').outerHTML + `<div class="fm-name">${esc(source.querySelector('.fm-name').textContent)}</div>` +
      (count > 1 ? `<span class="fm-ghost-count">${count}</span>` : '');
  }
  g.insertAdjacentHTML('beforeend', '<span class="fm-ghost-dest"></span>');
  document.body.append(g);
  return g;
}

function beginDrag(p) {
  const el = p.el;
  if (p.kind === 'bot') {
    const ids = dragIds(el);
    drag.active = { kind: 'bot', ids };
    ui.app.querySelectorAll('.fm-card').forEach((c) => c.classList.toggle('fm-dragging', ids.includes(c.dataset.id)));
    drag.ghost = makeGhost('bot', el, ids.length);
  } else {
    drag.active = { kind: 'folder', id: el.dataset.folder };
    el.classList.add('fm-dragging');
    drag.ghost = makeGhost('folder', el, 1);
  }
  try { navigator.vibrate?.(20); } catch {}
  moveGhost(p.x, p.y);
  autoScrollLoop();
}

// 미리보기는 화면 안(사방 8px)에 둔다. 터치는 손가락에 가리지 않게 위쪽에 띄운다.
function moveGhost(x, y) {
  drag.point = { x, y };
  const g = drag.ghost;
  if (!g) return;
  const w = g.offsetWidth;
  const h = g.offsetHeight;
  let gx = drag.pending?.touch ? x - w / 2 : x + 12;
  let gy = drag.pending?.touch ? y - h - 24 : y + 10;
  gx = Math.max(8, Math.min(innerWidth - w - 8, gx));
  gy = Math.max(8, Math.min(innerHeight - h - 8, gy));
  g.style.transform = `translate(${gx}px,${gy}px)`;
}

function destLabel(t) {
  if (!t) return '';
  const name = (id) => (id === ROOT ? '폴더 밖' : currentModel().folders.find((f) => f.id === id)?.name || '폴더');
  if (t.folder) return `${name(t.folder)} ${t.after ? '뒤' : '앞'}`;
  if (t.ref) return `${botName(t.ref) || '이 봇'} ${t.after ? '뒤' : '앞'}`;
  return `→ ${name(t.container)}`;
}

function clearMarks() {
  ui.app?.querySelectorAll('.fm-drop-before,.fm-drop-after,.fm-drop-into').forEach((el) => el.classList.remove('fm-drop-before', 'fm-drop-after', 'fm-drop-into'));
}

// 앞·뒤를 좌우로 볼지 위아래로 볼지는 실제 배치로 정한다(한 열 격자·목록·세로 줄은 위아래).
function horizontal(el) {
  const parent = el.parentElement;
  const cs = getComputedStyle(parent);
  if (cs.display === 'grid') return cs.gridTemplateColumns.trim().split(/\s+/).length > 1;
  if (cs.display === 'flex') return !cs.flexDirection.startsWith('column');
  return false;
}

// 봇 사이에 놓아 순서를 바꿀 수 있는 화면인가: 거르거나 정렬하지 않은 폴더 안·폴더 밖.
function canOrderCards() {
  return !!ui.reorder || (!ui.query && !ui.folderLabel && ui.folderSort === 'default' && (ui.view === ROOT || !!folderById(ui.view)));
}

function findTarget(x, y) {
  const hit = document.elementFromPoint(x, y);
  if (!hit || !ui.app.contains(hit)) return null;
  const a = drag.active;
  if (a.kind === 'folder') {
    const nav = hit.closest('.fm-nav[data-folder], .fm-ftile[data-folder]');
    if (!nav || nav.dataset.folder === a.id || nav.closest('.fm-pins')) return null;
    const r = nav.getBoundingClientRect();
    const after = horizontal(nav) ? x > r.left + r.width / 2 : y > r.top + r.height / 2;
    return { el: nav, mark: after ? 'fm-drop-after' : 'fm-drop-before', folder: nav.dataset.folder, after };
  }
  const card = hit.closest('.fm-card');
  if (card && !a.ids.includes(card.dataset.id) && canOrderCards()) {
    const r = card.getBoundingClientRect();
    const after = horizontal(card) ? x > r.left + r.width / 2 : y > r.top + r.height / 2;
    return { el: card, mark: after ? 'fm-drop-after' : 'fm-drop-before', container: card.dataset.container, ref: card.dataset.id, after };
  }
  if (card && canOrderCards()) return null;
  const into = hit.closest('.fm-grid[data-container], [data-drop]');
  const key = into && (into.dataset.container || into.dataset.drop);
  const list = key === ROOT ? currentModel().root : folderById(key)?.data;
  if (!list || (!ui.reorder && a.ids.every((id) => list.includes(id)))) return null;
  return { el: into, mark: 'fm-drop-into', container: key, ref: null };
}

function updateTarget() {
  if (!drag.point) return;
  clearMarks();
  drag.target = findTarget(drag.point.x, drag.point.y);
  if (drag.target) drag.target.el.classList.add(drag.target.mark);
  const dest = drag.ghost?.querySelector('.fm-ghost-dest');
  if (dest) dest.textContent = destLabel(drag.target);
}

function applyDrop(layout) {
  const t = drag.target;
  const a = drag.active;
  if (!t) return false;
  if (a.kind === 'folder') {
    const list = layout.folders;
    const from = list.findIndex((f) => f.id === a.id);
    const [moved] = list.splice(from, 1);
    let at = list.findIndex((f) => f.id === t.folder);
    if (t.after) at++;
    list.splice(at, 0, moved);
    return true;
  }
  const dest = layoutContainer(layout, t.container);
  if (!dest) return false;
  for (const f of layout.folders) f.data = f.data.filter((id) => !a.ids.includes(id));
  layout.root = layout.root.filter((id) => !a.ids.includes(id));
  const fresh = layoutContainer(layout, t.container);
  let at = t.ref ? fresh.indexOf(t.ref) : -1;
  if (at < 0) at = fresh.length;
  else if (t.after) at++;
  fresh.splice(at, 0, ...a.ids);
  return true;
}

// 순서 편집이 아닐 때: 놓는 즉시 저장한다.
async function dropNow(a, t) {
  if (a.kind === 'bot' && !t.ref) { await moveTo(t.container, a.ids); return; }
  const { folders, root } = currentModel();
  const layout = { folders: folders.map((f) => ({ id: f.id, data: [...f.data] })), root: [...root] };
  const before = JSON.stringify(layout);
  const expect = JSON.stringify(ui.order);
  drag.target = t;
  drag.active = a;
  const changed = applyDrop(layout);
  drag.target = null;
  drag.active = null;
  if (!changed || JSON.stringify(layout) === before) return;
  const label = a.kind === 'folder' ? `「${folderById(a.id)?.name || '폴더'}」 순서 바꿈` : a.ids.length === 1 ? `「${botName(a.ids[0]) || '봇'}」 순서 바꿈` : `${a.ids.length}개 순서 바꿈`;
  await save(label, (o) => applyLayout(o, layout), { expect, after: () => { if (a.kind === 'bot') for (const id of a.ids) ui.selected.delete(id); } });
}

function endDrag(commit) {
  clearTimeout(drag.timer);
  cancelAnimationFrame(drag.raf);
  drag.timer = null;
  const wasActive = !!drag.active;
  let changed = false;
  const now = wasActive && commit && !ui.reorder && drag.target ? [drag.active, drag.target] : null;
  if (wasActive && commit && ui.reorder) changed = applyDrop(ui.reorder.layout);
  drag.ghost?.remove();
  drag.ghost = null;
  if (ui.app) {
    clearMarks();
    ui.app.querySelectorAll('.fm-dragging').forEach((el) => el.classList.remove('fm-dragging'));
  }
  if (wasActive) drag.droppedAt = Date.now();
  if (changed && ui.reorder) {
    if (drag.active.kind === 'bot') ui.selected.clear();
    render(true);
  }
  drag.pending = null;
  drag.active = null;
  drag.target = null;
  drag.point = null;
  if (now) dropNow(...now).catch(toastError);
}

// 화면 가장자리에 닿으면 스크롤한다.
function autoScrollLoop() {
  cancelAnimationFrame(drag.raf);
  const step = () => {
    if (!drag.active || !ui.app) return;
    const p = drag.point;
    for (const sc of ui.app.querySelectorAll('.fm-scroll,.fm-rail')) {
      const r = sc.getBoundingClientRect();
      if (p.x < r.left || p.x > r.right || p.y < r.top - 30 || p.y > r.bottom + 30) continue;
      const edge = 48;
      if (sc.scrollHeight > sc.clientHeight) {
        if (p.y < r.top + edge) sc.scrollTop -= Math.ceil((r.top + edge - p.y) / 4);
        else if (p.y > r.bottom - edge) sc.scrollTop += Math.ceil((p.y - (r.bottom - edge)) / 4);
      }
      if (sc.scrollWidth > sc.clientWidth) {
        if (p.x < r.left + edge) sc.scrollLeft -= Math.ceil((r.left + edge - p.x) / 4);
        else if (p.x > r.right - edge) sc.scrollLeft += Math.ceil((p.x - (r.right - edge)) / 4);
      }
    }
    updateTarget();
    drag.raf = requestAnimationFrame(step);
  };
  drag.raf = requestAnimationFrame(step);
}

function bindDrag(root) {
  root.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || drag.active || (!ui.reorder && (e.pointerType !== 'mouse' || ui.pending || ui.view === VIEW_TIDY))) return;
    const el = e.target.closest('.fm-card, .fm-nav[data-folder]:not(.fm-to), .fm-ftile[data-folder]');
    if (!el || !ui.app.contains(el) || e.target.closest('.fm-card button, .fm-ftile-more')) return;
    const kind = el.classList.contains('fm-card') ? 'bot' : 'folder';
    drag.pending = { el, kind, x: e.clientX, y: e.clientY, id: e.pointerId, touch: e.pointerType !== 'mouse' };
    if (drag.pending.touch) {
      drag.timer = setTimeout(() => {
        if (drag.pending && !drag.active) beginDrag(drag.pending);
      }, 300);
    }
  });

  root.addEventListener('dragstart', (e) => e.preventDefault()); // 그림·버튼의 브라우저 기본 끌기를 막는다
  if (drag.bound) return;
  drag.bound = true;
  window.addEventListener('pointermove', (e) => {
    const p = drag.pending;
    if (!p || e.pointerId !== p.id) return;
    if (!drag.active) {
      const moved = Math.hypot(e.clientX - p.x, e.clientY - p.y);
      if (p.touch) { if (moved > 10) { clearTimeout(drag.timer); drag.pending = null; } return; }
      if (moved < 5) return;
      beginDrag({ ...p, x: e.clientX, y: e.clientY });
    }
    e.preventDefault();
    moveGhost(e.clientX, e.clientY);
  }, { passive: false });

  window.addEventListener('pointerup', (e) => {
    if (drag.pending && e.pointerId === drag.pending.id) endDrag(true);
  });
  window.addEventListener('pointercancel', (e) => {
    if (drag.pending && e.pointerId === drag.pending.id) endDrag(false);
  });

  // 길게 누른 뒤에는 스크롤·문맥 메뉴를 막는다.
  window.addEventListener('touchmove', (e) => { if (drag.active) e.preventDefault(); }, { passive: false });
  window.addEventListener('contextmenu', (e) => { if (ui.reorder && (drag.pending || drag.active)) e.preventDefault(); });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && drag.active) endDrag(false); });
}

// ── src/ui/extras.js ──
// 화면 테마. 즐겨찾기는 favorites.js.
const PLUS_KEY='risuFolderMaster.extras';
const plus={theme:'classic'};
const PLUS_THEMES={
  classic:{label:'기존 다크',swatch:'#6c7cff',bg:'#0c0f15',panel:'#171c27'},
  ocean:{label:'오션 다크',swatch:'#5bd9b7',bg:'#0c171c',panel:'#15262e'},
  mint:{label:'민트 라이트',swatch:'#007567',bg:'#f4f7f5',panel:'#ffffff'},
  blue:{label:'블루 라이트',swatch:'#2260b8',bg:'#f3f6fb',panel:'#ffffff'},
};
const FEATURE_CSS=`
:root[data-fm-theme=mint] body{color-scheme:light}
:root[data-fm-theme=mint]{
  --root-scrim:rgba(206,220,213,.7);--modal-scrim:rgba(16,38,34,.36);
  --bg:#f4f7f5;--panel:#ebf1ee;--surface:#ffffff;--surface-2:#e3ece7;--surface-3:#d6e4dd;
  --line:rgba(19,53,48,.10);--line-2:rgba(19,53,48,.17);--line-strong:rgba(19,53,48,.28);--shine:rgba(255,255,255,.85);
  --text:#132c29;--text-2:#2c4a46;--muted:#546e6a;--faint:#748b87;
  --accent:#007567;--accent-2:#005b50;--accent-bg:rgba(0,117,103,.11);--accent-line:rgba(0,117,103,.38);--button-text:#ffffff;
  --gold:#b87800;--gold-bg:rgba(184,120,0,.10);--gold-line:rgba(184,120,0,.32);
  --ok:#0c7e5a;--ok-bg:rgba(12,126,90,.11);--ok-line:rgba(12,126,90,.30);
  --warn:#945505;--warn-bg:#fff5e3;--warn-line:#e3c188;
  --danger:#be263d;--danger-bg:#ffecef;--danger-line:#e29fa9;
  --info-bg:rgba(0,117,103,.08);--info-line:rgba(0,117,103,.24);
  --banner-bg:#dcf0e9;--banner-line:#8ac4b3;
  --toast-bg:#ffffff;--toast-err-bg:#fff0f2;
  --logo-bg:linear-gradient(135deg,#008272,#00a68d);
  --shadow-app:0 22px 60px rgba(18,52,44,.18),0 0 0 1px rgba(19,53,48,.11);
  --shadow-pop:0 14px 34px rgba(18,52,44,.16),0 0 0 1px rgba(19,53,48,.12);
  --shadow-card:0 1px 2px rgba(18,52,44,.06);
}
:root[data-fm-theme=blue] body{color-scheme:light}
:root[data-fm-theme=blue]{
  --root-scrim:rgba(205,217,232,.7);--modal-scrim:rgba(18,35,60,.36);
  --bg:#f3f6fb;--panel:#e9eff7;--surface:#ffffff;--surface-2:#dfe8f4;--surface-3:#d2e0f1;
  --line:rgba(22,47,82,.10);--line-2:rgba(22,47,82,.17);--line-strong:rgba(22,47,82,.28);--shine:rgba(255,255,255,.85);
  --text:#152842;--text-2:#304765;--muted:#546b88;--faint:#768ba3;
  --accent:#2260b8;--accent-2:#174a94;--accent-bg:rgba(34,96,184,.11);--accent-line:rgba(34,96,184,.38);--button-text:#ffffff;
  --gold:#b57500;--gold-bg:rgba(181,117,0,.10);--gold-line:rgba(181,117,0,.32);
  --ok:#0e7c5b;--ok-bg:rgba(14,124,91,.11);--ok-line:rgba(14,124,91,.30);
  --warn:#945505;--warn-bg:#fff5e4;--warn-line:#e2c088;
  --danger:#be263d;--danger-bg:#ffecef;--danger-line:#e29fa9;
  --info-bg:rgba(34,96,184,.08);--info-line:rgba(34,96,184,.24);
  --banner-bg:#dfebfd;--banner-line:#8db2e6;
  --toast-bg:#ffffff;--toast-err-bg:#fff0f2;
  --logo-bg:linear-gradient(135deg,#2568c7,#4c8ae6);
  --shadow-app:0 22px 60px rgba(20,45,82,.17),0 0 0 1px rgba(22,47,82,.11);
  --shadow-pop:0 14px 34px rgba(20,45,82,.16),0 0 0 1px rgba(22,47,82,.12);
  --shadow-card:0 1px 2px rgba(20,45,82,.06);
}
:root[data-fm-theme=ocean] body{color-scheme:dark}
:root[data-fm-theme=ocean]{
  --root-scrim:rgba(5,12,16,.7);--modal-scrim:rgba(4,10,14,.68);
  --bg:#0c171c;--panel:#101e24;--surface:#15262e;--surface-2:#1c323c;--surface-3:#24404d;
  --line:rgba(180,235,225,.085);--line-2:rgba(180,235,225,.15);--line-strong:rgba(180,235,225,.24);--shine:rgba(190,245,235,.06);
  --text:#eff7f6;--text-2:#c5d9d7;--muted:#8ea9ab;--faint:#648185;
  --accent:#5bd9b7;--accent-2:#8ef0d5;--accent-bg:rgba(91,217,183,.15);--accent-line:rgba(91,217,183,.42);--button-text:#07231d;
  --gold:#f5c956;--gold-bg:rgba(245,201,86,.13);--gold-line:rgba(245,201,86,.32);
  --ok:#5bd9b7;--ok-bg:rgba(91,217,183,.14);--ok-line:rgba(91,217,183,.34);
  --warn:#f2be63;--warn-bg:rgba(242,190,99,.12);--warn-line:rgba(242,190,99,.32);
  --danger:#ff7e8d;--danger-bg:rgba(255,126,141,.14);--danger-line:rgba(255,126,141,.36);
  --info-bg:rgba(91,217,183,.10);--info-line:rgba(91,217,183,.26);
  --banner-bg:#143336;--banner-line:#2d6b66;
  --toast-bg:#192e36;--toast-err-bg:#381c24;
  --logo-bg:linear-gradient(135deg,#2fb895,#5bd9b7);
  --shadow-app:0 26px 64px rgba(0,10,14,.62),0 0 0 1px rgba(180,235,225,.10);
  --shadow-pop:0 16px 38px rgba(0,10,14,.58),0 0 0 1px rgba(180,235,225,.14);
  --shadow-card:0 1px 2px rgba(0,0,0,.22);
}
.fm-plus-themes{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px;margin:8px 0 16px}
.fm-plus-theme{padding:10px 8px;border:1px solid var(--line-2);border-radius:12px;text-align:left;background:var(--surface);font-size:12px;font-weight:650;color:var(--text);box-shadow:var(--shadow-card);transition:border-color .12s,background-color .12s}
.fm-plus-theme:hover{border-color:var(--line-strong)}
.fm-plus-theme.on{border:2px solid var(--accent);padding:9px 7px;background:var(--accent-bg)}
.fm-plus-swatch{display:grid;grid-template-columns:18px 1fr;gap:4px;height:40px;padding:5px;border-radius:8px;margin-bottom:8px;background:var(--swatch-bg);box-shadow:inset 0 0 0 1px rgba(128,140,150,.28)}
.fm-plus-swatch i{display:block;border-radius:4px;background:var(--swatch)}
.fm-plus-swatch b{display:block;border-radius:4px;background:var(--swatch-panel)}
@media(max-width:700px){.fm-plus-themes{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;
function plusApplyTheme(theme){plus.theme=Object.hasOwn(PLUS_THEMES,theme)?theme:'classic';document.documentElement.dataset.fmTheme=plus.theme}
async function plusPersist(){try{const old=await ui.prefs?.getItem(PLUS_KEY);await ui.prefs?.setItem(PLUS_KEY,{...(old&&typeof old==='object'?old:{}),theme:plus.theme})}catch{toast('추가 옵션을 저장하지 못했습니다',{error:true})}}
const plusLoadPrefs=loadPrefs;loadPrefs=async function(){await plusLoadPrefs();try{const s=await ui.prefs?.getItem(PLUS_KEY);plusApplyTheme(s?.theme||'classic')}catch{plusApplyTheme('classic')}};
function plusThemesHtml(){return `<span class="fm-label">화면 테마</span><div class="fm-plus-themes" role="group" aria-label="화면 테마">${Object.entries(PLUS_THEMES).map(([id,t])=>`<button class="fm-plus-theme ${plus.theme===id?'on':''}" data-theme="${id}" aria-pressed="${plus.theme===id}"><span class="fm-plus-swatch" style="--swatch:${t.swatch};--swatch-bg:${t.bg};--swatch-panel:${t.panel}"><i></i><b></b></span>${t.label}</button>`).join('')}</div><p class="fm-note">선택해 미리 본 뒤 저장하세요. 취소하면 이전 테마로 돌아갑니다.</p>`}

// ── src/main.js ──
// 시작: 메뉴 등록 + 사이드바 그리드 복원.

async function main() {
  try {
    await Risuai.registerSetting('Risu 폴더 마스터', () => openManager(), MENU_ICON, 'html', 'risu-folder-master');
  } catch (err) { console.log('[risu-folder-master] 설정 메뉴 등록 실패: ' + errorText(err)); }
  try {
    await Risuai.registerButton({ name: 'Risu 폴더 마스터', icon: MENU_ICON, iconType: 'html', location: 'hamburger', id: 'risu-folder-master' }, () => openManager());
  } catch (err) { console.log('[risu-folder-master] 메뉴 버튼 등록 실패: ' + errorText(err)); }
  try {
    await Risuai.onUnload(async () => {
      // 호스트가 1초만 기다리므로 즐겨찾기 폴더 정리를 가장 먼저 한다.
      clearInterval(cleanup.timer);
      try { await shortcutUnloadCleanup(); } catch {}
      endDrag();
      rosterStop();
      avatars.clear();
      ui.cancelSearch?.();
      try { await rzPillRemove(); } catch {}
      try { await updPillRemove(); } catch {}
      await removeGridStyle();
      await clearSidebarMark(rootDoc);
      if (rootDoc) { try { await setRootStyle(rootDoc, SHORTCUT_GUARD_XID, ''); } catch {} }
    });
  } catch {}
  await startSidebarGrid();
  try { await shortcutStartup(); } catch {}
  updCheck().catch(() => {});
  console.log(`[risu-folder-master] v${FM_VERSION} 준비됨`);
}

main().catch((err) => console.log('[risu-folder-master] 시작 실패: ' + errorText(err)));
})();
