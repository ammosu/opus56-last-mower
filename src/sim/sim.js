// 整局模擬：固定 1/60 秒步進。輸入只有移動、割、灑水；輸出狀態與事件給畫面和聲音
import { clamp, lerp, smooth, RNG, damp } from './util.js';
import { buildWorld, spot, START, ZONES, openAt, EN, VN, DN, HALF, DC } from './world.js';
import { Veg } from './veg.js';
import { Eco } from './eco.js';
import { Robot } from './robot.js';
import { stepCare, newCare } from './care.js';
export const DT = 1 / 60;
export const WIDTHS = [1.1, 1.35, 1.6, 1.85, 2.1, 2.35, 2.6];
export class Sim {
  constructor(o = {}) {
    this.seed = o.seed ?? 7; this.W = o.world || buildWorld(this.seed); this.rng = RNG(this.seed * 977 + 5);
    this.zones = ZONES; this.veg = new Veg(this.W); this.eco = new Eco(this.W, this.veg); this.free = !!o.free;
    for (const c of this.W.cut) c.y = this.W.terrain(c.x, c.z);
    this.near = []; this.events = []; this.t = 0; this.acc = 0; this.ecoT = 0; this.robot = new Robot(this, START);
    this.orders = ZONES.map(() => ({ state: 'idle', prog: 0, reported: false, t: 0, warn: 0, power: true, facility: 0, facTarget: 0, gift: 0, seen: 0, mowT: 0 }));
    this.zone = 0; this.dock = false; this.dockT = 0; this.locked = false; this.ending = null; this.endT = 0; this.level = 0; this.gifts = 0; this.cutArea = 0; this.felled = 0; this.met = new Set(); this.msg = null; this.trail = []; this.trailT = 0; this.trailLen = 0; this.care = newCare(); this.cared = 0; this.stayT = 0; this.stayed = false;
    for (const g of this.W.gates) g.open = !g.objs.length;
    this.eco.tick(.01, this.robot.x, this.robot.z, 0, 0, 1);
  }
  emit(type, o = {}) { this.events.push({ type, ...o }); if (this.events.length > 400) this.events.splice(0, 200); }
  say(text, kind = 'order') { this.msg = { text, kind, t: this.t }; this.emit('say', { text, kind }); }
  sunPower(x, z) { const e = this.eco, d = clamp(Math.sin((e.tod - 5.6) / 13 * Math.PI)); const i = clamp(Math.floor((x + HALF) / DC), 0, DN - 1), j = clamp(Math.floor((z + HALF) / DC), 0, DN - 1); return d * (1 - .75 * e.haze) * (1 - .8 * e.storm) * (1 - .6 * this.W.shade[j * DN + i]); }
  update(dt, inp) {                                       // 給任意 dt，內部切成固定步
    this.acc += Math.min(dt, .25); let n = 0; while (this.acc >= DT - 1e-9) { this.step(inp); this.acc -= DT; n++; } return n;
  }
  step(inp) {
    const dt = DT, r = this.robot, W = this.W, e = this.eco; this.t += dt; this.veg.time = this.t;
    if (!((this.t * 60 | 0) % 12)) this.near = W.cut.filter(c => Math.hypot(c.x - r.x, c.z - r.z) < 7);
    if (this.ending) { this.endT += dt; inp = {}; }
    if (this.t < 4 && !this.free) inp = {};                 // 艙門還沒開
    r.update(dt, inp); this.cutArea += r.cutArea;
    this.cutObjects(dt); this.water(dt); this.gates(dt);
    const o = openAt(r.x, r.z); if (o && o.zone !== this.zone) { this.zone = o.zone; this.emit('zone', { zone: o.zone }); }
    stepCare(this, dt); this.order(dt); this.notices(dt);
    this.ecoT += dt; if (this.ecoT >= .25) {
      const noise = r.mowing ? (.55 + .45 * r.rpm) * (1 - .09 * this.gifts) : clamp(r.speed * .03);
      e.tick(this.ecoT, r.x, r.z, noise, this.zone, r.calm); this.veg.regrow(e.moist, this.free, e.bloom); this.ecoT = 0;
      if (e.storm > .6 && this.rng() < .035) this.emit('thunder', { d: this.rng.range(.3, 1) });
    }
    if (!this.freezeTime) { const q = e.tod; const rate = q > 19.2 && q < 22.5 ? .35 : q >= 22.5 || q < 4.6 ? 3 : 1; e.tod = (q + dt / 105 * rate) % 24; }
    this.trailT += dt; const lp = this.trail[this.trail.length - 1]; if (this.trailT > .4 && (!lp || Math.hypot(lp[0] - r.x, lp[1] - r.z) > .8)) { this.trail.push([+r.x.toFixed(2), +r.z.toFixed(2), r.mowing ? 1 : 0]); this.trailT = 0; if (this.trail.length > 9000) this.trail.splice(0, 1000); }
    if (!Number.isFinite(r.x + r.y + r.z + r.heave + r.pitch + r.battery)) throw new Error('機器人數值壞掉');
  }
  cutObjects(dt) {
    const r = this.robot; for (const c of this.near) {
      if (c.hp <= 0) { continue; }
      const d = Math.hypot(c.x - r.gx, c.z - r.gz), hit = r.mowing && r.rpm > .25 && d < c.r + r.width * .5 + .12 && Math.abs(c.y - r.y) < 1.2;
      if (!hit) { if (d > c.r + r.width * .5 + .45) c.pass = 0; c.shake = damp(c.shake || 0, 0, 5, dt); continue; }
      let k = dt * (1 + .22 * this.level) * (r.battery > .001 ? 1 : .5);
      if (c.type === 'sapling') { c.pass = (c.pass || 0) + k; if (c.pass > c.max * .36) k *= .16; }
      c.hp -= k; c.shake = 1; r.load = clamp(r.load + dt * 9, 0, 1); c.chop = (c.chop || 0) - dt;
      if (c.chop <= 0) { c.chop = .09; this.emit('chop', { kind: c.type, x: c.x, y: c.y, z: c.z, h: c.h }); }
      if (c.hp <= 0) this.fell(c);
    }
  }
  fell(c) {
    c.hp = 0; c.fellT = this.t; c.fdir = this.robot.yaw; this.felled++; const zq = openAt(c.x, c.z)?.zone ?? this.zone, Z = this.eco.z[zq];
    if (c.nest) { Z.bird = Math.max(0, Z.bird - .35); Z.trust *= .4; }
    if (c.type === 'root') { Z.objPenalty = Math.min(.45, (Z.objPenalty || 0) + .2); this.rootCut = (this.rootCut || 0) + 1; }
    if (c.type === 'shrub') Z.objPenalty = Math.min(.45, (Z.objPenalty || 0) + .015);
    if (c.type === 'flower') Z.butterfly *= .8;
    this.emit('fell', { kind: c.type, id: c.id, x: c.x, y: c.y, z: c.z, h: c.h, nest: !!c.nest });
  }
  water(dt) {
    const r = this.robot; if (!r.watering) return;
    const x = r.x + r.fwd[0] * 1.5, z = r.z + r.fwd[1] * 1.5; this.sprouted = (this.sprouted || 0) + this.veg.water(x, z, 1.5 + .12 * this.gifts, dt * .55);
    const e = this.eco, E = 614.4 / EN, k = clamp(Math.floor((z + HALF) / E), 0, EN - 1) * EN + clamp(Math.floor((x + HALF) / E), 0, EN - 1); e.moist[k] = clamp(e.moist[k] + dt * .075, 0, .92);
  }
  gates(dt) {
    const r = this.robot;
    for (const g of this.W.gates) {
      if (g.objs.length && !g.open && g.objs.some(o => o.hp <= 0)) { g.open = true; g.by = 'cut'; this.emit('gate', { id: g.id, by: 'cut' }); }
      if (!g.bridge || g.grown) { if (g.grown && g.bridge && g.bridge[0].grow < 1) for (const p of g.bridge) p.grow = Math.min(1, p.grow + dt / 2.5); continue; }
      let add = 0;
      if (g.water) { const w = spot(g.water, r.x, r.z); if (r.watering && Math.hypot(r.x + r.fwd[0] * 1.2 - w.x, r.z + r.fwd[1] * 1.2 - w.z) < w.r + 1) add = dt / 7; add += this.eco.rain * dt / 60; }
      else if (g.wait) { const w = spot(g.wait, r.x, r.z), near = Math.hypot(r.x - w.x, r.z - w.z) < w.r; g.calm = near && r.idle > .5 && !r.mowing ? (g.calm || 0) + dt : Math.max(0, (g.calm || 0) - dt * (r.mowing ? 4 : .5)); if (g.calm > g.wait.t * .45 && !g.deer) { g.deer = this.t; this.emit('guide', { id: g.id, x: w.x, z: w.z }); } add = g.calm > 0 && near && r.idle > .5 ? dt / g.wait.t : 0; }
      else { g.grown = true; continue; }
      for (const p of g.bridge) p.grow = clamp(p.grow + add);
      if (g.bridge[0].grow >= 1) { g.grown = true; g.by ||= g.water ? 'water' : 'wait'; for (const p of g.bridge) p.on = true; this.emit('gate', { id: g.id, by: g.by }); }
    }
    for (const d of this.W.dead) { const k = this.W.dead.indexOf(d); if (!this.met.has(k) && Math.hypot(d.x - r.x, d.z - r.z) < 6) { this.met.add(k); this.emit('met', { k, kind: d.kind }); } }
  }
  order(dt) {
    const r = this.robot; if (this.free) { this.dock = false; const p = ZONES.find(q => Math.hypot(q.post[0] - r.x, q.post[1] - r.z) < 1.7); this.dock = !!p; for (const O of this.orders) O.facility = damp(O.facility, .6, .1, dt); return; }
    const q = this.zone, O = this.orders[q], Z = ZONES[q], C = this.eco.z[q]; for (let i = 0; i < 6; i++) { const o = this.orders[i]; o.prog = clamp(this.veg.oCut[i] / (this.veg.oArea[i] * .96)); o.facility = damp(o.facility, o.facTarget, .5, dt); }
    if (O.state === 'idle') { O.seen += dt; if (O.seen > (q === 0 ? 9 : 3)) { O.state = 'active'; O.t = 0; this.say(`派工　清除 ${Z.code} ${Z.name}植被　達成率 ${Math.round(O.prog * 100)}%`); this.emit('order', { zone: q }); } }
    if (O.state === 'active') {
      O.t += dt; if (r.mowing && r.cutArea > 0) { O.mowT = 0; } else O.mowT += dt;
      if (O.prog < .6 && O.mowT > 80 && O.warn === 0) { O.warn = 1; this.say(`提醒　${Z.code} 進度停滯　達成率 ${Math.round(O.prog * 100)}%`, 'warn'); }
      if (O.prog < .6 && O.mowT > 160 && O.warn === 1) { O.warn = 2; O.power = false; this.say(`警告　${Z.code} 停止供電`, 'warn'); this.emit('poweroff', { zone: q }); }
      if (O.prog >= .6 && !O.told) { O.told = true; this.say(`${Z.code} 達成率 ${Math.round(O.prog * 100)}%　請至回報樁結案`, 'good'); }
    }
    const at = Math.hypot(Z.post[0] - r.x, Z.post[1] - r.z) < 1.5 && !r.mowing && r.speed < .8; this.dock = at && O.power; this.dockT = at ? this.dockT + dt : 0;
    if (at && this.dockT > 1.4 && O.state !== 'idle' && (!O.reported || (O.prog >= .6 && !O.done) || (q === 5 && this.finalT === undefined && this.orders.filter(o => o.reported).length >= 4))) this.report(q);
    if (this.finalT !== undefined && !this.ending) { this.finalT += dt; if (this.finalT > 5) this.finish(); }
  }
  // 中樞的旁白只陳述，不評價。第三次回報之後：0417 自己也到期了
  notices(dt) {
    if (this.free || this.ending) return; const n = this.orders.filter(o => o.reported).length, r = this.robot;
    if (this.logT > 0 && (this.logT -= dt) <= 0) this.say(`紀錄　0417 執行未派工事項　第 ${this.logN} 件`, 'warn');
    if (n >= 3 && !this.expired) { this.expT = (this.expT || 0) + dt; if (this.expT > 7.5) { this.expired = true; this.say('通知　0417 服役期滿　F-0 回報後停機回收', 'warn'); this.emit('expired'); } }
    // 最後的選擇：到樁上回報停機，或不回報、留在自己種的樹苗旁邊
    const at = this.canStay() && r.speed < .4 && !r.mowing && Math.hypot(r.x - this.stayAt[0], r.z - this.stayAt[1]) < 3.6; this.stayT = at ? this.stayT + dt : Math.max(0, this.stayT - dt * 2); if (this.stayT > 6 && this.finalT === undefined) { this.stayed = true; this.finalT = 1.5; this.say('紀錄　0417 未報到', 'warn'); }
  }
  canStay() { if (this.zone !== 5 || this.finalT !== undefined || !this.care[5].done || this.orders.filter(o => o.reported).length < 4) return false; if (!this.stayAt) { const P = this.W.care[5].pts.slice(0, this.care[5].n || 1); const x0 = P.reduce((a, p) => a + p.x, 0) / P.length, z0 = P.reduce((a, p) => a + p.z, 0) / P.length; let best = -1; /* 樹苗之間最空的那一點 */ for (let k = 0; k < 40; k++) { const a = k * 2.4, d = .4 * Math.sqrt(k), x = x0 + Math.sin(a) * d, z = z0 + Math.cos(a) * d, v = Math.min(1.3, ...P.map(p => Math.hypot(p.x - x, p.z - z))) - d * .05; if (v > best) { best = v; this.stayAt = [x, z]; } } } return true; }
  report(q) {
    const O = this.orders[q], Z = ZONES[q], p = Math.round(O.prog * 100); O.reported = true; const nRep = this.orders.filter(o => o.reported).length;
    if (O.prog >= .6) { O.done = true; O.state = 'done'; O.power = true; O.facTarget = 1; this.level++; this.robot.width = WIDTHS[this.level]; this.robot.level = this.level; this.robot.bag = 0; this.say(`${Z.code} 達成率 ${p}%　結案　恢復${['街燈', '校園廣播', '噴泉', '磁浮電車', '水門', '全市照明'][q]}`, 'good'); this.emit('done', { zone: q }); }
    else { O.power = O.prog > .25; this.say(q === 5 && nRep > 4 ? `${Z.code} 達成率 ${p}%　0417 停機` : `${Z.code} 達成率 ${p}%　未達標${O.power ? '' : '　停止供電'}`, 'warn'); this.emit('refused', { zone: q }); }
    if (q === 5) { if (nRep >= 4) { this.finalT = 0; } else this.pendingFinal = true; }
    if (this.pendingFinal && nRep >= 4 && this.finalT === undefined && q === 5) this.finalT = 0;
  }
  metrics() {
    const ord = this.orders.reduce((s, o) => s + Math.min(1, o.prog / .6), 0) / 6, rep = this.orders.map((o, i) => [o, this.eco.z[i]]).filter(a => a[0].reported), life = rep.length ? rep.reduce((s, a) => s + a[1].life, 0) / rep.length : this.eco.z[0].life;
    const seen = rep.length ? rep.reduce((s, a) => s + Math.min(1, a[0].prog / .6), 0) / rep.length : 0; return { ord, life, seen, reported: rep.length };
  }
  classify() { const m = this.metrics(); return m.seen >= .75 && m.life < .5 ? 'silent' : m.seen <= .2 && m.life > .5 ? 'forest' : m.life >= .42 ? 'garden' : 'silent'; }
  finish(force) { this.ending = force || this.classify(); this.endT = 0; this.locked = true; this.emit('ending', { kind: this.ending, ...this.metrics() }); }
  // ── 存檔 ──
  state() {
    const r = this.robot, e = this.eco, a = f => Array.from(f, v => +v.toFixed(4));
    return { v: 1, seed: this.seed, free: this.free, t: this.t, zone: this.zone, rng: this.rng.get(), level: this.level, gifts: this.gifts, felled: this.felled, met: [...this.met], ending: this.ending, rootCut: this.rootCut || 0, finalT: this.finalT, cutArea: this.cutArea, care: this.care, cared: this.cared, expired: !!this.expired, expT: this.expT || 0, stayT: this.stayT, stayed: this.stayed, logT: this.logT || 0, logN: this.logN || 0,
      robot: { x: r.x, y: r.y, z: r.z, yaw: r.yaw, battery: r.battery, water: r.water, bag: r.bag, travel: r.travel, speed: r.speed, turn: r.turn, deck: r.deck, rpm: r.rpm, load: r.load, vy: r.vy, air: r.air, idle: r.idle, calm: r.calm, accel: r.accel, heave: r.heave, hv: r.hv, pitch: r.pitch, pv: r.pv, roll: r.roll, rv: r.rv, lastGy: r.lastGy, gx: r.gx, gz: r.gz, blocked: r.blocked }, acc: this.acc, ecoT: this.ecoT, dockT: this.dockT, trailT: this.trailT,
      orders: this.orders, cut: this.W.cut.map(c => +c.hp.toFixed(3)), push: this.W.push.map(p => [p.x, p.z]), gates: this.W.gates.map(g => ({ open: g.open, grown: !!g.grown, grow: g.bridge ? g.bridge[0].grow ?? 1 : 0, by: g.by })),
      eco: { tod: e.tod, day: e.day, storm: e.storm, rain: e.rain, wet: e.wet, z: e.z, moist: a(e.moist), heat: a(e.heat), dust: a(e.dust), bloom: a(e.bloom), heal: e.heal, gale: e.gale, wat: [...this.veg.eWater].flatMap((v, i) => v > 0 ? [i, +v.toFixed(3)] : []) }, trail: this.trail };
  }
  restore(s, S) {
    const r = this.robot, e = this.eco; Object.assign(this, { t: s.t, zone: s.zone, level: s.level, gifts: s.gifts, felled: s.felled, ending: s.ending, rootCut: s.rootCut, finalT: s.finalT, free: s.free, cutArea: s.cutArea }); this.care = s.care ? s.care.map(k => ({ ...k, p: [...k.p] })) : newCare(); Object.assign(this, { cared: s.cared || 0, expired: !!s.expired, expT: s.expT || 0, stayT: s.stayT || 0, stayed: !!s.stayed, logT: s.logT || 0, logN: s.logN || 0 }); this.crumb = []; this.stayAt = null; this.rng.set(s.rng); this.met = new Set(s.met); this.trail = s.trail || [];
    Object.assign(r, s.robot); this.acc = s.acc || 0; this.ecoT = s.ecoT || 0; this.dockT = s.dockT || 0; this.trailT = s.trailT || 0; r.gx ??= r.x; r.gz ??= r.z; r.fwd = [Math.sin(r.yaw), Math.cos(r.yaw)]; r.width = WIDTHS[this.level]; r.level = this.level; this.near = this.W.cut.filter(c => Math.hypot(c.x - r.x, c.z - r.z) < 7);
    this.orders = s.orders.map(o => ({ ...o })); s.cut.forEach((h, i) => { this.W.cut[i].hp = h; if (h <= 0) this.W.cut[i].fellT = -99; }); s.push.forEach((p, i) => { this.W.push[i].x = p[0]; this.W.push[i].z = p[1]; });
    s.gates.forEach((g, i) => { const G = this.W.gates[i]; G.open = g.open; G.grown = g.grown; G.by = g.by; if (G.bridge) for (const p of G.bridge) { if (p.grow !== undefined) { p.grow = g.grow; p.on = g.grown; } } });
    Object.assign(e, { tod: s.eco.tod, day: s.eco.day, storm: s.eco.storm, rain: s.eco.rain, wet: s.eco.wet }); e.z = s.eco.z.map(z => ({ ...z, worn: z.worn || 0 })); e.moist.set(s.eco.moist); e.heat.set(s.eco.heat); e.dust.set(s.eco.dust); s.eco.bloom ? e.bloom.set(s.eco.bloom) : e.bloom.fill(0); e.heal = s.eco.heal || 0; e.gale = s.eco.gale || 0; this.veg.eWater.fill(0); if (s.eco.wat) for (let i = 0; i < s.eco.wat.length; i += 2) this.veg.eWater[s.eco.wat[i]] = s.eco.wat[i + 1];
    if (S) { this.veg.S.set(S); const c = this.veg.recount(); for (const k in c) if (typeof c[k] === 'number') this.veg[k] = c[k]; else this.veg[k].set(c[k]); this.veg.touched = new Set(); c.eCut.forEach((v, i) => v > 0 && this.veg.touched.add(i)); this.veg.dirty = [0, VN - 1, 0, VN - 1]; this.veg.time = this.t; }
  }
}
const pipe = async (u8, S) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(S)).arrayBuffer());
export const pack = u8 => pipe(u8, new CompressionStream('deflate-raw'));
export const unpack = u8 => pipe(u8, new DecompressionStream('deflate-raw'));
