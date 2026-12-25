// 世界的靜態資料：地形、建物量體、平台、可割物件、植被分布。純資料，不碰 three，Node 也能跑
import { planCare } from './care.js';
import { clamp, lerp, smooth, RNG, vnoise, fbm, segDist, hash2 } from './util.js';
const SINK = .28; // 樹根沉進土裡的比例（占半徑）
export const SIZE = 614.4, HALF = SIZE / 2;
export const HN = 1025, HC = SIZE / (HN - 1);            // 地形高度格 0.6 m
export const VN = 3072, VC = SIZE / VN;                   // 割草狀態格 0.2 m
export const DN = 1024, DC = SIZE / DN;                   // 植被分布格 0.6 m
export const EN = 64, EC = SIZE / EN;                     // 生態格 9.6 m
export const L = 12;                                      // 街廓格

// 可走的開放空間（單位：12 m 街廓格）
const R = (x0, x1, z0, z1, zone, o = {}) => ({ x0: x0 * L, x1: x1 * L, z0: z0 * L, z1: z1 * L, zone, ...o });
export const OPEN = [
  R(-1, 1, 8, 21, 0, { road: 'v' }), R(-2, 2, 19, 22, 0), R(-7, -1, 13, 14, 0, { road: 'h' }),
  R(-4, -1, 15, 16, 0, { cover: 1 }), R(-4, -3, 14, 15, 0, { cover: 1 }),
  R(-20, -7, 5, 17, 1), R(-12, -11, 0, 5, 1, { road: 'v' }),
  R(1, 7, 9, 10, 2, { road: 'h' }), R(7, 17, 2, 14, 2), R(13, 14, -2, 2, 2, { road: 'v' }),
  R(-18, -1, -10, 0, 3), R(-1, 1, -6, 8, 3, { road: 'v' }),
  R(9, 24, -17, -2, 4), R(13, 20, -23, -17, 4),
  R(-6, 6, -23, -12, 5), R(-5, -4, -12, -10, 5, { road: 'v' }), R(6, 9, -15, -14, 5, { road: 'h' }),
];
// 六區。order＝派工範圍；post＝回報樁（也是充電座）
export const ZONES = [
  { id: 0, code: 'A-1', name: '晨光街', post: [7.5, 214], order: { x0: -9, x1: 9, z0: 154, z1: 186 }, home: [0, 172], r: 60 },
  { id: 1, code: 'B-7', name: '榕光國小', post: [-104, 150], order: { x0: -147, x1: -117, z0: 114, z1: 134 }, home: [-132, 124], r: 80 },
  { id: 2, code: 'C-3', name: '花市廣場', post: [118, 122], order: { x0: 129, x1: 157, z0: 84, z1: 107 }, home: [151, 102], r: 70 },
  { id: 3, code: 'D-5', name: '高架站', post: [-92, -20], order: { x0: -138, x1: -109, z0: -32, z1: -12 }, home: [-123, -22], r: 85 },
  { id: 4, code: 'E-2', name: '溪岸', post: [150, -64], order: { x0: 124, x1: 152, z0: -109, z1: -88 }, home: [140, -96], r: 80 },
  { id: 5, code: 'F-0', name: '市政中樞', post: [0, -184], order: { x0: -45, x1: -18, z0: -211, z1: -189 }, home: [-24, -200], r: 75 },
];
// 關卡兩側都有澆水點／等待點，取離機器人近的那側（從哪邊來都過得去）
export const spot = (s, x, z) => Math.hypot(s.x - x, s.z - z) <= Math.hypot(s.x2 - x, s.z2 - z) ? { x: s.x, z: s.z, r: s.r } : { x: s.x2, z: s.z2, r: s.r };
export const RIVER = [[198, -290, 9], [196, -236, 9], [204, -190, 10], [214, -140, 11], [206, -90, 11], [222, -50, 10], [262, -34, 10], [310, -30, 10]];
export const FALLS = { x: 197, z: -262, y0: -3.4, y1: 34, w: 13 };
export const START = { x: 0, z: 254, yaw: Math.PI };     // 朝 -Z（北）
export const TRUNK = { x: 0, z: -224, r: 9.5 };           // 吞掉市政塔的大榕樹

export function openAt(x, z) {                            // 在哪個開放空間裡；沒有回傳 null
  for (const o of OPEN) if (x >= o.x0 && x < o.x1 && z >= o.z0 && z < o.z1) return o;
  return null;
}
export function openDist(x, z) {                          // 到開放空間的距離（裡面為負的近似）
  let d = 1e9;
  for (const o of OPEN) {
    const dx = Math.max(o.x0 - x, x - o.x1), dz = Math.max(o.z0 - z, z - o.z1);
    d = Math.min(d, dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz));
  }
  return d;
}
export function riverDist(x, z) {
  let best = 1e9, w = 10;
  for (let i = 0; i < RIVER.length - 1; i++) {
    const a = RIVER[i], b = RIVER[i + 1], [d, t] = segDist(x, z, a[0], a[1], b[0], b[1]);
    if (d < best) { best = d; w = lerp(a[2], b[2], t); }
  }
  return [best, w];
}
export function zoneAt(x, z) {
  const o = openAt(x, z); if (o) return o.zone;
  let b = 0, bd = 1e9;
  for (const q of ZONES) { const d = Math.hypot(x - q.home[0], z - q.home[1]); if (d < bd) { bd = d; b = q.id; } }
  return b;
}
export const WATER_Y = -3.1;

function rawHeight(x, z) {
  let h = 0;
  const o = openAt(x, z), od = openDist(x, z);
  const rough = o && o.road ? 0.35 : 1;
  h += (fbm(x * 0.06, z * 0.06, 3, 3) - 0.5) * 0.9 * rough * smooth(3, -6, od) + (vnoise(x * 0.45, z * 0.45, 9) - 0.5) * 0.14 * rough;
  // 國小在小丘上
  const db = Math.max(Math.abs(x + 162) - 78, Math.abs(z - 132) - 72);
  h += 3.2 * smooth(4, -26, db);
  // 下沉廣場
  const dc = Math.hypot(x - 144, z - 95); h -= 1.7 * smooth(34, 25, dc);
  // 市政中樞土丘
  const df = Math.hypot(x, z + 224); h += 7.5 * smooth(62, 16, df);
  // 溪谷
  const [rd, rw] = riverDist(x, z);
  const bank = smooth(rw * 0.5 + 15, rw * 0.5 - 1.5, rd);
  if (x > 104 && z < -10) h = lerp(h, -4.5 + (vnoise(x * .3, z * .3, 5) - .5) * .8, bank);
  // 維修艙地坪整平（否則地形會從艙底穿出來）
  const pod = Math.max(Math.abs(x) - 2.6, Math.abs(z - 254.8) - 5); if (pod < 2.4) h = lerp(h, .12, smooth(2.4, 0, pod));
  return h;
}

export function buildWorld(seed = 7) {
  const rng = RNG(seed);
  const H = new Float32Array(HN * HN);
  for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) H[j * HN + i] = rawHeight(i * HC - HALF, j * HC - HALF);
  const terrain = (x, z) => {                             // 與網格三角形一致的內插（對角線 00–11）
    let u = clamp((x + HALF) / HC, 0, HN - 1.001), v = clamp((z + HALF) / HC, 0, HN - 1.001);
    const i = u | 0, j = v | 0; u -= i; v -= j;
    const k = j * HN + i, a = H[k], b = H[k + 1], c = H[k + HN], d = H[k + HN + 1];
    return u > v ? a + (b - a) * u + (d - b) * v : a + (d - c) * u + (c - a) * v;
  };
  const W = { seed, H, terrain, boxes: [], buildings: [], plats: [], roots: [], cut: [], push: [], trees: [], gates: [], props: [], dead: [], trig: [] };

  // ── 建物：開放空間以外的街廓全蓋滿 ──
  const K = 26, occ = new Uint8Array((2 * K) ** 2), idx = (i, j) => (j + K) * 2 * K + i + K;
  for (let j = -K; j < K; j++) for (let i = -K; i < K; i++) {
    const o = openAt((i + .5) * L, (j + .5) * L); if (o && !o.cover) occ[idx(i, j)] = 1;
  }
  const isOpen = (i, j) => i >= -K && i < K && j >= -K && j < K && occ[idx(i, j)] === 1;
  const deckLot = (i, j) => (j === -5 || j === -6) && i >= 1 && i < 9;
  const used = new Uint8Array(occ.length);
  for (let j = -K; j < K; j++) for (let i = -K; i < K; i++) {
    if (occ[idx(i, j)] || used[idx(i, j)]) continue;
    const cov = openAt((i + .5) * L, (j + .5) * L);
    let w = 1, d = 1;
    const free = (a, b) => a < K && b < K && !occ[idx(a, b)] && !used[idx(a, b)] && !openAt((a + .5) * L, (b + .5) * L) && !deckLot(a, b);
    if (!cov && !deckLot(i, j)) {
      if (rng() < .5 && free(i + 1, j)) w = 2;
      if (rng() < .45 && free(i, j + 1) && (w === 1 || free(i + 1, j + 1))) d = 2;
    }
    for (let b = 0; b < d; b++) for (let a = 0; a < w; a++) used[idx(i + a, j + b)] = 1;
    // 哪幾面臨街
    let f = 0;
    for (let a = 0; a < w; a++) { if (isOpen(i + a, j - 1)) f |= 1; if (isOpen(i + a, j + d)) f |= 2; }
    for (let b = 0; b < d; b++) { if (isOpen(i - 1, j + b)) f |= 4; if (isOpen(i + w, j + b)) f |= 8; }
    const cx = (i + w / 2) * L, cz = (j + d / 2) * L, zone = zoneAt(cx, cz);
    let fl = zone === 0 ? rng.int(3, 7) : zone === 1 ? rng.int(3, 8) : rng.int(5, 13);
    if (rng() < .16 || !f) fl += rng.int(6, 26);
    if (Math.abs(cx) > 270 || Math.abs(cz) > 280) fl += rng.int(8, 26);
    let h = 4.2 + fl * 3.4;
    if (deckLot(i, j)) h = 6.5 + rng() * 1.5;
    if (cov) h = Math.min(h, 22);
    const style = cov ? 0 : zone === 0 ? (rng() < .85 ? 0 : 1) : rng() < .4 ? 0 : rng() < .6 ? 1 : 2; // 0 騎樓透天 1 垂直住宅 2 玻璃帷幕
    /* 各區的天際線：國小低矮開闊、花市階梯露台、高架站巨構、溪岸東面留給山、中樞齊頂列柱。三格一組同高同款，才像一個街廓；只改高度與外觀，不動亂數順序 */
    let type = '', lod = 0, cl = 0;
    if (zone && !cov && !deckLot(i, j)) {
      const gi = Math.floor(i / 3), gj = Math.floor(j / 3), hc = hash2(gi, gj, 41), ht = hash2(gi, gj, 43), hs = hash2(i, j, 47), od = openDist(cx, cz) - Math.min(w, d) * 6; lod = f ? 0 : od < 26 ? 1 : 2; cl = hash2(gi, gj, 53);
      const n = zone === 1 ? (f ? 2 + 3 * hc : lod === 1 ? 4 + 5 * hc : hc < .22 ? 22 + 20 * hs : 6 + 7 * hc) : zone === 2 ? (f ? 5 + 5 * hc : lod === 1 ? 9 + 7 * hc : hc < .3 ? 24 + 18 * hs : 10 + 8 * hc) : zone === 3 ? (f ? 9 + 14 * hc : lod === 1 ? 14 + 16 * hc : 16 + 26 * hc * hs) : zone === 4 ? (cx > 228 ? 2 + 3 * hc : f ? 4 + 7 * hc : lod === 1 ? 7 + 9 * hc : hc < .3 ? 22 + 14 * hs : 8 + 8 * hc) : (f ? 12 : lod === 1 ? 15 + 8 * hc : 18 + 20 * hc);
      h = 4.2 + Math.round(n) * 3.4;
      type = zone === 1 ? (ht < .85 ? 'balcony' : 'terrace') : zone === 2 ? (ht < .70 ? 'terrace' : 'glass') : zone === 3 ? (ht < .62 ? 'frame' : ht < .84 ? 'glass' : 'balcony') : zone === 4 ? (ht < .5 ? 'terrace' : 'balcony') : (ht < .76 ? 'fins' : 'glass');
    }
    W.buildings.push({ type, lod, cl, x: cx, z: cz, w: w * L, d: d * L, h, face: f, style, seed: rng(), y0: cov ? 3.7 : 0, cover: !!cov, zone, arcade: !cov && f && style < 2 && !deckLot(i, j) });
  }
  const box = (x, z, w, d, y0, y1, kind = '', yaw = 0) => { const b = { x, z, hw: w / 2, hd: d / 2, y0, y1, kind, yaw, c: Math.cos(yaw), s: Math.sin(yaw) }; W.boxes.push(b); return b; };
  W.addBox = box;
  // 騎樓：一樓退縮 3.2 m，柱子落在路緣，機器人可以走進去
  const AR = 3.2; W.AR = AR;
  for (const b of W.buildings) {
    if (b.cover) { box(b.x, b.z, b.w, b.d, b.y0, b.h, 'bld'); continue; }
    if (!b.arcade) { box(b.x, b.z, b.w, b.d, -9, b.h, 'bld'); continue; }
    let x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2;
    b.cols = [];
    const col = (x, z) => { if (!b.cols.some(c => Math.hypot(c[0] - x, c[1] - z) < 1)) { b.cols.push([x, z]); box(x, z, .56, .56, -9, 4.2, 'col'); } };
    const line = (ax, az, bx, bz) => { const n = Math.round(Math.hypot(bx - ax, bz - az) / 5.6); for (let k = 0; k <= n; k++) col(lerp(ax, bx, k / n), lerp(az, bz, k / n)); };
    const e = .34;
    if (b.face & 1) line(x0 + e, z0 + e, x1 - e, z0 + e); if (b.face & 2) line(x0 + e, z1 - e, x1 - e, z1 - e);
    if (b.face & 4) line(x0 + e, z0 + e, x0 + e, z1 - e); if (b.face & 8) line(x1 - e, z0 + e, x1 - e, z1 - e);
    if (b.face & 1) z0 += AR; if (b.face & 2) z1 -= AR; if (b.face & 4) x0 += AR; if (b.face & 8) x1 -= AR;
    b.core = [x0, x1, z0, z1];
    box((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, -9, 4.2, 'bld');
    box(b.x, b.z, b.w, b.d, 4.2, b.h, 'bld');
  }

  // 維修艙：開場在裡面醒來
  box(-1.9, 254.5, .25, 8.4, -1, 2.75, 'pod'); box(1.9, 254.5, .25, 8.4, -1, 2.75, 'pod'); box(0, 258.6, 4, .25, -1, 2.75, 'pod'); box(0, 254.5, 4.05, 8.4, 2.6, 2.9, 'pod');
  // 國小校舍（L 形走廊校舍）、花市噴泉
  for (const [x, z, w, d, f, by] of [[-192, 73, 72, 12, 2, 1.5], [-231, 116, 11, 66, 8, 1.8]]) {
    const b = { x, z, w, d, h: by + 11.6, by, face: f, style: 0, seed: f * .1 + .07, y0: 0, zone: 1, arcade: true, school: true, cols: [] }; W.buildings.push(b);
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, n = Math.round((f & 2 ? w : d) / 4.8);
    for (let k = 0; k <= n; k++) { const c = f & 2 ? [lerp(x0 + .3, x1 - .3, k / n), z1 - .3] : [x1 - .3, lerp(z0 + .3, z1 - .3, k / n)]; b.cols.push(c); box(c[0], c[1], .5, .5, -2, by + 4, 'col'); }
    b.core = f & 2 ? [x0, x1, z0, z1 - 2.6] : [x0, x1 - 2.6, z0, z1]; const [a0, a1, c0, c1] = b.core; box((a0 + a1) / 2, (c0 + c1) / 2, a1 - a0, c1 - c0, -2, by + 4, 'bld'); box(x, z, w, d, by + 4, b.h, 'bld');
  }
  box(144, 95, 7.4, 7.4, -4, -.7, 'fountain');

  // ── 平台：高架、坡道、根橋。y0→y1 沿本地 +x 方向 ──
  const plat = (ax, az, bx, bz, w, y0, y1, kind, o = {}) => {
    const len = Math.hypot(bx - ax, bz - az), p = { ax, az, bx, bz, w, y0, y1, len, dx: (bx - ax) / len, dz: (bz - az) / len, kind, on: true, ...o }; W.plats.push(p); return p;
  };
  // 磁浮高架（z=-54），西端車站坡道、東端斷落成斜坡
  plat(-214, -54, 107, -54, 9, 9, 9, 'deck'); plat(107, -54, 139, -54, 9, 9, terrain(139, -54) - .1, 'deckfall');
  plat(-204, -41, -166, -41, 5, terrain(-204, -41) - .05, 9, 'ramp'); plat(-166, -44, -156, -44, 11, 9, 9, 'deck2');
  for (let x = -206; x <= 100; x += 14) if (Math.abs(x) > 13) box(x, -54, 2.2, 2.2, -9, 8.2, 'pier');
  // 跨越障礙用的橋：上、平、下三段
  const bridge = (x, z, dx, dz, span, h, w, kind, o = {}) => {
    const r = h * 3.2, out = [];
    const P = t => [x + dx * t, z + dz * t], a = P(-span / 2 - r), b = P(-span / 2), c = P(span / 2), d = P(span / 2 + r);
    const ya = terrain(...a), yd = terrain(...d), top = Math.max(terrain(x, z), ya, yd) + h;
    out.push(plat(...a, ...b, w, ya - .06, top, kind, o), plat(...b, ...c, w, top, top, kind, o), plat(...c, ...d, w, top, yd - .06, kind, o));
    return out;
  };

  // ── 關卡：每一處都有「割」與「不割」兩條路 ──
  const cutObj = (type, x, z, r, hp, o = {}) => { const c = { id: W.cut.length, type, x, z, r, hp, max: hp, h: { shrub: 1.5, sapling: 2.6, vine: 3.2, root: 6, flower: 1.0 }[type], ...o }; W.cut.push(c); return c; };
  const gate = g => { W.gates.push({ id: W.gates.length, ...g }); return W.gates[W.gates.length - 1]; };
  const wall = (x, z, w, d, h, kind = 'rubble') => { const y = terrain(x, z); return box(x, z, w, d, y - 2, y + h, kind); };
  // g0 晨光街→國小：爬藤封住巷子；或穿過早餐店
  { const x = -24; wall(x, 158.2, 2, 4.4, 5, 'wall'); wall(x, 165.8, 2, 4.4, 5, 'wall');
    const objs = [160.9, 162, 163.1].map(z => cutObj('vine', x, z, .75, 2.2, { gate: 0 }));
    gate({ a: 0, b: 1, objs, cut: [[-15, 162], [-24, 162], [-33, 162], [-78, 162], [-96, 162]], alt: [[-9, 186], [-20, 186], [-42, 186], [-42, 172], [-42, 162], [-78, 162], [-96, 162]], how: '早餐店' }); }
  // 早餐店內牆
  box(-28, 181, 24, .3, -1, 3.7, 'shopwall'); box(-28, 191.4, 24, .3, -1, 3.7, 'shopwall');
  // g1 晨光街→花市：花叢；或推開花車
  { const x = 48; wall(x, 109.3, 2, 2.6, 1.6, 'planter'); wall(x, 114.6, 1.2, .8, 1.4, 'planter');
    const objs = [111.2, 112.3, 113.4].map(z => cutObj('flower', x, z, .72, 1.5, { gate: 1 }));
    W.push.push({ x, z: 115.8, r: .62, gate: 1 }, { x, z: 117.1, r: .62, gate: 1 }, { x, z: 118.4, r: .62, gate: 1 }); wall(x, 119.6, 1.4, .8, 1.4, 'planter');
    gate({ a: 0, b: 2, objs, cut: [[36, 112.3], [48, 112.3], [58, 112.3], [92, 112]], alt: [[40, 117.1], [48, 117.1], [58, 117.1], [64, 113], [92, 112]], how: '花車' }); }
  // g2 晨光街→高架站：倒塌天橋與樹苗；或從天橋殘骸上走過
  { const z = 86; wall(-7.2, z, 9.4, 3, 2.7); wall(6.9, z, 10.4, 3, 2.2);
    const objs = [-1.6, -.4, .8].map(x => cutObj('sapling', x, z, .7, 4, { gate: 2 }));
    const br = bridge(7, z, 0, -1, 4.6, 2.9, 3, 'slab');
    gate({ a: 0, b: 3, objs, cut: [[-.4, 98], [-.4, 86], [-.4, 74], [0, 40]], alt: [[7, 100], [7, br[1].az], [7, br[1].bz], [7, 72], [0, 40]], how: '天橋' , ramp: br }); }
  // g3 國小→高架站：樹苗叢；或澆水讓藤長成橋
  { const z = 34; wall(-141.6, z, 4.8, 2.4, 2.8); wall(-134.1, z, 4.4, 2.4, 2.6);
    const objs = [-138.5, -137.4].map(x => cutObj('sapling', x, z, .7, 5, { gate: 3 }));
    const br = bridge(-134.2, z, 0, -1, 3.6, 2.9, 2.6, 'vinebridge', { on: false, grow: 0, id: 3 });
    gate({ a: 1, b: 3, objs, cut: [[-138, 46], [-138, 34], [-138, 22], [-138, 2]], alt: [[-134.2, 47], [-134.2, br[1].az], [-134.2, br[1].bz], [-134.2, 20], [-138, 2]], water: { x: -134.2, z: 45.4, r: 2.2, x2: -134.2, z2: 22.6 }, bridge: br, how: '澆水' }); }
  // g4 花市→溪岸：有鳥巢的灌木；或安靜等鹿帶路，從側廊繞過
  { const z = 2; wall(159.3, z, 6.6, 2.2, 2.8, 'wall'); wall(166.3, z, 3.4, 2.2, 2.8, 'wall');
    const objs = [163.1, 164.1].map(x => cutObj('shrub', x, z, .75, 4.5, { gate: 4, nest: true }));
    const br = bridge(159.2, z, 0, -1, 3.4, 2.95, 2.5, 'deertrail', { on: false, grow: 0, id: 4 });
    gate({ a: 2, b: 4, objs, cut: [[163.6, 15], [163.6, 2], [163.6, -12], [160, -34]], alt: [[159.2, 16], [159.2, br[1].az], [159.2, br[1].bz], [159.2, -13], [160, -34]], wait: { x: 159, z: 19, r: 7, t: 14, x2: 159, z2: -16 }, bridge: br, how: '等鹿' }); }
  // g5 高架站→中樞：老榕氣根簾；或沿著根爬過去
  { const z = -132; wall(-58.6, z, 2.8, 2.6, 3.4, 'wall'); wall(-51.2, z, 6.4, 2.6, 2.7, 'wall');
    const objs = [-56.4, -55.2].map(x => cutObj('root', x, z, .72, 7, { gate: 5 }));
    const br = bridge(-51, z, 0, -1, 4, 3, 2.6, 'rootbridge');
    gate({ a: 3, b: 5, objs, cut: [[-55.8, -118], [-55.8, -132], [-55.8, -146], [-40, -160]], alt: [[-51, -118], [-51, br[1].az], [-51, br[1].bz], [-51, -147], [-40, -160]], how: '爬根' , ramp: br }); }
  // g6 溪岸→中樞：爬藤牆；或澆水
  { const x = 90; wall(x, -178.4, 2.4, 3.2, 3, 'wall'); wall(x, -170.7, 2.4, 5.4, 2.7, 'wall');
    const objs = [-176.1, -174.9, -173.9].map(z => cutObj('vine', x, z, .72, 2.6, { gate: 6 }));
    const br = bridge(x, -170.6, -1, 0, 3.6, 2.9, 2.6, 'vinebridge', { on: false, grow: 0, id: 6 });
    gate({ a: 4, b: 5, objs, cut: [[104, -175], [90, -175], [76, -175], [60, -174]], alt: [[104, -170.6], [br[1].ax, -170.6], [br[1].bx, -170.6], [77, -170.6], [60, -174]], water: { x: 102, z: -170.6, r: 2.2, x2: 78, z2: -170.6 }, bridge: br, how: '澆水' }); }
  // 高架直接連到溪岸（沒有障礙的長路）
  gate({ a: 3, b: 4, objs: [], cut: [[-206, -41], [-168, -41], [-161, -45], [-150, -54], [74, -54], [106, -54], [138, -54], [146, -58]], alt: null, how: '高架' });

  // ── 樹、灌木、樹根、碎磚 ──
  const inGateLane = (x, z) => W.gates.some(g => [g.cut, g.alt].some(p => p && p.some((q, i) => i && segDist(x, z, p[i - 1][0], p[i - 1][1], q[0], q[1])[0] < 3.4)));
  const inOrder = (x, z, m = 0) => ZONES.some(q => x > q.order.x0 - m && x < q.order.x1 + m && z > q.order.z0 - m && z < q.order.z1 + m);
  const boxClear = (x, z, r) => !W.boxes.some(b => b.y0 < 2.5 && Math.abs(x - b.x) < b.hw + r && Math.abs(z - b.z) < b.hd + r);
  W.trees.push({ x: TRUNK.x, z: TRUNK.z, r: TRUNK.r, h: 46, kind: 'great', seed: 1 });
  const treeSpots = [[-9.5, 226, 1], [9, 178, 1], [-8.5, 140, 1], [9, 118, 1], [-8.5, 60, 1], [8.8, 22, 1], [-9, -16, 1]];
  for (const [x, z] of treeSpots) W.trees.push({ x, z, r: .55, h: rng.range(9, 13), kind: 'banyan', seed: rng() });
  const quota = [4, 22, 16, 22, 26, 14];
  for (let q = 0; q < 6; q++) for (let n = 0, tries = 0; n < quota[q] && tries < 4000; tries++) {
    const o = OPEN.filter(o => o.zone === q && !o.road && !o.cover)[tries % OPEN.filter(o => o.zone === q && !o.road && !o.cover).length];
    const x = rng.range(o.x0 + 3, o.x1 - 3), z = rng.range(o.z0 + 3, o.z1 - 3);
    if (inGateLane(x, z) || inOrder(x, z, 2) || !boxClear(x, z, 3) || Math.abs(z + 54) < 9 || (x < -150 && z > -50 && z < -30) || (q === 4 && riverDist(x, z)[0] < 9)) continue;
    if (ZONES.some(a => Math.hypot(a.post[0] - x, a.post[1] - z) < 6) || W.trees.some(t => Math.hypot(t.x - x, t.z - z) < (t.kind === 'great' ? 22 : 8)) || Math.hypot(x - 144, z - 95) < 20) continue;
    const big = rng() < .3; W.trees.push({ x, z, r: big ? 1.1 : .42, h: big ? rng.range(15, 21) : rng.range(6, 11), kind: big ? 'banyan' : rng() < .6 ? 'mulberry' : 'banyan', seed: rng() }); n++;
  }
  for (const t of W.trees) {                              // 地表的板根：輪子會壓過去
    const n = t.kind === 'great' ? 16 : t.kind === 'banyan' ? 7 : 4, a0 = t.seed * 7;
    for (let k = 0; k < n; k++) {
      let a = a0 + k / n * 6.283 + rng.range(-.25, .25), x = t.x + Math.cos(a) * t.r * .7, z = t.z + Math.sin(a) * t.r * .7;
      const len = t.kind === 'great' ? rng.range(9, 20) : t.h * rng.range(.22, .42), pts = [[x, z]], m = 7;
      for (let i = 0; i < m; i++) { a += rng.range(-.35, .35); x += Math.cos(a) * len / m; z += Math.sin(a) * len / m; pts.push([x, z]); }
      W.roots.push({ pts, r: t.kind === 'great' ? .55 : .1 + t.r * .14 });
    }
  }
  const shrubs = [5, 16, 14, 14, 16, 12];
  for (let q = 0; q < 6; q++) for (let n = 0, tries = 0; n < shrubs[q] && tries < 3000; tries++) {
    const Z = ZONES[q], x = Z.home[0] + rng.gauss() * Z.r, z = Z.home[1] + rng.gauss() * Z.r, o = openAt(x, z);
    if (!o || o.zone !== q || o.cover || inGateLane(x, z) || !boxClear(x, z, 1.2) || riverDist(x, z)[0] < 9 && q === 4 || W.trees.some(t => Math.hypot(t.x - x, t.z - z) < t.r + 1.5) || W.cut.some(c => Math.hypot(c.x - x, c.z - z) < 2.4) || Math.abs(z + 54) < 7 || Math.hypot(x - Z.post[0], z - Z.post[1]) < 4) continue;
    const t = rng(); cutObj(t < .55 ? 'shrub' : t < .8 ? 'sapling' : 'flower', x, z, t < .55 ? rng.range(.6, .95) : .5, t < .55 ? 3.6 : t < .8 ? 3 : 1.2, { nest: t < .2 }); n++;
  }
  // 碎磚、突起：半橢球 [x,z,半徑,高]
  W.bumps = [];
  for (let k = 0; k < 2600; k++) {
    const o = OPEN[rng.int(0, OPEN.length - 1)], x = rng.range(o.x0, o.x1), z = rng.range(o.z0, o.z1);
    if (Math.abs(x) < 3 && z > 236) continue;
    W.bumps.push([x, z, rng.range(.1, .3), rng.range(.03, .11), rng()]);
  }
  // ── 各區地標的柱腳（放在亂數都用完之後，不影響前面的佈置）：車站鋼拱棚、花市傘柱、溪岸導水渠 ──
  W.arch = { x0: -206, x1: -150, z0: -60.5, z1: -36.6, step: 7 }; for (let x = W.arch.x0; x <= W.arch.x1 + .1; x += W.arch.step) for (const z of [W.arch.z0, W.arch.z1]) box(x, z, .7, .7, -9, 9, 'post');
  W.umb = []; for (let k = 0; k < 14 && W.umb.length < 7; k++) { const a = k / 14 * 6.2832 + .2, d = 33 + 9 * hash2(k, 3, 71), x = 144 + Math.cos(a) * d, z = 95 + Math.sin(a) * d; if (inGateLane(x, z) || inOrder(x, z, 3) || !boxClear(x, z, 2.5) || W.trees.some(t => Math.hypot(t.x - x, t.z - z) < 6.5 + t.r) || W.cut.some(c => Math.hypot(c.x - x, c.z - z) < 3) || W.umb.some(u => Math.hypot(u.x - x, u.z - z) < 13)) continue; W.umb.push({ x, z, h: 7 + 3.2 * hash2(k, 5, 72), r: 4.2 + 1.8 * hash2(k, 7, 73) }); box(x, z, 1.1, 1.1, -9, 8, 'post'); }
  // ── 停擺的同型機 ──
  W.dead.push({ kind: 'barren', x: -196, z: -92, yaw: .8, zone: 3, r: .5 }, { kind: 'bloom', x: 118, z: -150, yaw: 2.4, zone: 4, r: .5 }, { kind: 'nest', x: 186, z: 50, yaw: -1.2, zone: 2, r: .5 }, { kind: 'moss', x: -214, z: 186, yaw: 1.9, zone: 1, r: .5 }, { kind: 'half', x: 34, z: -162, yaw: .3, zone: 5, r: .5 });
  // 溪流不能下水：沿岸擋住深水
  W.solidAt = (x, z) => { if (x > 104 && z < -10) { const [d, w] = riverDist(x, z); if (d < w * .5 - 1.2) return true; } return false; };

  planCare(W); W.solids = W.care.flatMap(C => C.item === 'bed' ? C.pts.map(p => ({ ...p, r: .5 })) : C.item === 'drift' ? [{ ...C.to, r: .55 }] : C.item === 'pot' ? [{ ...C.to, r: .4 }] : []); // 小事的地點；花圃、回收籠、矮架擋得住車
  // ── 空間雜湊：碰撞與起伏查詢 ──
  const CELL = 6, G = Math.ceil(SIZE / CELL), grid = Array.from({ length: G * G }, () => ({ b: null, r: null, m: null, t: null, p: null }));
  const put = (x0, z0, x1, z1, key, v) => { for (let j = Math.max(0, Math.floor((z0 + HALF) / CELL)); j <= Math.min(G - 1, Math.floor((z1 + HALF) / CELL)); j++) for (let i = Math.max(0, Math.floor((x0 + HALF) / CELL)); i <= Math.min(G - 1, Math.floor((x1 + HALF) / CELL)); i++) (grid[j * G + i][key] ||= []).push(v); };
  for (const b of W.boxes) put(b.x - b.hw - 1, b.z - b.hd - 1, b.x + b.hw + 1, b.z + b.hd + 1, 'b', b);
  for (const r of W.roots) for (let i = 1; i < r.pts.length; i++) { const a = r.pts[i - 1], b = r.pts[i], k = i / (r.pts.length - 1); put(Math.min(a[0], b[0]) - 1, Math.min(a[1], b[1]) - 1, Math.max(a[0], b[0]) + 1, Math.max(a[1], b[1]) + 1, 'r', [a[0], a[1], b[0], b[1], r.r * (1 - .8 * (i - 1) / (r.pts.length - 1)), r.r * (1 - .8 * k)]); }
  for (const m of W.bumps) put(m[0] - .4, m[1] - .4, m[0] + .4, m[1] + .4, 'm', m);
  for (const t of W.trees) put(t.x - t.r - 1, t.z - t.r - 1, t.x + t.r + 1, t.z + t.r + 1, 't', t);
  for (const p of W.plats) put(Math.min(p.ax, p.bx) - p.w, Math.min(p.az, p.bz) - p.w, Math.max(p.ax, p.bx) + p.w, Math.max(p.az, p.bz) + p.w, 'p', p);
  const empty = {};
  W.cell = (x, z) => grid[clamp(Math.floor((z + HALF) / CELL), 0, G - 1) * G + clamp(Math.floor((x + HALF) / CELL), 0, G - 1)] || empty;
  W.platAt = (x, z, yRef, step = .55) => {                // 腳下最高、且搆得到的平台
    let y = -1e9, hit = null; const c = W.cell(x, z).p; if (!c) return null;
    for (const p of c) {
      if (!p.on) continue; const rx = x - p.ax, rz = z - p.az, t = rx * p.dx + rz * p.dz, s = Math.abs(-rx * p.dz + rz * p.dx);
      if (t < -.02 || t > p.len + .02 || s > p.w / 2) continue;
      const h = lerp(p.y0, p.y1, clamp(t / p.len)); if (h <= yRef + step && h > y) { y = h; hit = p; }
    }
    return hit ? { y, p: hit } : null;
  };
  // 樹根露出地面的樣子：畫面（trees.js）與輪子（ground）共用同一條線、同一個下沉比例，不然輪子會浮在看不見的根上
  W.rootLine = r => { const n = r.pts.length, P = [], R = []; r.pts.forEach(([x, z], i) => { const q = r.pts[i + 1], m = q ? Math.max(1, Math.ceil(Math.hypot(q[0] - x, q[1] - z) / .9)) : 1; for (let k = 0; k < m; k++) { const t = k / m, X = q ? lerp(x, q[0], t) : x, Z = q ? lerp(z, q[1], t) : z, a = Math.max(.015, r.r * (1 - .8 * (i + t) / (n - 1))); P.push([X, terrain(X, Z) - a * SINK, Z]); R.push(a); } }); return { P, R }; };
  W.ground = (x, z, yRef = 1e9, detail = true) => {       // 站立面高度；detail 含樹根與碎磚
    let y = terrain(x, z); const c = W.cell(x, z);
    if (detail) {
      if (c.r) { let add = 0; for (const s of c.r) { const [d, t] = segDist(x, z, s[0], s[1], s[2], s[3]), r = lerp(s[4], s[5], t); if (d < r) add = Math.max(add, Math.sqrt(r * r - d * d) - r * SINK); } y += add; }
      if (c.m) for (const m of c.m) { const d2 = (x - m[0]) ** 2 + (z - m[1]) ** 2, r2 = m[2] * m[2]; if (d2 < r2) y += m[3] * Math.sqrt(1 - d2 / r2); }
    }
    const p = W.platAt(x, z, yRef); return p && p.y > y ? p.y : y;
  };

  // ── 植被分布：R 高度潛力 G 花 B 蔭／蕨 A 鋪面（0 土 .33 磚 .66 柏油 1 混凝土）──
  const D = new Uint8Array(DN * DN * 4), order = new Uint8Array(DN * DN);
  const shade = new Float32Array(DN * DN);
  for (const t of W.trees) { const cr = t.kind === 'great' ? 34 : t.h * .5, n = Math.ceil(cr / DC), ci = Math.round((t.x + HALF) / DC), cj = Math.round((t.z + HALF) / DC);
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) { const a = ci + i, b = cj + j; if (a < 0 || b < 0 || a >= DN || b >= DN) continue; const d = Math.hypot(i, j) * DC / cr; if (d < 1) shade[b * DN + a] = Math.max(shade[b * DN + a], 1 - d * d); } }
  for (let j = 0; j < DN; j++) for (let i = 0; i < DN; i++) {
    const x = (i + .5) * DC - HALF, z = (j + .5) * DC - HALF, k = j * DN + i, o = openAt(x, z); if (!o) { D[k * 4 + 3] = 255; continue; }
    const zq = o.zone, sh = shade[k]; let h, fl, pave;
    const n1 = fbm(x * .05, z * .05, 3, 21), n2 = fbm(x * .16, z * .16, 3, 33), n3 = vnoise(x * .55, z * .55, 41);
    h = .3 + .62 * smooth(.3, .66, n1) * (.6 + .5 * n2) + .22 * (n3 - .5);
    fl = smooth(.56, .74, fbm(x * .07 + 40, z * .07, 3, 55));
    pave = o.road ? .66 : .33;
    if (o.road) {                                          // 街道：中央低、兩側高
      const c = o.road === 'v' ? Math.abs(x - (o.x0 + o.x1) / 2) : Math.abs(z - (o.z0 + o.z1) / 2);
      h *= .62 + .5 * smooth(1.5, 6, c); if (c > 8.2) pave = .33;
    }
    if (zq === 1) { pave = x > -150 && x < -112 && z > 108 && z < 140 ? 1 : .0; h *= .95; fl = Math.max(fl, .25 * n2); }
    if (zq === 2) { const r = Math.hypot(x - 144, z - 95); fl = Math.max(fl, .85 * smooth(.35, .6, n2)); h *= .74; pave = r < 36 ? .33 : pave; if (r < 5.5) h = 0; }
    if (zq === 3) { h *= 1.05; pave = Math.abs(z + 54) < 6 ? 1 : .66; }
    if (zq === 4) { const [rd, rw] = riverDist(x, z); const wet = smooth(rw * .5 + 12, rw * .5, rd); h = lerp(h * 1.1, .9, wet * .6); if (rd < rw * .5 - .5) h = 0; pave = 0; fl *= .6; }
    if (zq === 5) { pave = .33; h *= .8; }
    if (inOrder(x, z)) h = Math.max(h, .46 + .3 * n2);
    if (o.cover) { h = 0; pave = 1; }
    h *= 1 - .55 * sh;
    if (Math.abs(x) < 2.2 && z > 238) h *= smooth(246, 238, z);
    for (const d of W.dead) { const r = Math.hypot(x - d.x, z - d.z); if (d.kind === 'barren') h *= smooth(13, 16, r); }
    for (const q of ZONES) h *= lerp(0, 1, smooth(.9, 3.1, Math.hypot(x - q.post[0], z - q.post[1]) + (n3 - .5) * .9));
    if (W.care[zq]) { const C = W.care[zq]; for (const p of C.pts) { const r = Math.abs(x - p.x) + Math.abs(z - p.z); if (r < 6) h *= lerp(.10, 1, smooth(1.2, 3.9, Math.hypot(x - p.x, z - p.z) + (n3 - .5) * 1.4)); } if (C.to) h *= lerp(.12, 1, smooth(1.3, 4.2, Math.hypot(x - C.to.x, z - C.to.z) + (n3 - .5) * 1.4)); if (C.from && C.item !== 'fawn') h *= lerp(.18, 1, smooth(1.4, 3.6, Math.hypot(x - C.from.x, z - C.from.z) + (n3 - .5) * 1.4)); if (C.item === 'fawn') h *= lerp(.20, 1, smooth(1.1, 3.0, segDist(x + 1.6 * Math.sin(z * .22), z + 1.6 * Math.sin(x * .19), C.from.x, C.from.z, C.to.x, C.to.z)[0] + (n3 - .5) * 1.2)); /* 獸徑 */ }
    if (zq === 5) h *= smooth(TRUNK.r, TRUNK.r + 1.5, Math.hypot(x - TRUNK.x, z - TRUNK.z));
    D[k * 4] = Math.round(clamp(h) * 255); D[k * 4 + 1] = Math.round(clamp(fl * (h > .05 ? 1 : 0)) * 255);
    D[k * 4 + 2] = Math.round(clamp(sh * .8 + .2 * n2) * 255); D[k * 4 + 3] = Math.round(pave * 255);
  }
  for (const b of W.boxes) if (b.y0 < 1) {                // 牆與柱子底下不長草
    const i0 = Math.floor((b.x - b.hw + HALF) / DC), i1 = Math.floor((b.x + b.hw + HALF) / DC), j0 = Math.floor((b.z - b.hd + HALF) / DC), j1 = Math.floor((b.z + b.hd + HALF) / DC);
    if (b.kind === 'col') continue;
    for (let j = Math.max(0, j0); j <= Math.min(DN - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(DN - 1, i1); i++) D[(j * DN + i) * 4] = 0;
  }
  // 騎樓底下只有零星的草
  for (const b of W.buildings) if (b.arcade) for (let z = b.z - b.d / 2 + .3; z < b.z + b.d / 2; z += DC) for (let x = b.x - b.w / 2 + .3; x < b.x + b.w / 2; x += DC) { const k = Math.floor((z + HALF) / DC) * DN + Math.floor((x + HALF) / DC); if (k >= 0 && k < DN * DN) { D[k * 4] = vnoise(x * .4, z * .4, 77) > .72 ? 50 : 0; D[k * 4 + 3] = 255; } }
  // 平台覆蓋處：只有高架橋面長草，其他平台不長
  const PY = new Float32Array(DN * DN);
  for (let j = 0; j < DN; j++) for (let i = 0; i < DN; i++) {
    const x = (i + .5) * DC - HALF, z = (j + .5) * DC - HALF, k = j * DN + i; let y = terrain(x, z);
    const p = W.platAt(x, z, 1e9);
    if (p) { if (p.p.kind === 'deck') { y = p.y; D[k * 4] = Math.round(clamp(.2 + .45 * smooth(.36, .64, fbm(x * .09, z * .2, 3, 88))) * 255); } else D[k * 4] = 0; }
    PY[k] = y;
    for (const q of ZONES) if (x > q.order.x0 && x < q.order.x1 && z > q.order.z0 && z < q.order.z1 && D[k * 4] > 20) order[k] = q.id + 1;
  }
  Object.assign(W, { D, PY, order, shade });
  W.dens = (x, z) => { const i = Math.floor((x + HALF) / DC), j = Math.floor((z + HALF) / DC); return i < 0 || j < 0 || i >= DN || j >= DN ? 0 : D[(j * DN + i) * 4] / 255; };
  return W;
}
