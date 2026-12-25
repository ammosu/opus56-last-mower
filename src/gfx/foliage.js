// 葉叢：真幾何葉片的實例化。樹冠、爬牆藤、屋頂林都用這一套；遠處減片放大，看不出換級
import * as THREE from 'three';
import { Mat, U } from './core.js';
import { RNG } from '../sim/util.js';
function cluster(n, seed, spread, L, W, seg) { // 一叢葉：每片中脈對折
  const rng = RNG(seed), p = [], nn = [], c = [], ix = [];
  for (let k = 0; k < n; k++) {
    const a = rng() * 6.283, b = Math.acos(1 - rng() * 1.5), d = spread * Math.cbrt(rng()), ox = Math.sin(b) * Math.cos(a) * d, oy = Math.cos(b) * d * .8, oz = Math.sin(b) * Math.sin(a) * d, ya = a + (rng() - .5) * 1.6, pi = .35 - rng() * 1.1, l = L * (.7 + .6 * rng()), w = W * (.75 + .5 * rng()), r = rng();
    const f = [Math.cos(ya) * Math.cos(pi), Math.sin(pi), Math.sin(ya) * Math.cos(pi)], s = [-Math.sin(ya), 0, Math.cos(ya)], u = [f[1] * s[2], f[2] * s[0] - f[0] * s[2], -f[1] * s[0]]; const V = (t, e, li) => { p.push(ox + f[0] * l * t + s[0] * w * e + u[0] * li, oy + f[1] * l * t + u[1] * li - .22 * l * t * t, oz + f[2] * l * t + s[2] * w * e + u[2] * li); const q = [u[0] - s[0] * e * .5 + ox / spread * .5, u[1] + .25 + oy / spread * .5, u[2] - s[2] * e * .5 + oz / spread * .5], m = Math.hypot(...q) || 1; nn.push(q[0] / m, q[1] / m, q[2] / m); c.push(t, r, d / spread, e); return p.length / 3 - 1; };
    if (seg > 2) { const st = [[.10, .62], [.30, 1], [.55, .84], [.80, .42]], b0 = V(0, 0, 0); let pr = null; for (const [t, e] of st) { const q = [V(t, -e, .20 * w * e), V(t, 0, 0), V(t, e, .20 * w * e)]; if (!pr) ix.push(b0, q[1], q[0], b0, q[2], q[1]); else ix.push(pr[0], pr[1], q[1], pr[0], q[1], q[0], pr[1], pr[2], q[2], pr[1], q[2], q[1]); pr = q; } const t = V(1, 0, 0); ix.push(pr[0], pr[1], t, pr[1], pr[2], t); }
    else if (seg > 1) { const b0 = V(0, 0, 0), l1 = V(.38, -1, .18 * w), m1 = V(.4, 0, 0), r1 = V(.38, 1, .18 * w), t = V(1, 0, 0); ix.push(b0, m1, l1, b0, r1, m1, l1, m1, t, m1, r1, t); } else { const b0 = V(0, 0, 0), l1 = V(.42, -1, .1 * w), r1 = V(.42, 1, .1 * w), t = V(1, 0, 0); ix.push(b0, r1, l1, l1, r1, t); }
  } return { p, nn, c, ix };
}
const CL = { banyan: [cluster(16, 1, .42, .17, .040, 3), cluster(16, 1, .42, .17, .042, 2), cluster(16, 2, .47, .205, .058, 1)], mulberry: [cluster(12, 3, .46, .22, .072, 3), cluster(12, 3, .46, .24, .085, 2), cluster(15, 4, .5, .245, .092, 1)], ivy: [cluster(14, 5, .36, .15, .066, 3), cluster(14, 5, .36, .17, .075, 2), cluster(14, 6, .4, .20, .088, 1)] };
const FLX = /* glsl */`
uniform float uBase,uHang;uniform vec3 uC0,uC1;
void vert(inout vec3 p,inout vec3 n){mat3 M3=mat3(modelMatrix);vec3 I=M3*iP.xyz;float sc=iP.w*length(M3[0]);vec3 ctr=modelMatrix[3].xyz;vec3 W=I+ctr;float d=length(ctr+vec3(0.,I.y,0.)-uCam)-uBase;float lod=max(clamp(pow(max(d,18.)/18.,-.85),.07,1.)*mix(1.,uQk,smoothstep(4.,14.,d)),.035);float k=iN.w;if(k>lod){p=vec3(0.,-1e4,0.);return;}
 {vec3 fc=ctr+I;sc*=smoothstep(.45,1.7,length(fc-uCam));vec2 fa=uSeg.xy,fd=uSeg.zw-fa;float ft=sat(dot(fc.xz-fa,fd)/max(dot(fd,fd),1e-4));float fw=mix(2.3,1.,smoothstep(0.,.7,ft));if(fc.y<uCam.y+.8)sc*=smoothstep(.25*fw,.85*fw,length(fc.xz-fa-fd*ft));}sc*=inversesqrt(lod)*smoothstep(0.,.12*lod,lod-k);float a=k*917.,ca=cos(a),sa=sin(a);vec3 q=position;q.xz=mat2(ca,sa,-sa,ca)*q.xz;vec3 m=normal;m.xz=mat2(ca,sa,-sa,ca)*m.xz;
 vec4 E=texture(uEco,wuv(W.xz));float dry=smoothstep(.48,.14,E.r);float gu=gust(W.xz+W.y*.6);float w=uTime*(2.4+2.*fract(a));
 q*=sc;q.y-=uHang*length(q.xz)*.3;p=W+q;vec3 wo=vec3(uWind.x,0.,uWind.y)*(gu*.32*uWind.z)*sat(I.y*.09+.12);wo+=vec3(sin(w+q.x*5.),cos(w*1.3+q.z*6.),sin(w*.8))*.018*uWind.z*(1.+q.x);p+=wo;
 if(dry>.05){p.y-=dry*.12*sc*aC.x;}
 n=normalize(m*.75+normalize(M3*iN.xyz+vec3(0.,1e-5,0.))*.85);float h=fract(a*7.13);vec3 c=mix(uC0,uC1,aC.x*.4+aC.y*.6);c*=.75+.5*h;c=mix(c,vec3(.22,.22,.045),step(.945,aC.y)*.6);
 vec3 dc=mix(vec3(.30,.21,.08),vec3(.42,.31,.13),aC.y);c=mix(c,dc,dry*(.35+.65*step(.35,aC.y)));if(dry>.4&&aC.y<(dry-.4)*1.1)p=vec3(0.,-1e4,0.);
 vL=aC.xw;vCol=c;vAo=mix(.54,1.,iA)*mix(.70,1.,aC.z);vTr=1.-.6*dry;}`;
export const leafMat = (c0, c1, base = 4, hang = 0) => Mat({ name: 'leaf', cen: true, rev: 3, side: THREE.DoubleSide, attr: 'in vec3 position; in vec3 normal; in vec4 aC; in vec4 iP; in vec4 iN; in float iA;', vary: 'vec3 vCol; float vAo; float vTr; vec2 vL;', vs: FLX, fs: 'void surf(inout S s){float e=abs(vL.y),fw=fwidth(vL.x)*7.;float vn=smoothstep(.13,.02,e)*smoothstep(.5,.05,fwidth(vL.y));float sv=smoothstep(.36,.5,abs(fract(vL.x*7.-e*1.5)-.5))*smoothstep(.8,.1,fw)*(1.-e*.5);float vv=max(vn,sv*.55);vec3 C=vCol*(1.-.12*smoothstep(.2,.9,e))*(1.+.55*vv);s.alb=C;s.rough=mix(.5,.3,uWet)+.1*vv;s.ao=vAo;s.tr=vCol*vec3(1.25,1.3,.5)*vTr*vAo*(1.-.42*vv);}', u: { uC0: { value: new THREE.Vector3(...c0) }, uC1: { value: new THREE.Vector3(...c1) }, uBase: { value: base }, uHang: { value: hang } } });
// items: [x,y,z,scale, nx,ny,nz, ao]，座標相對於 center
export function leafMesh(items, mat, kind, center, rng, hi = true) {
  const n = items.length, P = new Float32Array(n * 4), N = new Float32Array(n * 4), A = new Float32Array(n), order = items.map((_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  let r = 0; order.forEach((o, i) => { const q = items[o]; P.set(q.slice(0, 4), i * 4); N.set([q[4], q[5], q[6], (i + .5) / n], i * 4); A[i] = q[7]; r = Math.max(r, Math.hypot(q[0], q[1], q[2]) + q[3]); });
  const mk = cl => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(cl.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(cl.nn, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(cl.c, 4)); g.setIndex(cl.ix); g.setAttribute('iP', iP); g.setAttribute('iN', iN); g.setAttribute('iA', iA); g.instanceCount = n; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), r + 1); return g; };
  const iP = new THREE.InstancedBufferAttribute(P, 4), iN = new THREE.InstancedBufferAttribute(N, 4), iA = new THREE.InstancedBufferAttribute(A, 1), G = CL[kind].map(mk), m = new THREE.Mesh(G[hi ? 1 : 2], mat); m.position.set(...center); m.updateMatrixWorld(); const base = mat.uniforms.uBase.value, cy = items.reduce((s, q) => s + q[1], 0) / n;
  m.userData.geos = G; /* 遠近三級，第一次看到才上傳；漏記憶體測試用它算總數 */
  m.userData.lod = cam => { const e = m.matrixWorld.elements, d = Math.max(0, Math.hypot(cam.x - e[12], cam.z - e[14]) - base), k = U.uQk.value, e2 = Math.min(1, Math.max(0, (d - 5) / 10)), kk = 1 + (k - 1) * e2 * e2 * (3 - 2 * e2), l = Math.max(.035, Math.min(1, Math.max(.07, Math.pow(Math.max(d - 1, 18) / 18, -.85))) * kk); const g = G[d < 7 * k && hi ? 0 : d < 34 * k && hi ? 1 : 2]; if (m.geometry !== g) m.geometry = g; g.instanceCount = Math.ceil(n * l * (m.userData.wear ?? 1)); }; return m;
}
