// 割草狀態格：每格 0.2 m。R 高度 G 割的方向 B 割下的時刻 A 新芽。整張同時是 GPU 狀態貼圖
import { clamp } from './util.js';
import { HALF, VN, VC, DN, EN, SIZE, OPEN } from './world.js';
export const CELL_AREA = VC * VC, RATIO = VN / DN, EPIX = VN / EN;
export class Veg {
  constructor(W) {
    this.W = W; this.S = new Uint8Array(VN * VN * 4);
    for (let i = 0; i < this.S.length; i += 4) this.S[i] = 255;
    const E2 = EN * EN;
    this.eArea = new Float64Array(E2); this.eCut = new Float64Array(E2); this.eSprout = new Float64Array(E2); this.eFl = new Float64Array(E2); this.eFlCut = new Float64Array(E2); this.eWater = new Float64Array(E2); /* 澆水長出來的新芽（m²），有它才會往外蔓延 */
    this.oArea = new Float64Array(6); this.oCut = new Float64Array(6); this.total = 0; this.cutTotal = 0; this.zCut = new Float64Array(6);
    this.dirty = null; this.scan = 0; this.touched = new Set(); this.lastVisit = new Float64Array(E2); this.time = 0;
    const D = W.D, k9 = CELL_AREA * RATIO * RATIO;
    for (let j = 0; j < DN; j++) for (let i = 0; i < DN; i++) {
      const k = j * DN + i; if (D[k * 4] < 12) continue;
      const e = (j * EN / DN | 0) * EN + (i * EN / DN | 0);
      this.eArea[e] += k9; this.eFl[e] += k9 * D[k * 4 + 1] / 255; this.total += k9; const o = W.order[k]; if (o) this.oArea[o - 1] += k9;
    }
    this.eZone = new Uint8Array(E2);
    for (let j = 0; j < EN; j++) for (let i = 0; i < EN; i++) { const x = (i + .5) * SIZE / EN - HALF, z = (j + .5) * SIZE / EN - HALF; let b = 0, bd = 1e9; for (const o of OPEN) { const d = Math.hypot(Math.max(o.x0 - x, 0, x - o.x1), Math.max(o.z0 - z, 0, z - o.z1)); if (d < bd) { bd = d; b = o.zone; } } this.eZone[j * EN + i] = b; }
  }
  mark(i0, i1, j0, j1) { const d = this.dirty; if (!d) this.dirty = [i0, i1, j0, j1]; else { d[0] = Math.min(d[0], i0); d[1] = Math.max(d[1], i1); d[2] = Math.min(d[2], j0); d[3] = Math.max(d[3], j1); } }
  // 刀盤從 (ax,az) 掃到 (bx,bz)。回傳這一步切下多少（面積與草量）
  stamp(ax, az, bx, bz, hw, dir, y, out) {
    const { S, W } = this, D = W.D, m = hw + VC, tb = Math.min(255, Math.floor(this.time / 8)) | 0;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - m + HALF) / VC)), i1 = Math.min(VN - 1, Math.ceil((Math.max(ax, bx) + m + HALF) / VC));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz) - m + HALF) / VC)), j1 = Math.min(VN - 1, Math.ceil((Math.max(az, bz) + m + HALF) / VC));
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9, g = 1 + Math.round(((dir / 6.283185307 % 1) + 1) % 1 * 254);
    let area = 0, mass = 0, fl = 0;
    for (let j = j0; j <= j1; j++) {
      const z = (j + .5) * VC - HALF, dj = (j / RATIO | 0) * DN;
      for (let i = i0; i <= i1; i++) {
        const x = (i + .5) * VC - HALF, t = clamp(((x - ax) * dx + (z - az) * dz) / L2), ex = x - ax - dx * t, ez = z - az - dz * t, d = Math.sqrt(ex * ex + ez * ez);
        const a = clamp((hw - d) / VC + .5); if (a <= 0) continue;
        const dk = dj + (i / RATIO | 0); const den = D[dk * 4]; if (den < 12 || Math.abs(W.PY[dk] - y) > 1.2) continue;
        const k = (j * VN + i) * 4, h = Math.round(255 * (1 - a)), old = S[k];
        if (a > .5) { if (S[k + 3]) { const e = (j / EPIX | 0) * EN + (i / EPIX | 0); this.eSprout[e] -= S[k + 3] / 255 * CELL_AREA; mass += S[k + 3] / 255 * CELL_AREA * .1; S[k + 3] = 0; } S[k + 1] = g; S[k + 2] = tb; }
        if (h < old) {
          S[k] = h; const da = (old - h) / 255 * CELL_AREA; area += da; mass += da * den / 255; const f = da * D[dk * 4 + 1] / 255; fl += f;
          const e = (j / EPIX | 0) * EN + (i / EPIX | 0); this.eCut[e] += da; this.eFlCut[e] += f; this.zCut[this.eZone[e]] += da; this.touched.add(e);
          const o = W.order[dk]; if (o) this.oCut[o - 1] += da;
        }
      }
    }
    this.cutTotal += area; this.mark(i0, i1, j0, j1);
    out.area = area; out.mass = mass; out.fl = fl; return out;
  }
  // 澆水：割過的格子冒新芽
  water(x, z, r, amt) {
    const { S } = this, i0 = Math.max(0, Math.floor((x - r + HALF) / VC)), i1 = Math.min(VN - 1, Math.ceil((x + r + HALF) / VC)), j0 = Math.max(0, Math.floor((z - r + HALF) / VC)), j1 = Math.min(VN - 1, Math.ceil((z + r + HALF) / VC));
    let n = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = Math.hypot((i + .5) * VC - HALF - x, (j + .5) * VC - HALF - z); if (d > r) continue;
      const k = (j * VN + i) * 4; if (S[k] > 200 || S[k + 3] >= 255) continue;
      const a = Math.min(255 - S[k + 3], Math.ceil(amt * 255 * (1 - .6 * d / r) * (.55 + .9 * ((Math.imul(i * 73 ^ j * 179, 2654435761) >>> 24) / 255))));
      S[k + 3] += a; const e = (j / EPIX | 0) * EN + (i / EPIX | 0); this.eSprout[e] += a / 255 * CELL_AREA; this.eWater[e] += a / 255 * CELL_AREA; n += a;
    }
    if (n) this.mark(i0, i1, j0, j1); return n * CELL_AREA / 255;
  }
  // 自然回復：每次只掃幾個割過的生態格。free＝自由模式會長回原高
  regrow(moist, free, bloom) {
    const list = [...this.touched]; if (!list.length) return;
    for (let q = 0; q < Math.min(list.length, 5); q++) {
      const e = list[this.scan++ % list.length], el = Math.min(20, this.time - this.lastVisit[e]); if (el < 2.5) continue; this.lastVisit[e] = this.time;
      const rate = el * (free ? .02 : .0045 + .008 * bloom[e]) * clamp((moist[e] - (free ? .3 : .44)) * 3), add = Math.floor(rate * 255 + (this.time * 7.3 + e * .37) % 1); if (add <= 0) continue;
      const ci = e % EN * EPIX, cj = (e / EN | 0) * EPIX, S = this.S, cap = free ? 255 : 70 + 34 * bloom[e] | 0;
      for (let j = cj; j < cj + EPIX; j++) for (let i = ci; i < ci + EPIX; i++) {
        const k = (j * VN + i) * 4; if (S[k] > 250) continue;
        if (S[k + 3] < cap) { const a = Math.min(cap - S[k + 3], add); S[k + 3] += a; this.eSprout[e] += a / 255 * CELL_AREA; }
        else if (free) { const a = Math.min(255 - S[k], add); S[k] += a; const dk = (j / RATIO | 0) * DN + (i / RATIO | 0); if (this.W.D[dk * 4] >= 12) { const da = a / 255 * CELL_AREA, f = da * this.W.D[dk * 4 + 1] / 255; this.eCut[e] -= da; this.eFlCut[e] -= f; this.cutTotal -= da; this.zCut[this.eZone[e]] -= da; const o = this.W.order[dk]; if (o) this.oCut[o - 1] -= da; } }
      }
      this.mark(ci, ci + EPIX - 1, cj, cj + EPIX - 1);
    }
  }
  // 從狀態格重算所有累計（驗證與讀檔用）
  recount() {
    const E2 = EN * EN, r = { eCut: new Float64Array(E2), eSprout: new Float64Array(E2), eFlCut: new Float64Array(E2), oCut: new Float64Array(6), zCut: new Float64Array(6), cutTotal: 0 }, { S, W } = this;
    for (let j = 0; j < VN; j++) for (let i = 0; i < VN; i++) {
      const k = (j * VN + i) * 4, e = (j / EPIX | 0) * EN + (i / EPIX | 0); if (S[k + 3]) r.eSprout[e] += S[k + 3] / 255 * CELL_AREA;
      if (S[k] === 255) continue; const dk = (j / RATIO | 0) * DN + (i / RATIO | 0); if (W.D[dk * 4] < 12) continue;
      const da = (255 - S[k]) / 255 * CELL_AREA; r.eCut[e] += da; r.eFlCut[e] += da * W.D[dk * 4 + 1] / 255; r.cutTotal += da; r.zCut[this.eZone[e]] += da; const o = W.order[dk]; if (o) r.oCut[o - 1] += da;
    }
    return r;
  }
  height(x, z) { const i = Math.floor((x + HALF) / VC), j = Math.floor((z + HALF) / VC); if (i < 0 || j < 0 || i >= VN || j >= VN) return 0; return this.S[(j * VN + i) * 4] / 255 * this.W.dens(x, z); }
}
