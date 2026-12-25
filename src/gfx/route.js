// 高處回看：把這一局真正走過的路從頭畫一遍。割過的是一條淺色的寬痕，只是走過的是細細的虛線
import * as THREE from 'three';
import { U, Mat } from './core.js';
import { ZONES } from '../sim/world.js';
export function makeRoute(sim) {
  const g = new THREE.Group(), un = { uHead: { value: 0 }, uB: { value: 1 }, uPx: { value: .0005 } }; g.visible = false; let len = 1, line = null, dots = null;
  const lm = Mat({ name: 'route', cast: false, transparent: true, depthWrite: false, raw: true, side: THREE.DoubleSide, u: un, attr: 'in vec3 position; in vec4 aT;', vary: 'vec3 vT;', vs: /* glsl */`uniform float uPx;void vert(inout vec3 p,inout vec3 n){float w=max(aT.y>.5?1.0:.35,uPx*length(position-uCam)*(aT.y>.5?3.0:1.7));p=position+vec3(aT.z,0.,aT.w)*w;vT=vec3(aT.xy,sign(aT.z+aT.w*1.7));}`,
    fs: /* glsl */`uniform float uHead,uB;void main(){float d=uHead-vT.x;if(d<0.)discard;float m=step(.5,vT.y),hd=exp(-d*.035);float a=m>.5?.80:.78*smoothstep(.0,.12,abs(fract(vT.x/13.)-.5)-.17);vec3 c=mix(vec3(.30,.95,.55),vec3(1.,.52,.12),m);c=mix(c,vec3(1.3,1.24,1.05),hd);a=max(a,hd);oC=vec4(c*uB,a*(m>.5?.9:.85));}` });
  const dm = Mat({ name: 'routeDot', cast: false, transparent: true, depthWrite: false, raw: true, side: THREE.DoubleSide, u: un, attr: 'in vec3 position; in vec4 aT;', vary: 'vec4 vT;', vs: /* glsl */`uniform float uPx,uHead;void vert(inout vec3 p,inout vec3 n){float on=clamp((uHead-aT.x)/40.,0.,1.),s=uPx*length(position-uCam)*(10.+6.*sin(on*3.1416))*step(.001,on);p=position+vec3(aT.z,0.,aT.w)*s;vT=vec4(aT.zw,aT.y,on);}`,
    fs: /* glsl */`uniform float uB;void main(){float r=length(vT.xy),w=fwidth(r)*1.2;vec3 c;float a;if(vT.z<.5){float an=atan(vT.y,vT.x),q=.62+.30*cos(an*5.);a=smoothstep(q+w,q-w,r);c=mix(vec3(1.,.80,.34),vec3(1.,.93,.97),smoothstep(.20,.20+w,r));}else{float b=max(abs(vT.x),abs(vT.y));a=smoothstep(.72+w,.72-w,b);if(vT.z>1.5)a*=smoothstep(.40-w,.40+w,b);c=vec3(1.,.74,.30);}oC=vec4(c*uB,a*vT.w);}` });
  lm.depthTest = dm.depthTest = false;
  const geo = (p, t, i) => { const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); G.setAttribute('aT', new THREE.Float32BufferAttribute(t, 4)); G.setIndex(i); return G; };
  const put = (old, G, m, o) => { old?.geometry.dispose(); old?.removeFromParent(); const q = new THREE.Mesh(G, m); q.frustumCulled = false; q.renderOrder = o; q.userData.noCast = true; g.add(q); return q; };
  // 從足跡建線：每段一個四邊形，兩端的法線取前後平均，轉彎才不會斷
  g.userData.build = () => {
    const T = []; for (const p of sim.trail) { const l = T[T.length - 1]; if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) > 1.3 || p[2] !== l[2]) T.push(p); } if (T.length < 2) { g.userData.ok = false; return; }
    const P = [], A = [], I = [], arc = [0]; for (let i = 1; i < T.length; i++) { const d = Math.hypot(T[i][0] - T[i - 1][0], T[i][1] - T[i - 1][1]); arc.push(arc[i - 1] + d); } len = arc[arc.length - 1] + 30;
    const N = T.map((p, i) => { const a = T[Math.max(0, i - 1)], b = T[Math.min(T.length - 1, i + 1)], x = b[0] - a[0], z = b[1] - a[1], l = Math.hypot(x, z) || 1; return [-z / l, x / l]; });
    for (let i = 1; i < T.length; i++) { if (arc[i] - arc[i - 1] > 40) continue; /* 讀檔或瞬移造成的斷點 */ const o = P.length / 3; for (const k of [i - 1, i]) for (const s of [-1, 1]) { P.push(T[k][0], sim.W.terrain(T[k][0], T[k][1]) + 1, T[k][1]); A.push(arc[k], T[i][2], N[k][0] * s, N[k][1] * s); } I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    line = put(line, geo(P, A, I), lm, 60);
    // 做完的小事開成一朵花；回報過的樁是方塊，結案實心、沒達標空心
    const D = [], E = [], J = [], near = (x, z) => { let b = 0, d = 1e9; T.forEach((p, i) => { const q = Math.hypot(p[0] - x, p[1] - z); if (q < d) { d = q; b = i; } }); return arc[b]; }, dot = (x, z, k) => { const o = D.length / 3, a = near(x, z); for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { D.push(x, sim.W.terrain(x, z) + 1.5, z); E.push(a, k, u, v); } J.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    sim.orders.forEach((o, q) => { if (o.reported) dot(...ZONES[q].post, o.done ? 1 : 2); }); sim.care.forEach((k, q) => { if (k.done) { const C = sim.W.care[q], p = C.to || C.pts[(C.pts.length - 1) >> 1]; dot(p.x, p.z, 0); } }); if (D.length) dots = put(dots, geo(D, E, J), dm, 61); else if (dots) { dots.removeFromParent(); dots = null; }
    g.userData.ok = true;
  };
  // k：0～1 畫到哪裡；view 給曝光與像素大小，線寬與亮度在任何高度、任何時段都一樣
  g.userData.play = (k, view) => { if (k < 0 || !g.userData.ok) { g.visible = false; return; } g.visible = true; un.uHead.value = k * len; un.uB.value = 1.35 / Math.max(.05, view.post.look.auto * view.post.look.exposure); un.uPx.value = 2 * Math.tan(view.cam.fov * Math.PI / 360) / Math.max(200, view.H) * Math.max(1, view.H / 1080); };
  return g;
}
