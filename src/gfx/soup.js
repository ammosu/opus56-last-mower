// 合併幾何的小工具：盒、管、旋轉體。每頂點帶 aM = (材質編號, 亂數, u, v)
import * as THREE from 'three';
export class Soup {
  constructor() { this.p = []; this.n = []; this.m = []; this.i = []; this.base = null; }
  xf(m) { this.base = m; return this; }
  v(x, y, z, nx, ny, nz, m, r, u, w) { if (this.base) { const e = this.base.elements, X = x, Y = y, Z = z, a = nx, b = ny, c = nz; x = e[0] * X + e[4] * Y + e[8] * Z + e[12]; y = e[1] * X + e[5] * Y + e[9] * Z + e[13]; z = e[2] * X + e[6] * Y + e[10] * Z + e[14]; nx = e[0] * a + e[4] * b + e[8] * c; ny = e[1] * a + e[5] * b + e[9] * c; nz = e[2] * a + e[6] * b + e[10] * c; } this.p.push(x, y, z); this.n.push(nx, ny, nz); this.m.push(m, r, u, w); return this.p.length / 3 - 1; }
  quad(a, b, c, d, n, m, r = 0, uv = [0, 0, 1, 0, 1, 1, 0, 1]) { const q = [a, b, c, d].map((p, i) => this.v(...p, ...n, m, r, uv[i * 2], uv[i * 2 + 1])); this.i.push(q[0], q[1], q[2], q[0], q[2], q[3]); }
  // 盒：中心 x,z、底 y；uv 用公尺
  box(x, y, z, w, h, d, m, r = 0, yaw = 0, skip = 0) {
    const c = Math.cos(yaw), s = Math.sin(yaw), P = (a, b, e) => [x + a * c + e * s, y + b, z - a * s + e * c], N = (a, b, e) => [a * c + e * s, b, -a * s + e * c], W = w / 2, D = d / 2;
    this.quad(P(-W, 0, D), P(W, 0, D), P(W, h, D), P(-W, h, D), N(0, 0, 1), m, r, [0, 0, w, 0, w, h, 0, h]); this.quad(P(W, 0, -D), P(-W, 0, -D), P(-W, h, -D), P(W, h, -D), N(0, 0, -1), m, r, [0, 0, w, 0, w, h, 0, h]);
    this.quad(P(W, 0, D), P(W, 0, -D), P(W, h, -D), P(W, h, D), N(1, 0, 0), m, r, [0, 0, d, 0, d, h, 0, h]); this.quad(P(-W, 0, -D), P(-W, 0, D), P(-W, h, D), P(-W, h, -D), N(-1, 0, 0), m, r, [0, 0, d, 0, d, h, 0, h]);
    if (!(skip & 1)) this.quad(P(-W, h, D), P(W, h, D), P(W, h, -D), P(-W, h, -D), N(0, 1, 0), m, r, [0, 0, w, 0, w, d, 0, d]); if (!(skip & 2)) this.quad(P(-W, 0, -D), P(W, 0, -D), P(W, 0, D), P(-W, 0, D), N(0, -1, 0), m, r, [0, 0, w, 0, w, d, 0, d]);
  }
  // 沿折線的管；rad 可為函式 t→半徑
  tube(pts, rad, sides, m, r = 0, cap = false) {
    const P = pts.map(p => new THREE.Vector3(...p)), up = new THREE.Vector3(0, 1, 0); let pr = null, nrm = new THREE.Vector3(); const T = new THREE.Vector3(), B = new THREE.Vector3(); let L = 0;
    P.forEach((p, k) => { T.copy(P[Math.min(P.length - 1, k + 1)]).sub(P[Math.max(0, k - 1)]).normalize(); if (!k) { nrm.crossVectors(Math.abs(T.y) > .9 ? new THREE.Vector3(1, 0, 0) : up, T).normalize(); } else { nrm.addScaledVector(T, -nrm.dot(T)).normalize(); L += p.distanceTo(P[k - 1]); } B.crossVectors(T, nrm); const R = typeof rad === 'function' ? rad(k / (P.length - 1)) : rad, ring = []; for (let j = 0; j <= sides; j++) { const a = j / sides * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), nx = nrm.x * c + B.x * s, ny = nrm.y * c + B.y * s, nz = nrm.z * c + B.z * s; ring.push(this.v(p.x + nx * R, p.y + ny * R, p.z + nz * R, nx, ny, nz, m, r, j / sides * R * 6.28, L)); } if (pr) for (let j = 0; j < sides; j++) this.i.push(pr[j], pr[j + 1], ring[j + 1], pr[j], ring[j + 1], ring[j]); pr = ring; });
    if (cap) { const c = this.v(P[P.length - 1].x, P[P.length - 1].y, P[P.length - 1].z, T.x, T.y, T.z, m, r, 0, L); for (let j = 0; j < sides; j++) this.i.push(pr[j], pr[j + 1], c); }
  }
  // 旋轉體：prof = [[半徑, y], …]，軸為 Y；seams 讓硬邊分開
  lathe(prof, sides, m, r = 0, a0 = 0, a1 = Math.PI * 2, inv = false) {
    for (let k = 0; k < prof.length - 1; k++) { const [r0, y0] = prof[k], [r1, y1] = prof[k + 1]; if (Math.hypot(r1 - r0, y1 - y0) < 1e-6) continue; const smooth = (i) => { const a = prof[Math.max(0, i - 1)], b = prof[i], c = prof[Math.min(prof.length - 1, i + 1)]; const e0 = [b[0] - a[0], b[1] - a[1]], e1 = [c[0] - b[0], c[1] - b[1]], l0 = Math.hypot(...e0) || 1, l1 = Math.hypot(...e1) || 1, d = (e0[0] * e1[0] + e0[1] * e1[1]) / l0 / l1, own = [r1 - r0, y1 - y0]; let e = d > .72 ? [e0[0] / l0 + e1[0] / l1, e0[1] / l0 + e1[1] / l1] : own; const l = Math.hypot(...e) || 1; return [e[1] / l, -e[0] / l]; }, n0 = smooth(k), n1 = smooth(k + 1), sg = inv ? -1 : 1; let p = null;
      for (let j = 0; j <= sides; j++) { const a = a0 + (a1 - a0) * j / sides, c = Math.sin(a), s = Math.cos(a), u = this.v(c * r0, y0, s * r0, c * n0[0] * sg, n0[1] * sg, s * n0[0] * sg, m, r, a, y0), w = this.v(c * r1, y1, s * r1, c * n1[0] * sg, n1[1] * sg, s * n1[0] * sg, m, r, a, y1); if (p) { if (!inv) this.i.push(p[0], u, w, p[0], w, p[1]); else this.i.push(p[0], w, u, p[0], p[1], w); } p = [u, w]; } }
  }
  sphere(x, y, z, rx, ry, rz, n, m, r = 0) { const id = []; for (let j = 0; j <= n; j++) { const v = j / n * Math.PI, row = []; for (let i = 0; i <= n * 2; i++) { const u = i / n * Math.PI, a = Math.sin(v) * Math.sin(u), b = Math.cos(v), c = Math.sin(v) * Math.cos(u), l = Math.hypot(a / rx, b / ry, c / rz) || 1; row.push(this.v(x + a * rx, y + b * ry, z + c * rz, a / rx / l, b / ry / l, c / rz / l, m, r, u, v)); } id.push(row); } for (let j = 0; j < n; j++) for (let i = 0; i < n * 2; i++) this.i.push(id[j][i], id[j + 1][i], id[j + 1][i + 1], id[j][i], id[j + 1][i + 1], id[j][i + 1]); }
  get empty() { return !this.i.length; }
  // small：法線壓成 8 位元（建築這種大宗平面用）。
  geo(small = false) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); if (small) { const n = this.n, c = n.length / 3, a = new Int8Array(c * 4); for (let i = 0; i < c; i++) { const l = 127 / (Math.hypot(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]) || 1); for (let k = 0; k < 3; k++) a[i * 4 + k] = Math.round(n[i * 3 + k] * l); } g.setAttribute('normal', new THREE.BufferAttribute(a, 4, true)); } else g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('aM', new THREE.Float32BufferAttribute(this.m, 4)); g.setIndex(this.i); return g; }
  // 轉完就把暫存陣列放掉：閉包會一直抓著它們，全城約 200 MB
  free() { this.p = []; this.n = []; this.m = []; this.i = []; }
}
export const T4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s));
