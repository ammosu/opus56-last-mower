// 固定鏡位：node tools/cap.mjs [--only a,b] [--size 1920x1080] [--dir shots/now] [--q high] [--query 'x=1'] [--eval 'js' --name n]
// 一個瀏覽器、一次載入，依序拍 src/shots.js 裡的鏡位；console 訊息去重後印出
import { open } from './browser.mjs';
import { mkdirSync } from 'node:fs';
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; };
const [w, h] = opt('size', '1920x1080').split('x').map(Number), dir = opt('dir', 'shots/now'), only = opt('only', ''), q = opt('q', 'high'), ev = opt('eval', ''), t0 = Date.now(); mkdirSync(dir, { recursive: true });
const b = await open();
const seen = new Map(), say = s => { const n = seen.get(s) || 0; seen.set(s, n + 1); if (!n) console.log(s.slice(0, 1200)); };
try {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  p.on('console', m => ['error', 'warning'].includes(m.type()) ? say('console ' + m.type() + ' ' + m.text()) : m.text().startsWith('載入') && console.log(m.text())); p.on('pageerror', e => say('pageerror ' + e.message + '\n' + (e.stack || '').split('\n').slice(1, 4).join('\n')));
  await p.route('**/@vite/client', r => r.fulfill({ contentType: 'text/javascript', body: 'export const createHotContext=()=>({accept(){},prune(){},dispose(){}}),updateStyle=()=>{},removeStyle=()=>{},injectQuery=a=>a' })); await p.goto(`http://127.0.0.1:${process.env.PORT || 5228}/?manual=1&q=${q}&${opt('query', '')}`); await p.waitForFunction(() => window.__game?.ready, null, { timeout: 60000 });
  console.log(await p.evaluate(() => { const g = __game.view.r.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return 'three r' + __game.three + ' / ' + g.getParameter(e.UNMASKED_RENDERER_WEBGL); }));
  const names = ev ? [opt('name', 'eval')] : only ? only.split(',') : await p.evaluate(() => __game.shotNames());
  for (const n of names) {
    const vp = !ev && n.startsWith('phone') ? { width: 412, height: 892 } : { width: w, height: h }; await p.setViewportSize(vp); const t = Date.now();
    const s = ev ? await p.evaluate(async c => { const r = await (new Function('G', 'return (async()=>{' + c + '})()'))(__game); __game.step(1 / 60); return { ...__game.stats(), r }; }, ev) : await p.evaluate(async n => { await __game.shot(n); return __game.stats(); }, n);
    await p.screenshot({ path: `${dir}/${n}.jpg`, type: 'jpeg', quality: 88 }); console.log(n.padEnd(14), `${((Date.now() - t) / 1000).toFixed(1)}s`, `主 ${(s.tri / 1e6).toFixed(2)}M△/${s.calls}dc 影 ${(s.shadowTri / 1e6).toFixed(2)}M△/${s.shadowCalls}dc`, s.r !== undefined ? JSON.stringify(s.r) : '');
  }
} finally { await b.close(); for (const [k, n] of seen) if (n > 1) console.log(`（重複 ${n} 次）${k.slice(0, 90)}`); console.log(`共 ${((Date.now() - t0) / 1000).toFixed(1)}s`); }
