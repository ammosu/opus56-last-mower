// 效能：node tools/perf.mjs [2560x1440] [high]　每個鏡位 40 格，GPU 分段中位數；同時記 nvidia-smi 使用率、三角形、draw call
import { noHMR } from './browser.mjs';
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
const [w, h] = (process.argv[2] || '2560x1440').split('x').map(Number), q = process.argv[3] || 'high', smi = () => execSync('nvidia-smi --query-gpu=utilization.gpu,memory.used --format=csv,noheader').toString().trim();
// 只算自己這個瀏覽器的 VRAM：從本行程往下找子孫，再對 nvidia-smi pmon
const vram = () => { const ps = execSync('ps -eo pid=,ppid=').toString().trim().split('\n').map(l => l.trim().split(/\s+/).map(Number)), mine = new Set([process.pid]); for (let k = 0; k < 8; k++) for (const [a, b] of ps) if (mine.has(b)) mine.add(a); let m = 0; for (const l of execSync('nvidia-smi pmon -c 1 -s m').toString().split('\n')) { const f = l.trim().split(/\s+/); if (mine.has(+f[1])) m += +f[3] || 0; } return m; };
console.log('開跑前 GPU', smi()); const b = await chromium.launch({ headless: true, executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio', '--disable-frame-rate-limit', '--disable-gpu-vsync'] });
try { const p = await b.newPage({ viewport: { width: w, height: h } }); p.on('pageerror', e => console.log('pageerror', e.message)); await noHMR(p); await p.goto(`http://127.0.0.1:${process.env.PORT || 5228}/?manual=1&q=${q}`); await p.waitForFunction(() => __game?.ready, null, { timeout: 60000 });
  for (const n of (process.argv[4] || 'street,mow,zoneB,zoneC,zoneD,zoneE,deck,storm,firefly').split(',')) { const s = await p.evaluate(async n => { await __game.shot(n); __game.view.forceSh = false; const t = await __game.perf(40); return { t, s: __game.stats() }; }, n); const g = s.t.shadow + s.t.main + s.t.post; console.log(n.padEnd(9), `GPU ${g.toFixed(1)}ms（影 ${s.t.shadow} 主 ${s.t.main} 後 ${s.t.post}）CPU ${s.t.cpu}ms`, `主 ${(s.s.tri / 1e6).toFixed(1)}M△ ${s.s.calls}dc　影 ${(s.s.shadowTri / 1e6).toFixed(1)}M△ ${s.s.shadowCalls}dc　樣本 ${s.t.n}`); }
  console.log('本程序 VRAM', vram(), 'MiB'); console.log('結束時 GPU', smi(), `${w}x${h} ${q}`);
} finally { await b.close(); }
