// 榕樹（氣根、板根）、構樹，以及吞掉市政塔的大榕樹
import * as THREE from 'three';
import { Mat } from './core.js';
import { Soup } from './soup.js';
import { leafMat, leafMesh } from './foliage.js';
import { RNG, clamp } from '../sim/util.js';
export const barkMat = () => Mat({ name: 'bark', attr: 'in vec3 position; in vec3 normal; in vec4 aM;', vary: 'vec4 vM;', vs: 'void vert(inout vec3 p,inout vec3 n){p=(modelMatrix*vec4(position,1.)).xyz;n=normalize(mat3(modelMatrix)*normal);vM=aM;}', fs: /* glsl */`void surf(inout S s){
#ifndef DEPTH
 {vec2 a=uSeg.xy,d=uSeg.zw-a;float l=length(vW.xz-a-d*sat(dot(vW.xz-a,d)/max(dot(d,d),1e-4)));float k=mix(.06,1.,smoothstep(.42,1.0,l));if(l<1.&&fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))))>k)discard;} // 擋在鏡頭與機器人之間的樹幹化開
#endif
 /* 榕樹皮：順著長向的根脊、細而深的縱裂、橫向一短撇一短撇的皮孔、灰白地衣，陰面與近地處長苔 */
 vec2 u=vM.zw,q=u+vec2(vM.y*17.,vM.y*5.);float wp=texture(uNoise,q*vec2(.31,.13)).r-.5;vec2 w=q+vec2(wp*.6,0.);float fw=max(fwidth(u.x),fwidth(u.y)*.7);
 vec4 a=texture(uNoise,w*vec2(.62,.07)),b=texture(uNoise,w*vec2(1.7,.26)+.4),m=texture(uNoise,q*vec2(.83,.71)+.3),f=texture(uNoise,q*vec2(4.7,3.9)),t=texture(uNoise,vW.xz*.4+vW.y*.27);
 float rg=smoothstep(.25,.75,a.a*.6+b.r*.45),near=smoothstep(.030,.006,fw),ck=smoothstep(.050+fw*1.5,.004,abs(b.a-.5+.10*(f.r-.5)))*smoothstep(.30,.55,m.a)*mix(.35,1.,near);
 float ck2=smoothstep(.040,.004,abs(texture(uNoise,q*vec2(.9,2.6)+.7).a-.5+.08*(f.a-.5)))*smoothstep(.52,.72,m.r)*near;
 vec2 lg=q*vec2(17.,62.);lg.x+=.5*mod(floor(lg.y),2.)+.3*h21(vec2(floor(lg.y),3.));vec2 li=floor(lg),lf=fract(lg)-.5;float ln=step(.62,h21(li))*smoothstep(1.,.55,length(lf*vec2(2.3,2.9)))*smoothstep(.010,.003,fw)*(1.-ck);
 float h=rg*.045+.0028*f.a*near+.008*m.a-ck*.011-ck2*.004+ln*.0015; /* 細顆粒起伏要小，不然受光的氣根會變成黑白雜點 */
 vec3 c=mix(vec3(.105,.083,.062),vec3(.235,.205,.165),rg*.65+.35*m.a)*(.74+.52*f.r);c=mix(c,vec3(.185,.125,.082),smoothstep(.55,.75,m.g*.6+b.g*.4)*.35);
 float lc=smoothstep(.605,.635,m.r*.55+t.a*.25+f.a*.22)*smoothstep(.2,.55,rg);c=mix(c,mix(vec3(.30,.31,.26),vec3(.40,.41,.34),f.a),lc*.62);
 c=mix(c,vec3(.33,.265,.19),ln*.65);c*=1.-.72*ck;c*=1.-.45*ck2;
 float up=smoothstep(-.1,.75,s.n.y);vec4 E=texture(uEco,wuv(vW.xz));float mv=t.r*.72+b.a*.12+f.a*.24+.42*up+.20*smoothstep(3.,0.,vW.y)-.10*rg+.10*ck,ms=smoothstep(.52,.66,mv)*smoothstep(.25,.6,E.r);
 c=mix(c,mix(vec3(.040,.070,.014),vec3(.125,.180,.040),f.r*.7+t.a*.3),ms*.88);h+=ms*.004*(.4+f.r);s.alb=c*mix(1.,.6,uWet);s.rough=mix(.94,.55,uWet);
 #ifndef DEPTH
 {vec3 sx=dFdx(vW),sy=dFdy(vW),r1=cross(sy,s.n),r2=cross(s.n,sx);float dt=dot(sx,r1);vec3 g=sign(dt)*(dFdx(h)*r1+dFdy(h)*r2);s.n=normalize(abs(dt)*s.n-g*.9*smoothstep(.06,.012,fw)+s.n*1e-9);}
 #endif
 s.ao=mix(.58,1.,rg)*(1.-.45*ck)*mix(.6,1.,smoothstep(0.,1.2,vM.w));}` });
export function growTree(S, t, y0, items, W) {
  const rng = RNG(t.seed * 1e6 + 13), H = t.h, great = t.kind === 'great', ban = t.kind !== 'mulberry', R = great ? 30 : H * (ban ? .55 : .42), tr = t.r;
  const trunkTop = great ? H * .42 : H * (ban ? .30 : .42), tips = [];
  // 主幹：榕樹是多股纏繞
  const strands = great ? 22 : ban ? (t.h > 14 ? 7 : 4) : 1;
  for (let k = 0; k < strands; k++) { const a = k / strands * 6.283 + rng(), off = strands > 1 ? tr * (great ? .78 : .5) : 0, tw = rng.range(.4, 1.3), pts = []; for (let i = 0; i <= 8; i++) { const u = i / 8, aa = a + tw * u, o = off * (1.25 - .55 * u + .9 * Math.pow(1 - u, 5)); pts.push([Math.cos(aa) * o, u * trunkTop - .4, Math.sin(aa) * o]); } S.tube(pts, u => tr * (great ? .26 : strands > 1 ? .55 : 1) * (1 - .35 * u + .8 * Math.pow(1 - u, 6)), great ? 9 : 8, 0, rng()); }
  // 主枝
  const limbs = great ? 15 : Math.round(rng.range(5, 8) + (H > 14 ? 3 : 0));
  const lead = great ? 0 : ban ? 2 : 3; /* 往上長的主枝，填滿樹冠中央 */
  for (let k = 0; k < limbs + lead; k++) {
    const up1 = k >= limbs;
    const a = k / limbs * 6.283 + rng.range(-.3, .3), el = up1 ? rng.range(1.12, 1.42) : rng.range(.25, .95), L = up1 ? R * rng.range(.62, .86) * (ban ? .9 : 1.15) : R * rng.range(.7, 1.05), pts = [], base = trunkTop * (up1 ? .96 : rng.range(.62, 1.0)); let x = Math.cos(a) * tr * .4, y = base, z = Math.sin(a) * tr * .4, d = a, e = el; const n = 7, LL = ban ? L : L * (up1 ? rng.range(.75, 1.25) : rng.range(.62, 1.42)); /* 小樹枝條長短不一，樹冠才不會是修剪過的圓球 */
    for (let i = 0; i <= n; i++) { pts.push([x, y, z]); d += rng.range(-.25, .25); e = e * (up1 ? .955 : .86) + rng.range(-.06, .08); const s = LL / n; x += Math.cos(d) * Math.cos(e) * s; z += Math.sin(d) * Math.cos(e) * s; y += Math.sin(e) * s * 1.15; }
    const r0 = tr * (great ? .19 : ban ? .36 : .45); S.tube(pts, u => Math.max(.02, r0 * (1 - .85 * u)), great ? 7 : 6, 0, rng());
    for (let i = 2; i <= n; i++) { const p = pts[i], m = great ? 5 : 3; for (let q = 0; q < m; q++) { const b = rng() * 6.283, l = R * rng.range(.16, .34), up = rng.range(.0, .9), e1 = [p[0] + Math.cos(b) * l, p[1] + up * l, p[2] + Math.sin(b) * l]; S.tube([p, [(p[0] + e1[0]) / 2, (p[1] + e1[1]) / 2 + l * .08, (p[2] + e1[2]) / 2], e1], u => Math.max(.012, r0 * .28 * (1 - .8 * u)), 4, 0, rng()); tips.push([p, e1, i / n]); }
      // 氣根：垂到地面或半空
      if (ban && rng() < (great ? .95 : H > 14 ? .85 : .5)) for (let q = 0; q < (great ? 4 : 2); q++) { const ox = rng.range(-.8, .8), oz = rng.range(-.8, .8), gx = p[0] + ox, gz = p[2] + oz, gy = (W ? W.terrain(t.x + gx, t.z + gz) : y0) - y0, reach = rng() < .35, bot = reach ? gy - .1 : Math.max(gy + .8, p[1] - rng.range(.25, .8) * (p[1] - gy)); if (p[1] - bot < .8) continue; const pp = []; for (let i = 0; i <= 5; i++) { const u = i / 5; pp.push([gx + Math.sin(u * 5 + q) * .06, p[1] + (bot - p[1]) * u, gz + Math.cos(u * 4 + q) * .06]); } S.tube(pp, u => (reach ? .035 + (great ? .05 : .02) : .014) * (reach ? 1 + .5 * u : 1 - .6 * u), 4, 0, rng()); } }
  }
  // 葉：沿細枝外側成團，外殼亮、裡面暗
  const cy = trunkTop + R * .35, per = great ? 70 : H > 14 ? 11 : 10, sp = great ? 2.9 : .55 + H * .055;
  if (!ban) { /* 構樹：葉子一團一團長在枝端，團與團之間透得到天；每團自己有亮面與暗面 */
    for (const [a, b, u0] of tips) { if (u0 < .5 && rng() < .55) continue; const rx = (.34 + H * .030) * rng.range(.75, 1.3), ry = rx * rng.range(.42, .62), n = Math.round(30 * Math.pow(rx / .58, 1.6)); for (let q = 0; q < n; q++) { const th = rng() * 6.283, cz = rng() * 1.5 - .5, sr = Math.sqrt(Math.max(0, 1 - cz * cz)), k = .45 + .6 * Math.sqrt(rng()), ox = Math.cos(th) * sr * k, oy = cz * k, oz = Math.sin(th) * sr * k, x = b[0] + ox * rx, y = b[1] + oy * ry, z = b[2] + oz * rx, nx = x / R, ny = (y - cy) / (R * .6), nz = z / R, l = Math.hypot(nx, ny, nz) || 1; items.push([x, y, z, rng.range(.42, .78), nx / l * .55 + ox * .8, ny / l * .4 + oy * .8 + .35, nz / l * .55 + oz * .8, clamp((.30 + .62 * Math.min(1, l * l)) * (.62 + .42 * clamp(oy + .55)))]); } }
    return; }
  for (const [a, b] of tips) for (let q = 0; q < per; q++) { const u = rng.range(.25, 1.15), x = a[0] + (b[0] - a[0]) * u + rng.gauss() * sp, y = a[1] + (b[1] - a[1]) * u + rng.gauss() * sp * .55, z = a[2] + (b[2] - a[2]) * u + rng.gauss() * sp, nx = x / R, ny = (y - cy) / (R * .55), nz = z / R, l = Math.hypot(nx, ny, nz) || 1; items.push([x, y, z, rng.range(.8, 1.35) * (great ? 1.3 : H > 14 ? 1.25 : 1), nx / l, ny / l + .3, nz / l, clamp(.12 + .95 * l * l * (.6 + .5 * clamp(ny + .4)))]); }
}
export function makeTrees(sim) {
  const g = new THREE.Group(), W = sim.W, rng = RNG(99), bm = barkMat(), M = { banyan: leafMat([.028, .072, .014], [.075, .145, .026], 6), mulberry: leafMat([.045, .10, .018], [.12, .205, .035], 5), great: leafMat([.028, .072, .014], [.075, .150, .026], 28) }, leafs = []; const roots = new Soup();
  for (const t of W.trees) { const S = new Soup(), items = [], y = W.terrain(t.x, t.z); growTree(S, t, y, items, W); const m = new THREE.Mesh(S.geo(true), bm); S.free(); m.position.set(t.x, y, t.z); m.updateMatrixWorld(); m.matrixAutoUpdate = false; g.add(m); const l = leafMesh(items, M[t.kind], t.kind === 'mulberry' ? 'mulberry' : 'banyan', [t.x, y, t.z], rng, t.kind !== 'great'); g.add(l); leafs.push(l); t.top = y + t.h; }
  for (const r of W.roots) { const { P, R } = W.rootLine(r); roots.tube(P, u => R[Math.round(u * (R.length - 1))], r.r > .3 ? 12 : 8, 0, rng()); }
  const rm = new THREE.Mesh(roots.geo(), bm); rm.frustumCulled = false; rm.userData.cas = 3; g.add(rm);
  g.userData.update = ({ cam }) => { for (const l of leafs) l.userData.lod(cam.position); }; return g;
}
