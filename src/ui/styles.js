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
