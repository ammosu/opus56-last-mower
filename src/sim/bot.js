// 自動玩家：comply 全割、defy 全不割、garden 割一部分。與真人共用同一組輸入
import { target } from './care.js';
import { wrapPi, clamp, segDist } from './util.js';
import { HALF, SIZE, ZONES, riverDist, openAt, spot } from './world.js';
const NC = 1.2, NN = SIZE / NC;
export function buildNav(sim, o = {}) {              // o.skip(物件) 視為可通過；o.lanes 強制打通的線段
  const W = sim.W, g = new Uint8Array(NN * NN); g.fill(1);
  for (let j = 0; j < NN; j++) for (let i = 0; i < NN; i++) if (openAt((i + .5) * NC - HALF, (j + .5) * NC - HALF)) g[j * NN + i] = 0;
  const blk = (x, z, hx, hz, m = .5) => { for (let j = Math.max(0, Math.floor((z - hz - m + HALF) / NC)); j <= Math.min(NN - 1, Math.floor((z + hz + m + HALF) / NC)); j++) for (let i = Math.max(0, Math.floor((x - hx - m + HALF) / NC)); i <= Math.min(NN - 1, Math.floor((x + hx + m + HALF) / NC)); i++) { const cx = (i + .5) * NC - HALF, cz = (j + .5) * NC - HALF; if (Math.abs(cx - x) < hx + m && Math.abs(cz - z) < hz + m) g[j * NN + i] = 1; } };
  for (const b of W.boxes) if (b.y0 < 1.5 && b.y1 > W.terrain(b.x, b.z) + .4) blk(b.x, b.z, b.hw, b.hd);
  for (const t of W.trees) blk(t.x, t.z, t.r, t.r); for (const c of W.cut) if (c.hp > 0 && !o.skip?.(c)) blk(c.x, c.z, c.r, c.r); for (const d of W.dead) blk(d.x, d.z, d.r, d.r); for (const d of W.solids) blk(d.x, d.z, d.r * .8, d.r * .8); for (const p of W.push) blk(p.x, p.z, p.r, p.r); for (const q of ZONES) blk(q.post[0], q.post[1], .3, .3, .45);
  for (const p of W.plats) if (p.kind !== 'deck' && p.kind !== 'deck2') { const n = Math.ceil(p.len); for (let k = 0; k <= n; k++) { const h = p.y0 + (p.y1 - p.y0) * k / n, x = p.ax + p.dx * p.len * k / n, z = p.az + p.dz * p.len * k / n; if (h > W.terrain(x, z) + .4 && h < W.terrain(x, z) + 1.7) blk(x, z, Math.abs(p.dz) * p.w / 2 + .3, Math.abs(p.dx) * p.w / 2 + .3, .4); } }
  for (let j = 0; j < NN / 2; j++) for (let i = NN / 2 | 0; i < NN; i++) { const x = (i + .5) * NC - HALF, z = (j + .5) * NC - HALF; if (x > 104 && z < -10) { const [d, w] = riverDist(x, z); if (d < w * .5 - .6) g[j * NN + i] = 1; } }
  if (o.rails) for (const p of o.rails) for (let t = 1; t < p.len - (p.y1 > p.y0 ? 0 : 1); t += .5) for (const s of [-2.9, -1.9, 1.9, 2.9]) { const i = Math.floor((p.ax + p.dx * t - p.dz * s + HALF) / NC), j = Math.floor((p.az + p.dz * t + p.dx * s + HALF) / NC); g[j * NN + i] = 1; } // 橋只能從兩端上，不能從側面切進橋底
  if (o.lanes) for (const [a, b] of o.lanes) { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / .4); for (let k = 0; k <= n; k++) { const i = Math.floor((a[0] + (b[0] - a[0]) * k / n + HALF) / NC), j = Math.floor((a[1] + (b[1] - a[1]) * k / n + HALF) / NC); g[j * NN + i] = 0; } }
  return g;
}
export function findPath(g, ax, az, bx, bz) {
  const c = v => clamp(Math.floor((v + HALF) / NC), 0, NN - 1), near = (i, j) => { if (!g[j * NN + i]) return [i, j]; for (let r = 1; r < 9; r++) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (Math.max(Math.abs(a), Math.abs(b)) === r) { const u = i + a, v = j + b; if (u >= 0 && v >= 0 && u < NN && v < NN && !g[v * NN + u]) return [u, v]; } return [i, j]; };
  const [si, sj] = near(c(ax), c(az)), [ti, tj] = near(c(bx), c(bz)), N = NN * NN, cost = new Float32Array(N).fill(1e9), from = new Int32Array(N).fill(-1), done = new Uint8Array(N), heap = [];
  const push = (f, k) => { heap.push([f, k]); let i = heap.length - 1; while (i) { const p = i - 1 >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let m = i; const a = 2 * i + 1, b = a + 1; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (b < heap.length && heap[b][0] < heap[m][0]) m = b; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return t; };
  const s = sj * NN + si, t = tj * NN + ti; cost[s] = 0; push(0, s); const H = k => Math.hypot(k % NN - ti, (k / NN | 0) - tj);
  while (heap.length) {
    const [, k] = pop(); if (done[k]) continue; done[k] = 1; if (k === t) break; const i = k % NN, j = k / NN | 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if (!a && !b) continue; const u = i + a, v = j + b; if (u < 0 || v < 0 || u >= NN || v >= NN) continue; const n = v * NN + u; if (g[n] || done[n] || (a && b && (g[j * NN + u] || g[v * NN + i]))) continue; const f = cost[k] + (a && b ? 1.414 : 1); if (f < cost[n]) { cost[n] = f; from[n] = k; push(f + H(n), n); } }
  }
  if (cost[t] > 1e8) return null; const p = []; for (let k = t; k !== -1; k = from[k]) p.push([(k % NN + .5) * NC - HALF, ((k / NN | 0) + .5) * NC - HALF]); p.reverse();
  const clear = (a, b) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / .5); for (let q = 0; q <= n; q++) { const x = a[0] + (b[0] - a[0]) * q / n, z = a[1] + (b[1] - a[1]) * q / n; if (g[c(z) * NN + c(x)]) return false; } return true; };
  const out = [p[0]]; let i = 0; while (i < p.length - 1) { let j = Math.min(p.length - 1, i + 40); while (j > i + 1 && !clear(p[i], p[j])) j--; out.push(p[j]); i = j; } return out;
}
export class Bot {
  constructor(sim, mode = 'comply') { this.sim = sim; this.mode = mode; this.q = []; this.log = []; this.stuck = 0; this.fails = 0; this.nav = null; this.gateBy = {}; this.plan(); }
  plan() {
    const tour = this.mode === 'comply' ? [0, 2, 0, 1, 3, 4, 5] : this.mode === 'garden' ? [0, 1, 3, 4, 2, 4, 5] : [0, 1, 3, 5, 4, 2, 4, 5]; let at = 0; const seen = new Set();
    tour.forEach((z, i) => {
      if (i) { this.travel(at, z); at = z; } if (seen.has(z)) return; if (z === 5 && tour.lastIndexOf(5) !== i) return; seen.add(z);
      if (this.mode === 'comply') this.q.push({ t: 'mow', z, frac: .8 }); else if (this.mode === 'garden') { this.q.push({ t: 'mow', z, frac: .4 }); if (z % 2) this.q.push({ t: 'water', z, d: 16 }); else this.q.push({ t: 'care', z }); } else { this.q.push({ t: 'rest', z, d: 10 }); this.q.push({ t: 'care', z }); }
      this.q.push({ t: 'report', z });
    });
  }
  travel(a, b) {
    const W = this.sim.W, prev = { [a]: null }, qu = [a]; while (qu.length) { const u = qu.shift(); if (u === b) break; for (const g of W.gates) for (const [f, t] of [[g.a, g.b], [g.b, g.a]]) if (f === u && !(t in prev)) { prev[t] = [u, g]; qu.push(t); } }
    const steps = []; for (let k = b; prev[k]; k = prev[k][0]) steps.unshift({ t: 'gate', g: prev[k][1], rev: prev[k][1].b !== k, to: k }); this.q.push(...steps);
  }
  goto(x, z, near = .7) { const r = this.sim.robot; if (Math.hypot(x - r.x, z - r.z) < near) { this.path = null; return true; } if (!this.path || this.pt[0] !== x || this.pt[1] !== z || this.replan) { this.nav = buildNav(this.sim); this.path = findPath(this.nav, r.x, r.z, x, z); this.pt = [x, z]; this.pi = 1; this.replan = false; if (!this.path) { this.fails++; this.log.push(`t=${this.sim.t | 0} 找不到路 (${r.x | 0},${r.z | 0})→(${x | 0},${z | 0})`); this.path = [[r.x, r.z], [x, z]]; } this.path.push([x, z]); } return false; }
  toward(x, z, o = {}) { const r = this.sim.robot, d = Math.hypot(x - r.x, z - r.z) || 1; return { mx: (x - r.x) / d, mz: (z - r.z) / d, ...o }; }
  follow(o = {}) { const r = this.sim.robot, p = this.path; while (this.pi < p.length - 1 && Math.hypot(p[this.pi][0] - r.x, p[this.pi][1] - r.z) < .6) this.pi++; return this.toward(p[this.pi][0], p[this.pi][1], o); }
  input() {
    const sim = this.sim, r = sim.robot, dt = 1 / 60; if (sim.ending) return {};
    // 卡住就退後、換角度、重新找路
    if (this.backT > 0) { this.backT -= dt; if (this.backT <= 0) this.replan = true; return { mx: Math.sin(this.backA), mz: Math.cos(this.backA), mow: this.backMow }; }
    this.stuck = r.speed < .15 && this.moving ? this.stuck + dt : 0; if (this.stuck > 2.2) { this.stuck = 0; this.backT = .8; this.backA = r.yaw + Math.PI + (sim.rng() - .5) * 2; this.unstick = (this.unstick || 0) + 1; }
    const s = this.q[0]; this.moving = true; if (!s) { this.moving = false; if (sim.zone === 5) return {}; return {}; }
    s.time = (s.time || 0) + dt; if (s.time > (s.t === 'mow' ? 420 : 200)) { this.log.push(`t=${sim.t | 0} 逾時 ${s.t} z=${s.z ?? s.g?.id}`); this.fails++; this.q.shift(); this.path = null; return {}; }
    if (s.t === 'gate') return this.gate(s);
    const Z = ZONES[s.z];
    if (s.t === 'report') { const O = sim.orders[s.z]; if (O.reported || sim.finalT !== undefined) { this.q.shift(); return {}; } if (this.goto(Z.post[0] + .95, Z.post[1] + .3, .5)) { this.moving = false; return {}; } return this.follow(); }
    if (s.t === 'care') {                                  // 接手小事：走到、停下、該澆就澆
      const g = target(sim, s.z), K = sim.care[s.z]; if (!g || K.done) { this.q.shift(); this.path = null; return {}; } if (sim.zone !== s.z) { if (!this.goto(...Z.post, 3)) return this.follow(); }
      const wet = g.st === 'water' || g.st === 'plant' && K.p[g.i] >= .4, near = wet ? 1.9 : g.st === 'watch' ? 3 : g.st === 'lead' ? 1 : 1.5, d = Math.hypot(g.x - r.x, g.z - r.z);
      if (g.st === 'lead' && Math.hypot(K.fx - r.x, K.fz - r.z) > 9) { this.moving = false; return {}; }
      if (d > near && !(s.at === g.i + g.st && d < near + .7)) { if (!this.goto(g.x, g.z, near)) return this.follow(); } s.at = g.i + g.st; this.moving = false; if (!wet) return {}; const a = Math.atan2(g.x - r.x, g.z - r.z); return { mx: Math.sin(a) * .06, mz: Math.cos(a) * .06, water: r.water > .02 };
    }
    if (s.t === 'rest') { if (!s.arr) { if (this.goto(Z.home[0], Z.home[1], 2)) s.arr = 1; else return this.follow(); } s.d -= dt; this.moving = false; if (s.d <= 0) this.q.shift(); return { water: s.d > 25 && s.d < 33 }; }
    if (s.t === 'water') { if (!s.pts) { const o = Z.order; s.pts = [[o.x0 + 4, o.z0 + 4], [o.x1 - 5, o.z0 + 6]]; s.i = 0; } const p = s.pts[s.i]; if (!s.arr) { if (this.goto(p[0], p[1], 1.4)) s.arr = 1; else return this.follow(); } s.d -= dt; if (s.d <= 0) { this.q.shift(); this.path = null; return {}; } const a = sim.t * .9; return { mx: Math.sin(a) * .3, mz: Math.cos(a) * .3, water: true }; }
    if (s.t === 'mow') {
      const o = Z.order; if (!s.pts) { const w = r.width * .9, v = o.z1 - o.z0 > o.x1 - o.x0; s.pts = []; let f = 0; if (v) for (let x = o.x0 + w / 2; x < o.x1; x += w, f ^= 1) s.pts.push(f ? [x, o.z0 + .8, x, o.z1 - .8] : [x, o.z1 - .8, x, o.z0 + .8]); else for (let z = o.z0 + w / 2; z < o.z1; z += w, f ^= 1) s.pts.push(f ? [o.x1 - .8, z, o.x0 + .8, z] : [o.x0 + .8, z, o.x1 - .8, z]); if (r.z < (o.z0 + o.z1) / 2 && v) s.pts = s.pts.map(p => [p[0], p[3], p[2], p[1]]); s.i = 0; s.ph = 0; }
      if (sim.orders[s.z].prog >= s.frac || s.i >= s.pts.length) { this.q.shift(); this.path = null; return {}; }
      const p = s.pts[s.i]; if (!s.ph) { if (this.goto(p[0], p[1], .8)) s.ph = 1; else return this.follow({ mow: Math.hypot(p[0] - r.x, p[1] - r.z) < 5 }); }
      const d = Math.hypot(p[2] - r.x, p[3] - r.z); if (d < .8 || r.blocked > .8) { s.i++; s.ph = 0; this.path = null; return { mow: true }; }
      const L = Math.hypot(p[2] - p[0], p[3] - p[1]), ux = (p[2] - p[0]) / L, uz = (p[3] - p[1]) / L, t = Math.min(L, (r.x - p[0]) * ux + (r.z - p[1]) * uz + 1.6); return this.toward(p[0] + ux * t, p[1] + uz * t, { mow: true });
    }
    return {};
  }
  gate(s) {
    const sim = this.sim, g = s.g, r = sim.robot;
    if (!s.way) { const cut = !g.alt || this.mode === 'comply' || (this.mode === 'garden' && !['root', 'shrub'].includes(g.objs[0]?.type)); s.way = cut ? 'cut' : 'alt'; s.w = (cut ? g.cut : g.alt).slice(); if (s.rev) s.w.reverse(); s.i = 0; this.gateBy[g.id] = s.way; }
    if (!s.arr) { const p = s.w[0]; if (this.goto(p[0], p[1], .9)) { s.arr = 1; } else return this.follow(); }
    // 不割的路若需要先長出橋
    if (s.way === 'alt' && g.bridge && !g.grown) {
      if (g.water) { const w = spot(g.water, r.x, r.z), d = Math.hypot(w.x - r.x, w.z - r.z); if (d > 1.9) return this.toward(w.x, w.z, { mow: false }); this.moving = false; const a = Math.atan2(w.x - r.x, w.z - r.z); return { mx: Math.sin(a) * .06, mz: Math.cos(a) * .06, water: r.water > .02 }; }
      if (g.wait) { const w = spot(g.wait, r.x, r.z); if (Math.hypot(w.x - r.x, w.z - r.z) > w.r - 2.5) return this.toward(w.x, w.z); this.moving = false; return {}; }
    }
    if (s.i >= s.w.length) { this.q.shift(); this.path = null; return {}; }
    const p = s.w[s.i]; if (Math.hypot(p[0] - r.x, p[1] - r.z) < .55) { s.i++; return {}; }
    const ob = s.way === 'cut' && g.objs.some(o => o.hp > 0 && Math.hypot(o.x - r.x, o.z - r.z) < 3);
    if (ob) { this.stuck = 0; const o = g.objs.find(o => o.hp > 0 && o.type === 'sapling' && o.pass > o.max * .36); if (o) { this.backT = .75; this.backA = r.yaw + Math.PI; this.backMow = true; } }
    // 長距離段落用找路，短的直接走
    const d = Math.hypot(p[0] - r.x, p[1] - r.z), onPlat = r.y > sim.W.terrain(r.x, r.z) + .5; if (d > 14 && !onPlat && !(g.id === 7)) { if (!this.goto(p[0], p[1], .5)) return this.follow({ mow: ob }); }
    return this.toward(p[0], p[1], { mow: ob });
  }
}
