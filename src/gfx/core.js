// 渲染核心：共用 uniform、GLSL 程式庫、材質產生器、四段級聯陰影
import * as THREE from 'three';
import { SIZE, HALF, HN, HC, VN, DN, EN } from '../sim/world.js';
import { hash2 } from '../sim/util.js';
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), u = value => ({ value });
export const U = {
  uTime: u(0), uQk: u(1), uSun: u(V3(0, 1, 0)), uSunCol: u(V3(3, 2.8, 2.4)), uZen: u(V3(.2, .4, .8)), uHor: u(V3(.7, .8, .9)), uGnd: u(V3(.1, .1, .06)), uAnti: u(V3(.5, .6, .75)), uAmH: u(V3(.7, .8, .9)), uLow: u(0), uCloud: u(V3(.5, 0, 0)), uDuskD: u(new THREE.Vector2(1, 0)), uAmb: u(1), uCam: u(V3()), uFog: u(new THREE.Vector4(.002, .02, 0, 0)), uFogCol: u(V3(.6, .7, .8)),
  uWet: u(0), uRain: u(0), uGale: u(0), uWind: u(V3(.8, .6, .5)), uNight: u(0), uRobot: u(new THREE.Vector4()), uRobotF: u(new THREE.Vector4(0, 0, 1, 0)), uSeg: u(new THREE.Vector4(0, 0, 0, 0)), uTrail: u(Array.from({ length: 10 }, () => new THREE.Vector4())), uDeck: u(new THREE.Vector4(0, 0, 0, 1)), uDeckP: u(new THREE.Vector4(.55, 0, 0, 0)),
  uState: u(null), uDist: u(null), uHgt: u(null), uEco: u(null), uEco2: u(null), uNoise: u(null), uMark: u(null), uSh: u(null), uShM: u([0, 1, 2, 3].map(() => new THREE.Matrix4())), uShR: u(new THREE.Vector4(1, 1, 1, 1)), uShOn: u(1), uHaze: u(0), uLamp: u(0), uLampP: u(V3()), uFlash: u(0), uBolt: u(new THREE.Vector4(0, 1, 0, 0)), uBow: u(0), uClear: u(1),
};
export const LIB = /* glsl */`
#define PI 3.14159265
#define sat(x) clamp(x,0.,1.)
uniform float uBow,uQk,uTime,uAmb,uLow,uWet,uRain,uGale,uNight,uHaze,uLamp,uFlash,uShOn; uniform vec3 uSun,uSunCol,uZen,uHor,uAnti,uAmH,uCloud,uGnd,uCam,uFogCol,uWind,uLampP; uniform vec2 uDuskD; uniform vec4 uBolt,uFog,uRobot,uRobotF,uSeg,uShR,uDeck,uDeckP;
uniform sampler2D uState,uDist,uEco,uEco2,uNoise,uMark; uniform highp sampler2D uHgt; uniform mat4 uShM[4];
const float SIZE=${SIZE.toFixed(1)}, HALF=${HALF.toFixed(1)}, HC=${HC.toFixed(4)}, VN=${VN.toFixed(1)};
float h11(float p);
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 h33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
uvec3 pcg(uvec3 v){v=v*1664525u+1013904223u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;v^=v>>16u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;return v;}
vec3 pcgf(ivec3 p){return vec3(pcg(uvec3(p+ivec3(32768))))*(1./4294967295.);}
vec2 wuv(vec2 xz){return (xz+HALF)/SIZE;}
float terr(vec2 xz){ // 與 CPU 相同的三角形內插
 vec2 g=clamp((xz+HALF)/HC,vec2(0.),vec2(${(HN - 1.001).toFixed(3)}));ivec2 i=ivec2(g);vec2 f=g-vec2(i);
 float a=texelFetch(uHgt,i,0).r,b=texelFetch(uHgt,i+ivec2(1,0),0).r,c=texelFetch(uHgt,i+ivec2(0,1),0).r,d=texelFetch(uHgt,i+ivec2(1,1),0).r;
 return f.x>f.y?a+(b-a)*f.x+(d-b)*f.y:a+(d-c)*f.x+(c-a)*f.y;}
vec3 terrN(vec2 xz){float e=.6;return normalize(vec3(terr(xz-vec2(e,0))-terr(xz+vec2(e,0)),2.*e,terr(xz-vec2(0,e))-terr(xz+vec2(0,e))));}
bool onDeck(vec2 p){return abs(p.y+54.)<4.2&&p.x>-213.8&&p.x<106.8;}
// 草屑帶：刀盤往右側排草，落在這一刀的右緣。回傳濃度與割下多久（秒）
float swath(vec2 x,vec4 raw,out float age){age=max(0.,uDeckP.w-raw.b*2040.);float g=(raw.g*255.-1.)/254.*6.2831853;vec2 d=vec2(sin(g),cos(g)),r=vec2(-d.y,d.x);vec4 n=texture(uNoise,x*.83);vec2 q=x+r*(.10+.52*n.a)+d*(n.r-.5)*.3;vec4 o=texelFetch(uState,ivec2(clamp((q+HALF)/SIZE,0.,.9999)*VN),0);float go=(o.g*255.-1.)/254.*6.2831853;float e=max(step(.5,o.r),step(.12,1.-dot(d,vec2(sin(go),cos(go)))));return e*smoothstep(.22,.5,texture(uNoise,x*.19).g*.7+n.b*.4);}
// 割開以後曬乾的程度：矮茬與割痕邊緣的草，一分鐘內由綠轉黃；下雨或冒新芽就不算
float parch(vec4 raw,float moist){return raw.r>.45?0.:smoothstep(6.,52.,uDeckP.w-raw.b*2040.)*(1.-sat(raw.a*1.6))*smoothstep(.98,.70,moist)*(1.-uRain);}
float gust(vec2 xz){vec2 q=xz*.017-uWind.xy*uTime*.055;return texture(uNoise,q).r*.7+texture(uNoise,q*3.1+.3).a*.5-.25;}
`;
export const FLIB = /* glsl */`
uniform highp sampler2DShadow uSh;
struct S{vec3 alb;vec3 n;float rough;float metal;vec3 emi;vec3 tr;float ao;float coat;};
// uHor 是太陽那一側的地平線色，uAnti 是背對太陽那一側；uLow 是太陽貼近地平線的程度
float azi(vec2 d){float l=length(d);return l<1e-4?.5:sat(.5+.5*dot(d/l,uDuskD));} // uDuskD：日出日落的方位，入夜後不跟著月亮跑
vec3 sky(vec3 d){float y=max(d.y,0.),s=max(dot(d,uSun),0.),az=azi(d.xz);vec3 h=mix(uAnti,uHor,smoothstep(.05,.95,az));h+=uHor*uLow*.55*pow(az,7.);vec3 c=mix(h,uZen,pow(y,mix(.42,.52,uLow)));
 float bl=(y-.17)/.11;c+=uLow*uHor*vec3(.24,.13,.30)*exp(-bl*bl)*(1.-az);bl=(y-.30)/.19;c+=uLow*az*uHor.r*vec3(-.075,.095,.035)*exp(-bl*bl);c+=uSunCol*(.05*pow(s,6.)+.10*pow(s,40.))*(1.+.9*uLow)*(1.-.7*uHaze);return max(c,0.);}
vec3 envR(vec3 d,float r){ // 反射用：天空＋地平線的森林剪影
 vec3 c=sky(normalize(vec3(d.x,max(d.y,.02),d.z)));float a=atan(d.x,d.z);float hgt=.16+.2*texture(uNoise,vec2(a*.9,.2)).r+.10*texture(uNoise,vec2(a*3.7,.6)).a;
 vec3 g=mix(uGnd*.9+uZen*.10,uSunCol*vec3(.05,.075,.02)+uHor*.10,texture(uNoise,vec2(a*2.,d.y*1.4)).a);return mix(g,c,smoothstep(hgt-.03-r*.3,hgt+.02+r*.3,d.y));}
float shAt(vec3 p,int i){vec4 q=uShM[i]*vec4(p,1.);vec3 c=q.xyz*.5+.5;if(any(lessThan(c.xy,vec2(.012)))||any(greaterThan(c.xy,vec2(.988))))return -1.;
 vec2 o=vec2(float(i&1),float(i>>1));float z=c.z;if(z>1.)return 1.;vec2 t=vec2(1./4096.);vec2 b=(c.xy+o)*.5;float s=0.;
 if(i==0){for(int k=0;k<8;k++){float an=float(k)*2.39996+.4,r=.35+1.75*sqrt((float(k)+.5)/8.);s+=texture(uSh,vec3(b+vec2(cos(an),sin(an))*r*t,z));}return s*.125;}
 s+=texture(uSh,vec3(b+vec2(.45,1.0)*t,z));s+=texture(uSh,vec3(b+vec2(-1.0,.45)*t,z));s+=texture(uSh,vec3(b+vec2(-.45,-1.0)*t,z));s+=texture(uSh,vec3(b+vec2(1.0,-.45)*t,z));return s*.25;}
float gFol=0.;
float shadow(vec3 p,vec3 n){if(uShOn<.5)return 1.;float dn=dot(n,uSun),nl=1.-sat(abs(dn));if(dn<0.&&gFol>.5)n=-n;for(int i=0;i<4;i++){float s=shAt(p+n*uShR[i]*(1.4+2.8*nl)+uSun*uShR[i]*(1.+2.6*gFol),i);if(s>=0.)return s;}return 1.;}
vec3 lit(S s,vec3 wp,vec3 V,float sh){
 vec3 N=s.n;float nl=dot(N,uSun);vec3 sc=uSunCol*sh;vec3 dif=s.alb*(1.-s.metal);
 float up=N.y*.5+.5;float fol=step(.0004,s.tr.g);vec3 amb=mix(uGnd,mix(uAmH*.60,uZen,mix(.36,.26,fol)),smoothstep(0.,1.,up))+mix(uAmH,uHor*(1.+uLow),uLow*azi(N.xz))*vec3(1.05,1.,.88)*.18*(1.-abs(N.y));
 vec2 q=wuv(wp.xz);float shade=texture(uDist,q).b*smoothstep(12.,3.,wp.y);amb*=(1.-.42*shade)*uAmb*s.ao;
 vec3 c=dif*(max(nl,0.)*sc+amb);
 float vs=pow(sat(dot(-V,uSun)),5.);c+=s.tr*(sc*(max(-nl,0.)*.85+.22+vs*1.1)+amb*.28); // 葉片透光
 if(uLow>.01){float g=azi(-V.xz);c+=(s.tr*(.12+.62*g*g*g)+dif*(.03+.27*sat(dot(N.xz,uDuskD))))*uHor*uLow*s.ao*(1.-.5*shade);} /* 日出日落：樓影裡的葉子也被那半邊天空的餘光照透 */
 vec3 H=normalize(V+uSun);float a=max(s.rough*s.rough,.003),a2=a*a,nh=sat(dot(N,H)),nv=max(dot(N,V),.03),vh=sat(dot(V,H));
 vec3 F0=mix(vec3(.04),s.alb,s.metal);float D=a2/(PI*pow(nh*nh*(a2-1.)+1.,2.));float G=.25/max(mix(sat(nl)*nv,1.,.0)+a*.3,.04);vec3 F=F0+(1.-F0)*pow(1.-vh,5.);
 c+=sc*max(nl,0.)*min(D*G*F,vec3(18.));
 vec3 R=reflect(-V,N);vec3 Fe=F0+(max(vec3(1.-s.rough),F0)-F0)*pow(1.-nv,5.);c+=envR(R,s.rough)*Fe*(1.-s.rough*.72)*s.ao*uAmb*(1.-.45*shade)*mix(1.,.30,fol);
 if(s.coat>0.){float f=.04+.96*pow(1.-nv,5.);c=mix(c,envR(R,.05),f*s.coat*s.ao);float D2=.0009/(PI*pow(nh*nh*(.0009-1.)+1.,2.));c+=sc*max(nl,0.)*min(D2*.05,9.)*s.coat;}
 if(uLamp>.001){vec3 L=uLampP-wp;float d2=dot(L,L),d=sqrt(d2);L/=d;float cone=smoothstep(.55,.9,dot(-L,uRobotF.xyz));c+=(dif*max(dot(N,L),0.)+s.tr*.4)*vec3(1.,.86,.62)*uLamp*cone*9.5/(4.+d2);}
 return c+s.emi+dif*uFlash*vec3(1.2,1.4,1.8)*(.5+.5*N.y);}
vec3 bow(vec3 d){float a=acos(clamp(-dot(d,uSun),-1.,1.))*57.2958,t=(a-39.9)/2.6,q=(53.6-a)/3.4;vec3 c=vec3(smoothstep(.42,.80,t)*smoothstep(1.2,.92,t),smoothstep(.18,.48,t)*smoothstep(.86,.60,t),smoothstep(-.12,.16,t)*smoothstep(.56,.28,t)+.25*smoothstep(-.3,0.,t)*smoothstep(.2,0.,t));
 c+=.22*vec3(smoothstep(.42,.80,q)*smoothstep(1.2,.92,q),smoothstep(.18,.48,q)*smoothstep(.86,.60,q),smoothstep(-.12,.16,q)*smoothstep(.56,.28,q));return (c+.13*smoothstep(41.,24.,a))*vec3(1.,.86,1.05)*uBow*(uHor*.30+uSunCol*.055)*smoothstep(-.02,.06,d.y);} /* 雨後的虹：主虹、淡淡的霓，虹內側的天比較亮 */
vec3 fogA(vec3 c,vec3 wp){vec3 d=wp-uCam;float L=length(d);d/=L;float h=uFog.y;float a=uCam.y*h,b=d.y*h*L;float od=uFog.x*L*exp(-max(a,-2.))*(abs(b)>1e-4?(1.-exp(-b))/b:1.);
 od+=uFog.z*L;float f=1.-exp(-od);float s=max(dot(d,uSun),0.);vec3 fb0=mix(uFogCol,uAnti*.72+uZen*.24,uLow*(1.-azi(d.xz)));fb0=mix(fb0,uAmH*.66,uLow*.80*smoothstep(260.,50.,L)); /* 日落時近處的霧在樓影裡，只吃天光 */vec3 fc=fb0*mix(mix(vec3(.46,.56,.66),vec3(1.),uRain),vec3(1.),smoothstep(50.,420.,L)*.75+.25*uNight)+uSunCol*(.10*pow(s,8.)+mix(.012,.04,uLow)*pow(s,2.))*(1.+1.4*uLow)*smoothstep(20.,260.,L);c=mix(c,fc,sat(f));if(uBow>.01)c+=bow(d)*smoothstep(60.,420.,L)*.8;return c;}
float bump(vec3 p){return 0.;}
`;
export const mats = [];
export function Mat({ attr = 'in vec3 position; in vec3 normal;', vary = '', vs, fs, u: extra = {}, defs = '', side = THREE.FrontSide, cast = true, alphaDepth = false, transparent = false, blending, depthWrite = true, raw = false, name = '', polygonOffset, rev = 0, cen = false }) {
  const C = cen ? 'centroid ' : ''; /* 細小三角形（草、葉）用 centroid：多重取樣時像素中心在三角形外，顏色會外插成負值，變成黑點 */
  const vo = vary.replace(/(^|;)\s*(flat )?(\w)/g, (m, a, f, c) => `${a}\n${f || C}out ${c}`), vi = vary.replace(/(^|;)\s*(flat )?(\w)/g, (m, a, f, c) => `${a}\n${f || C}in ${c}`);
  const uniforms = { ...U, ...extra }, head = 'precision highp float; precision highp int; precision highp sampler2D;\n' + defs + '\n';
  const V = head + 'uniform mat4 modelMatrix,viewMatrix,projectionMatrix;\n' + attr + '\n' + LIB + vo + `\n${C}out vec3 vW; ${C}out vec3 vN;\n` + vs + '\nvoid main(){vec3 p=position,n=vec3(0,1,0);vert(p,n);vW=p;vN=n;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}';
  const F = head + LIB + FLIB + vi + `\n${C}in vec3 vW; ${C}in vec3 vN; layout(location=0) out vec4 oC;\n` + fs + (raw ? '' : `
void main(){vec3 n0=normalize(vN);${rev === 3 ? '' : rev === 2 ? 'if(gl_FrontFacing)n0.xz=-n0.xz;' : rev ? 'if(gl_FrontFacing)n0=-n0;' : 'if(!gl_FrontFacing)n0=-n0;'}S s=S(vec3(.5),n0,.8,0.,vec3(0.),vec3(0.),1.,0.);surf(s);
#ifdef DEPTH
 oC=vec4(1.);
#else
 gFol=step(.0004,s.tr.g);vec3 V=normalize(uCam-vW);float sh=shadow(vW,n0);vec3 c=lit(s,vW,V,sh);oC=vec4(fogA(c,vW),1.);
#endif
}`);
  const base = { glslVersion: THREE.GLSL3, uniforms, side, transparent, depthWrite, name };
  if (blending !== undefined) base.blending = blending;
  if (polygonOffset) Object.assign(base, { polygonOffset: true, polygonOffsetFactor: polygonOffset, polygonOffsetUnits: polygonOffset });
  const m = new THREE.RawShaderMaterial({ ...base, vertexShader: V, fragmentShader: F });
  if (cast) m.userData.depth = new THREE.RawShaderMaterial({ ...base, side: THREE.DoubleSide, vertexShader: V.replace(defs + '\n', defs + '\n#define DEPTH\n'), fragmentShader: alphaDepth ? F.replace(defs + '\n', defs + '\n#define DEPTH\n') : 'precision mediump float;\nlayout(location=0) out vec4 oC;\nvoid main(){oC=vec4(1.);}', name: name + '-depth' });
  mats.push(m); return m;
}
// 可重複的四頻道雜訊：R 低頻 fbm、G 蜂巢、B 白噪、A 中頻 fbm
export function noiseTex(N = 256) {
  const d = new Uint8Array(N * N * 4), per = (x, y, p, s) => { const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); const h = (a, b) => hash2(((a % p) + p) % p, ((b % p) + p) % p, s); return (h(xi, yi) * (1 - fx) + h(xi + 1, yi) * fx) * (1 - fy) + (h(xi, yi + 1) * (1 - fx) + h(xi + 1, yi + 1) * fx) * fy; };
  const f = (x, y, p, o, s) => { let v = 0, a = .5, n = 0; for (let i = 0; i < o; i++) { v += a * per(x * p, y * p, p, s + i); n += a; a *= .55; p *= 2; } return v / n; };
  const C = 16, pts = []; for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) pts.push([(i + hash2(i, j, 3)) / C, (j + hash2(i, j, 4)) / C]);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i / N, y = j / N, k = (j * N + i) * 4; let w = 1; const ci = Math.floor(x * C), cj = Math.floor(y * C);
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const p = pts[((cj + b + C) % C) * C + (ci + a + C) % C]; let dx = Math.abs(p[0] - x), dy = Math.abs(p[1] - y); dx = Math.min(dx, 1 - dx); dy = Math.min(dy, 1 - dy); w = Math.min(w, Math.hypot(dx, dy) * C); }
    d[k] = 255 * THREE.MathUtils.clamp((f(x, y, 4, 5, 1) - .5) * 1.7 + .5, 0, 1); d[k + 1] = 255 * Math.min(1, w); d[k + 2] = 255 * hash2(i, j, 9); d[k + 3] = 255 * THREE.MathUtils.clamp((f(x, y, 16, 4, 40) - .5) * 1.7 + .5, 0, 1);
  }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
// ── 級聯陰影：一張 4096 深度圖切四格 ──
export class Shadows {
  constructor(size = 4096) {
    this.size = size; const d = new THREE.DepthTexture(size, size, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter;
    this.rt = new THREE.WebGLRenderTarget(size, size, { depthTexture: d, depthBuffer: true, generateMipmaps: false, colorSpace: THREE.NoColorSpace, format: THREE.RedFormat }); U.uSh.value = d;
    this.cams = [0, 1, 2, 3].map(i => { const c = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 700); c.layers.set(i + 1); return c; }); this.R = [9, 30, 95, 300]; this.frame = 0; this.last = [0, 0, 0, 0];
  }
  render(r, scene, casters, focus, camDir) {
    const T = this.size / 2, sun = U.uSun.value; this.frame++;
    for (const m of casters) { m.userData.main = m.material; m.material = m.material.userData.depth || m.material; }
    const ac = r.autoClear; r.autoClear = false; r.setRenderTarget(this.rt);
    for (let i = 0; i < 4; i++) {
      /* 遠的那幾段不必每格重畫；中低畫質時錯開，任何一格最多畫兩段 */ if (this.frame > 4 && !this.force && this.frame % (U.uQk.value < .7 ? [1, 2, 4, 12] : [1, 1, 2, 6])[i] !== (U.uQk.value < .7 ? [0, 1, 2, 0] : [0, 0, 0, 0])[i]) continue;
      const c = this.cams[i], R = this.R[i], f = new THREE.Vector3(focus.x + camDir.x * R * .55, focus.y * (i < 3 ? 1 : .5), focus.z + camDir.z * R * .55);
      c.left = c.bottom = -R; c.right = c.top = R; c.near = 1; c.far = 700; c.up.set(0, 1, 0); if (Math.abs(sun.y) > .99) c.up.set(0, 0, 1);
      c.position.copy(sun).multiplyScalar(350); c.lookAt(0, 0, 0); c.updateMatrixWorld(); const inv = c.matrixWorldInverse, p = f.clone().applyMatrix4(inv), tx = 2 * R / T; p.x = Math.round(p.x / tx) * tx; p.y = Math.round(p.y / tx) * tx;
      c.position.add(new THREE.Vector3(p.x, p.y, 0).applyQuaternion(c.quaternion)); const along = f.dot(sun); c.position.add(sun.clone().multiplyScalar(along)); c.updateMatrixWorld(); c.updateProjectionMatrix();
      this.rt.viewport.set((i & 1) * T, (i >> 1) * T, T, T); this.rt.scissor.set((i & 1) * T, (i >> 1) * T, T, T); this.rt.scissorTest = true; r.setRenderTarget(this.rt); r.clear(true, true, false); r.render(scene, c);
      U.uShM.value[i].multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); U.uShR.value.setComponent(i, tx);
    }
    for (const m of casters) m.material = m.userData.main; r.autoClear = ac; r.setRenderTarget(null);
  }
}
