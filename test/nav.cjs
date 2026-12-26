// 화면 이동 도우미. 첫 화면에는 폴더만 있고 봇은 폴더 안·폴더 밖에서 보인다.
const settle = (p) => p.waitForTimeout(250);
const view = (p) => p.evaluate(() => (document.querySelector('.fm-app').classList.contains('is-home') ? 'home' : ''));
async function home(p) { for (let i = 0; i < 3 && (await view(p)) !== 'home'; i++) { await p.click('.fm-back'); await settle(p); } }
async function root(p) { await home(p); await p.click('.fm-qchip[data-view="__root__"]'); await p.waitForSelector('.fm-card:not(.loading)'); await settle(p); }
async function folder(p, id) { await home(p); await p.click(`.fm-ftile[data-view="${id}"]`); await settle(p); }
async function tool(p, key) { await p.click('[data-act="tidy"]'); await p.click(`[data-task="${key}"]`); await settle(p); }
async function more(p, act) { await p.click('[data-act="tidy"]'); await p.click(`.fm-task-more [data-act="${act}"]`); await settle(p); }
async function settings(p, tab) { await p.click('[data-act="settings"]'); if (tab) await p.click(`[data-tab="${tab}"]`); await settle(p); }
module.exports = { home, root, folder, tool, more, settings };
