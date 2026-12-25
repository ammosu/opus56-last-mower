// 生態：64×64 格的水分／熱／塵土，加上每區的昆蟲、蝴蝶、蛙、鳥、松鼠、鹿、石虎。全部是連續的一階追趕＋互相牽動
import { clamp, lerp, smooth } from './util.js';
import { EN, EC, HALF, ZONES, riverDist } from './world.js';
export const POP = ['insect', 'butterfly', 'frog', 'bird', 'squirrel', 'deer', 'civet'];
const app = (v, t, up, dn, dt) => v + (t - v) * (1 - Math.exp(-dt / (t > v ? up : dn)));
export class Eco {
  constructor(W, V) {
    this.W = W; this.V = V; const N = EN * EN;
    this.moist = new Float32Array(N); this.heat = new Float32Array(N); this.dust = new Float32Array(N); this.cover = new Float32Array(N); this.flower = new Float32Array(N); this.river = new Float32Array(N); this.bloom = new Float32Array(N); /* 新芽帶回來的小生機 */ this.heal = 0; this.gale = 0; /* 割光的城市午後沒有雨，只有揚塵的乾風 */
    for (let j = 0; j < EN; j++) for (let i = 0; i < EN; i++) { const x = (i + .5) * EC - HALF, z = (j + .5) * EC - HALF; this.river[j * EN + i] = x > 100 && z < 0 ? smooth(30, 8, riverDist(x, z)[0]) : 0; }
    this.z = ZONES.map(() => ({ cover: 1, moist: .75, heat: .2, dust: 0, flower: 1, noise: 0, trust: .15, insect: .8, butterfly: .7, frog: .6, bird: .7, squirrel: .5, deer: .25, civet: 0, life: .8, turbid: 0, worn: 0 }));
    this.moist.fill(.75); this.heat.fill(.2); this.cover.fill(1); this.flower.fill(1);
    this.tod = 8.2; this.rain = 0; this.storm = 0; this.wet = 0; this.wind = .5; this.humid = .75; this.haze = 0; this.thunder = 0; this.stormDone = -1; this.day = 0;
    this.tmp = new Float32Array(N);
  }
  tick(dt, rx, rz, robotNoise, inZone, calm) {
    const { V, z } = this, N = EN * EN;
    // 一、每區植被
    for (let q = 0; q < 6; q++) {
      const Z = z[q]; let cut = 0, sp = 0, fl = 0, flc = 0;
      for (let e = 0; e < N; e++) if (V.eZone[e] === q) { cut += V.eCut[e]; sp += Math.min(V.eSprout[e], V.eCut[e]); fl += V.eFl[e]; flc += V.eFlCut[e]; }
      const ref = V.oArea[q] * .92; Z.cutFrac = clamp(cut / ref, 0, 1.5);
      Z.cover = clamp(1 - Math.min(1.02, Z.cutFrac) + clamp(sp / Math.max(ref, cut)) * .72); Z.flower = clamp(1 - flc / Math.max(20, fl * .22) + clamp(sp / ref) * .6);
      if (Z.objPenalty) Z.cover = clamp(Z.cover - Z.objPenalty);
      Z.worn = app(Z.worn, smooth(.62, .2, Z.cover), 80, 55, dt); /* 整區的乾旱：割掉大半之後，幾分鐘內連沒割到的草也一起枯 */
    }
    // 二、每格水分、熱、塵：每塊地有自己的小氣候，割光的那塊一分鐘內就曬乾；新芽留得住水
    let bk = 0, ba = 0;
    for (let e = 0; e < N; e++) {
      const Z = z[V.eZone[e]], a = V.eArea[e], own = a > 6 ? clamp(1 - (V.eCut[e] - .7 * Math.min(V.eSprout[e], V.eCut[e])) / a) : Z.cover;
      const sf = a > 6 ? clamp(Math.min(V.eWater[e], V.eSprout[e]) / Math.min(a, 60)) : 0; /* 有人澆過的新芽 */ this.cover[e] = own; const c = (Math.pow(own, 2.4) * .72 + Z.cover * .28) * (1 - .74 * Z.worn * (1 - .8 * this.bloom[e])); if (this.river[e] > .3 && a > 6) { ba += this.river[e] * a; bk += this.river[e] * Math.max(0, V.eCut[e] - .8 * V.eSprout[e]); }
      const mt = clamp(.04 + .76 * Math.pow(c, 1.25) + .32 * this.rain + .16 * this.river[e] + .66 * smooth(.008, .07, sf) - .06 * Z.heat);
      this.moist[e] = app(this.moist[e], mt, this.rain > .2 ? 12 : 22, 11, dt);
      this.heat[e] = app(this.heat[e], clamp(1.02 - .72 * c - .3 * this.moist[e] - .4 * this.rain), 13, 18, dt);
      this.dust[e] = app(this.dust[e], clamp((1 - c) * smooth(.5, .16, this.moist[e]) * 1.25 * (.42 + .58 * smooth(.95, .5, Z.cover))), 13, 15, dt); this.bloom[e] = app(this.bloom[e], smooth(.008, .07, sf) * smooth(.17, .36, this.moist[e]), 9, 14, dt);
      this.flower[e] = a > 0 ? clamp(1 - V.eFlCut[e] / Math.max(4, V.eFl[e]) + .5 * V.eSprout[e] / a) : 1;
    }
    // 相鄰格擴散
    for (const f of [this.moist, this.heat, this.dust]) {
      const k = Math.min(.2, dt * .035), t = this.tmp; t.set(f);
      for (let j = 1; j < EN - 1; j++) for (let i = 1; i < EN - 1; i++) { const e = j * EN + i; f[e] = t[e] + k * (t[e - 1] + t[e + 1] + t[e - EN] + t[e + EN] - 4 * t[e]); }
    }
    // 三、每區族群
    const night = this.night(), acc = Array.from({ length: 6 }, () => [0, 0, 0, 0]);
    for (let e = 0; e < N; e++) if (V.eArea[e] > 6) { const A = acc[V.eZone[e]], w = 1 + 6 * (V.eCut[e] > 1); A[0] += w; A[1] += w * this.moist[e]; A[2] += w * this.heat[e]; A[3] += w * this.dust[e]; }
    for (let q = 0; q < 6; q++) {
      const Z = z[q], A = acc[q]; if (A[0]) { Z.moist = A[1] / A[0]; Z.heat = A[2] / A[0]; Z.dust = A[3] / A[0]; }
      const here = q === inZone; Z.noise = app(Z.noise, here ? robotNoise : 0, 2.5, 9, dt);
      const tt = here ? clamp(.35 + .65 * calm + .2 * (Z.gift ? 1 : 0)) * smooth(.3, .8, Z.cover) : Z.trust; Z.trust = here ? app(Z.trust, Z.noise > .4 ? Math.min(Z.trust, .05) : tt, 65, 28, dt) : Z.trust;
      const quiet = 1 - Z.noise * (1 - .4 * Z.trust), mo = smooth(.18, .62, Z.moist), cv = smooth(.12, .8, Z.cover);
      Z.insect = app(Z.insect, mo * (.25 + .75 * cv), 40, 16, dt);
      Z.butterfly = app(Z.butterfly, Z.flower * mo * (.4 + .6 * quiet) * (1 - .8 * this.rain), 38, 12, dt);
      Z.frog = app(Z.frog, smooth(.4, .8, Z.moist) * (.45 + .55 * Math.max(night, this.rain, this.river[0], .3)) * (.3 + .7 * quiet), 34, 12, dt);
      Z.bird = app(Z.bird, cv * (.3 + .7 * Z.insect) * (.15 + .85 * quiet), 42, 8, dt);
      Z.squirrel = app(Z.squirrel, cv * (.35 + .65 * Z.trust) * quiet, 45, 7, dt);
      Z.deer = app(Z.deer, smooth(.5, .85, Z.cover) * smooth(.35, .6, Z.moist) * (.2 + .8 * Z.trust) * quiet, 48, 6, dt);
      Z.civet = app(Z.civet, smooth(.78, .92, Z.cover) * smooth(.55, .7, Z.moist) * smooth(.45, .7, Z.trust) * smooth(.35, .6, Z.bird) * (.35 + .65 * Math.max(night, this.dusk())) * quiet, 55, 5, dt);
      Z.life = clamp(.32 * Z.cover + .2 * smooth(.1, .7, Z.moist) + .12 * Z.insect + .1 * Z.butterfly + .12 * Z.bird + .06 * Z.frog + .08 * Math.min(1, Z.deer * 1.6)) / .93; Z.life = clamp(Z.life);
      Z.turbid = app(Z.turbid, clamp(Z.dust * 1.2 + (1 - Z.cover) * .35 + (q === 4 && ba ? .75 * clamp(bk / ba * 3) : 0)), 16, 22, dt); /* 溪邊割掉的先沖進水裡 */
    }
    // 四、天氣：看機器人所在一帶的平均
    let sw = 0, h = 0, du = 0, ht = 0; this.w = ZONES.map((q, i) => { const w = 1 / (120 + (rx - q.home[0]) ** 2 + (rz - q.home[1]) ** 2); sw += w; h += w * z[i].moist; du += w * z[i].dust; ht += w * z[i].heat; return w; });
    /* 站在回復中的地方，塵霾先從頭頂散開 */ let hl = 0; for (const [a, b] of [[0, 0], [7, 0], [-7, 0], [0, 7], [0, -7]]) hl = Math.max(hl, this.at(this.bloom, rx + a, rz + b)); this.heal = app(this.heal, hl, 6, 9, dt);
    this.humid = lerp(h / sw, 1, .22 * this.heal); this.haze = du / sw * (1 - .6 * this.heal); this.hot = ht / sw; this.gale = app(this.gale, this.tod > 13.4 && this.tod < 16.2 ? smooth(.36, .24, this.humid) * smooth(.12, .4, du / sw) : 0, 10, 14, dt); this.haze = clamp(this.haze + .24 * this.gale * (.75 + .25 * Math.sin(this.tod * 60)));
    const inStorm = this.tod > 14 && this.tod < 15.6 && this.humid > .36; const st = inStorm ? smooth(.34, .5, this.humid) : 0;
    this.storm = app(this.storm, this.forceStorm ?? st, 14, 16, dt); this.rain = app(this.rain, clamp((this.storm - .45) * 2.2), 6, 7, dt);
    this.wet = app(this.wet, this.rain > .05 ? 1 : clamp((this.humid - .55) * 1.1) * (this.tod < 9 ? 1 : .45), 9, 60 * (.35 + this.humid), dt);
    this.wind = lerp(.35 + .3 * this.haze + .75 * this.gale, 1.3, this.storm);
    for (const Z of z) for (const k in Z) if (typeof Z[k] === 'number' && !Number.isFinite(Z[k])) throw new Error('生態數值壞掉：' + k);
  }
  night() { return Math.max(smooth(18.5, 19.8, this.tod), smooth(5.6, 4.6, this.tod)); }
  dusk() { return smooth(16.6, 18, this.tod) * smooth(19.6, 18.6, this.tod) + smooth(5, 5.8, this.tod) * smooth(7.4, 6.4, this.tod); }
  at(f, x, z) {                                           // 雙線性取樣
    const u = clamp((x + HALF) / EC - .5, 0, EN - 1.001), v = clamp((z + HALF) / EC - .5, 0, EN - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * EN + i;
    return lerp(lerp(f[k], f[k + 1], a), lerp(f[k + EN], f[k + EN + 1], a), b);
  }
  // 直接指定某區狀態（截圖對照與測試用）
  force(q, cover) { const Z = this.z[q]; for (let e = 0; e < EN * EN; e++) if (this.V.eZone[e] === q) { this.moist[e] = .06 + .74 * cover; this.heat[e] = 1 - .8 * cover; this.dust[e] = (1 - cover) * (cover < .5 ? 1 : 0); } Z.moist = .06 + .74 * cover; }
}
