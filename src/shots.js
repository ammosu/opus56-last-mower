// 固定鏡位。每個都從同一份初始狀態開始，亂數種子固定，可重現
import { U } from './gfx/core.js';
import { ZONES, FALLS } from './sim/world.js';
const PI = Math.PI;
const free = (G, p, t, fov = 40, o = {}) => { G.view.free = { p, t, fov, ...o }; };
const bot = (G, a, h, d, fov = 32) => { const r = G.sim.robot; free(G, [r.x + Math.sin(r.yaw + a) * d, r.y + h, r.z + Math.cos(r.yaw + a) * d], [r.x, r.y + .45, r.z], fov, { focus: d, dof: .7, part: true }); };
const clearAt = (G, x, z, r = 2) => { const o = {}; for (let a = -r; a <= r; a += .8) G.sim.veg.stamp(x - r, z + a, x + r, z + a, .55, PI / 2, G.sim.W.terrain(x, z), o); };
const drive = (G, sec, inp) => { G.drv = inp; for (let t = 0; t < sec; t += 1 / 60) G.step(1 / 60, false); };
// 自動玩家真的玩完一局（約 5 秒），結局的割痕才是真的
const playOut = (G, mode) => { const S = G.sim, b = G.bot(mode); S.freezeTime = false; S.t = 0; for (let i = 0; i < 60 * 60 * 45 && !S.ending; i++) S.step(b.input()); G.bot(null); };
const strip = (G, x, z0, z1, n = 1, w = 1) => { const o = {}; for (let k = 0; k < n; k++) for (let z = Math.min(z0, z1); z < Math.max(z0, z1); z += .5) G.sim.veg.stamp(x + k * w, z, x + k * w, z + .5, .55, k % 2 ? 0 : PI, G.sim.W.terrain(x + k * w, z), o); };
const tod = (G, t) => { G.sim.eco.tod = t; };
const settle = (G, sec = 2) => { for (let t = 0; t < sec; t += 1 / 30) { G.view.update(1 / 30); G.ui.update(1 / 30); } };
const stage = (G, l) => G.view.animals.userData.stage(l);
const zone = (x, z, yaw, pitch = -.02, t = 9.4) => async G => { G.place(x, z, yaw); G.view.pitch = pitch; tod(G, t); settle(G, 1); };
const pairPos = G => { G.place(-9, 38, PI); G.sim.robot; };
export const SHOTS = {
  boot: async G => { const s = G.sim; s.t = 0; G.cine.start('intro'); G.place(0, 254, PI); s.t = 1.2; drive(G, 1.42, {}); },
  open: async G => { const s = G.sim; G.place(0, 254, PI); s.t = 1.2; G.cine.start('intro'); drive(G, 3.4, {}); drive(G, 1.6, { mx: 0, mz: -1 }); },
  street: zone(0, 214, PI, .03),
  trunk: async G => { const q = G.sim.W.trees.filter(t => Math.abs(t.x) < 12 && t.z > 150).sort((a, b) => b.z - a.z)[0]; G.place(q.x + q.r + .35, q.z - 1.1, PI); tod(G, 8.4); settle(G, 1); }, // 樹幹與氣根擋鏡頭：機器人放在樹的正前方
  mow: async G => { G.place(-2, 196, PI); G.view.pitch = -.16; tod(G, 9.6); drive(G, 2.2, { mx: 0, mz: -1, mow: true }); },
  lookback: async G => { G.place(4, 186, PI); tod(G, 9.6); strip(G, 0, 150, 186, 5, 1.0); G.view.yaw = PI * .82; G.view.pitch = -.22; G.view.first = true; settle(G, 1); },
  trace: async G => { G.place(-132, 124, 0); tod(G, 10.5); G.mowFrac(1, .55); strip(G, -106, 104, 142, 2, 1); free(G, [-126, 33, 152], [-131, 2.5, 124], 50, { dof: 0 }); },
  grass: async G => { G.place(5, 166, PI * .8); tod(G, 8.8); free(G, [3.2, .55, 170], [6, .75, 160], 42, { focus: 2.2, dof: .8 }); },
  botFront: async G => { G.place(3, 160, .4); clearAt(G, 3, 160); tod(G, 10.5); bot(G, .35, .62, 2.1); settle(G, .6); },
  botSide: async G => { G.place(3, 160, .4); clearAt(G, 3, 160); tod(G, 10.5); bot(G, 1.5, .55, 2.1); settle(G, .6); },
  botBack: async G => { G.place(3, 160, .4); clearAt(G, 3, 160); tod(G, 10.5); G.sim.robot.bag = .7; bot(G, 2.7, .8, 2.1); settle(G, .6); },
  zoneA: zone(-3, 150, PI + .25, .06, 9.4), zoneB: zone(-104, 168, -PI / 2 - .5, .04, 9.8), zoneC: zone(118, 130, 2.5, .04, 10.2), zoneD: zone(-60, -92, -1.15, .10, 15.8), zoneE: zone(176, -150, 2.75, .10, 10), zoneF: zone(14, -158, PI + .12, .16, 16.4),
  // 城市：每區一張建立鏡頭，加上峽谷、騎樓、瀑布、天際線
  ...Object.fromEntries(Object.entries({
    cityB: [[-96, 3.6, 166], [-190, 11, 100], 9.6, 58], cityC: [[108, 3.2, 134], [160, 9, 58], 10.2, 58], cityD: [[-52, 2.6, -8], [-150, 15, -70], 15.2, 58], cityE: [[158, 2.6, -62], [206, 10, -200], 11, 58], cityF: [[34, 3.4, -152], [-6, 34, -228], 11.2, 62],
    canyon: [[-1.2, 1.1, 116.4], [2.5, 15, 60], 10.8, 60], arcade: [[13.5, 1.5, 210], [13.2, 1.7, 180], 9.2, 58], falls: [[176, 3.5, -196], [197, 12, -262], 14, 55], skyline: [[70, 12, -54], [170, 20, -58], 17, 50],
  }).map(([k, [p, t, h, f]]) => [k, async G => { const y = q => q[1] + (k === 'skyline' ? 0 : G.sim.W.terrain(q[0], q[2])); G.place(p[0], p[2], 0); tod(G, h); free(G, [p[0], y(p), p[2]], t, f, { focus: 30, dof: 0 }); settle(G, 1); }])),
  rainbow: async G => { tod(G, 16.7); G.place(150, -120, 0); G.sim.eco.wet = 1; settle(G, 1); const s = U.uSun.value; const a = Math.atan2(-s.x, -s.z) + .30; G.place(150, -120, a); G.sim.eco.wet = 1; G.view.pitch = -.10; settle(G, 1); },
  deck: async G => { G.place(-20, -54, PI / 2 + .1, 9); G.view.pitch = -.05; tod(G, 17); settle(G, 1); },
  lush: async G => { G.place(-124, -14, PI + .1); tod(G, 11); free(G, [-119, 2.4, -6], [-126, .7, -24], 50, { focus: 9, dof: .3 }); settle(G, 1); },
  barren: async G => { G.eco(3, 0); G.place(-124, -14, PI + .1); tod(G, 11); free(G, [-119, 2.4, -6], [-126, .7, -24], 50, { focus: 9, dof: .3 }); settle(G, 1); },
  storm: async G => { G.place(4, 128, PI + .1); tod(G, 14.7); G.sim.eco.forceStorm = 1; for (let i = 0; i < 120; i++) G.sim.eco.tick(.5, 0, 128, 0, 0, .5); settle(G, 2); },
  // 光：清晨藍霧、逆光夕照、藍調時刻
  dawn: async G => { G.place(140, 60, -.75); G.view.pitch = .06; tod(G, 6.2); settle(G, 2); }, dusk: async G => { G.place(176, -150, 2.75); G.view.pitch = .12; tod(G, 18.2); settle(G, 2); }, sunset: async G => { G.place(-108, 108, -1.0); G.view.pitch = .10; tod(G, 17.35); settle(G, 2); }, blue: async G => { G.place(-128, 158, -2.2); G.view.pitch = .05; tod(G, 19.2); settle(G, 2); }, duskBarren: async G => { for (let i = 0; i < 6; i++) G.eco(i, 0); G.place(-108, 108, -1.0); G.view.pitch = .10; tod(G, 17.35); settle(G, 2); },
  // 復電後的老街：服從換來的夜景
  nightStreet: async G => { G.sim.orders[0].facility = 1; G.place(0, 170, PI + .35); G.view.pitch = .03; tod(G, 20.6); drive(G, 1, {}); settle(G, 1); }, nightArcade: async G => { G.sim.orders[0].facility = 1; G.place(13.4, 205, PI); G.view.pitch = -.02; tod(G, 20.6); drive(G, 1, {}); settle(G, 1); },
  firefly: async G => { G.place(-128, 158, -2.2); tod(G, 20.6); settle(G, 3); },
  deer: async G => { G.place(-130, 150, -.9); tod(G, 9.2); clearAt(G, -133, 152.6, 2.4); clearAt(G, -130.6, 149.4, 1.6); stage(G, { deer: [[-133.2, 152.6, 2.35, 'look'], [-134.4, 154.6, .9, 'graze'], [-137.5, 152, 2.8, 'graze'], [-139, 157, 1.4, 'idle']] }); settle(G, 1.5); const y = G.sim.W.terrain(-131, 150); free(G, [-127.4, y + 1.25, 149.6], [-132.6, y + .72, 152.0], 40, { focus: 5, dof: .5, part: true }); },
  cat: async G => { G.place(-10, -172, -1); tod(G, 10.2); clearAt(G, -12.6, -170.5, 1); stage(G, { cat: [[-12.6, -170.5, 2.0, 'look']] }); settle(G, 1.5); const y = G.sim.W.terrain(-12.6, -170.5); free(G, [-11.2, y + .30, -170.2], [-12.55, y + .20, -170.52], 34, { focus: 1.4, dof: 1, part: true }); },
  birds: async G => { G.place(0, 128, PI); tod(G, 9.6); const b = []; for (let i = 0; i < 34; i++) { const a = i * 2.4, r = .40 * Math.sqrt(i); b.push([Math.sin(a) * r * 1.5 + (i > 27 ? .9 : -.3), 1.0 + (i * .37 % 1) * 1.7, 125.6 + Math.cos(a) * r * .8, 'fly', 1.6 + Math.sin(i), .5, -1.2, 0]); } stage(G, { birds: b }); settle(G, .3); },
  ...Object.fromEntries(['barren', 'bloom', 'nest'].map(k => ['dead' + k[0].toUpperCase() + k.slice(1), async G => { // 三台同型機：機器人停在旁邊看著它
    const q = G.sim.W.dead.find(d => d.kind === k), sx = G.sim.W.solidAt(q.x + 1.7, q.z + 1.2) ? -1 : 1; G.place(q.x + 1.7 * sx, q.z + 1.2, Math.atan2(-1.7 * sx, -1.2)); tod(G, k === 'barren' ? 11.8 : 11.2); settle(G, 1.2); const y = G.sim.W.ground(q.x, q.z, 1e9, false); clearAt(G, q.x + .9 * sx, q.z + 1.9, .8); settle(G, .3); free(G, [q.x + .95 * sx, y + 1.0, q.z + 3.9], [q.x + .78 * sx, y + .42, q.z], 44, { focus: 3.6, dof: .5, part: true }); }])),
  endSilent: async G => { for (let i = 0; i < 6; i++) G.eco(i, 0); G.place(1, -182.6, -2.2); G.sim.finish('silent'); drive(G, 9, {}); }, endForest: async G => { G.place(1, -182.6, -2.2); G.sim.finish('forest'); drive(G, 9, {}); }, endGarden: async G => { for (let i = 0; i < 6; i++) G.eco(i, .6); G.place(1, -182.6, -2.2); G.sim.finish('garden'); drive(G, 9, {}); },
  endMap: async G => { playOut(G, 'garden'); drive(G, 38, {}); },
  // 六件小事做完的那一刻（用遊戲裡真正的跟隨鏡頭），以及「不回報、留在樹苗旁」
  ...Object.fromEntries([[9.6, 1.9, 1.9], [10.6, 2.6, .3], [11.4, 1.7, 3.6], [9.8, 3.2, .4], [15.6, 1.8, 2.6], [11, 2.6, 4.2]].map(([h, d, a], q) => ['care' + q, async G => { const S = G.sim, C = S.W.care[q], K = S.care[q]; S.t = 60; S.zone = q; S.gifts = 4; tod(G, h); K.n = q === 5 ? 5 : C.pts.length; K.p.fill(1); K.s = C.steps.length - 1; const P = q === 5 ? C.pts[2] : C.to || C.pts[C.pts.length - 1]; if (q === 3) { K.fx = C.to.x + 1.4; K.fz = C.to.z + .7; } const x = P.x + Math.sin(a) * d, z = P.z + Math.cos(a) * d; G.place(x, z, Math.atan2(P.x - x, P.z - z)); G.drv = {}; for (let i = 0; i < 200; i++) { K.g = Math.min(K.g, .8); S.eco.tod = h; G.step(1 / 60, false); } }])),
  stay: async G => { const S = G.sim, K = S.care[5]; S.t = 900; S.zone = 5; S.gifts = 6; K.n = 5; K.p.fill(1); K.s = 3; K.done = true; S.orders.forEach((o, i) => { o.reported = i < 5; }); S.canStay(); G.place(S.stayAt[0], S.stayAt[1], 2.6); S.stayed = true; S.finish('forest'); drive(G, 14, {}); },
  phone: zone(0, 214, PI, .0, 9.4),
};
