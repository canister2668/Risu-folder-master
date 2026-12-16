// Optional themes and move preview preserve the original home geometry and ordering. 즐겨찾기는 favorites.js.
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
  --root-scrim:rgba(206,220,213,.88);--modal-scrim:rgba(16,38,34,.36);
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
  --root-scrim:rgba(205,217,232,.88);--modal-scrim:rgba(18,35,60,.36);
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
  --root-scrim:rgba(5,12,16,.78);--modal-scrim:rgba(4,10,14,.68);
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
.fm-plus-preview{border:1px solid var(--line-2);border-radius:11px;padding:12px 13px;margin-top:12px;background:var(--surface);font-size:12px;line-height:1.65;color:var(--text-2)}
.fm-plus-preview b{color:var(--accent-2)}.fm-pick.plus-target{background:var(--accent-bg);box-shadow:inset 0 0 0 1px var(--accent)}
@media(max-width:700px){.fm-plus-themes{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;
function plusApplyTheme(theme){plus.theme=Object.hasOwn(PLUS_THEMES,theme)?theme:'classic';document.documentElement.dataset.fmTheme=plus.theme}
async function plusPersist(){try{const old=await ui.prefs?.getItem(PLUS_KEY);await ui.prefs?.setItem(PLUS_KEY,{...(old&&typeof old==='object'?old:{}),theme:plus.theme})}catch{toast('추가 옵션을 저장하지 못했습니다',{error:true})}}
const plusLoadPrefs=loadPrefs;loadPrefs=async function(){await plusLoadPrefs();try{const s=await ui.prefs?.getItem(PLUS_KEY);plusApplyTheme(s?.theme||'classic')}catch{plusApplyTheme('classic')}};
function plusThemesHtml(){return `<span class="fm-label">화면 테마</span><div class="fm-plus-themes" role="group" aria-label="화면 테마">${Object.entries(PLUS_THEMES).map(([id,t])=>`<button class="fm-plus-theme ${plus.theme===id?'on':''}" data-theme="${id}" aria-pressed="${plus.theme===id}"><span class="fm-plus-swatch" style="--swatch:${t.swatch};--swatch-bg:${t.bg};--swatch-panel:${t.panel}"><i></i><b></b></span>${t.label}</button>`).join('')}</div><p class="fm-note">선택해 미리 본 뒤 저장하세요. 취소하면 이전 테마로 돌아갑니다.</p>`}

// Destination selection now previews the effect; the existing saver still performs the move.
const plusPickFolder=pickFolder;pickFolder=function(title,{mode='move',ids=[]}={}){if(mode!=='move')return plusPickFolder(title,{mode,ids});const {folders}=currentModel();let target=null;return openModal(`<h3 id="fm-dialog-title">${esc(title)}</h3><label class="fm-search fm-pick-search">${icon('search')}<input type="search" placeholder="옮길 폴더 검색" aria-label="폴더 검색"></label><div class="fm-picker">${folders.map(f=>`<button class="fm-nav fm-pick" data-pick="${esc(f.id)}" data-name="${esc(f.name.toLowerCase())}" ${ids.every(id=>f.data.includes(id))?'disabled':''}>${folderThumb(f,'rail')}<span class="fm-nav-name">${esc(f.name)}</span><span class="fm-nav-count">${ids.every(id=>f.data.includes(id))?'현재 위치':f.data.length}</span></button>`).join('')}<div class="fm-empty fm-pick-none" hidden>맞는 폴더가 없습니다</div></div><div class="fm-plus-preview" aria-live="polite">폴더를 고르면 이동 전후 개수를 보여드립니다.</div><button class="fm-nav fm-pick-new" data-new><span class="fm-thumb plain">${icon('plus')}</span><span class="fm-nav-name">새 폴더 만들기</span></button><div class="fm-modal-actions"><button class="fm-btn" data-x>취소</button><button class="fm-btn primary" data-confirm-move disabled>이동하기</button></div>`,(modal,close)=>{modal.querySelector('[data-x]').onclick=()=>close(null);modal.querySelector('[data-new]').onclick=()=>close('__new__');modal.querySelector('[data-confirm-move]').onclick=()=>target&&allowEmpty(modal)&&close(target);modal.querySelectorAll('[data-pick]').forEach(b=>b.onclick=()=>{target=b.dataset.pick;const f=folderById(target);const moving=ids.filter(id=>!f.data.includes(id)).length;modal.querySelectorAll('[data-pick]').forEach(x=>x.classList.toggle('plus-target',x===b));const sources=new Map();for(const id of ids){const from=folders.find(f=>f.data.includes(id))?.name||'폴더 밖';sources.set(from,(sources.get(from)||0)+1)}modal.querySelector('.fm-plus-preview').innerHTML=`<div>${[...sources].map(([n,c])=>`${esc(n)} ${c}개`).join(' · ')} → <b>${esc(f.name)}</b></div><div>${moving}개 이동 · <b>${f.data.length}개 → ${f.data.length+moving}개</b>${ids.length-moving?` · 이미 들어 있는 ${ids.length-moving}개 유지`:''}</div>${moveDetail(ids.filter(id=>!f.data.includes(id)),target)}`;const confirm=modal.querySelector('[data-confirm-move]');confirm.disabled=!moving;confirm.textContent=`${moving}개 이동하기`});const input=modal.querySelector('input');input.oninput=()=>{let n=0;modal.querySelectorAll('.fm-pick').forEach(b=>{b.hidden=!b.dataset.name.includes(input.value.trim().toLowerCase());if(!b.hidden)n++});modal.querySelector('.fm-pick-none').hidden=!!n};setTimeout(()=>input.focus(),0);modal.querySelectorAll('[data-src]').forEach(async el=>{const src=await avatars.load(el.dataset.src);if(src&&el.isConnected){const img=document.createElement('img');img.src=src;img.alt='';el.replaceChildren(img)}})})};
