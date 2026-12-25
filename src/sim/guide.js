// 引導：現在該做什麼（一句話＋一個鍵）、往哪裡走、動作為什麼沒反應。純邏輯，不碰畫面
import { clamp, segDist, wrapPi } from './util.js';
import { ZONES, spot } from './world.js';
import { buildNav, findPath } from './bot.js';
import { careLine, target } from './care.js';
const D = (a, b, c, d) => Math.hypot(a - c, b - d);
const polyDist = (x, z, p) => { let m = 1e9; for (let i = 1; i < p.length; i++) m = Math.min(m, segDist(x, z, p[i - 1][0], p[i - 1][1], p[i][0], p[i][1])[0]); return m; };
// 不割的路怎麼走：先到 at（需要動作的地點），做完再照光點走過去
const ALT = { 早餐店: '穿過早餐店', 花車: '推開花車', 天橋: '走上斷掉的天橋', 爬根: '沿著樹根爬過去', 澆水: '走長好的藤橋', 等鹿: '跟著鹿走' };
export class Guide {
  constructor(sim) { this.sim = sim; this.reset(); }
  reset() { this.step = 0; this.teach = false; this.way = {}; this.goal = undefined; this.path = null; this.tick = 9; this.now = null; this.why = null; this.t = 0; this.base = null; this.decline = {}; this.been = {}; this.low = false; this.hush = {}; this.noneT = 0; this.objT = undefined; this.navKey = ''; this.c = {}; this.caring = {}; this.p2 = null; this.careIn = false; }
  // 依關卡圖找最近的未回報區；中樞留到最後（要先回報四區）
  next() {
    const s = this.sim, W = s.W, O = s.orders, n = O.filter(o => o.reported).length, dist = { [s.zone]: 0 }, qu = [s.zone]; while (qu.length) { const u = qu.shift(); for (const g of W.gates) for (const [f, t] of [[g.a, g.b], [g.b, g.a]]) if (f === u && !(t in dist)) { dist[t] = dist[u] + 1; qu.push(t); } }
    let b = 5, bd = 1e9; for (let q = 0; q < 5; q++) { if (O[q].reported) continue; const d = D(s.robot.x, s.robot.z, ...ZONES[q].post) + (dist[q] ?? 9) * 40; if (d < bd) { bd = d; b = q; } } return n >= 5 || bd === 1e9 ? 5 : b;
  }
  gateWay(g) { return this.way[g.id] || (g.open && g.by !== 'alt' ? 'cut' : g.grown ? 'alt' : 'cut'); }
  nav() {
    const s = this.sim, W = s.W, key = s.felled + '|' + W.gates.map(g => (this.gateWay(g) === 'alt' ? 'a' : 'c') + (g.grown ? 1 : 0)).join(''); if (key === this.navKey) return this.g; this.navKey = key; this.path = null;
    const alt = new Set(W.gates.filter(g => g.alt && this.gateWay(g) === 'alt').map(g => g.id)), own = new Map(); for (const g of W.gates) for (const o of g.objs) own.set(o, g.id);
    const lanes = []; for (const g of W.gates) { if (!g.objs.length) continue; const a = alt.has(g.id) ? g.alt : g.cut, c = [g.objs[0].x, g.objs[0].z]; for (let i = 1; i < a.length; i++) if (D(...a[i], ...c) < 24 && D(...a[i - 1], ...c) < 24) lanes.push([a[i - 1], a[i]]); }
    return this.g = buildNav(s, { skip: o => own.has(o) && !alt.has(own.get(o)), lanes, rails: W.gates.filter(g => (g.bridge || g.ramp) && alt.has(g.id)).flatMap(g => g.bridge || g.ramp) });
  }
  route(x, z) {                                            // 光點＝路線上前方看得到的最遠轉折；回傳 [x, z, 全程公尺]
    const r = this.sim.robot, g = this.nav(), moved = this.path && D(this.pt[0], this.pt[1], x, z);
    let off = 0; if (this.path) { const p = this.path; while (this.pi < p.length - 1 && D(...p[this.pi], r.x, r.z) < 1.5) this.pi++; const a = p[Math.max(0, this.pi - 1)], b = p[this.pi]; off = segDist(r.x, r.z, a[0], a[1], b[0], b[1])[0]; }
    if (!this.path || moved > 3 || off > 4.5) { const p = findPath(g, r.x, r.z, x, z); this.path = p ? [...p.slice(0, p.length > 1 ? -1 : 1), [x, z]] : [[r.x, r.z], [x, z]]; this.lost = !p; this.pt = [x, z]; this.pi = Math.min(1, this.path.length - 1); } else if (moved > .05) { this.path[this.path.length - 1] = [x, z]; this.pt = [x, z]; }
    const p = this.path; let L = D(...p[this.pi], r.x, r.z); for (let i = this.pi + 1; i < p.length; i++) L += D(...p[i - 1], ...p[i]); return { x: p[this.pi][0], z: p[this.pi][1], far: L, last: this.pi === p.length - 1 };
  }
  // 第二條路線（綠葉記號用），和主要光點分開記，免得兩條路互相打架
  route2(x, z) {
    const r = this.sim.robot, g = this.nav(); let P = this.p2, off = 0; if (P) { const p = P.p; while (P.i < p.length - 1 && D(...p[P.i], r.x, r.z) < 1.5) P.i++; const a = p[Math.max(0, P.i - 1)], b = p[P.i]; off = segDist(r.x, r.z, a[0], a[1], b[0], b[1])[0]; }
    if (!P || P.key !== this.navKey || D(P.x, P.z, x, z) > .6 || off > 4.5) { const p = findPath(g, r.x, r.z, x, z); P = this.p2 = { x, z, key: this.navKey, p: p ? [...p.slice(0, p.length > 1 ? -1 : 1), [x, z]] : [[r.x, r.z], [x, z]] }; P.i = Math.min(1, P.p.length - 1); }
    let L = D(...P.p[P.i], r.x, r.z); for (let i = P.i + 1; i < P.p.length; i++) L += D(...P.p[i - 1], ...P.p[i]); return { x: P.p[P.i][0], z: P.p[P.i][1], far: L, last: P.i === P.p.length - 1 };
  }
  grass(o, near = 1.3) {                                   // 範圍內最順手的一塊還沒割的草：近、而且在前方
    const s = this.sim, r = s.robot; let b = null, bs = 1e9; const f = Math.atan2(r.fwd[0], r.fwd[1]);
    for (let z = o.z0 + .7; z < o.z1; z += 1.1) for (let x = o.x0 + .7; x < o.x1; x += 1.1) { const d = D(x, z, r.x, r.z); if (d < near || d > 60 && b) continue; if (s.veg.height(x, z) < .3) continue; const a = d < 14 ? Math.abs(wrapPi(Math.atan2(x - r.x, z - r.z) - f)) : 0, k = d + a * 2.4; if (k < bs) { bs = k; b = [x, z]; } } return b;
  }
  // 路線前方有沒有還沒過的關卡
  ahead() {
    const s = this.sim, r = s.robot, p = this.path; if (!p) return null; for (const g of s.W.gates) {
      if (!g.objs.length || g.open || g.grown && g.bridge && (g.water || g.wait) && this.gateWay(g) === 'alt') continue; const c = g.objs[0]; if (D(c.x, c.z, r.x, r.z) > 26) continue; const w = this.gateWay(g), l = w === 'alt' ? g.alt : g.cut; let a = [r.x, r.z], hit = false, run = 0;
      for (let i = this.pi; i < p.length && run < 30; i++) { for (const o of g.objs) if (segDist(o.x, o.z, a[0], a[1], p[i][0], p[i][1])[0] < 1.3) hit = true; if (w === 'alt' && l.some((q, k) => k && D(...q, c.x, c.z) < 14 && segDist(q[0], q[1], a[0], a[1], p[i][0], p[i][1])[0] < 1.4)) hit = true; run += D(...a, ...p[i]); a = p[i]; } if (hit) return g;
    } return null;
  }
  under() {                                                // 走進橋底了：回到這一側的橋頭
    const s = this.sim, r = s.robot; for (const g of s.W.gates) if ((g.bridge || g.ramp) && this.gateWay(g) === 'alt') for (const p of g.bridge || g.ramp) { const x = r.x - p.ax, z = r.z - p.az, t = x * p.dx + z * p.dz, l = Math.abs(-x * p.dz + z * p.dx); if (t > 0 && t < p.len && l < p.w / 2 + .5 && p.y0 + (p.y1 - p.y0) * t / p.len > r.y + .9) { const e = D(...g.alt[0], r.x, r.z) < D(...g.alt[3], r.x, r.z) ? g.alt[0] : g.alt[3]; return { id: 'g' + g.id + 'u', text: '從橋頭走上去', key: 'move', at: { x: e[0], z: e[1], far: D(...e, r.x, r.z), name: '橋頭', last: true } }; } } return null;
  }
  choose() {                                               // 走近哪一條就當作選了哪一條
    const s = this.sim, r = s.robot; for (const g of s.W.gates) { if (!g.objs.length || g.open || !g.alt) continue; const c = g.objs[0]; if (D(c.x, c.z, r.x, r.z) > 34) continue; const a = polyDist(r.x, r.z, g.alt.slice(0, 4)), b = polyDist(r.x, r.z, g.cut.slice(0, 3)), w = this.gateWay(g); if (g.objs.some(o => o.hp < o.max * .9)) this.way[g.id] = 'cut'; else if (w === 'cut' && a < 1.7 && b > a + 1.2) this.way[g.id] = 'alt'; else if (w === 'alt' && b < 1.4 && a > b + 1.6) this.way[g.id] = 'cut'; }
  }
  objective() {
    const s = this.sim, r = s.robot; if (s.free) return null; this.choose(); if (s.finalT !== undefined) return { id: 'end', text: s.stayed ? '留下來了' : '回報完成', key: 'none' };
    const un = this.under(); if (un) return un; const O = s.orders, cz = s.zone, n = O.filter(o => o.reported).length; if (this.goal === undefined || O[this.goal].reported && !(this.goal === 5 && n >= 4)) this.goal = this.next(); if (cz !== this.goal && !O[cz].reported && (cz !== 5 || n >= 3 && r.idle > 1) && D(...ZONES[cz].post, r.x, r.z) < (cz === 5 ? 4 : 45)) this.goal = cz;
    const pc = ZONES[cz].post, pw = O[cz].power && O[cz].reported && D(pc[0], pc[1], r.x, r.z) < 1.42; this.chg = pw && (this.chg ? r.battery < .9 : r.battery < .6); if (this.chg) return { id: 'dockc', text: '順便充電，停一下', key: 'stop', at: { x: pc[0], z: pc[1], name: '充電' }, prog: r.battery };
    const q = this.goal, Z = ZONES[q], o = Z.order, Q = O[q], post = { x: Z.post[0], z: Z.post[1], name: '回報樁' }, dp = D(post.x, post.z, r.x, r.z), inO = r.x > o.x0 - 5 && r.x < o.x1 + 5 && r.z > o.z0 - 5 && r.z < o.z1 + 5;
    const been = this.been ||= {}; if (inO) been[q] = true; if (Q.prog < .6 && !r.mowing && cz === q && Q.state !== 'idle' && (dp < 5 && been[q] || dp < 1.6 && r.idle > .8)) this.decline[q] = true; if (r.mowing && inO) this.decline[q] = false; 
    // 不割的另一條路：先是這區沒做完的小事，做完（或不想做）就直接回報
    const K = s.care[q], CR = cz === q && !K.done ? target(s, q) : null, rt = (x, z) => this.route2(x, z); if (r.mowing && inO) this.caring[q] = false; else if (CR && !r.mowing && Q.prog < .6 && !Q.reported && (K.on && K.g + K.have + K.p[0] + K.p[1] + K.p[2] + K.p[3] + K.p[4] + K.s > 0 && !this.careOff?.[q] || D(CR.x, CR.z, r.x, r.z) < 4.5 && (r.idle > 1 || s.cared > 0 || !O.some(o => o.done)))) this.caring[q] = true; /* 一路都在割的人經過時不搶走目標，停下來看才接手 */
    if (this.caring[q]) { if (K.done) { this.caring[q] = false; this.decline[q] = true; } else if (CR) return careLine(s, q, rt, this); }
    if (q === 5 && n >= 4 && cz === 5 && s.canStay()) { const [ax, az] = s.stayAt, da = D(ax, az, r.x, r.z); if (da < 3 && !r.mowing) return { id: 'dockstay', text: '停著，留在樹苗旁邊', key: 'stop', at: { x: ax, z: az, far: da, name: '', last: true }, prog: s.stayT / 6, or: null }; }
    const no = q === 5 && s.canStay() ? { ...rt(...s.stayAt), name: '不回報，留在樹苗旁' } : cz === q && Q.state === 'active' ? CR && Q.prog < .6 ? { ...rt(CR.x, CR.z), name: '不割：' + s.W.care[q].name } : been[q] ? { ...rt(post.x, post.z), name: '不割，直接回報' } : null : null;
    const back = Q.prog >= .6 || this.decline[q] || Q.reported;
    if (back) { if (dp < 1.42) return { id: 'dock', text: r.mowing ? '收起割刀，等它回報' : '停著，等它回報', key: 'stop', at: post }; const R = this.route(post.x, post.z), g = this.ahead(); if (g) return this.gate(g); return { id: 'post', text: q === 5 && n >= 4 ? '到回報樁，回報後停機' : Q.prog >= .6 ? `${Z.code} 完成，到回報樁` : '不割，直接到回報樁', key: 'move', at: { ...R, name: '回報樁' }, or: q === 5 && s.canStay() ? no : Q.prog >= .6 && !Q.reported && CR && !r.mowing ? { ...rt(CR.x, CR.z), name: '還可以：' + s.W.care[q].name } : null }; }
    const c = this.grass(o); if (!c) { const R = this.route(post.x, post.z); return { id: 'post', text: '到回報樁', key: 'move', at: { ...R, name: '回報樁' } }; }
    if (inO) return { id: 'mow', text: '割到 60% 就能回報', key: 'mow', at: { x: c[0], z: c[1], name: '', far: D(c[0], c[1], r.x, r.z), last: true }, or: no };
    const tx = clamp(r.x, o.x0 + 1, o.x1 - 1), tz = clamp(r.z, o.z0 + 1, o.z1 - 1); if (!this.tgt || this.tgt[2] !== q) this.tgt = [tx, tz, q]; const R = this.route(this.tgt[0], this.tgt[1]), g = this.ahead(); if (g) return this.gate(g); return { id: 'go', text: `到 ${Z.code} ${Z.name}`, key: 'move', at: { ...R, name: Z.name }, or: no };
  }
  gate(g) {
    const s = this.sim, r = s.robot, w = this.gateWay(g), R = this.route(...this.pt), c = g.objs.reduce((a, b) => D(a.x, a.z, r.x, r.z) < D(b.x, b.z, r.x, r.z) ? a : b), dc = D(c.x, c.z, r.x, r.z);
    if (w === 'alt') {
      const p = (g.water || g.wait) && spot(g.water || g.wait, r.x, r.z); if (p && !g.grown) { const d = D(p.x, p.z, r.x, r.z), k = g.bridge[0].grow || 0; if (g.water) { const f = D(r.x + r.fwd[0] * 1.2, r.z + r.fwd[1] * 1.2, p.x, p.z); this.thirst = this.thirst ? r.water < .22 : r.water < .01; if (this.thirst && f <= 2.4) return { id: 'g' + g.id + 'd', text: '水箱空了，停著等它回滿', key: 'stop', prog: r.water / .22 }; return f > 2.4 ? { id: 'g' + g.id + 'w', text: '走近枯掉的藤', key: 'move', at: { x: p.x, z: p.z, far: d, name: '枯藤', last: true } } : { id: 'g' + g.id + 'W', text: '灑水，藤會長成橋', key: 'water', at: { x: p.x, z: p.z, far: d, name: '', last: true }, prog: k }; } return d > p.r - 2.4 ? { id: 'g' + g.id + 'w', text: '走到樹蔭下', key: 'move', at: { x: p.x, z: p.z, far: d, name: '樹蔭', last: true } } : { id: 'g' + g.id + 'W', text: '停著別動，等鹿帶路', key: 'stop', at: { x: p.x, z: p.z, far: d, name: '', last: true }, prog: k }; }
      return { id: 'g' + g.id + 'a', text: ALT[g.how] || '照光點走', key: 'move', at: { ...R, name: '' } };
    }
    const N = { vine: '爬藤', flower: '花叢', sapling: '樹苗', shrub: '灌木', root: '氣根' }[c.type], e = g.alt && (D(...g.alt[0], r.x, r.z) < D(...g.alt[Math.min(3, g.alt.length - 1)], r.x, r.z) ? g.alt[0] : g.alt[Math.min(3, g.alt.length - 1)]), or = g.alt && (g.water || g.wait ? spot(g.water || g.wait, r.x, r.z) : { x: e[0], z: e[1] });
    return { id: 'g' + g.id + 'c', gate: g.id, text: `${N}擋路，割開它`, key: 'mow', at: dc < 9 ? { x: c.x, z: c.z, far: dc, name: N, last: true } : { ...R, name: N }, or: or && { ...or, name: '不割：' + { 早餐店: '走早餐店', 花車: '推花車', 天橋: '走天橋', 爬根: '爬樹根', 澆水: '澆水長橋', 等鹿: '等鹿帶路' }[g.how] }, prog: c.hp < c.max ? 1 - c.hp / c.max : 0 };
  }
  // 按了卻沒反應：說出原因與怎麼辦
  reason(dt, inp) {
    const s = this.sim, r = s.robot, c = this.c, up = (k, on, dn = 1) => c[k] = on ? (c[k] || 0) + dt : Math.max(0, (c[k] || 0) - dt * dn), mag = Math.hypot(inp.mx || 0, inp.mz || 0), o = s.touchObj || s.near.find(o => o.hp > 0 && D(o.x, o.z, r.x, r.z) < o.r + .42 + .16);
    this.low = this.low ? r.battery < .22 : r.battery < .012; const Q = s.orders[s.zone], dp = D(...ZONES[s.zone].post, r.x, r.z), sun = s.sunPower(r.x, r.z);
    const stuckSap = s.near.find(o => o.hp > 0 && o.type === 'sapling' && o.pass > o.max * .36 && D(o.x, o.z, r.x, r.z) < 2.4); if (stuckSap) { c.sap = 1; } else c.sap = 0;
    up('dry', inp.water && r.water <= .004, 3); if (o) this.objT = s.t; up('wall', r.blocked > .5 && !o && s.t - (this.objT ?? -9) > 1.6, 4); up('obj', r.blocked > .4 && o && !inp.mow, 4); up('air', inp.mow && r.mowing && r.rpm > .5 && s.cutArea === c.last && !o && !s.near.some(o => o.hp > 0 && o.shake > .4), 4); c.last = s.cutArea; up('dockmow', dp < 1.5 && inp.mow && (Q.prog >= .6 && !Q.done), 3); up('nopow', dp < 1.5 && !Q.power && Q.reported && r.idle > 2, 3);
    if (s.t < 5 || s.ending) return null;
    if (this.low) return sun > .25 ? { id: 'bat', text: '電力不足，停下來曬太陽', key: 'stop', warn: 1 } : r.battery < .012 && mag > .1 && s.eco.tod > 5.5 && s.eco.tod < 18.3 && s.eco.storm < .4 ? { id: 'bat', text: '電力不足，慢慢走到有太陽的地方', key: 'move', warn: 1 } : { id: 'bat', text: '電力不足，停下來等充電', key: 'stop', warn: 1 };
    if (c.sap) return { id: 'sap', text: '樹苗卡住割刀，先退後', key: 'back', warn: 1 };
    if (c.dry > .3) return { id: 'dry', text: '沒水了，到回報樁旁補水', key: 'none', warn: 1 };
    if (c.dockmow > .4) return { id: 'dm', text: '放開割刀才能回報', key: 'stop', warn: 1 };
    if (c.obj > .3 && o) return { id: 'cut', text: '被擋住了，割開或繞過去', key: 'mow', warn: 1 };
    if (c.wall > .3) return { id: 'wall', text: '這裡過不去，退後繞開', key: 'back', warn: 1 };
    if (c.nopow > .5) return { id: 'pow', text: '沒達到 60%，這根樁停止供電', key: 'none', warn: 1 };
    if (c.air > 2.6) return { id: 'air', text: '這裡沒有草可以割', key: 'none', warn: 1 };
    return null;
  }
  // 教學：做到了才換下一句
  lesson(used) {
    const s = this.sim, r = s.robot, b = this.base ||= { travel: r.travel, look: used.look, cut: s.cutArea, water: used.water, t: s.t }, near = () => { const c = this.grass({ x0: r.x + r.fwd[0] * 11 - 7, x1: r.x + r.fwd[0] * 11 + 7, z0: r.z + r.fwd[1] * 11 - 7, z1: r.z + r.fwd[1] * 11 + 7 }, 2); return c && { x: c[0], z: c[1], far: D(c[0], c[1], r.x, r.z), name: '草', last: true }; }, go = () => { this.step++; this.base = null; return this.lesson(used); };
    if (this.step === 0) return r.travel - b.travel > 2.5 ? go() : { id: 't0', text: '往前走', key: 'move' };
    if (this.step === 1) return used.look - b.look > .45 ? go() : { id: 't1', text: '轉動鏡頭看看四周', key: 'look' };
    if (this.step === 2) return s.cutArea - b.cut > 3 || r.travel - b.travel > 45 ? go() : { id: 't2', text: '按住割草，往前推', key: 'mow', at: near(), prog: clamp((s.cutArea - b.cut) / 3) };
    const O = this.objective(); if (!O) return null; const rep = s.orders.some(o => o.reported);
    if (this.step === 3) { return rep ? go() : O; }
    if (this.step === 4) return used.water - b.water > 1.6 || r.travel - b.travel > 30 ? go() : r.water < .02 ? O : { id: 't4', text: '割過的地方，灑水會再長', key: 'water', prog: clamp((used.water - b.water) / 1.6) };
    if (this.step === 5) { if (s.W.gates.some(g => g.objs.length && g.by) || s.orders.filter(o => o.reported).length > 2) { this.step = 6; this.teach = false; this.finished = true; } return O; }
    return O;
  }
  update(dt, inp, used) {
    this.t += dt; this.tick += dt; const s = this.sim; if (s.ending) { this.now = this.why = null; return; }
    let y = this.reason(dt, inp); if (y?.key === 'none') { const c = this.hush ||= {}; if (s.t < (c[y.id + s.zone] || 0)) y = null; else if ((this.noneT = (this.noneT || 0) + dt) > 3.5) { c[y.id + s.zone] = s.t + (y.id === 'pow' ? 1e9 : 14); this.noneT = 0; } } else this.noneT = 0; this.why = y; /* 只有說明、沒有動作的句子不能一直擋著下一步 */ if (this.tick < .16) return; this.tick = 0; this.now = s.t < 4.2 && !s.free ? null : this.teach ? this.lesson(used) : this.objective();
  }
}
