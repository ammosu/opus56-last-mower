// 每種粒子真的畫得到像素嗎：node tools/particles.mjs　同一瞬間開／關各畫一次，數出差異超過 6 階的像素（雨與灑水曾經整片被背面剔除，好幾輪都沒發現）
import { open } from './browser.mjs';
import { mkdirSync } from 'node:fs';
mkdirSync('shots/fx', { recursive: true }); const t0 = Date.now(), b = await open(); let fail = 0;
const CASES = { // 名稱: [佈置, 每步輸入, 秒數, 至少幾個像素]
  rain: ['G.place(4,128,3.24);S.eco.tod=14.7;S.eco.forceStorm=1;for(let i=0;i<120;i++)S.eco.tick(.5,0,128,0,0,.5);', {}, 1, 1500],
  splash: ['G.place(-20,-54,1.67,9);S.eco.tod=14.7;S.eco.forceStorm=1;for(let i=0;i<120;i++)S.eco.tick(.5,0,128,0,0,.5);', {}, 1, 120],
  spray: ['G.place(3,160,3.24);S.eco.tod=10;', { water: true }, 1.2, 250],
  clip: ['G.place(3,160,3.24);S.eco.tod=10;', { mz: -1, mow: true }, 2, 400],
  dust: ['G.eco(0,0);G.place(3,160,3.24);S.eco.tod=14.4;S.eco.gale=1;S.eco.dust.fill(.9);S.eco.moist.fill(.05);', {}, 2.5, 3000],
  pollen: ['G.place(3,160,3.24);S.eco.tod=8;', {}, 1, 60],
  butterfly: ['G.place(3,160,3.24);S.eco.tod=10;', {}, 1, 30],
  firefly: ['G.place(3,160,3.24);S.eco.tod=21;', {}, 1.5, 200],
};
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('console', m => { if (m.type() === 'error') { fail++; console.log('console', m.text().slice(0, 300)); } }); p.on('pageerror', e => { fail++; console.log('pageerror', e.message); });
  await p.goto(`http://127.0.0.1:${process.env.PORT || 5228}/?manual=1&q=high`); await p.waitForFunction(() => window.__game?.ready, null, { timeout: 60000 });
  for (const [n, [setup, inp, sec, min]] of Object.entries(CASES)) {
    const r = await p.evaluate(({ n, setup, inp, sec }) => { const G = __game, S = G.sim; G.reset(); S.t = 30; new Function('G', 'S', setup)(G, S); G.drv = inp; for (let t = 0; t < sec; t += 1 / 60) G.step(1 / 60, false); G.step(1 / 60, true);
      let m = null; G.view.scene.traverse(o => { if (o.material?.name === n) m = o; }); if (!m) return { px: -1 };
      const cv = [...document.querySelectorAll('canvas')].sort((a, c) => c.width - a.width)[0], c2 = document.createElement('canvas'); c2.width = 1280; c2.height = 720; const x = c2.getContext('2d', { willReadFrequently: true });
      const grab = () => { G.view.post.frame = 7; G.view.sh.frame = 5; /* 後製與陰影的輪替格號固定，只留粒子的差別 */ G.step(0, true); x.drawImage(cv, 0, 0, 1280, 720); return x.getImageData(0, 0, 1280, 720).data; }; const diff = (a, c) => { let k = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - c[i]) > 6 || Math.abs(a[i + 1] - c[i + 1]) > 6 || Math.abs(a[i + 2] - c[i + 2]) > 6) k++; return k; };
      for (let i = 0; i < 40; i++) G.step(0, true); /* 對焦、曝光收斂 */ const on = grab(), L = m.layers.mask; m.layers.mask = 0; const off = grab(); m.layers.mask = L; const on2 = grab(); m.material.side = 1 - m.material.side; const sd = m.material.side; let flip = -1; if (sd <= 1 && sd >= 0) { m.material.needsUpdate = true; flip = diff(grab(), off); m.material.side = 1 - sd; m.material.needsUpdate = true; } else m.material.side = 1 - sd; grab(); return { px: diff(on, off), base: diff(on, on2), flip }; }, { n, setup, inp, sec });
    await p.screenshot({ path: `shots/fx/${n}.jpg`, type: 'jpeg', quality: 86 }); const ok = r.px - r.base >= min && r.base < Math.max(min * .5, r.px * .1) && r.flip < Math.max(min * .5, r.px * .1); if (!ok) fail++; console.log(`${ok ? '通過' : '失敗'}　粒子　${n}　${r.px} 像素（不動時差 ${r.base}${r.flip >= 0 ? `，故意翻面剩 ${r.flip}` : ''}，門檻 ${min}，樣本 921600）`);
  }
  // 閃電：打雷事件真的讓天空與地面變亮，每次最多亮兩下（避免連續閃爍）
  { const r = await p.evaluate(() => { const G = __game, S = G.sim, u = G.view.fx.userData.flash; G.reset(); S.t = 30; G.place(-108, 108, -1); S.eco.tod = 14.7; S.freezeTime = true; S.eco.forceStorm = 1; for (let i = 0; i < 120; i++) S.eco.tick(.5, 0, 128, 0, 0, .5); G.drv = {}; for (let i = 0; i < 40; i++) G.step(1 / 60, false); const cv = [...document.querySelectorAll('canvas')].sort((a, c) => c.width - a.width)[0], c2 = document.createElement('canvas'); c2.width = 160; c2.height = 90; const x = c2.getContext('2d', { willReadFrequently: true }), lum = () => { x.drawImage(cv, 0, 0, 160, 90); const d = x.getImageData(0, 0, 160, 90).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; return s / d.length * 4 / 3; };
      S.rng = Object.assign(() => 1, { range: (a, b) => (a + b) / 2 }); G.step(1 / 60, true); const l0 = lum(); S.events.push({ type: 'thunder', d: .335 }); let mx = 0, up = 0, pv = 0, rising = false, l1 = 0, n = 0; for (let i = 0; i < 100; i++) { G.step(1 / 60, i === 0 || i === 10); if (i === 0 || i === 10) l1 = Math.max(l1, lum()); const f = u.value; if (f > pv + .02) { if (!rising) up++; rising = true; } else if (f < pv) rising = false; mx = Math.max(mx, f); pv = f; n++; } return { mx, up, end: pv, l0, l1, n }; });
    const ok = r.mx > .4 && r.up >= 1 && r.up <= 2 && r.end === 0 && r.l1 > r.l0 * 1.06; if (!ok) fail++; console.log(`${ok ? '通過' : '失敗'}　閃電　最亮 ${r.mx.toFixed(2)}、亮 ${r.up} 下、結束 ${r.end}；整張平均亮度 ${r.l0.toFixed(1)}→${r.l1.toFixed(1)}（樣本 ${r.n} 格）`); }
} catch (e) { fail++; console.log('失敗　中斷　' + e.message.slice(0, 500)); } finally { await b.close(); console.log(`粒子　失敗 ${fail}　${((Date.now() - t0) / 1000).toFixed(0)}s`); } process.exitCode = fail ? 1 : 0;
