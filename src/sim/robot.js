// 機器人本體：四個獨立擺臂輪、二階懸吊、推擠碰撞、能量、割台與灑水器
import { clamp, lerp, damp, smooth, wrapPi } from './util.js';
import { riverDist, HALF } from './world.js';
export const WHEEL_R = .135, TRACK = .27, BASE = .3, RADIUS = .42;
const WP = [[-TRACK, BASE], [TRACK, BASE], [-TRACK, -BASE], [TRACK, -BASE]]; // [右, 前]
export class Robot {
  constructor(sim, s) {
    this.sim = sim; this.W = sim.W; this.x = s.x; this.z = s.z; this.yaw = s.yaw; this.y = this.W.ground(s.x, s.z, 1); this.vy = 0; this.air = false;
    this.vx = 0; this.vz = 0; this.speed = 0; this.wheel = WP.map(() => ({ y: this.y + WHEEL_R, spin: 0, steer: 0, comp: 0 }));
    this.heave = 0; this.hv = 0; this.pitch = 0; this.pv = 0; this.roll = 0; this.rv = 0; this.posture = 1;
    this.cutNow = this.cutArea = 0; this.deck = 0; this.rpm = 0; this.load = 0; this.width = 1.1; this.battery = 1; this.water = 1; this.bag = 0; this.mowing = false; this.watering = false; this.level = 0;
    this.gx = s.x; this.gz = s.z; this.accel = 0; this.turn = 0; this.slow = 1; this.idle = 0; this.travel = 0; this.blocked = 0; this.calm = 0;
    this.fwd = [Math.sin(s.yaw), Math.cos(s.yaw)];
  }
  wheelGround(x, z) {                                     // 輪子整圈的接地高度，避免穿進碎磚
    const W = this.W, f = this.fwd, yr = this.y + .05; let y = -1e9;
    for (const s of [-.9, -.45, 0, .45, .9]) { const o = s * WHEEL_R, g = W.ground(x + f[0] * o, z + f[1] * o, yr) - WHEEL_R * (1 - Math.sqrt(1 - s * s)); if (g > y) y = g; }
    return y;
  }
  collide(px, pz) {                                       // 把圓推出障礙，迭代三次
    const W = this.W, y0 = this.y + .22, y1 = this.y + .8; let hit = 0;
    for (let it = 0; it < 3; it++) {
      const c = W.cell(px, pz);
      if (c.b) for (const b of c.b) {
        if (b.y1 < y0 || b.y0 > y1) continue; const dx = px - b.x, dz = pz - b.z, qx = clamp(dx, -b.hw, b.hw), qz = clamp(dz, -b.hd, b.hd), ex = dx - qx, ez = dz - qz, d = Math.hypot(ex, ez);
        if (d >= RADIUS) continue; hit = 1;
        if (d > 1e-5) { px += ex / d * (RADIUS - d); pz += ez / d * (RADIUS - d); }
        else { const ax = b.hw - Math.abs(dx), az = b.hd - Math.abs(dz); if (ax < az) px += Math.sign(dx || 1) * (ax + RADIUS); else pz += Math.sign(dz || 1) * (az + RADIUS); }
      }
      const circ = (x, z, r) => { const dx = px - x, dz = pz - z, d = Math.hypot(dx, dz) || 1e-5, R = r + RADIUS; if (d < R) { px += dx / d * (R - d); pz += dz / d * (R - d); hit = 1; return true; } return false; };
      if (c.t) for (const t of c.t) if (this.y < W.terrain(t.x, t.z) + 3) circ(t.x, t.z, t.r);
      for (const o of this.sim.near) if (o.hp > 0 && Math.abs(this.y - o.y) < 1.4) if (circ(o.x, o.z, o.r)) { this.sim.touchObj = o; }
      for (const d of W.dead) circ(d.x, d.z, d.r); for (const d of W.solids) circ(d.x, d.z, d.r);
      for (const q of W.push) {                           // 花車推得動
        const dx = q.x - px, dz = q.z - pz, d = Math.hypot(dx, dz) || 1e-5, R = q.r + RADIUS; if (d >= R) continue;
        const nx = dx / d, nz = dz / d, mv = Math.min(R - d, .03); let ox = q.x, oz = q.z; q.x += nx * mv; q.z += nz * mv; this.slow = .35; this.sim.pushing = 1;
        const cc = W.cell(q.x, q.z); if (cc.b) for (const b of cc.b) { if (b.y0 > 1.5) continue; if (Math.abs(q.x - b.x) < b.hw + q.r && Math.abs(q.z - b.z) < b.hd + q.r) { q.x = ox; q.z = oz; } }
        for (const p of W.push) if (p !== q && Math.hypot(p.x - q.x, p.z - q.z) < p.r + q.r) { p.x += nx * mv; p.z += nz * mv; }
        q.moved = (q.moved || 0) + mv; circ(q.x, q.z, q.r);
      }
      for (const q of ZPOST(this.sim)) circ(q[0], q[1], .28);
      if (W.solidAt(px, pz)) { const e = .5, g0 = riverDist(px + e, pz)[0] - riverDist(px - e, pz)[0], g1 = riverDist(px, pz + e)[0] - riverDist(px, pz - e)[0], L = Math.hypot(g0, g1) || 1, [d, w] = riverDist(px, pz); const need = w * .5 - 1.2 - d + .01; px += g0 / L * need; pz += g1 / L * need; hit = 1; }
    }
    { const cb = W.cell(px, pz).b; if (cb) for (const b of cb) { if (b.y1 < y0 || b.y0 > y1) continue; const dx = px - b.x, dz = pz - b.z, qx = clamp(dx, -b.hw, b.hw), qz = clamp(dz, -b.hd, b.hd), ex = dx - qx, ez = dz - qz, d = Math.hypot(ex, ez); if (d < RADIUS && d > 1e-5) { px += ex / d * (RADIUS - d); pz += ez / d * (RADIUS - d); } } }
    // 平台側面：身體會撞到的高度就擋住
    const c = W.cell(px, pz).p; if (c) for (const p of c) {
      if (!p.on) continue; const rx = px - p.ax, rz = pz - p.az, t = rx * p.dx + rz * p.dz, s = -rx * p.dz + rz * p.dx; if (t < 0 || t > p.len) continue;
      const h = lerp(p.y0, p.y1, clamp(t / p.len)), as = Math.abs(s), m = p.w / 2 + .3;
      if (as < m && h > this.y + .55 && h < this.y + 1.5) { const n = Math.sign(s) * (m - as); px += -p.dz * n; pz += p.dx * n; hit = 1; }
      else if (as > p.w / 2 - .22 && as < p.w / 2 + .1 && Math.abs(h - this.y) < .5 && h > W.terrain(px, pz) + .7) { const n = -Math.sign(s) * (as - p.w / 2 + .22); px += -p.dz * n; pz += p.dx * n; }
    }
    const m = HALF - 2; return [clamp(px, -m, m), clamp(pz, -m, m), hit];
  }
  update(dt, inp) {
    const W = this.W, sim = this.sim; let mx = inp.mx || 0, mz = inp.mz || 0, mag = Math.min(1, Math.hypot(mx, mz)); this.slow = 1; sim.pushing = 0; sim.touchObj = null;
    // 能量
    const dead = this.battery <= .001, want = !!inp.mow && !sim.locked;
    this.mowing = want; this.watering = !!inp.water && !want && this.water > 0 && !sim.locked;
    this.deck = damp(this.deck, want ? 1 : 0, 7, dt); this.rpm = damp(this.rpm, want ? (dead ? .5 : 1) - .42 * clamp(this.load) : 0, want ? 4.5 : 2.2, dt); this.load = damp(this.load, 0, 6, dt);
    // 目標速度與轉向
    const drag = 1 - .22 * smooth(.3, .9, sim.veg.height(this.x, this.z)), top = (want ? 2.5 - .7 * clamp(this.load) : 3.6 + (inp.boost ? 1.1 : 0)) * drag * (dead ? .45 : 1);
    if (mag > .05) { const want = Math.atan2(mx, mz), d = wrapPi(want - this.yaw), r = clamp(d * 7, -3.4, 3.4); this.turn = damp(this.turn, r, 14, dt); this.yaw = wrapPi(this.yaw + this.turn * dt); mag *= clamp(1.25 - Math.abs(d) * .62, .12, 1); }
    else this.turn = damp(this.turn, 0, 14, dt);
    this.fwd = [Math.sin(this.yaw), Math.cos(this.yaw)]; const f = this.fwd;
    const old = this.speed, tv = mag * top; this.speed = damp(this.speed, tv, tv > this.speed ? 5.2 : 8.5, dt); if (this.air) this.speed = old;
    let nx = this.x + f[0] * this.speed * dt, nz = this.z + f[1] * this.speed * dt, hit; [nx, nz, hit] = this.collide(nx, nz);
    const mvx = (nx - this.x) / dt, mvz = (nz - this.z) / dt, real = mvx * f[0] + mvz * f[1]; this.blocked = hit && mag > .3 && Math.abs(real) < top * .25 ? this.blocked + dt : 0;
    if (hit) this.speed = clamp(real, 0, this.speed); this.vx = mvx; this.vz = mvz; this.x = nx; this.z = nz; this.travel += Math.abs(real) * dt;
    this.accel = damp(this.accel, (this.speed - old) / dt, 12, dt); this.idle = this.speed < .1 && !want ? this.idle + dt : 0; this.calm = damp(this.calm, want ? 0 : this.watering ? 1 : this.idle > 2 ? 1 : .35, .5, dt);
    // 輪子貼地：每輪各自取接地高，車身追四輪平面
    let sum = 0, lo = 1e9; const r = [f[1], -f[0]], g = [];
    for (let i = 0; i < 4; i++) { const w = this.wheel[i], [a, b] = WP[i], y = this.wheelGround(this.x - r[0] * a + f[0] * b, this.z - r[1] * a + f[1] * b); g.push(y); sum += y; lo = Math.min(lo, y); w.spin += real * dt / WHEEL_R + (i % 2 ? 1 : -1) * this.turn * TRACK * dt / WHEEL_R * .6; w.steer = damp(w.steer, clamp(this.turn * .16 * (b > 0 ? 1 : -1), -.5, .5), 10, dt); }
    // 懸在平台邊緣外的輪子：擺臂只能垂下有限行程
    const hi = Math.max(...g); if (hi - lo > .34) { sum = 0; for (let i = 0; i < 4; i++) { this.wheel[i].hang = g[i] < hi - .34; g[i] = Math.max(g[i], hi - .34); sum += g[i]; } } else for (const w of this.wheel) w.hang = false;
    const gc = W.ground(this.x, this.z, this.y + .05), gy = Math.max(sum / 4, gc - .08);
    if (this.air || this.y - gy > .5) { this.air = true; this.vy -= 9.8 * dt; this.y += this.vy * dt; if (this.y <= gy) { this.hv += this.vy * .8; this.air = false; this.y = gy; sim.emit('land', { v: -this.vy }); this.vy = 0; } }
    else { this.air = false; this.y = gy; }
    for (let i = 0; i < 4; i++) { const w = this.wheel[i], t = this.air ? Math.max(g[i], this.y - .12) : g[i]; w.y = t + WHEEL_R; w.comp = t - this.y; }
    const tp = clamp(Math.atan2((g[0] + g[1] - g[2] - g[3]) / 2, BASE * 2), -.5, .5), tr = clamp(Math.atan2((g[1] + g[3] - g[0] - g[2]) / 2, TRACK * 2), -.5, .5); // 前高為正、右高為正
    const spring = (p, v, t, k, c) => { v += (k * (t - p) - c * v) * dt; return [p + v * dt, v]; };
    if (this.lastGy === undefined) { this.lastGy = gy; this.pitch = tp; this.roll = tr; }
    this.hv -= clamp((gy - this.lastGy) / dt, -3, 3) * .35 * clamp(dt * 12); this.heave -= clamp(gy - this.lastGy, -.1, .1) * .55; this.lastGy = gy;
    [this.heave, this.hv] = spring(this.heave, this.hv, 0, 190, 15); this.heave = clamp(this.heave, -.09, .1);
    [this.pitch, this.pv] = spring(this.pitch, this.pv, tp * .85 + clamp(this.accel * .012, -.12, .1), 150, 15); [this.roll, this.rv] = spring(this.roll, this.rv, tr * .8 - clamp(this.turn * this.speed * .012, -.08, .08), 150, 14);
    this.heave = Math.max(this.heave, gc + .02 - .115 - this.y);
    // 割台
    const reach = lerp(.42, .62, this.deck), cx = this.x + f[0] * reach, cz = this.z + f[1] * reach, out = sim._out ||= {}; out.area = out.mass = out.fl = 0;
    if (want && this.rpm > .3) { sim.veg.stamp(this.gx, this.gz, cx, cz, this.width / 2, this.yaw, this.y, out); this.load = clamp(this.load + out.mass * 3.2, 0, 1.2); this.bag = Math.min(1, this.bag + out.mass * .0022); }
    this.gx = cx; this.gz = cz; this.cutNow = out.mass; this.cutArea = out.area;
    const sun = sim.sunPower(this.x, this.z), dock = sim.dock;
    this.solar = sun * (this.idle > 1.2 ? .02 : .0035); this.battery = clamp(this.battery + dt * (this.solar + (this.idle > 1.2 && this.battery < .25 ? .012 : 0) + (dock ? .1 : 0) - .00018 - .00045 * clamp(this.speed / 3) - (want ? .0021 + .0016 * this.load : 0) - (this.watering ? .0006 : 0)));
    this.water = clamp(this.water + dt * (this.watering ? -.026 : dock ? .12 : .012 + .06 * sim.eco.rain + (this.nearRiver() ? .1 : 0)));
  }
  nearRiver() { return this.x > 104 && this.z < -10 && riverDist(this.x, this.z)[0] < 8; }
}
const ZP = new WeakMap();
function ZPOST(sim) { let a = ZP.get(sim); if (!a) { a = sim.zones.map(z => z.post); ZP.set(sim, a); } return a; }
