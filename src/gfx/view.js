// 畫面總管：場景、鏡頭、每格更新與繪製順序
import * as THREE from 'three';
import { U, noiseTex, Shadows } from './core.js';
import { applySky, makeSky, sunVis } from './sky.js';
import { setupMaps, updateMaps, uploadState, makeGround } from './ground.js';
import { makePlants } from './plants.js';
import { Post } from './post.js';
import { makeCity } from './city.js';
import { makeTrees } from './trees.js';
import { makeRobot } from './robotmodel.js';
import { makeCare } from './care.js';
import { makeRoute } from './route.js';
import { target as careTarget } from '../sim/care.js';
import { makeProps } from './props.js';
import { makeAnimals } from './animals.js';
import { makeFx } from './fx.js';
import { makeWater } from './water.js';
import { clamp, damp, lerp, smooth, wrapPi } from '../sim/util.js';
export const QUALITY = { high: { ms: 4, far: 1, den: 1, sh: 4096, scale: 1 }, mid: { ms: 2, far: .72, den: .55, sh: 2048, scale: .85 }, low: { ms: 0, far: .42, den: .24, sh: 2048, scale: .62 } };
// 自動降級階梯：先縮短植被距離（三角形），再關特效與抗鋸齒，最後才降解析度
const STEPS = [{}, { far: .8, den: .72 }, { far: .62, den: .5, ao: 0 }, { far: .5, den: .36, ao: 0, vol: 0, ms: 2 }, { far: .45, den: .3, ao: 0, vol: 0, ms: 0, scale: .85 }, { far: .4, den: .25, ao: 0, vol: 0, ms: 0, scale: .7 }];
export class Governor { // 只看實際每格間隔；撐不住就降一階，穩定很久才試著升回，升了又掉就不再升
  constructor(view, fit) { this.v = view; this.fit = fit; this.clear(); }
  clear() { this.lv = 0; this.ema = 16.7; this.bad = this.good = 0; this.warm = 4; this.lock = this.ref = this.cap = 0; }
  apply(n) { this.lv = n; const b = QUALITY[this.v.qname], s = STEPS[n], q = this.v.q; const ms = Math.min(b.ms, s.ms ?? 9), sc = b.scale * (s.scale ?? 1), re = ms !== q.ms || sc !== q.scale; q.far = b.far * (s.far ?? 1); q.den = Math.max(.16, b.den * (s.den ?? 1)); q.ms = ms; q.scale = sc; this.v.post.look.ao = s.ao ?? 1; this.v.post.look.vol = s.vol ?? 1; if (re) this.fit(); this.bad = this.good = 0; this.warm = 1.5; this.ema = 16.7; }
  // 一路降到底還是沒變快，代表是系統鎖幀（省電模式、30 Hz 螢幕），不是畫不動：退回原來的畫質；之後比鎖住的還慢才再降
  go(n) { this.apply(n); this.onlv?.(n); }
  tick(ms) { if (ms > 400) return; const dt = ms / 1000; if (this.warm > 0) { this.warm -= dt; return; } this.ema += (ms - this.ema) * Math.min(1, dt * 1.6); if (this.ema > (this.cap ? this.cap * 1.25 : 21.5)) { this.bad += dt; this.good = 0; } else { this.bad = Math.max(0, this.bad - dt); if (this.ema < 17.4) this.good += dt; } if (this.bad > 2 && this.lv < STEPS.length - 1) { if (this.up) { this.lock = 1; this.up = 0; } if (!this.ref) { this.ref = this.ema; this.from = this.lv; this.cap = 0; } this.go(this.lv + 1); } else if (this.bad > 2 && this.ref && !this.cap) { const c = this.ema; if (c > this.ref * .92) { this.cap = c; this.lock = 1; this.ref = 0; this.go(this.from); } this.bad = 0; } else if (this.good > 25 && this.lv > 0 && !this.lock) { this.up = 1; this.ref = 0; this.go(this.lv - 1); } }
}
export class View {
  constructor(canvas, sim, q = 'high') {
    this.sim = sim; this.q = { ...QUALITY[q] }; this.qname = q;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }); r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.info.autoReset = false; r.setPixelRatio(1);
    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = true; this.cam = new THREE.PerspectiveCamera(56, 1, .07, 2600); this.fr = new THREE.Frustum(); this.pm = new THREE.Matrix4();
    U.uNoise.value = noiseTex(256); setupMaps(sim); this.sh = new Shadows(this.q.sh); this.post = new Post(r);
    const add = o => { this.scene.add(o); return o; };
    this.sky = add(makeSky()); this.ground = add(makeGround()); this.plants = add(makePlants()); this.plants.userData.init(sim.W);
    this.city = add(makeCity(sim)); this.trees = add(makeTrees(sim)); this.robot = add(makeRobot(sim)); this.props = add(makeProps(sim)); this.animals = add(makeAnimals(sim)); this.fx = add(makeFx(sim)); this.water = add(makeWater(sim)); this.care = add(makeCare(sim)); this.care.userData.update({ dt: 0, time: 0, view: this }); this.route = add(makeRoute(sim));
    this.casters = []; this.collect(); this.yaw = sim.robot.yaw; this.pitch = -.06; this.shake = 0; this.cp = new THREE.Vector3(); this.ct = new THREE.Vector3(); this.ecoT = 9; this.free = null; this.first = true; this.time = 0; this.dist = 2.5; this.stats = {}; this.fov = 56;
  }
  collect() { this.scene.traverse(m => { if (m.isMesh && m.material?.userData?.depth && !m.userData.noCast) { this.casters.push(m); const c = m.userData.cas ?? 15; for (let i = 0; i < 4; i++) if (c >> i & 1 && m.layers.mask !== 6) m.layers.enable(i + 1); } }); }
  resize(w, h, ratio = 1) { const s = this.q.scale * ratio, W = Math.max(16, Math.round(w * s)), H = Math.max(16, Math.round(h * s)); this.r.setSize(W, H, false); this.post.setSize(W, H, this.q.ms); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.W = W; this.H = H; }
  setQuality(n) { this.q = { ...QUALITY[n] }; this.qname = n; }
  // 這一區恢復的東西在哪：噴泉、電車、溪上的水門，其餘看最合適的一盞街燈
  show(q) { const R = this.sim.robot, L = (this.props.userData.lamps || []).filter(l => l[0] === q).map(l => [l[1], l[2], Math.abs(Math.hypot(l[1] - R.x, l[2] - R.z) - 13)]).sort((a, b) => a[2] - b[2])[0], P = q === 2 ? [144, 95, .12, -.06] : q === 3 ? [clamp(R.x - 20, -180, 80), -54, 0, .16] : L ? [L[0], L[1], .2, .10] : null; if (P) { this.showP = P; this.showT = 5.5; } }
  camera(dt) {
    const R = this.sim.robot, W = this.sim.W, c = this.cam;
    if (this.free) { const f = this.free; c.position.set(...f.p); c.fov = f.fov || 50; c.up.set(0, 1, 0); c.lookAt(...f.t); c.updateProjectionMatrix(); this.post.look.focus = f.focus || 4; this.post.look.dof = f.dof ?? .6; return; }
    const mw = this.mw = this.first ? (R.mowing ? 1 : 0) : damp(this.mw ?? 0, R.mowing ? 1 : 0, R.mowing ? 2.4 : 1.1, dt), off = mw * (c.aspect < 1 ? .16 : .52); // 割草時鏡頭抬高、偏右，看得到刀盤前緣正在切
    // 停下來做小事時，鏡頭慢慢繞到側邊，把機器人和手上的事一起放進畫面；玩家自己轉過鏡頭就先不動
    const S = this.sim, D = (a, b) => Math.hypot(a - R.x, b - R.z); if (Math.abs(this.yaw - (this.yawL ?? this.yaw)) > .002) this.lookT = this.time; /* 結案：設施亮起來的那幾秒，鏡頭轉過去看 */
    if (this.showT > 0) { this.showT -= dt; const p = this.showP; if (R.speed > 1.2 || R.mowing || S.ending) this.showT = 0; else if (this.time - (this.lookT ?? -9) > .5) { this.yaw += wrapPi(Math.atan2(p[0] - R.x, p[1] - R.z) + p[2] - this.yaw) * (1 - Math.exp(-2 * dt)); this.pitch = damp(this.pitch, p[3], 2, dt); } }
    const cg0 = S.free || S.ending ? null : S.canStay() ? { x: S.stayAt[0], z: S.stayAt[1] } : careTarget(S, S.zone);
    if (cg0 && D(cg0.x, cg0.z) < 4.2 && R.idle > .3 && !R.mowing && (R.speed < .3)) { if (!this.cg) this.cs = Math.sign(wrapPi(this.yaw - Math.atan2(cg0.x - R.x, cg0.z - R.z))) || 1; this.cg = { x: cg0.x, z: cg0.z }; } else if (this.cg && (R.speed > .5 || R.mowing || S.ending || D(this.cg.x, this.cg.z) > 5)) this.cg = null;
    this.cw = this.first ? 0 : damp(this.cw ?? 0, this.cg ? 1 : 0, this.cg ? 1.7 : 3, dt); if (this.cg) { this.cl = [(this.cg.x - R.x) * .5, (this.cg.z - R.z) * .5]; if (this.time - (this.lookT ?? -9) > .8) this.yaw += wrapPi(Math.atan2(this.cg.x - R.x, this.cg.z - R.z) + this.cs * .85 - this.yaw) * (1 - Math.exp(-1.5 * dt)); } this.yawL = this.yaw; const cl = this.cl || [0, 0];
    const port = c.aspect < 1, d0 = this.dist * (port ? 1.35 : 1) + mw * .25 + this.cw * (this.cg ? this.cx = Math.max(-.35, (D(this.cg.x, this.cg.z) - 1.9) * .95) : this.cx || 0), cp = Math.cos(this.pitch), dir = [Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp];
    const bob = R.heave * .3, tx = R.x - Math.cos(this.yaw) * off + cl[0] * this.cw, ty = R.y + .72 + bob - .12 * this.cw, tz = R.z + Math.sin(this.yaw) * off + cl[1] * this.cw; let d = d0;
    for (let k = 1; k <= 10; k++) { const s = d0 * k / 10, x = tx - dir[0] * s, z = tz - dir[2] * s, y = ty + .36 - dir[1] * s, cell = W.cell(x, z).b; if (cell && cell.some(b => y > b.y0 && y < b.y1 && Math.abs(x - b.x) < b.hw + .22 && Math.abs(z - b.z) < b.hd + .22)) { d = Math.max(.75, s - d0 / 10); break; } }
    this.cd = this.first ? d : d < (this.cd ?? d) ? damp(this.cd, d, 18, dt) : damp(this.cd, d, 3, dt); const x = tx - dir[0] * this.cd, z = tz - dir[2] * this.cd; let y = ty + .36 + mw * .62 - dir[1] * this.cd; const g = W.ground(x, z, R.y + 1, false); y = Math.max(y, g + .32);
    const p = new THREE.Vector3(x, y, z), t = new THREE.Vector3(tx + dir[0] * 3, ty + .12 - mw * .26 + dir[1] * 3, tz + dir[2] * 3); if (this.first) { this.cp.copy(p); this.ct.copy(t); this.first = false; } this.cp.lerp(p, 1 - Math.exp(-13 * dt)); this.ct.lerp(t, 1 - Math.exp(-16 * dt));
    c.position.copy(this.cp); const sk = this.shake; if (sk > .001) { c.position.x += Math.sin(this.time * 61) * sk * .01; c.position.y += Math.sin(this.time * 53 + 1) * sk * .01; } c.up.set(0, 1, 0); c.lookAt(this.ct); const fv = (port ? 66 : 56) + R.speed * .9; this.fov = damp(this.fov, fv, 3, dt || .016); c.fov = this.fov; c.updateProjectionMatrix(); this.post.look.focus = Math.max(1, this.cp.distanceTo(new THREE.Vector3(R.x, R.y + .5, R.z))); this.post.look.dof = 1;
  }
  update(dt) {
    const sim = this.sim, R = sim.robot; this.time += dt; U.uTime.value = this.time; U.uQk.value = this.q.den; this.shake = damp(this.shake, R.mowing ? .25 + R.load * .6 : 0, 8, dt); this.camera(dt);
    this.visT = (this.visT ?? 9) + dt; if (this.visT > .2 || !dt || this.first2 === undefined) { this.visT = 0; const c = this.cam ?? this.camera, d = c.getWorldDirection(this._d ??= new THREE.Vector3()); this.vis = this.aerial ? 1 : sunVis(sim.W, c.position.x + d.x * 9, Math.min(c.position.y, sim.robot.y + 3), c.position.z + d.z * 9); } const sk = applySky(sim.eco, dt, this.vis); this.ex = this.first2 === undefined || !dt ? sk.exposure : damp(this.ex, sk.exposure, 1.5, dt); this.first2 = 1; this.post.look.auto = this.ex; this.ecoT += dt; if (this.ecoT > .25) { updateMaps(sim); this.ecoT = 0; } uploadState(sim);
    if (this.aerial && this.free) { const k = 1 - this.aerial * .94; U.uFog.value.x *= k * k; U.uFog.value.z *= k * k; } else this.aerial = 0;
    const c = this.cam; c.updateMatrixWorld(); U.uCam.value.copy(c.position); U.uRobot.value.set(R.x, R.y, R.z, .5); U.uDeck.value.set(R.gx, R.gz, R.fwd[0], R.fwd[1]); U.uDeckP.value.set(R.width / 2, R.deck * R.rpm, Math.min(1, R.load), this.sim.veg.time); { /* 壓痕：走過的草順著方向倒，約 5 秒站回來，帶一點回彈 */ const T = this.trail || (this.trail = []), q = T[0]; if (q && Math.hypot(R.x - q.x, R.z - q.z) > 4) T.length = 0; if (!R.air && (!T[0] || Math.hypot(R.x - T[0].x, R.z - T[0].z) > .42)) { const l = T[0] ? Math.hypot(R.x - T[0].x, R.z - T[0].z) || 1 : 1; T.unshift({ x: R.x, z: R.z, t: this.time, a: T[0] ? Math.atan2((R.x - T[0].x) / l, (R.z - T[0].z) / l) : R.yaw }); if (T.length > 10) T.length = 10; } U.uTrail.value.forEach((v, i) => { const e = T[i]; if (!e) return v.set(0, 0, 0, 0); const g = Math.max(0, this.time - e.t); v.set(e.x, e.z, Math.exp(-g * .42) * Math.min(1, g * 3) * (1 - i / 11) + .10 * Math.sin(g * 8.5) * Math.exp(-g * .8), e.a); }); } U.uSeg.value.set(c.position.x, c.position.z, lerp(c.position.x, R.x, .8), lerp(c.position.z, R.z, .8)); if (this.free && !this.free.part) U.uSeg.value.set(9999, 9999, 9999, 9998);
    U.uLamp.value = damp(U.uLamp.value, smooth(.35, .8, sim.eco.night()) * (R.battery > .02 ? 1 : .2), 2, dt);
    this.pm.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); this.fr.setFromProjectionMatrix(this.pm);
    this.ground.userData.update(c.position, this.fr); this.plants.userData.update(c.position, this.fr, this.q.far); const ctx = { dt, time: this.time, cam: c, fr: this.fr, far: this.q.far, view: this };
    for (const g of [this.city, this.trees, this.robot, this.props, this.animals, this.fx, this.water, this.care]) g.userData.update?.(ctx);
  }
  begin(k) { const T = this.timer; if (!T) return; const q = T.gl.createQuery(); T.gl.beginQuery(T.ext.TIME_ELAPSED_EXT, q); T.q.push([k, q]); }
  end() { const T = this.timer; if (T) T.gl.endQuery(T.ext.TIME_ELAPSED_EXT); }
  pollTimer() { const T = this.timer; if (!T) return; T.q = T.q.filter(([k, q]) => { if (!T.gl.getQueryParameter(q, T.gl.QUERY_RESULT_AVAILABLE)) return true; T.R[k].push(T.gl.getQueryParameter(q, T.gl.QUERY_RESULT) / 1e6); T.gl.deleteQuery(q); return false; }); }
  render(target = null) {
    const r = this.r, c = this.cam; r.info.reset(); const dir = new THREE.Vector3(); c.getWorldDirection(dir); dir.y = 0; dir.normalize(); const f = this.free ? c.position : new THREE.Vector3(this.sim.robot.x, this.sim.robot.y, this.sim.robot.z);
    this.sh.force = this.forceSh && !this.timer; this.begin('shadow'); this.sh.render(r, this.scene, this.casters, f, dir); this.end(); const a = r.info.render.triangles, ac = r.info.render.calls;
    this.begin('main'); r.setRenderTarget(this.post.hdr); r.setClearColor(0, 1); r.clear(); r.render(this.scene, c); this.end(); this.stats = { shadowTri: a, tri: r.info.render.triangles - a, shadowCalls: ac, calls: r.info.render.calls - ac }; this.begin('post'); this.post.render(c, target); this.end();
  }
}
