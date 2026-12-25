// 瀏覽器內自動玩整局並定時截圖：node tools/playthru.mjs comply,defy,garden [每幾秒一張=60]；PORT=5229 可改測 build 版。同一個瀏覽器開多頁平行跑
import { open } from './browser.mjs';
import { mkdirSync, rmSync } from 'node:fs';
const modes = (process.argv[2] || 'comply').split(','), every = +(process.argv[3] || 60), port = process.env.PORT || 5228;
const b = await open();
try {
  await Promise.all(modes.map(async mode => {
    const dir = `shots/play-${mode}`, t0 = Date.now(); let errs = 0; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
    const p = await b.newPage({ viewport: { width: 960, height: 540 } }); p.on('console', m => { if (['error', 'warning'].includes(m.type()) && errs++ < 6) console.log('console', m.type(), m.text().slice(0, 300)); }); p.on('pageerror', e => { errs++; console.log('pageerror', e.message, e.stack?.split('\n')[1]); });
    await p.route('**/@vite/client', r => r.fulfill({ contentType: 'text/javascript', body: 'export const createHotContext=()=>({accept(){},prune(){},dispose(){}}),updateStyle=()=>{},removeStyle=()=>{},injectQuery=a=>a' })); await p.goto(`http://127.0.0.1:${port}/?manual=1&autoplay=${mode}&hold=1`); await p.waitForFunction(() => window.__game?.ready, null, { timeout: 60000 }); let n = 0, end = null;
    while (n < 60) { const s = await p.evaluate(sec => { const G = __game, S = G.sim; if (!S.ending) { G.run(sec - 1); for (let i = 0; i < 30; i++) G.step(1 / 30, i > 26); } else for (let i = 0; i < 90; i++) G.step(1 / 30, i > 87); return { t: S.t | 0, z: S.zone, e: S.ending, tod: S.eco.tod.toFixed(1), msg: document.querySelector('#ui .msg').textContent, et: G.cine.t | 0, end: G.cine.end }; }, every); await p.screenshot({ path: `${dir}/${String(n).padStart(2, '0')}_${s.t}s.jpg`, type: 'jpeg', quality: 80 }); console.log(n, JSON.stringify(s)); n++; if (s.e) end = s.e; if (end && s.end) break; }
    console.log(`[${mode}] 結局=${end} 錯誤=${errs} ${((Date.now() - t0) / 1000).toFixed(0)}s`); await p.close();
  }));
} finally { await b.close(); }
