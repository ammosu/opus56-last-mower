// 一天的光：node tools/light.mjs [--out shots/light] [--hours 5.6,6.4,…] [--views N,S,C,E] [--eco 0|1] [--size 960x540]
// 每個鏡位一個分頁平行拍各時刻，拼成一張；時段連續性由 node tests/unit.mjs sky 檢查
import { open } from './browser.mjs';
import { mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; }, out = opt('out', 'shots/light'), [w, h] = opt('size', '960x540').split('x').map(Number), t0 = Date.now(); mkdirSync(out, { recursive: true });
const V = { N: [0, 214, Math.PI, .05], S: [2, 60, .12, .05], C: [140, 60, -.75, .06], E: [176, -150, 2.75, .08], D: [-60, -92, -1.15, .08], B: [-120, 176, 2.2, .06] }, names = opt('views', 'N,S,C,E').split(','), hours = opt('hours', '5.4,6.2,7.2,9.5,12.5,14.7s,16.6,17.6,18.4,19.1,21,1').split(','), eco = opt('eco', '');
const b = await open(), seen = new Set();
try {
  await Promise.all(names.map(async n => {
    const p = await b.newPage({ viewport: { width: w, height: h } }); p.on('console', m => m.type() === 'error' && seen.add(m.text().slice(0, 300))); p.on('pageerror', e => seen.add(e.message));
    await p.route('**/@vite/client', r => r.fulfill({ contentType: 'text/javascript', body: 'export const createHotContext=()=>({accept(){},prune(){},dispose(){}}),updateStyle=()=>{},removeStyle=()=>{},injectQuery=a=>a' }));
    await p.goto(`http://127.0.0.1:${process.env.PORT || 5228}/?manual=1&noauto=1`); await p.waitForFunction(() => window.__game?.ready, null, { timeout: 60000 }); await p.evaluate(() => __game.shot('street'));
    await p.evaluate(([v, eco]) => { const G = __game; document.querySelector('#ui') && (document.querySelector('#ui').style.opacity = 0); if (eco !== '') for (let i = 0; i < 6; i++) G.eco(i, +eco); G.place(v[0], v[1], v[2]); G.view.pitch = v[3]; window.__hr = (t, storm, sec = 2) => { G.sim.eco.tod = t; G.sim.eco.storm = G.sim.eco.rain = storm ? 1 : 0; G.sim.eco.wet = storm ? .9 : 0; for (let i = 0; i < sec * 30; i++) G.view.update(1 / 30); G.step(1 / 600); }; }, [V[n], eco]);
    for (const [i, s] of hours.entries()) { await p.evaluate(([t, st]) => __hr(t, st), [parseFloat(s), s.endsWith('s')]); await p.screenshot({ path: `${out}/${n}_${String(i).padStart(2, '0')}_${s}.jpg`, type: 'jpeg', quality: 88 }); }
    await p.close();
  }));
} finally { await b.close(); }
for (const n of names) execFileSync('python3', ['tools/sheet.py', `${out}/_${n}.jpg`, '4', '640', ...hours.map((s, i) => `${out}/${n}_${String(i).padStart(2, '0')}_${s}.jpg`)]);
console.log('錯誤', seen.size, [...seen].join('\n'), `${((Date.now() - t0) / 1000).toFixed(0)}s`);
