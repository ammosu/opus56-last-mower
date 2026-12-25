// 生態一分鐘對照：node tools/ecostrip.mjs [mow,heal,still,leave,river,patch,rain,norain] [--out shots/eco]　每列 6 格（0～60 秒），三個分頁同時拍，約 15 秒
// mow 照真人速度割一塊地；heal 整區割掉六成後澆水；patch 同上但用玩家視角、澆完停著看；still 茂盛的地方停著不動（玩家視角）；leave 同一處開刀；rain／norain 同一個午後，茂盛的城市下雷雨、割光的城市只有塵；river 溪水從清到濁再到清
import { open } from './browser.mjs';
import { mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const a = process.argv.slice(2), oi = a.indexOf('--out'), out = oi < 0 ? 'shots/eco' : a[oi + 1], names = (a[0] && !a[0].startsWith('--') ? a[0] : 'mow,heal,still,leave,river,patch').split(','), t0 = Date.now(); mkdirSync(out, { recursive: true });
const b = await open(); let errs = 0;
try {
  await Promise.all([0, 1, 2].map(async w => {
    const list = names.filter((_, i) => i % 3 === w); if (!list.length) return;
    const p = await b.newPage({ viewport: { width: 960, height: 540 } }); p.on('console', m => { if (['error', 'warning'].includes(m.type())) { errs++; console.log('console', m.text().slice(0, 600)); } }); p.on('pageerror', e => { errs++; console.log('pageerror', e.message); });
    await p.route('**/@vite/client', r => r.fulfill({ contentType: 'text/javascript', body: 'export const createHotContext=()=>({accept(){},prune(){},dispose(){}}),updateStyle=()=>{},removeStyle=()=>{},injectQuery=a=>a' })); await p.goto(`http://127.0.0.1:${process.env.PORT || 5228}/?manual=1&q=high`); await p.waitForFunction(() => window.__game?.ready, null, { timeout: 40000 });
    for (const n of list) {
      await p.evaluate(n => {
        const G = __game, S = G.sim, V = S.veg, W = S.W; G.reset(); document.querySelectorAll('body > div').forEach(e => e.style.display = 'none'); S.t = 60; S.eco.tod = 9.6; const cutBox = (x0, x1, z0, z1) => { const o = {}; for (let x = x0; x <= x1; x += .8) V.stamp(x, z0, x, z1, .5, 0, W.terrain(x, (z0 + z1) / 2), o); }; const settle = s => { for (let t = 0; t < s; t += .25) S.eco.tick(.25, S.robot.x, S.robot.z, 0, S.zone, .5); };
        const lanes = (x0, x1, z0, z1) => { const q = []; let d = 0; for (let x = x0; x <= x1; x += .95) { q.push(d ? [x, z1] : [x, z0], d ? [x, z0] : [x, z1]); d ^= 1; } return q; }; let q = [];
        const drive = (tool, k = 1) => { const r = S.robot; if (!q.length) return {}; const [x, z] = q[0], dx = x - r.x, dz = z - r.z, l = Math.hypot(dx, dz); if (l < .5) { q.shift(); } return { mx: dx / l * k, mz: dz / l * k, ...tool }; };
        const cam = (x, z, h, tx, tz, th, fov = 55) => G.view.free = { p: [x, W.terrain(x, z) + h, z], t: [tx, W.terrain(tx, tz) + th, tz], fov, focus: 12, dof: 0, part: true }; G.view.free = null;
        if (n === 'mow') { G.place(-5, 181, Math.PI); q = lanes(-5, 6, 181, 168); cam(1, 188, 2.5, 0, 172, .4); window.inp = () => drive({ mow: true }); }
        if (n === 'heal' || n === 'patch') { const T0 = S.t; cutBox(-10, 10, 120, 232); G.place(-3, 180, Math.PI); settle(150); q = lanes(-3, 4, 180, 170); q.push(...lanes(-3, 4, 180, 170)); cam(1, 188, 2.5, 0, 172, .4); if (n === 'patch') G.view.free = null; window.inp = () => S.t - T0 < 40 ? drive({ water: true }, .3) : {}; }
        if (n === 'still' || n === 'leave') { G.place(-120, 150, 1.2); window.inp = () => ({}); if (n === 'leave') { for (let i = 0; i < 1500; i++) G.step(1 / 60, false); q = lanes(-119, -108, 150, 160); window.inp = () => drive({ mow: true }); } }
        if (n === 'rain' || n === 'norain') { if (n === 'norain') { for (const O of S.zones) { const q = O.order; cutBox(q.x0, q.x1, q.z0, q.z1); } cutBox(-10, 10, 120, 232); } G.place(0, 176, Math.PI); settle(150); S.eco.tod = 14.05; window.inp = () => ({}); }
        if (n === 'river') { G.place(194, -58, 2.6); cam(198, -56, 3.4, 214, -84, -1, 58); window.inp = () => ({}); cutBox(108, 200, -110, -10); q = []; }
        for (let i = 0; i < 40; i++) G.step(1 / 60, i === 39); G.drv = null;
      }, n); const files = [], info = [];
      for (let i = 0; i < 6; i++) {
        if (i) await p.evaluate(() => { const G = __game; for (let k = 0; k < 720; k++) { G.drv = window.inp(); G.step(k % 6 ? 1 / 60 : 1 / 60, k === 719); } });
        info.push(await p.evaluate(() => { const S = __game.sim, r = S.robot, e = S.eco, Z = e.z[S.zone], A = __game.view.animals.userData.agents, f = v => v.toFixed(2); return `割${S.cutArea.toFixed(0)} 濕${f(e.at(e.moist, r.x, r.z))} 熱${f(e.at(e.heat, r.x, r.z))} 塵${f(e.at(e.dust, r.x, r.z))} 霾${f(e.haze)} 生機${f(Z.life)} 蝶${f(Z.butterfly)} 鳥${f(Z.bird)} 濁${f(e.z[4].turbid)} 獸${A.filter(a => a.st !== 'off').map(a => a.kind[0] + Math.hypot(a.x - r.x, a.z - r.z).toFixed(0) + (a.o.legs ? '∠' + ((((Math.atan2(a.x - r.x, a.z - r.z) - __game.view.yaw) * 57.3 + 540) % 360) - 180).toFixed(0) + a.st + a.fade.toFixed(1) : '')).join(',')}`; }));
        const F = `${out}/_${n}${i}.jpg`; await p.screenshot({ path: F, type: 'jpeg', quality: 90 }); files.push(F);
      }
      execFileSync('python3', ['tools/sheet.py', `${out}/${n}.jpg`, '3', '900', ...files]); console.log(n + '\n  ' + info.map((s, i) => `${i * 12}s ${s}`).join('\n  '));
    }
    await p.close();
  }));
} finally { await b.close(); console.log(`錯誤 ${errs}　${((Date.now() - t0) / 1000).toFixed(1)}s`); }
