// 後製：HDR(MSAA) → AO → 體積光 → bloom → 色調曲線 → FXAA。自己寫，順序與尺度都可控
import * as THREE from 'three';
import { U } from './core.js';
const VQ = 'in vec3 position; out vec2 v; void main(){v=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}';
const H = 'precision highp float; precision highp sampler2D; precision highp sampler2DShadow; in vec2 v; layout(location=0) out vec4 o;\n#define sat(x) clamp(x,0.,1.)\n';
const DEP = 'uniform sampler2D tD; uniform mat4 uIP; uniform mat4 uIV; uniform vec2 uNF; float lin(float d){float z=d*2.-1.;return 2.*uNF.x*uNF.y/(uNF.y+uNF.x-z*(uNF.y-uNF.x));} vec3 vpos(vec2 u){float d=textureLod(tD,u,0.).r;vec4 p=uIP*vec4(vec3(u,d)*2.-1.,1.);return p.xyz/p.w;}\n';
const ign = 'float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}\n';
export class Post {
  constructor(r) {
    this.r = r; this.scene = new THREE.Scene(); this.cam = new THREE.Camera(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); this.q = new THREE.Mesh(g); this.q.frustumCulled = false; this.scene.add(this.q);
    const M = (fs, u) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VQ, fragmentShader: H + fs, uniforms: u, depthTest: false, depthWrite: false }), t = v => ({ value: v }); this.look = { exposure: 1, sat: 1, dof: 1, focus: 2.6, fade: 0, vig: 1, ao: 1, vol: 1, bloom: 1 };
    const D = this.D = { tD: t(null), uIP: t(new THREE.Matrix4()), uIV: t(new THREE.Matrix4()), uNF: t(new THREE.Vector2()), uRes: t(new THREE.Vector2()), uF: t(0) };
    this.ao = M(DEP + ign + /* glsl */`uniform vec2 uRes;uniform float uF;uniform mat4 uP;void main(){float d0=textureLod(tD,v,0.).r;if(d0>=1.){o=vec4(1);return;}vec3 p=vpos(v);vec2 e=1./uRes;vec3 px=vpos(v+vec2(e.x,0))-p,qx=p-vpos(v-vec2(e.x,0)),py=vpos(v+vec2(0,e.y))-p,qy=p-vpos(v-vec2(0,e.y));vec3 n=normalize(cross(abs(px.z)<abs(qx.z)?px:qx,abs(py.z)<abs(qy.z)?py:qy));
 float rad=clamp(.55+(-p.z)*.035,.5,3.);float sr=min(rad*uP[1][1]*.5/-p.z,.18);float a=ign(gl_FragCoord.xy+uF*5.588)*6.2832,oc=0.,w=0.;const int N=12;for(int i=0;i<N;i++){float f=(float(i)+.5)/float(N);float r=sr*f;float b=a+float(i)*2.399;vec2 q=v+vec2(cos(b)*uRes.y/uRes.x,sin(b))*r;vec3 s=vpos(q)-p;float l=length(s);float c=dot(s/max(l,1e-4),n);oc+=max(c-.12,0.)*smoothstep(rad*1.6,rad*.2,l);w+=1.;}
 o=vec4(sat(1.-2.1*oc/w),lin(d0),0.,1.);}`, { ...D, uP: t(new THREE.Matrix4()) });
    this.vol = M(DEP + ign + /* glsl */`uniform float uF;uniform highp sampler2DShadow uSh;uniform mat4 uShM[4];uniform vec3 uCam,uSun,uSunCol;uniform vec4 uFog;uniform float uK;
float sh(vec3 p){for(int i=1;i<4;i++){vec4 q=uShM[i]*vec4(p,1.);vec3 c=q.xyz*.5+.5;if(any(lessThan(c.xy,vec2(.01)))||any(greaterThan(c.xy,vec2(.99))))continue;if(c.z>1.)return 1.;return texture(uSh,vec3((c.xy+vec2(float(i&1),float(i>>1)))*.5,c.z-.0006));}return 1.;}
void main(){vec3 vp=vpos(v);vec3 wd=mat3(uIV)*vp;float L=min(length(wd),140.);wd=normalize(wd);float j=ign(gl_FragCoord.xy+uF*5.588);float s=0.;const int N=22;float a=0.;for(int i=0;i<N;i++){float t0=pow(float(i)/float(N),1.7),t1=pow((float(i)+1.)/float(N),1.7),t=mix(t0,t1,j)*L,dt=(t1-t0)*L;vec3 p=uCam+wd*t;float de=exp(-max(p.y-1.,0.)*uFog.y*.8);s+=sh(p)*dt*de*exp(-t*.012);}
 float c=max(dot(wd,uSun),0.);float ph=.13+.50*pow(c,5.)+.8*pow(c,40.);o=vec4(uSunCol*s*ph*uK,1.);}`, { ...D, uSh: U.uSh, uShM: U.uShM, uCam: U.uCam, uSun: U.uSun, uSunCol: U.uSunCol, uFog: U.uFog, uK: t(.002) });
    this.blur = M('uniform sampler2D t;uniform vec2 d;uniform float uDA;void main(){vec4 c=textureLod(t,v,0.);float z=c.g,w=1.;vec4 s=c;for(int i=-3;i<=3;i++){if(i==0)continue;vec4 q=textureLod(t,v+d*float(i)*1.4,0.);float k=uDA>.5?exp(-abs(q.g-z)*4./max(z*.08,.08)):1.;k*=exp(-float(i*i)*.12);s+=q*k;w+=k;}o=s/w;if(uDA>.5)o.g=z;}', { t: t(null), d: t(new THREE.Vector2()), uDA: t(0) });
    this.down = M('uniform sampler2D t;uniform vec2 d;uniform float uFirst;vec3 f(vec2 u){vec3 c=textureLod(t,u,0.).rgb;c=min(c,vec3(40.));if(uFirst>.5){float l=max(c.r,max(c.g,c.b));c*=1./(1.+l*.25);c*=smoothstep(.7,2.4,l);}return c;}void main(){o=vec4((f(v+d*vec2(-1,-1))+f(v+d*vec2(1,-1))+f(v+d*vec2(-1,1))+f(v+d*vec2(1,1)))*.125+f(v)*.5*.5+(f(v+d*vec2(2,0))+f(v-d*vec2(2,0))+f(v+d*vec2(0,2))+f(v-d*vec2(0,2)))*.0625,1.);}', { t: t(null), d: t(new THREE.Vector2()), uFirst: t(0) });
    this.up = M('uniform sampler2D t,t2;uniform vec2 d;uniform float k;void main(){vec3 c=vec3(0);for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++)c+=textureLod(t,v+d*vec2(i,j),0.).rgb*(i==0?2.:1.)*(j==0?2.:1.);o=vec4(textureLod(t2,v,0.).rgb+c/16.*k,1.);}', { t: t(null), t2: t(null), d: t(new THREE.Vector2()), k: t(1) });
    this.comp = M(DEP + ign + /* glsl */`uniform sampler2D tC,tA,tV,tB;uniform vec2 uRes;uniform float uF,uExp,uSat,uDof,uFocus,uFade,uVig,uAoK,uBl;uniform float uNight,uHaze,uWet;
vec3 curve(vec3 x){const float a=.22,b=.30,c=.10,d=.20,e=.012,f=.30;x*=1.65;vec3 y=((x*(a*x+c*b)+d*e)/(x*(a*x+b)+d*f))-e/f;float W=9.;float w=((W*(a*W+c*b)+d*e)/(W*(a*W+b)+d*f))-e/f;return y/w;}
vec3 src(vec2 u){float a=textureLod(tA,u,0.).r;return textureLod(tC,u,0.).rgb;}
void main(){float z=lin(textureLod(tD,v,0.).r);vec3 c=textureLod(tC,v,0.).rgb;
 /* 細葉只蓋到像素一角時，深度常常取到後面的背景；照背景糊掉，葉子就剩一串斷續亮點。遠景模糊改看周圍最近的深度 */
 float zm=z;{vec2 e=1./uRes;zm=min(zm,lin(max(0.,min(min(textureLod(tD,v+vec2(e.x,0.),0.).r,textureLod(tD,v-vec2(e.x,0.),0.).r),min(textureLod(tD,v+vec2(0.,e.y),0.).r,textureLod(tD,v-vec2(0.,e.y),0.).r)))));}
 float coc=uDof*clamp((uFocus-z)/max(z,.15)*.010,0.,.016)+uDof*clamp((zm-uFocus*4.)/(zm+30.)*.0022,0.,.0016);
 /* 近景失焦要往外暈開：只在自己輪廓裡模糊的話，貼近鏡頭的草葉邊緣會變成一串小點。分兩層：後面的東西維持自己的清楚程度，只把近景的葉子疊上去 */
 float c0=coc;bool bo=false;if(uDof>0.&&coc<.006){float cn=0.;float rn=ign(gl_FragCoord.xy+7.)*1.0472;for(int i=0;i<6;i++){float b=rn+float(i)*1.0472;vec2 q=v+vec2(cos(b)*uRes.y/uRes.x,sin(b))*(i%2==0?.0056:.0026);float zq=lin(textureLod(tD,q,0.).r);if(zq<z-.1)cn=max(cn,uDof*clamp((uFocus-zq)/max(zq,.15)*.010,0.,.016));}cn=min(cn,.0065);if(cn>.0022&&cn>coc){coc=cn;bo=true;}}
 if(coc>.0009){vec3 s=c;float w=1.;float r0=ign(gl_FragCoord.xy)*6.283;for(int i=0;i<20;i++){float f=sqrt((float(i)+.5)/20.);float b=r0+float(i)*2.39996;vec2 dq=vec2(cos(b)*uRes.y/uRes.x,sin(b))*f,q=v+dq*coc;float zq=lin(textureLod(tD,q,0.).r);float cq=uDof*clamp((uFocus-zq)/max(zq,.15)*.010,0.,.016)+uDof*clamp((zq-uFocus*4.)/(zq+30.)*.0022,0.,.0016);
  if(bo){float k=zq<z-.1?smoothstep(f*coc*.75,f*coc*1.1,cq):0.;vec3 bg=c0>.0009?textureLod(tC,v+dq*c0,0.).rgb:c;s+=min(mix(bg,textureLod(tC,q,0.).rgb,k),vec3(12.));w+=1.;}
  else{float k=zq>z-.1?1.:smoothstep(0.,coc,cq);s+=min(textureLod(tC,q,0.).rgb,vec3(12.))*k;w+=k;}}c=s/w;}
 float ao=mix(1.,textureLod(tA,v,0.).r,uAoK);float l=dot(c,vec3(.3,.59,.11));c*=mix(ao,1.,sat(l*.32));c+=textureLod(tV,v,0.).rgb;c+=textureLod(tB,v,0.).rgb*uBl;
 vec2 q=(v-.5)*vec2(1.,.9);c*=1.-uVig*dot(q,q)*.62;c*=uExp;c=curve(max(c,0.));
 float y=dot(c,vec3(.2126,.7152,.0722));vec3 g=mix(vec3(y),c,uSat*1.10);g=mix(g,g*vec3(.94,1.,1.07),smoothstep(.45,.0,y)*.55);g=mix(g,g*vec3(1.035,1.005,.955),smoothstep(.35,.9,y));g=max(g,0.);
 g=mix(g*12.92,1.055*pow(g,vec3(1./2.4))-.055,step(vec3(.0031308),g));g=mix(g,g*g*(3.-2.*g),.20);g*=1.-uFade;g+=(ign(gl_FragCoord.xy+uF*3.1)-.5)/200.;o=vec4(g,sat(coc/.0065));}`, { ...D, tC: t(null), tA: t(null), tV: t(null), tB: t(null), uExp: t(1), uSat: t(1), uDof: t(1), uFocus: t(2.6), uFade: t(0), uVig: t(1), uAoK: t(1), uBl: t(.05), uNight: U.uNight, uHaze: U.uHaze, uWet: U.uWet });
    this.fxaa = M(/* glsl */`uniform sampler2D t;uniform vec2 e;uniform float uShp;
float lu(vec2 u){return dot(textureLod(t,u,0.).rgb,vec3(.299,.587,.114));}
void main(){vec4 c=textureLod(t,v,0.); /* a＝失焦程度：失焦處用 3×3 把取樣旋轉留下的顆粒平均掉 */
 if(c.a>.3){vec3 b=vec3(0);for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++)b+=textureLod(t,v+vec2(i,j)*e,0.).rgb;o=vec4(mix(c.rgb,b/9.,smoothstep(.3,.5,c.a)),1.);return;}
 float m=dot(c.rgb,vec3(.299,.587,.114)),nw=lu(v+vec2(-1,-1)*e),ne=lu(v+vec2(1,-1)*e),sw=lu(v+vec2(-1,1)*e),se=lu(v+e);float mn=min(m,min(min(nw,ne),min(sw,se))),mx=max(m,max(max(nw,ne),max(sw,se)));if(mx-mn<max(.04,mx*.10)){vec3 n=(textureLod(t,v+vec2(e.x,0),0.).rgb+textureLod(t,v-vec2(e.x,0),0.).rgb+textureLod(t,v+vec2(0,e.y),0.).rgb+textureLod(t,v-vec2(0,e.y),0.).rgb)*.25;o=vec4(c.rgb+(c.rgb-n)*uShp,1.);return;}
 vec2 d=vec2(-((nw+ne)-(sw+se)),((nw+sw)-(ne+se)));float r=max((nw+ne+sw+se)*.03,.008);float k=1./(min(abs(d.x),abs(d.y))+r);d=clamp(d*k,-6.,6.)*e;vec3 a=.5*(textureLod(t,v+d*(1./3.-.5),0.).rgb+textureLod(t,v+d*(2./3.-.5),0.).rgb);vec4 b1=textureLod(t,v-d*.5,0.),b2=textureLod(t,v+d*.5,0.);vec3 b=a*.5+.25*(b1.rgb+b2.rgb);float l=dot(b,vec3(.299,.587,.114));o=vec4(l<mn||l>mx?a:b,1.);}`, { t: t(null), e: t(new THREE.Vector2()), uShp: t(.18) });
    this.times = {}; this.frame = 0;
  }
  setSize(w, h, msaa = 4) {
    if (this.w === w && this.h === h && this.ms === msaa) return; this.w = w; this.h = h; this.ms = msaa; for (const k of ['hdr', 'a1', 'a2', 'v1', 'v2', 'ldr']) this[k]?.dispose(); this.bl?.forEach(b => b.dispose()); this.bu?.forEach(b => b.dispose());
    const HF = THREE.HalfFloatType, o = { type: HF, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }, RT = (a, b, x = {}) => new THREE.WebGLRenderTarget(Math.max(1, a | 0), Math.max(1, b | 0), { ...o, ...x });
    const d = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); this.hdr = RT(w, h, { samples: msaa, depthBuffer: true, depthTexture: d }); this.a1 = RT(w / 2, h / 2); this.a2 = RT(w / 2, h / 2); this.v1 = RT(w / 2, h / 2); this.v2 = RT(w / 2, h / 2); this.ldr = RT(w, h, { type: THREE.UnsignedByteType }); this.bl = []; this.bu = []; for (let i = 1; i <= 6; i++) { this.bl.push(RT(w >> i, h >> i)); if (i < 6) this.bu.push(RT(w >> i, h >> i)); }
  }
  pass(m, rt) { this.q.material = m; this.r.setRenderTarget(rt); this.r.render(this.scene, this.cam); }
  render(cam, target = null) {
    const { r, D } = this, L = this.look; this.frame++; D.tD.value = this.hdr.depthTexture; D.uIP.value.copy(cam.projectionMatrixInverse); D.uIV.value.copy(cam.matrixWorld); D.uNF.value.set(cam.near, cam.far); D.uF.value = this.frame % 8;
    const bl = (a, b, da, w, h) => { const u = this.blur.uniforms; u.uDA.value = da; u.t.value = a.texture; u.d.value.set(1 / w, 0); this.pass(this.blur, b); u.t.value = b.texture; u.d.value.set(0, 1 / h); this.pass(this.blur, a); };
    D.uRes.value.set(this.w / 2, this.h / 2);
    this.ao.uniforms.uP.value.copy(cam.projectionMatrix); if (L.ao) { this.pass(this.ao, this.a1); bl(this.a1, this.a2, 1, this.w / 2, this.h / 2); }
    this.vol.uniforms.uK.value = L.vol * (U.uClear?.value ?? 1) * (U.uFog.value.x * 1.05 + .0011) * (1 - .8 * U.uRain.value); if (L.vol) { this.pass(this.vol, this.v1); bl(this.v1, this.v2, 0, this.w / 2, this.h / 2); } else { this.r.setRenderTarget(this.v1); this.r.setClearColor(0, 1); this.r.clear(); }
    const du = this.down.uniforms; for (let i = 0; i < 6; i++) { const s = i ? this.bl[i - 1] : this.hdr; du.t.value = s.texture; du.d.value.set(1 / s.width, 1 / s.height); du.uFirst.value = i ? 0 : 1; this.pass(this.down, this.bl[i]); }
    const uu = this.up.uniforms; let prev = this.bl[5]; for (let i = 4; i >= 0; i--) { uu.t.value = prev.texture; uu.t2.value = this.bl[i].texture; uu.d.value.set(1 / prev.width, 1 / prev.height); uu.k.value = .95; this.pass(this.up, this.bu[i]); prev = this.bu[i]; }
    const c = this.comp.uniforms; D.uRes.value.set(this.w, this.h); c.tC.value = this.hdr.texture; c.tA.value = this.a1.texture; c.tV.value = this.v1.texture; c.tB.value = this.bu[0].texture; c.uExp.value = L.exposure * (L.auto ?? 1); c.uSat.value = L.sat; c.uDof.value = L.dof; c.uFocus.value = L.focus; c.uFade.value = L.fade; c.uVig.value = L.vig; c.uAoK.value = L.ao; c.uBl.value = .055 * L.bloom; this.pass(this.comp, this.ldr);
    const f = this.fxaa.uniforms; f.t.value = this.ldr.texture; f.e.value.set(1 / this.w, 1 / this.h); this.pass(this.fxaa, target);
  }
}
