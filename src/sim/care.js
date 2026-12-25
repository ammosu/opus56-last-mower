// 每區一件「不割也能做」的小事：停擺的同型機沒做完的工作，由 0417 接手。純邏輯，不碰畫面
// 步驟：take 接手｜pick 撿進竹簍｜drop 放好｜water 灑水｜plant 種下再澆｜lead 帶小鹿走｜watch 停著看
import { clamp, damp, wrapPi } from './util.js';
import { ZONES, openAt, riverDist } from './world.js';
const D = (a, b, c, d) => Math.hypot(a - c, b - d);
// 理想位置附近找一塊站得住的空地：避開牆、樹、關卡、派工範圍、溪
export function settle(W, x, z, o = {}) {
  const ok = (x, z) => { const q = openAt(x, z); if (!q || q.zone !== o.zone || q.cover || W.solidAt(x, z)) return false; const m = o.m ?? 1.5;
    if (!o.inOrder) { const r = ZONES[o.zone].order; if (x > r.x0 - 2 && x < r.x1 + 2 && z > r.z0 - 2 && z < r.z1 + 2) return false; }
    if (W.boxes.some(b => b.y0 < 1.5 && b.y1 > W.terrain(b.x, b.z) + .3 && Math.abs(x - b.x) < b.hw + m && Math.abs(z - b.z) < b.hd + m)) return false;
    if (W.trees.some(t => D(t.x, t.z, x, z) < t.r + m + .4) || W.cut.some(c => D(c.x, c.z, x, z) < c.r + m + .6) || W.push.some(c => D(c.x, c.z, x, z) < 5) || W.props.some(p => D(p.x, p.z, x, z) < (p.r || .6) + m)) return false;
    if (W.dead.some(d => D(d.x, d.z, x, z) < 2.4) || D(...ZONES[o.zone].post, x, z) < 3.5 || W.care.some(C => C.pts.some(p => D(p.x, p.z, x, z) < 2.6))) return false;
    if (W.plats.some(p => { const u = (x - p.ax) * p.dx + (z - p.az) * p.dz, v = Math.abs(-(x - p.ax) * p.dz + (z - p.az) * p.dx); return p.y0 < 6 && u > -2 && u < p.len + 2 && v < p.w / 2 + 1.5; })) return false;
    if (o.zone === 4) { const [d, w] = riverDist(x, z); if (d < w * .5 + 1.6) return false; } return true; };
  for (let r = 0; r < 26; r += .75) { const n = r ? Math.ceil(r * 5) : 1; for (let k = 0; k < n; k++) { const a = k / n * 6.2832 + r, u = x + Math.sin(a) * r, v = z + Math.cos(a) * r; if (ok(u, v)) return { x: u, z: v }; } } return { x, z };
}
export function planCare(W) {
  W.care = []; const dead = k => { const d = W.dead.find(d => d.kind === k), s = Math.sin(d.yaw), c = Math.cos(d.yaw); return { x: d.x, z: d.z, num: { moss: '0231', nest: '0415', barren: '0388', bloom: '0402', half: '0416' }[k], fx: s, fz: c }; };
  const add = (zone, name, steps, list, extra = {}) => { const C = { zone, name, steps, pts: [], ...extra }; W.care.push(C); for (const [x, z, o] of list) C.pts.push(settle(W, x, z, { zone, ...o })); };
  // 晨光街：早餐店門口倒掉的花盆，扶回店門口
  add(0, '扶花盆', ['pick', 'drop', 'watch'], [[-9, 222], [9.4, 202], [-8.8, 196]], { item: 'pot' }); W.care[0].to = settle(W, -9.6, 189.4, { zone: 0, m: .9 });
  // 國小：0231 澆到一半的班級花圃
  add(1, '澆花圃', ['take', 'water', 'watch'], [[-196, 170], [-184, 166], [-172, 170], [-160, 166], [-148, 168]], { from: dead('moss'), item: 'bed' });
  // 花市：0415 頭上的鳥巢，掉下來的雛鳥
  add(2, '撿雛鳥', ['pick', 'drop', 'watch'], [[172, 62], [178, 38], [194, 60]], { item: 'chick' }); W.care[2].to = dead('nest');
  // 高架站：荒地裡走不出去的小鹿，帶到有草的地方
  add(3, '帶小鹿', ['take', 'lead', 'watch'], [[-186, -86]], { item: 'fawn' }); W.care[3].from = { ...W.care[3].pts[0], num: '小鹿' }; W.care[3].to = settle(W, -128, -66, { zone: 3, m: 2 });
  // 溪岸：0402 撿到一半的漂流物
  add(4, '清溪岸', ['take', 'pick', 'drop', 'watch'], [[182, -142], [189, -128], [190, -112], [188, -96], [184, -80]], { from: dead('bloom'), item: 'drift' }); W.care[4].to = settle(W, 168, -70, { zone: 4 });
  // 中樞：0416 種到一半的樹苗。每收過一份森林的回禮就多一株
  add(5, '種樹苗', ['take', 'plant', 'watch'], [[21, -187], [24.4, -189], [20.6, -191.4], [24.6, -193.4], [21, -195.8]], { from: dead('half'), item: 'sapling' });
}
export const newCare = () => ZONES.map(() => ({ s: 0, p: [0, 0, 0, 0, 0], g: 0, have: 0, done: false, on: false, t: 0, n: 0, fx: 0, fz: 0, fy: 0, fs: 0, scare: 0 }));
const RATE = { take: 1.4, pick: 1, drop: 1.6, watch: 9 };
// 互動距離要大於全速繞圈的半徑（約 2.2 m），不然按著前進會一直繞著目標轉、永遠進不來
export const T = { take: 2.8, pick: 2.8, drop: 2.8, plant: 2.8, watch: 4.4 };
// 目前這一步要去哪：回傳 { x, z, i }；看著的地點是成果所在
export function target(s, q, r = s.robot) {
  const C = s.W.care[q], K = s.care[q], st = C.steps[K.s]; if (K.done || !st) return null; const mid = () => { let x = 0, z = 0; const P = C.pts.slice(0, K.n || C.pts.length); for (const p of P) { x += p.x / P.length; z += p.z / P.length; } return { x, z }; };
  if (st === 'take') return { ...C.from, i: 0, st }; if (st === 'drop') return { ...C.to, i: 0, st }; if (st === 'lead') return { ...C.to, i: 0, st };
  if (st === 'watch') { if (C.to) return { ...C.to, i: 0, st }; if (C.item === 'bed') { const p = C.pts[C.pts.length - 1]; return { ...p, i: 0, st }; } const m = mid(), P = C.pts.slice(0, K.n || C.pts.length).sort((a, b) => D(a.x, a.z, m.x, m.z) - D(b.x, b.z, m.x, m.z))[0]; return { ...P, i: 0, st }; }
  let b = null, bd = 1e9; const n = st === 'plant' ? K.n : C.pts.length; for (let i = 0; i < n; i++) { if (K.p[i] >= 1) continue; const d = D(C.pts[i].x, C.pts[i].z, r.x, r.z) - (K.p[i] > 0 ? 4 : 0); if (d < bd) { bd = d; b = { ...C.pts[i], i, st }; } } return b;
}
export function stepCare(s, dt) {
  const q = s.zone, C = s.W.care[q], K = s.care[q], r = s.robot; if (!C || s.free || s.ending) return;
  if (C.item === 'fawn') fawn(s, C, K, dt); if (K.done) return;
  if (!K.n) K.n = C.item === 'sapling' ? 0 : C.pts.length; const st = C.steps[K.s], g = target(s, q), d = g ? D(g.x, g.z, r.x, r.z) : 1e9, still = r.speed < .5 && !r.mowing, next = () => { K.s++; K.g = 0; s.emit('care', { zone: q, step: st, x: g?.x ?? r.x, z: g?.z ?? r.z }); if (K.s >= C.steps.length) finish(s, q, C, K); };
  if (d < 4 && still) K.on = true;
  if (st === 'take' || st === 'drop' || st === 'watch') { if (d < T[st] + (st === 'watch' ? .8 : .3) && still) K.g = clamp(K.g + dt / RATE[st]); else if (st !== 'watch') K.g = Math.max(0, K.g - dt); if (K.g >= 1) { if (st === 'take' && C.item === 'sapling') K.n = clamp(1 + s.gifts, 1, 5); if (st === 'take' && C.item === 'fawn') { K.fx = g.x; K.fz = g.z; } if (st === 'drop') K.have = 0; next(); } return; }
  if (st === 'pick') { if (d < T.pick + .3 && still) { K.p[g.i] = clamp(K.p[g.i] + dt / RATE.pick); if (K.p[g.i] >= 1) { K.have++; s.emit('care', { zone: q, step: 'one', x: g.x, z: g.z }); if (K.have >= C.pts.length) next(); } } return; }
  if (st === 'lead') { if (D(K.fx, K.fz, C.to.x, C.to.z) < 4.5) next(); return; }
  if (st === 'water' || st === 'plant') {
    if (st === 'plant' && K.p[g.i] < .4) { if (d < T.plant + .3 && still) K.p[g.i] = Math.min(.4, K.p[g.i] + dt * .4 / 1.3); return; }
    if (r.watering && D(r.x + r.fwd[0] * 1.2, r.z + r.fwd[1] * 1.2, g.x, g.z) < 2.6) { K.on = true; K.p[g.i] = clamp(K.p[g.i] + dt / (st === 'plant' ? 4 : 3.6)); if (K.p[g.i] >= 1) { s.emit('care', { zone: q, step: 'one', x: g.x, z: g.z }); if (!target(s, q)) next(); } }
  }
}
// 小鹿：踩著機器人走過的路跟上來；割草聲會嚇到牠
function fawn(s, C, K, dt) {
  const r = s.robot, st = C.steps[K.s], w = C.from; if (st === 'take') { K.fx = w.x; K.fz = w.z; K.fs = 0; const d = D(r.x, r.z, w.x, w.z); if (d < 12) K.fy += wrapPi(Math.atan2(r.x - w.x, r.z - w.z) - K.fy) * dt * 3; return; }
  K.scare = Math.max(0, K.scare - dt); if (r.mowing && D(r.x, r.z, K.fx, K.fz) < 16 && !K.done && st === 'lead') K.scare = 4; const T = s.crumb ||= []; const l = T[T.length - 1]; if (!l || D(l[0], l[1], r.x, r.z) > .7) { T.push([r.x, r.z]); if (T.length > 60) T.shift(); }
  let tx = K.fx, tz = K.fz, want = 0; const d = D(r.x, r.z, K.fx, K.fz);
  if (st === 'lead' && !K.scare && d > 2.4 && d < 15) { while (T.length > 1 && D(T[0][0], T[0][1], K.fx, K.fz) < 1.2) T.shift(); let k = 0; for (let i = 0; i < T.length; i++) if (D(T[i][0], T[i][1], K.fx, K.fz) < 1.6) k = i + 1; if (k) T.splice(0, Math.min(k, T.length - 1)); [tx, tz] = T[0]; if (D(tx, tz, K.fx, K.fz) > d + 1) { tx = r.x; tz = r.z; } want = clamp((d - 1.8) * 1.2, 0, 3.4); }
  else if (st !== 'lead') { const a = C.to.x + 1.6, b = C.to.z + .6; if (D(a, b, K.fx, K.fz) > .5) { tx = a; tz = b; want = 1.1; } }
  K.fs = damp(K.fs, want, 4, dt); if (K.fs > .05) { const a = Math.atan2(tx - K.fx, tz - K.fz); K.fy += wrapPi(a - K.fy) * clamp(dt * 6); K.fx += Math.sin(K.fy) * K.fs * dt; K.fz += Math.cos(K.fy) * K.fs * dt; } else if (d < 8) K.fy += wrapPi(Math.atan2(r.x - K.fx, r.z - K.fz) - K.fy) * clamp(dt * 1.5);
}
function finish(s, q, C, K) {
  const Z = s.eco.z[q], r = s.robot; K.done = true; const O = s.orders[q]; s.cared = s.care.filter(k => k.done).length; if (!O.gift) { O.gift = 1; Z.gift = true; s.gifts++; } Z.trust = Math.max(Z.trust, .8); Z.objPenalty = Math.max(0, (Z.objPenalty || 0) - .12);
  if (C.item === 'chick') Z.bird = Math.min(1, Z.bird + .35); if (C.item === 'bed' || C.item === 'pot') Z.butterfly = Math.min(1, Z.butterfly + .3); if (C.item === 'drift') { Z.frog = Math.min(1, Z.frog + .35); Z.turbid *= .4; } if (C.item === 'fawn') Z.deer = Math.min(1, Z.deer + .35);
  r.water = 1; s.emit('gift', { zone: q, x: r.x, z: r.z }); s.logT = 2.2; s.logN = s.cared;
}
// 引導：現在這一步的一句話、按鍵、地點
export function careLine(s, q, route, G) {
  const C = s.W.care[q], K = s.care[q], g = target(s, q); if (!g) return null; const r = s.robot, d = D(g.x, g.z, r.x, r.z), n = C.pts.length, k = K.p.filter(v => v >= 1).length, id = `care${q}${C.steps[K.s]}`, U = { pot: '花盆', chick: '雛鳥', drift: '漂流物' }[C.item];
  const far = (text, name) => ({ id: id + 'f', text, key: 'move', at: d < 7 ? { x: g.x, z: g.z, far: d, name, last: true } : { ...route(g.x, g.z), name } }), near = (text, prog, key = 'stop') => ({ id, text, key, at: { x: g.x, z: g.z, far: d, name: '', last: true }, prog });
  const hold = R => G.careIn = d < R - (G.careIn ? 0 : .5), wet = (k0, text, name) => { const f = D(r.x + r.fwd[0] * 1.2, r.z + r.fwd[1] * 1.2, g.x, g.z); G.thirst = G.thirst ? r.water < .22 : r.water < .01; if (f > 2.4) return far(k0, name); return G.thirst ? near('水箱空了，停著等它回滿', r.water / .22) : near(text, K.p[g.i], 'water'); };
  switch (g.st) {
    case 'take': return C.item === 'fawn' ? hold(T.take) ? near('停著，讓小鹿認得你', K.g) : far('有隻小鹿走不出荒地，靠過去', '小鹿') : hold(T.take) ? near(`停著，接手 ${g.num} 的工作`, K.g) : far(`去看停擺的 ${g.num}`, g.num);
    case 'pick': return hold(T.pick) ? near(`停一下，把${U}撿進竹簍`, K.p[g.i]) : far(`撿起${U} ${k}/${n}`, U);
    case 'drop': { const N = { pot: ['搬回早餐店門口', '早餐店'], chick: ['送回 0415 頭上的巢', '鳥巢'], drift: ['倒進回收籠', '回收籠'] }[C.item]; return hold(T.drop) ? near('停一下，放回去', K.g) : far(...N); }
    case 'water': return wet(`替花圃澆水 ${k}/${n}`, '按住灑水', '花圃');
    case 'plant': return K.p[g.i] < .4 ? hold(T.plant) ? near('停一下，種下樹苗', K.p[g.i] / .4) : far(`種下樹苗 ${k}/${K.n}`, '空樹穴') : wet('走近剛種的樹苗', '灑水，讓它站穩', '樹苗');
    case 'lead': { const e = D(K.fx, K.fz, r.x, r.z), F = { x: K.fx, z: K.fz, far: e, name: '小鹿', last: true }; return K.scare ? { id: id + 's', text: '割草聲嚇到小鹿了，先停下', key: 'stop', at: F } : e > 14 ? { id: id + 'b', text: '走太遠了，回去找小鹿', key: 'move', at: F } : { ...far('慢慢走，小鹿會跟著', '草地'), prog: 0 }; }
    case 'watch': return hold(T.watch) ? near('停著，看一會兒', K.g) : far('走近看看', '');
  }
}
