// 入口：網址參數、主迴圈、逐格步進介面
import * as THREE from 'three';
import { Sim } from './sim/sim.js';
import { Bot } from './sim/bot.js';
import { View, Governor } from './gfx/view.js';
import { ZONES } from './sim/world.js';
import { Input } from './input.js';
import { UI } from './ui/ui.js';
import { SHOTS } from './shots.js';
import { Cinema } from './cinema.js';
import { Audio } from './audio/audio.js';
import { pack, unpack } from './sim/sim.js';
const P = new URLSearchParams(location.search), num = (k, d) => P.has(k) ? +P.get(k) : d, manual = P.has('manual') || P.has('shot') || P.has('autoplay');
const canvas = document.querySelector('canvas') || document.body.appendChild(document.createElement('canvas'));
const mobile = matchMedia('(pointer:coarse)').matches, t0 = performance.now();
// 偏好設定記在 localStorage（自動測試不讀，才會每次一樣）
const pref = { get(k) { try { return manual ? null : localStorage.getItem('lm-' + k); } catch { return null; } }, set(k, v) { try { if (!manual) localStorage.setItem('lm-' + k, v); } catch { } } };
const sim = new Sim({ seed: num('seed', 7), free: P.has('free') });
const view = new View(canvas, sim, P.get('q') || (['high', 'mid', 'low'].includes(pref.get('q')) ? pref.get('q') : mobile ? 'low' : 'high')), input = new Input(canvas, view), ui = new UI(sim, view, input);
const fit = () => view.resize(innerWidth, innerHeight, manual ? 1 : Math.min(devicePixelRatio || 1, 1.5)); addEventListener('resize', fit); fit();
const audio = new Audio(sim); let bot = null; const G = window.__game = {
  three: THREE.REVISION, THREE, sim, view, input, ui, ready: false,
  step(dt = 1 / 60, draw = true) { let inp = G.drv || (bot ? bot.input() : input.read(dt)); if (G.photo) { input.read(dt, true); G.photoMove(dt); view.update(0); ui.update(dt); if (draw) view.render(); return; } if (G.freezePlay) inp = {}; G.inp = inp; if (dt > 0) sim.update(dt, inp); input.feel(sim.robot, dt, sim.events); flush(dt); cine.update(dt); view.update(dt); ui.update(dt); G.sound(dt); if (draw) view.render(); },
  sound(dt, A = G.audio) { A.scene.air = view.aerial && view.free ? view.aerial : 0; A.scene.intro = cine.mode === 'intro' && sim.t < 4.2; A.scene.kind = view.fx.userData.st.kind?.k; A.scene.tram = view.props.userData.tram?.position.x ?? null; A.update(dt); },
  run(sec, h = 1 / 60) { for (let t = 0; t < sec - 1e-6; t += h) { const inp = bot ? bot.input() : input.read(h); sim.step(inp); } flush(0); },
  tickUI(dt) { flush(dt); cine.update(dt); view.update(dt); ui.update(dt); },
  bot(mode) { bot = mode ? new Bot(sim, mode) : null; return bot; },
  place(x, z, yaw = sim.robot.yaw, y) { const r = sim.robot; r.x = r.gx = x; r.z = r.gz = z; r.yaw = yaw; r.fwd = [Math.sin(yaw), Math.cos(yaw)]; r.y = y ?? sim.W.ground(x, z, 1e9); r.lastGy = undefined; r.speed = 0; r.air = false; view.yaw = yaw; view.first = true; for (let i = 0; i < 30; i++) sim.step({}); view.first = true; },
  eco(q, c) { for (const i of q === 'all' ? [0, 1, 2, 3, 4, 5] : [q]) G.mowFrac(i, 1 - c); for (let i = 0; i < 400; i++) sim.eco.tick(.5, sim.robot.x, sim.robot.z, 0, sim.zone, .6); view.ecoT = 9; },
  mowFrac(q, f) { const o = ZONES[q].order, v = sim.veg, out = {}; const cy = sim.W.terrain((o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2); if (f <= 0) return; const m = 1, w = 1.1; let k = 0; const x0 = o.x0 - 6 * (f > .95), x1 = o.x1 + 6 * (f > .95), n = Math.ceil((x1 - x0) / w * Math.min(1, f)); for (let i = 0; i < n; i++) { const x = x0 + (i + .5) * w; for (let z = o.z0; z < o.z1; z += 1) { v.stamp(x, z, x, z + 1, .56, i % 2 ? 0 : Math.PI, sim.W.terrain(x, z), out); } } },
  // 分段 GPU 計時（毫秒，取中位數）：陰影／主場景／後製，外加整格 CPU 時間
  async perf(n = 40) { const gl = view.r.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), R = { shadow: [], main: [], post: [], cpu: [] }; view.timer = ext ? { ext, gl, R, q: [] } : null; for (let i = 0; i < n; i++) { const t = performance.now(); G.step(1 / 60); R.cpu.push(performance.now() - t); await new Promise(r => requestAnimationFrame(r)); view.pollTimer(); } for (let i = 0; i < 20 && view.timer?.q.length; i++) { await new Promise(r => setTimeout(r, 16)); view.pollTimer(); } view.timer = null; const med = a => a.length ? +a.slice().sort((x, y) => x - y)[a.length >> 1].toFixed(2) : null; return { ...Object.fromEntries(Object.entries(R).map(([k, v]) => [k, med(v)])), n: R.main.length }; },
  shotNames: () => Object.keys(SHOTS),
  fit, async shot(n) { fit(); G.reset(); view.first2 = undefined; view.forceSh = true; await SHOTS[n](G); for (let i = 0; i < 4; i++) G.step(1 / 60); },
  reset() { view.route.visible = false; sim.restore(JSON.parse(G.init)); const S = sim.veg.S; for (let i = 0; i < S.length; i += 4) { S[i] = 255; S[i + 1] = S[i + 2] = S[i + 3] = 0; } sim.restore(JSON.parse(G.init), S.slice()); bot = null; G.drv = null; view.free = null; view.first = true; view.pitch = -.06; view.dist = 2.5; view.time = 100; delete sim.eco.forceStorm; delete sim.eco.lightTod; cine.mode = null; cine.cut = cine.card = cine.end = false; ui.cine = false; ui.card('', ''); view.post.look.fade = 0; view.post.look.exposure = view.post.look.sat = 1; view.post.look.vig = 1; view.robot.userData.st.close = 0; view.robot.userData.st.glow = 1; sim.locked = false; sim.t = 20; sim.endT = 0; sim.freezeTime = true; ui.reset?.(); for (const g of [view.robot, view.animals, view.fx, view.props]) g.userData.reset?.(); },
  stats: () => ({ ...view.stats, plants: view.plants.userData.tris, W: view.W, H: view.H }),
};
const cine = G.cine = new Cinema(G); G.audio = audio; G.gov = new Governor(view, fit); ui.bind(G);
Object.assign(G, {
  music: pref.get('mus') !== '0', muted: false, vol: [1, .55, .28, 0].includes(+(pref.get('vol') ?? 1)) ? +(pref.get('vol') ?? 1) : 1, mute() { G.muted = !G.muted; audio.setMute(G.muted); }, toggleMusic() { G.music = !G.music; audio.setMusic(G.music); pref.set('mus', G.music ? 1 : 0); },
  cycleVol() { const o = [1, .55, .28, 0]; G.vol = G.muted ? 1 : o[(o.indexOf(G.vol) + 1) % 4]; G.muted = false; audio.setVol(G.vol); pref.set('vol', G.vol); },
  cycleQuality() { const o = ['high', 'mid', 'low'], n = o[(o.indexOf(view.qname) + 1) % 3]; view.setQuality(n); pref.set('q', n); pref.set('lv', 0); G.gov.clear(); G.gov.apply(0); fit(); }, go(q) { location.search = q; },
  async restart() { G.wiped = true; await store('del'); location.search = ''; },
  freezePhoto(on) { G.photo = on; if (on) { const c = view.cam, d = c.getWorldDirection(new THREE.Vector3()); G.ph = { p: c.position.toArray(), yaw: Math.atan2(d.x, d.z), pitch: Math.asin(d.y), fov: 45, tod: sim.eco.tod }; view.yaw = G.ph.yaw; view.pitch = G.ph.pitch; } else { view.free = null; sim.eco.tod = G.ph?.tod ?? sim.eco.tod; } },
  photoMove(dt) { const P = G.ph, k = input.k, y = view.yaw, pt = view.pitch, s = (k.ShiftLeft ? 5 : 1.6) * dt, f = input.ay || 0, r = input.ax || 0, u = (k.KeyE ? 1 : 0) - (k.KeyQ ? 1 : 0), R = sim.robot; const q = [P.p[0] + (Math.sin(y) * f - Math.cos(y) * r) * s, P.p[1] + u * s + Math.sin(pt) * f * s, P.p[2] + (Math.cos(y) * f + Math.sin(y) * r) * s]; if (Math.hypot(q[0] - R.x, q[2] - R.z) < 14) { P.p[0] = q[0]; P.p[2] = q[2]; } P.p[1] = Math.max(sim.W.ground(P.p[0], P.p[2], R.y + 1, false) + .12, Math.min(R.y + 9, q[1])); const c = Math.cos(pt); view.free = { p: P.p, t: [P.p[0] + Math.sin(y) * c, P.p[1] + Math.sin(pt), P.p[2] + Math.cos(y) * c], fov: 45, focus: Math.hypot(P.p[0] - R.x, P.p[1] - R.y - .5, P.p[2] - R.z), dof: 1, part: true }; },
  afterEnding() { ui.black = 0; view.route.visible = false; view.post.look.exposure = view.post.look.sat = 1; sim.ending = null; sim.locked = false; sim.freezeTime = false; sim.finalT = undefined; sim.free = true; sim.pendingFinal = false; delete sim.eco.forceStorm; delete sim.eco.lightTod; view.free = null; view.first = true; view.post.look.vig = 1; view.robot.userData.st.close = 0; cine.mode = null; ui.cine = false; view.animals.userData.reset(); },
});
// 自動存檔：IndexedDB，每 20 秒與離開頁面時
// 等交易真的寫完（oncomplete）才算存好；只等請求成功的話，馬上關頁面會丟掉這次存檔。連線用完就關
// 兩格輪流：新的寫進 a 之前，舊的先搬到 b；a 壞了還有 b
function store(op, val) { return new Promise((ok) => { try { const r = indexedDB.open('last-mower', 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onerror = () => ok(null); r.onsuccess = () => { const db = r.result, t = db.transaction('s', op === 'get' ? 'readonly' : 'readwrite'), s = t.objectStore('s'), end = v => { db.close(); ok(v); }; let q; if (op === 'get') q = s.get(val || 'a'); else if (op === 'del') { s.delete('a'); s.delete('b'); } else { const o = s.get('a'); o.onsuccess = () => { if (o.result) s.put(o.result, 'b'); s.put(val, 'a'); }; } t.oncomplete = () => end(op === 'get' ? q.result : true); t.onerror = t.onabort = () => end(null); }; } catch { ok(null); } }); }
G.save = async () => { if (sim.ending || sim.free || sim.t < 8 || G.wiped) return false; try { const S = await pack(sim.veg.S.slice()), ok = await store('put', { json: JSON.stringify(sim.state()), S }); G.saveBad = !ok; if (ok) G.savedAt = performance.now(); return ok ? S.length : false; } catch { G.saveBad = true; return false; } };
G.load = async () => { for (const k of ['a', 'b']) { const v = await store('get', k); if (!v) continue; try { const s = JSON.parse(v.json); if (s.seed !== sim.seed || s.v !== 1) continue; const S = await unpack(v.S); if (S.length !== sim.veg.S.length) throw new Error('割痕長度不對'); sim.restore(s, S); view.first = true; view.yaw = sim.robot.yaw; G.loadedFrom = k; return true; } catch (e) { console.info(`存檔 ${k} 讀不回來，改用另一份：${e.message}`); G.reset(); sim.restore(JSON.parse(G.init)); sim.freezeTime = false; ui.quiet = false; } } return false; };
function flush(dt) { const ev = sim.events; if (!ev.length) return; for (const e of ev) { ui.on(e); if (e.type === 'done') view.show(e.zone); if (e.type === 'ending') { cine.cut = cine.card = cine.end = false; cine.start('ending'); } for (const g of [view.city, view.trees, view.robot, view.props, view.animals, view.fx]) g.userData.on?.(e); G.audio?.on(e); } ev.length = 0; }
G.init = JSON.stringify(sim.state());
if (P.has('tod')) sim.eco.tod = num('tod', 9); if (P.has('at')) { const [x, z, y = 0] = P.get('at').split(',').map(Number); G.place(x, z, y * Math.PI / 180); }
if (P.has('eco')) for (const s of P.get('eco').split(';')) { const [q, c] = s.split(':'); G.eco(q === 'all' ? 'all' : +q, +c); }
if (P.has('storm')) { sim.eco.forceStorm = num('storm', 1); for (let i = 0; i < 200; i++) sim.eco.tick(.5, sim.robot.x, sim.robot.z, 0, sim.zone, .5); }
if (P.has('cam')) { const a = P.get('cam').split(',').map(Number); view.free = { p: a.slice(0, 3), t: a.slice(3, 6), fov: a[6] || 50, dof: .3 }; }
if (P.has('autoplay')) { G.bot(P.get('autoplay') || 'comply'); } if (P.has('t')) G.run(num('t', 0));
if (P.has('shot')) { sim.freezeTime = true; await SHOTS[P.get('shot')]?.(G); }
for (let i = 0; i < 3; i++) G.step(manual ? 1 / 60 : 0); console.info('載入', (performance.now() - t0 | 0) + 'ms');
if (!manual) { G.loaded = P.has('new') || P.has('free') || P.has('at') ? false : await G.load(); if (!G.loaded && !P.has('at') && !P.has('free')) cine.start('intro'); if (!P.has('free')) ui.startGuide(P.has('new') && P.has('guide')); setInterval(() => !G.paused && G.save(), 20000); if (pref.get('lvq') === view.qname) G.gov.apply(Math.min(3, +pref.get('lv') || 0)); G.gov.onlv = n => { pref.set('lv', n); pref.set('lvq', view.qname); }; audio.vol = G.vol; audio.music = G.music;
  if (!P.has('at')) { G.paused = true; const n = sim.orders.filter(o => o.reported || o.done).length; ui.title(G.loaded, G.loaded ? `${ZONES[sim.zone].name}　${n}／6 區` : '', () => { G.paused = false; }); } /* 按一下才開機：聲音從第一格就有 */
  addEventListener('visibilitychange', () => document.hidden && G.save()); }
else if (P.has('novice')) { cine.start('intro'); ui.startGuide(true); } else ui.quiet = !P.has('autoplay');
G.ready = true; /* 讀檔也做完了才算準備好 */
if (!manual) { let last = performance.now(), held = null; const loop = now => { requestAnimationFrame(loop); /* 先排下一格：這一格就算出錯，遊戲也不會整個停住 */ const ms = Math.max(0, now - last), dt = Math.min(.05, ms / 1000); last = now; ui.padTick(); if (audio.c && held !== !!G.paused) audio.pause(held = !!G.paused); if (!G.paused) { G.step(dt); if (!document.hidden && !P.has('noauto')) G.gov.tick(ms); } }; requestAnimationFrame(loop); }
else if (P.has('autoplay') && !P.has('hold')) { const sp = num('speed', 1); const loop = () => { if (!G.paused) { if (sp > 1) G.run((sp - 1) / 60); G.step(1 / 60); } requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
