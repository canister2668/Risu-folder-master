import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';

const o = load(['src/core/util.js', 'src/core/order.js', 'src/core/reorg.js'], {}, ['REORG_AXES', 'REORG_GENRES']);
const plain = (v) => JSON.parse(JSON.stringify(v));
const P = (f, g, ip = '', s = '') => ({ f, g, ip, s, t: [], h: '' });

test('brief strips CBS, HTML, links and keeps note + description heads', () => {
  const b = o.briefOf({ creatorNotes: '<div style="x">{{#if x}}메뉴{{/if}} 판타지 <b>학원물</b></div> https://a.b/c', desc: '## 세계관\n마법   학교' });
  assert.equal(b, '소개: 메뉴 판타지 학원물 / 설명: 세계관 마법 학교');
  assert.equal(o.briefOf({}), '');
  assert.equal([...o.briefClean('가'.repeat(500), 10)].length, 10);
});

test('parse accepts fences, trailing commas, bad rows; maps by number', () => {
  const m = o.reorgParse('결과입니다\n```json\n[{"i":2,"f":"sim","g":"fantasy","ip":"원신","s":"","t":["모험"]},{"i":1,"f":"x","g":"nope","ip":"오리지널","s":"없음"},{"i":9},]\n```', 2);
  assert.equal(m.size, 2);
  assert.deepEqual(plain(m.get(2)), { f: 'sim', g: 'fantasy', ip: '원신', s: '', t: ['모험'], h: '' });
  assert.deepEqual(plain(m.get(1)), { f: 'single', g: 'other', ip: '', s: '', t: [], h: '' });
  assert.equal(o.reorgParse('no json', 3).size, 0);
});

test('series equal to ip is dropped; needs re-analysis when brief changes', () => {
  assert.equal(o.profileNorm({ f: 'single', g: 'modern', ip: '블루 아카이브', s: '블루아카이브' }).s, '');
  const chars = new Map([['a', { name: 'A', brief: 'x' }], ['b', { name: 'B' }], ['c', { name: 'C', brief: 'y' }]]);
  const profiles = new Map([['a', { ...P('single', 'modern'), h: o.briefHash('A', 'x') }], ['c', { ...P('single', 'modern'), h: 'old' }]]);
  assert.deepEqual(plain(o.reorgNeeds(['a', 'b', 'c'], chars, profiles)), ['b', 'c']);
});

test('prompt numbers bots and lists known names', () => {
  const m = o.reorgPrompt([{ name: '아리스', creator: '유리', tags: ['게임'], brief: '설명: 키보토스' }], ['블루 아카이브']);
  assert.equal(m.length, 2);
  assert.match(m[1].content, /Known works\/series: 블루 아카이브/);
  assert.match(m[1].content, /1\. 아리스 \| 제작자: 유리 \| 태그: 게임 \| 설명: 키보토스/);
});

const chars = new Map();
function world() {
  const profiles = new Map([
    ['s1', P('single', 'school', '', '송지은즈')], ['s2', P('single', 'school', '', '송지은즈')], ['s3', P('sim', 'modern', '', '송지은즈')],
    ['d1', P('single', 'horror-mystery', '단간론파')], ['d2', P('sim', 'horror-mystery', '단간론파')],
    ['b1', P('sim', 'fantasy', '팬티 & 스타킹')],
    ['x1', P('single', 'modern')], ['x2', P('single', 'fantasy')],
    ['g1', P('sim', 'fantasy')], ['g2', P('sim', 'game-fantasy')], ['g3', P('multi', 'school')],
    ['w1', P('sim', 'wuxia-eastern')], ['o1', P('sim', 'other')],
  ]);
  const order = [
    { id: 'F1', name: '단일봇', color: 'red', imgFile: 'img', data: ['x1', 's1', 'd1'] },
    { id: 'F2', name: '내 봇들', data: ['g1', 'g2'] },
    { id: 'F3', name: '잡동사니', data: ['s2', 's3'] },
    'd2', 'b1', 'x2', 'g3', 'w1', 'o1', 'u1',
  ];
  return { order, profiles };
}

test('root scope: series/ip first, singles to existing 단일봇, small groups stay', () => {
  const { order, profiles } = world();
  const plan = o.planReorg({ order, profiles, chars, opts: { scope: 'root', axes: o.REORG_AXES, min: 2 } });
  const by = Object.fromEntries(plan.groups.map((g) => [g.title, { ids: g.ids, mode: g.mode }]));
  assert.deepEqual(plain(by['2차창작']), { ids: ['d2', 'b1'], mode: 'new' }); // 원작 봇 1개씩이라 2차창작으로 모음
  assert.deepEqual(plain(by['단일봇']), { ids: ['x2'], mode: 'add' });
  assert.equal(by['판타지'], undefined); // g3(학원)·w1(무협)은 1개씩이라 새 폴더 없음
  assert.deepEqual(plain(plan.unknown), ['u1']);
  assert.ok(plan.left.includes('g3') && plan.left.includes('w1') && plan.left.includes('o1'));
  assert.deepEqual(plain(plan.removed), []);
});

test('all scope: own folder per series, conversion keeps folder look, locked untouched', () => {
  const { order, profiles } = world();
  const plan = o.planReorg({ order, profiles, chars, opts: { scope: 'all', axes: o.REORG_AXES, min: 2, locked: ['F2'] } });
  const by = Object.fromEntries(plan.groups.map((g) => [g.title, g]));
  assert.deepEqual(plain(by['송지은즈'].ids), ['s1', 's2', 's3']);
  assert.equal(by['송지은즈'].mode, 'reuse'); // 잡동사니(F3) 봇이 모두 송지은즈 → 이어 쓰기
  assert.equal(by['송지은즈'].folderId, 'F3');
  assert.deepEqual(plain(by['단간론파'].ids), ['d1', 'd2']);
  assert.equal(by['단일봇'].folderId, 'F1');
  assert.ok(!plan.targets.includes('g1')); // 고정 폴더 봇은 대상이 아님
  const { order: next } = o.applyReorg(order, plan, { picked: new Set(plan.groups.map((g) => g.key)) });
  const fs = Object.fromEntries(next.filter((x) => typeof x === 'object').map((f) => [f.name, f]));
  assert.deepEqual(plain(fs['단일봇']), { id: 'F1', name: '단일봇', color: 'red', imgFile: 'img', data: ['x1', 'x2'] });
  assert.deepEqual(plain(fs['잡동사니'].data), ['s2', 's3', 's1']);
  assert.deepEqual(plain(fs['내 봇들'].data), ['g1', 'g2']);
  assert.deepEqual(plain(fs['단간론파'].data), ['d1', 'd2']);
  // 모든 봇이 정확히 한 번씩 남는다
  assert.deepEqual(plain(o.orderBotIds(next).sort()), plain(o.orderBotIds(order).sort()));
});

test('all scope: folders not reused are removed and their leftovers go to root', () => {
  const profiles = new Map([['a', P('sim', 'fantasy')], ['b', P('sim', 'fantasy')], ['c', P('sim', 'other')]]);
  const order = [{ id: 'F', name: '옛 폴더', data: ['c'] }, { id: 'G', name: '판타지 모음', data: ['a'] }, 'b'];
  const plan = o.planReorg({ order, profiles, chars, opts: { scope: 'all', axes: ['genre'] } });
  assert.equal(plan.groups[0].folderId, 'G'); // a 가 있던 폴더를 이어 씀(이름 유지)
  assert.deepEqual(plain(plan.removed.map((r) => r.id)), ['F']);
  const { order: next } = o.applyReorg(order, plan, {});
  assert.deepEqual(plain(next), [{ id: 'G', name: '판타지 모음', data: ['a', 'b'] }, 'c']);
});

test('folder scope splits one folder; leftovers stay, source never removed', () => {
  const profiles = new Map([['a', P('sim', 'fantasy', '원신')], ['b', P('sim', 'fantasy', '원신')], ['c', P('sim', 'sf', '명일방주')], ['d', P('sim', 'sf', '스타레일')]]);
  const order = [{ id: 'F', name: '2차창작', data: ['a', 'b', 'c', 'd'] }, 'z'];
  const plan = o.planReorg({ order, profiles, chars, opts: { scope: 'folder', folderId: 'F', axes: ['series', 'ip'], fanAll: true } });
  assert.deepEqual(plain(plan.groups.map((g) => [g.title, g.mode, g.ids])), [['원신', 'new', ['a', 'b']]]); // 2차창작 묶음은 그대로라 뺌
  const { order: next } = o.applyReorg(order, plan, { names: new Map([[plan.groups[0].key, '원신 봇']]) });
  assert.deepEqual(plain(next.map((x) => (typeof x === 'string' ? x : [x.name, x.data]))), [['2차창작', ['c', 'd']], ['원신 봇', ['a', 'b']], 'z']);
});

test('unpicked groups are not applied and a vanished folder is skipped', () => {
  const { order, profiles } = world();
  const plan = o.planReorg({ order, profiles, chars, opts: { scope: 'root', axes: o.REORG_AXES } });
  const single = plan.groups.find((g) => g.title === '단일봇');
  const res = o.applyReorg(order.filter((x) => x.id !== 'F1'), plan, { picked: new Set([single.key]) });
  assert.equal(res.skipped, 1);
});

test('tool/empty bots (x) are never filed', () => {
  assert.equal(o.profileNorm({ f: 'single', g: 'other', x: true }).x, true);
  assert.equal('x' in o.profileNorm({ f: 'single', g: 'other', x: 'yes' }), false);
  const profiles = new Map([['a', { ...P('single', 'modern'), x: true }], ['b', P('single', 'modern')], ['c', P('single', 'modern')]]);
  const plan = o.planReorg({ order: ['a', 'b', 'c'], profiles, chars, opts: { scope: 'root' } });
  assert.deepEqual(plain(plan.groups.map((g) => g.ids)), [['b', 'c']]);
  assert.deepEqual(plain(plan.left), ['a']);
});

test('exact folder name wins over another group taking it by majority', () => {
  const profiles = new Map([['a', P('single', 'modern', '', '세인트버스')], ['b', P('single', 'modern', '', '세인트버스')], ['c', P('single', 'modern', '', '세인트버스')], ['d', P('single', 'modern', '', '소꿉친구')], ['e', P('single', 'modern', '', '소꿉친구')]]);
  const order = [{ id: 'F', name: '소꿉친구', data: ['a', 'b', 'c', 'd'] }, 'e'];
  const plan = o.planReorg({ order, profiles, chars, opts: { scope: 'all', axes: ['series'] } });
  const by = Object.fromEntries(plan.groups.map((g) => [g.title, g]));
  assert.equal(by['소꿉친구'].folderId, 'F');
  assert.equal(by['세인트버스'].mode, 'new');
});

test('overlapping names reuse a folder (SF -> SF 판타지)', () => {
  const profiles = new Map([['a', P('sim', 'sf')], ['b', P('sim', 'apocalypse')]]);
  const order = [{ id: 'S', name: 'SF 판타지', data: ['z'] }, 'a', 'b'];
  const plan = o.planReorg({ order, profiles, chars, opts: { scope: 'root', axes: ['genre'] } });
  assert.equal(plan.groups[0].folderId, 'S');
  assert.equal(plan.groups[0].mode, 'add');
});

test('parse salvages a reply cut off at the length limit and skips think blocks', () => {
  const full = JSON.stringify([1, 2, 3].map((i) => ({ i, f: 'sim', g: 'fantasy', ip: '', s: '', t: ['a'] })));
  const cut = '<think>예: [1] 은 판타지 {"i":9}</think>' + full.slice(0, full.length - 25);
  const m = o.reorgParse(cut, 3);
  assert.deepEqual([...m.keys()], [1, 2]);
  assert.equal(o.reorgParse('[{"f":"sim","g":"sf"}', 1).size, 0); // 번호 없는 잘린 객체는 순서로 짐작하지 않음
});

test('parse repairs unquoted keys the model sometimes writes', () => {
  const m = o.reorgParse('[{"i":1,"f":"sim","g":"sf","ip":"","s":"","t":[]},{"i":2,"f":"single","g":"other","ip":"","s":"","t":["깡통"],x:true}]', 2);
  assert.equal(m.size, 2);
  assert.equal(m.get(2).x, true);
});
