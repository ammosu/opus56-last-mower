// 三種結局並排：node tools/ends.mjs [--out shots/ends]　三個分頁同時，各自真的玩完一整局，再播結局，每列 6 格（近景 2、升空 2、高空 2），約 15 秒
import { open } from './browser.mjs';
import { mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const a = process.argv.slice(2), oi = a.indexOf('--out'), out = oi < 0 ? 'shots/ends' : a[oi + 1], t0 = Date.now(); mkdirSync(out, { recursive: true }); const b = await open(); let errs = 0;
try {
  const rows = await Promise.all([['silent', .15, 13], ['garden', .68, 15], ['forest', 1, 15]].map(async ([k, c, D]) => {
    const p = await b.newPage({ viewport: { width: 960, height: 540 } }); p.on('console', m => { if (['error', 'warning'].includes(m.type())) { errs++; console.log('console', m.text().slice(0, 400)); } }); p.on('pageerror', e => { errs++; console.log('pageerror', e.message); });
    await p.route('**/@vite/client', r => r.fulfill({ contentType: 'text/javascript', body: 'export const createHotContext=()=>({accept(){},prune(){},dispose(){}}),updateStyle=()=>{},removeStyle=()=>{},injectQuery=a=>a' }));
    await p.goto(`http://127.0.0.1:${process.env.PORT || 5228}/?manual=1&q=high`); await p.waitForFunction(() => window.__game?.ready, null, { timeout: 60000 });
    console.log(k, await p.evaluate(({ k, c }) => { const G = __game, S = G.sim; G.reset(); S.t = 900; S.freezeTime = false; S.t = 0; const b = G.bot({ silent: 'comply', garden: 'garden', forest: 'defy' }[k]); for (let i = 0; i < 60 * 60 * 45 && !S.ending; i++) S.step(b.input()); G.bot(null); if (S.ending !== k) console.error('結局不對', S.ending, k); G.drv = {}; window._t = 0; return S.eco.z.map(z => z.life.toFixed(2)).join(' '); }, { k, c })); const fs = [];
    for (const t of [1.15 + 3, 1.15 + D - 2, 1.15 + D + 3.5, 1.15 + D + 8, 1.15 + D + 13, 1.15 + D + 21]) { await p.evaluate(t => { const n = Math.round((t - _t) * 60); for (let i = 0; i < n; i++) __game.step(1 / 60, i > n - 9); _t = t; }, t); const f = `${out}/${k}_${t.toFixed(0)}.jpg`; await p.screenshot({ path: f, type: 'jpeg', quality: 90 }); fs.push(f); }
    await p.close(); return fs;
  })); execFileSync('python3', ['tools/sheet.py', `${out}/_all.jpg`, '6', '520', ...rows.flat()]);
} finally { await b.close(); console.log(`錯誤 ${errs}　${((Date.now() - t0) / 1000).toFixed(1)}s`); } process.exitCode = errs ? 1 : 0;
