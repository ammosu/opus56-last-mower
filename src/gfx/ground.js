// 地形：高度圖驅動的分塊網格（近處與物理完全同一組頂點），加上會露出舊城市的地面材質
import * as THREE from 'three';
import { U, Mat } from './core.js';
import { SIZE, HALF, HN, HC, VN, DN, EN, OPEN, ZONES } from '../sim/world.js';
const FONT = '"Noto Sans CJK TC","Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
export function setupMaps(sim) {
  const W = sim.W, tex = (d, n, f, t, lin = true) => { const x = new THREE.DataTexture(d, n, n, f, t); x.magFilter = x.minFilter = lin ? THREE.LinearFilter : THREE.NearestFilter; x.needsUpdate = true; return x; };
  U.uHgt.value = tex(W.H, HN, THREE.RedFormat, THREE.FloatType, false); U.uState.value = tex(sim.veg.S, VN, THREE.RGBAFormat, THREE.UnsignedByteType); U.uDist.value = tex(W.D, DN, THREE.RGBAFormat, THREE.UnsignedByteType);
  const e1 = new Uint8Array(EN * EN * 4).fill(128), e2 = new Uint8Array(EN * EN * 4).fill(255); U.uEco.value = tex(e1, EN, THREE.RGBAFormat, THREE.UnsignedByteType); U.uEco2.value = tex(e2, EN, THREE.RGBAFormat, THREE.UnsignedByteType);
}
export function updateMaps(sim) {
  const e = sim.eco, a = U.uEco.value, d = a.image.data, b = U.uEco2.value, d2 = b.image.data;
  for (let i = 0; i < EN * EN; i++) { d[i * 4] = e.moist[i] * 255; d[i * 4 + 1] = e.heat[i] * 255; d[i * 4 + 2] = e.dust[i] * 255; d[i * 4 + 3] = e.cover[i] * 255; const Z = e.z[sim.veg.eZone[i]]; d2[i * 4] = e.flower[i] * 255; d2[i * 4 + 1] = Z.life * 255; d2[i * 4 + 2] = Math.max(Z.butterfly, e.bloom[i] * .95) * 255; d2[i * 4 + 3] = e.bloom[i] * 255; }
  a.needsUpdate = b.needsUpdate = true;
}
// 局部上傳：逐列加範圍。整張重傳還沒真的送出去之前，不可以再加範圍，否則只會傳那幾列（重來、讀檔時會留下舊割痕）
let fullPending = false;
export function uploadState(sim) {
  const v = sim.veg, d = v.dirty; if (!d) return; const t = U.uState.value, [i0, i1, j0, j1] = d; v.dirty = null; t.onUpdate ??= () => { fullPending = false; };
  if (!fullPending && (i1 - i0) * (j1 - j0) < VN * VN * .3 && t.updateRanges.length < VN * 2) for (let j = Math.max(0, j0); j <= Math.min(VN - 1, j1); j++) t.addUpdateRange((j * VN + Math.max(0, i0)) * 4, (Math.min(VN - 1, i1) - Math.max(0, i0) + 1) * 4);
  else { t.clearUpdateRanges(); fullPending = true; }
  t.needsUpdate = true;
}
function marking() {                                      // 路面標線與校園、廣場圖案，單頻道
  const N = 4096, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d', { willReadFrequently: true }), s = N / SIZE; g.fillStyle = '#000'; g.fillRect(0, 0, N, N); g.setTransform(s, 0, 0, s, N / 2, N / 2);
  g.strokeStyle = g.fillStyle = '#fff'; g.lineCap = 'butt'; const line = (x0, z0, x1, z1, w = .15, dash) => { g.lineWidth = w; g.setLineDash(dash || []); g.beginPath(); g.moveTo(x0, z0); g.lineTo(x1, z1); g.stroke(); g.setLineDash([]); };
  const arrow = (x, z, a, k = 1) => { g.save(); g.translate(x, z); g.rotate(a); g.scale(k, k); g.beginPath(); g.moveTo(-.16, 2); g.lineTo(-.16, -.4); g.lineTo(-.55, -.4); g.lineTo(0, -2); g.lineTo(.55, -.4); g.lineTo(.16, -.4); g.lineTo(.16, 2); g.fill(); g.restore(); };
  const text = (t, x, z, w, h, a = 0) => { g.save(); g.translate(x, z); g.rotate(a); g.scale(w, h); g.font = `900 1px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 0, 0); g.restore(); };
  for (const o of OPEN) if (o.road) {
    const v = o.road === 'v', cx = (o.x0 + o.x1) / 2, cz = (o.z0 + o.z1) / 2, half = Math.min(8, (v ? o.x1 - o.x0 : o.z1 - o.z0) / 2 - 1.4), L = v ? [o.z0, o.z1] : [o.x0, o.x1], seg = (k, w, d) => v ? line(cx + k, L[0], cx + k, L[1], w, d) : line(L[0], cz + k, L[1], cz + k, w, d);
    seg(-half, .15); seg(half, .15); if (half > 6) { seg(-.12, .1); seg(.12, .1); seg(-half / 2, .12, [4, 6]); seg(half / 2, .12, [4, 6]); } else seg(0, .12, [3, 3]);
    for (let q = L[0] + 14; q < L[1] - 8; q += 34) { if (half > 6) { v ? (arrow(half * .25, q, 0), arrow(half * .75, q, 0), arrow(-half * .25, q + 9, Math.PI), arrow(-half * .75, q + 9, Math.PI)) : 0; v && text('慢', half * .75, q + 15, 2.1, 4.4); v && text('慢', -half * .75, q - 6, 2.1, 4.4, Math.PI); } else v ? arrow(cx + half / 2, q, 0, .8) : arrow(q, cz + half / 2, -Math.PI / 2, .8); }
  }
  for (const z of [232, 170, 112, 8, -40]) for (let x = -7.6; x < 7.8; x += 1) { g.fillRect(x, z - 2, .5, 4); }
  // 國小：球場、跑道、跳房子、字
  g.lineWidth = .1; g.strokeRect(-147, 114, 30, 20); line(-132, 114, -132, 134, .1); g.beginPath(); g.arc(-132, 124, 2.2, 0, 7); g.stroke(); for (const sx of [-1, 1]) { g.beginPath(); g.arc(-132 + sx * 15, 124, 6.2, sx < 0 ? -1.57 : 1.57, sx < 0 ? 1.57 : 4.71); g.stroke(); }
  for (let i = 0; i < 8; i++) { const dbl = i === 3 || i === 6; for (const k of dbl ? [-.5, .5] : [0]) { g.lineWidth = .07; g.strokeRect(-111 + k - .5, 122 + i, 1, 1); text(String(i + 1), -111 + k, 122.5 + i, .6, .6); } }
  text('榕光', -122.5, 129.5, 2.6, 2.6); text('國小', -122.5, 132.2, 2.2, 2.2);
  for (let k = 0; k < 4; k++) { g.lineWidth = .08; g.beginPath(); g.ellipse(-160, 166, 24 + k * 1.2, 14 + k * 1.2, 0, 0, 7); g.stroke(); }
  // 花市廣場：同心圓與花瓣
  g.lineWidth = .22; for (const r of [7, 13.5, 14.2, 22, 25]) { g.beginPath(); g.arc(144, 95, r, 0, 7); g.stroke(); } for (let k = 0; k < 12; k++) { const a = k / 12 * 6.283; g.save(); g.translate(144, 95); g.rotate(a); g.lineWidth = .2; g.beginPath(); g.ellipse(10.2, 0, 2.9, 1.3, 0, 0, 7); g.stroke(); g.beginPath(); g.moveTo(14.4, 0); g.lineTo(21.8, 0); g.stroke(); g.restore(); }
  // 高架站前：停車格、等候線、字
  for (let x = -138; x < -108; x += 2.6) line(x, -32, x, -26.6, .1); line(-138, -26.6, -108.8, -26.6, .1); for (let x = -138; x < -108; x += 2.6) line(x, -12, x, -17.4, .1); line(-138, -17.4, -108.8, -17.4, .1); arrow(-120, -22, Math.PI / 2, 1.1); arrow(-131, -22, Math.PI / 2, 1.1); text('接送區', -113, -22, 2, 2, Math.PI / 2);
  line(-214, -50.6, 107, -50.6, .3); line(-214, -57.4, 107, -57.4, .3); line(-214, -54, 107, -54, .5, [.5, 1.6]);
  // 中樞前：禁止通行斜線、編號
  g.lineWidth = .2; g.strokeRect(-45, -211, 27, 22); for (let k = -44; k < -20; k += 2.4) line(k, -190, k + 2, -192.4, .35); text('F-0', -31, -200, 5, 5); for (const q of ZONES) { g.lineWidth = .14; g.beginPath(); g.arc(q.post[0], q.post[1], 1.5, 0, 7); g.stroke(); g.beginPath(); g.arc(q.post[0], q.post[1], 1.2, 0, 7); g.stroke(); }
  const im = g.getImageData(0, 0, N, N).data, d = new Uint8Array(N * N); for (let i = 0; i < d.length; i++) d[i] = im[i * 4]; const t = new THREE.DataTexture(d, N, N, THREE.RedFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
export const GROUND = /* glsl */`
// 地面：鋪面＋覆土青苔（沒割）→ 露出鋪面與刈痕（割過）→ 乾裂塵土（過度清除）
void groundSurf(inout S s,vec3 wp,vec3 N,bool deck){
 vec2 x=wp.xz,uv=wuv(x);float dist=length(wp-uCam);vec4 st=texture(uState,uv),D=texture(uDist,uv),E=texture(uEco,uv);vec4 raw=texelFetch(uState,ivec2(clamp(uv,0.,.9999)*VN),0);
 vec4 n1=texture(uNoise,x*.031),n2=texture(uNoise,x*.21),n3=texture(uNoise,x*1.3);/* 兩趟刈痕的交界是一叢叢草互相搭著，不是一刀切齊 */if(dist<60.){vec4 r2=texelFetch(uState,ivec2(clamp(wuv(x+(n3.rg-.5)*.34+(texture(uNoise,x*4.1).rg-.5)*.22),0.,.9999)*VN),0);if(r2.r<.45&&raw.r<.45)raw=r2;}float far=smoothstep(70.,260.,dist);if(far>0.){vec4 f1=texture(uNoise,x*.0087+.31),f2=texture(uNoise,mat2(.8,.6,-.6,.8)*x*.0191);n2=mix(n2,f1*.5+f2*.5,far);n3=mix(n3,mix(f2,vec4(.5),.5),far);}float cut=smoothstep(.62,.38,st.r)*step(.045,D.r);float dry=smoothstep(.46,.14,E.r),pave=D.a;dry=max(dry,cut*.86*parch(raw,E.r)*(.75+.5*n2.a));
 // 鋪面
 float isBrick=smoothstep(.12,.2,pave)*smoothstep(.55,.45,pave),isAsp=smoothstep(.45,.55,pave)*smoothstep(.9,.8,pave),isCon=smoothstep(.8,.9,pave),isSoil=1.-smoothstep(.1,.2,pave);if(deck){isBrick=0.;isAsp=0.;isSoil=0.;isCon=1.;}
 vec2 bq=x*vec2(2.5,5.);bq.x+=.5*mod(floor(bq.y),2.);vec2 bf=abs(fract(bq)-.5);float bid=h21(floor(bq));float gr=smoothstep(.5,.455,bf.x)*smoothstep(.5,.42,bf.y);
 vec2 cq=x/2.4;vec2 cf=abs(fract(cq)-.5);float cg=smoothstep(.5,.488,max(cf.x,cf.y));float cid=h21(floor(cq));
 float nf=smoothstep(9.,1.6,dist),hard=max(isAsp,isCon*.55),agg=1.;vec2 agN=vec2(0.); /* 近處的鋪面：看得到一粒粒骨材 */
 if(nf*hard>.01){vec2 xw=mat2(.88,.475,-.475,.88)*x;/* 兩層各轉一個角度，貼圖重複才不會順著路排成直條 */vec4 g0=texture(uNoise,xw*4.3),g1=texture(uNoise,mat2(.41,.912,-.912,.41)*x*7.9+.3);float s0=smoothstep(.66,.34,g0.g),s1=smoothstep(.70,.30,g1.g);agg=mix(1.,mix(.84,.92+.34*g1.r,s0)*mix(.88,1.10,s1)*(1.+.55*smoothstep(.68,.80,g1.a)),nf*hard); /* 對比別太強，不然骨材縫連成一片會像龜裂的皮革 */agN=vec2(g0.g-texture(uNoise,xw*4.3+vec2(.007,0.)).g,g0.g-texture(uNoise,xw*4.3+vec2(0.,.007)).g)*nf*hard;}
 vec3 asp=vec3(.092,.088,.082)*(.80+.40*n3.a);float cv=n1.a-.5+.12*(n2.a-.5),cv2=n2.a-.5+.10*(n3.a-.5),w1=fwidth(cv),w2=fwidth(cv2);float crack=max(smoothstep(max(.012,w1*1.5),.002,abs(cv))*min(1.,.012/max(w1,1e-4))*smoothstep(.30,.55,n2.r),smoothstep(max(.030,w2*1.5),.004,abs(cv2))*min(1.,.03/max(w2,1e-4))*smoothstep(.52,.70,n1.r)*.85); /* 裂縫：細而銳，邊上長一線青苔 */
 asp=mix(asp,vec3(.075,.095,.030),smoothstep(.055,.010,abs(cv))*smoothstep(.40,.65,n2.r)*.55);asp*=1.-.82*crack;
 vec3 brick=mix(vec3(.27,.135,.095),vec3(.36,.24,.18),bid)*(.7+.5*n3.a)*mix(.35,1.,gr);vec3 con=mix(vec3(.175,.172,.160),vec3(.235,.23,.212),cid)*(.72+.45*n2.a)*mix(.45,1.,cg);
 vec3 soil=mix(vec3(.10,.070,.043),vec3(.16,.115,.07),n2.a)*(.75+.5*n3.a);vec3 pv=asp*isAsp+brick*isBrick+con*isCon+soil*isSoil;
 float mk=texture(uMark,uv).r;float fw=fwidth(mk);mk=smoothstep(.5-max(.16,fw),.5+max(.16,fw),mk)*(1.-isSoil*.75);mk*=smoothstep(.22,.42,n2.a*.55+n3.a*.35+.12);vec3 mc=vec3(.46,.45,.41);if(abs(x.x)<.2&&x.y<230.)mc=vec3(.66,.44,.10);pv=mix(pv,mc*(.8+.3*n3.a),mk*.86);
 // 沒割：落葉、腐土、青苔蓋住八成
 float lit0=smoothstep(.35,.62,n2.r+.25*(n3.a-.5));vec3 litter=mix(vec3(.052,.046,.024),vec3(.115,.082,.042),n3.a)*mix(1.,.7,n1.r);vec3 moss=mix(vec3(.045,.085,.018),vec3(.10,.155,.035),n3.r);
 vec3 un=mix(litter,moss,lit0*(1.-dry));{vec3 cn=mix(vec3(.050,.095,.016),vec3(.115,.185,.034),n1.r*.5+n2.a*.5);cn=mix(cn,vec3(.20,.20,.12),D.g*.35);cn=mix(cn,vec3(.33,.265,.12),dry*.9);un=mix(un,cn,smoothstep(85.,150.,dist)*smoothstep(.05,.30,D.r));}float ucov=mix(.93,.55,smoothstep(.10,.03,D.r))*(.86+.14*n2.a);
 // 割過：短茬、刈痕條紋、殘屑
 float ang=(raw.g*255.-1.)/254.*6.2831853;vec2 dir=vec2(sin(ang),cos(ang));vec3 Vv=normalize(uCam-wp);float str=dot(dir,normalize(Vv.xz+1e-4));float tuft=smoothstep(.42,.66,n3.a*.6+n2.a*.5);vec2 al=vec2(dot(x,vec2(dir.y,-dir.x)),dot(x,dir));float comb=texture(uNoise,al*vec2(3.7,.32)).b*.5+texture(uNoise,al*vec2(1.9,.13)).a*.5;
 vec3 stub=mix(vec3(.13,.19,.045),vec3(.24,.30,.09),.5+.5*str)*(.65+.7*comb);stub=mix(stub,vec3(.33,.27,.13)*(.6+.7*comb),dry*.9);float sc=(isSoil>.5?.82:.44)*tuft*(.35+.65*smoothstep(.05,.5,D.r));sc=mix(sc,isSoil>.5?.5:.2,smoothstep(12.,60.,dist)*0.);
 float bits=smoothstep(.70,.76,texture(uNoise,x*vec2(2.3,3.1)+dir*.3).b*.62+comb*.4)*smoothstep(26.,5.,dist);vec3 cc=mix(pv,stub,sat(sc));cc=mix(cc,mix(vec3(.21,.29,.07),vec3(.36,.30,.14),dry),bits*.75);
 {float ag;float sw=cut>.02?swath(x,raw,ag)*smoothstep(.05,.3,D.r):0.;float near=smoothstep(80.,18.,dist);float fb=max(texture(uNoise,x*vec2(4.7,.8)).a,texture(uNoise,mat2(.8,.6,-.6,.8)*x*vec2(.8,4.9)).a);float fr=exp(-ag*ag/2600.);vec3 hay=mix(vec3(.35,.295,.14),vec3(.125,.225,.036),fr)*(.42+1.15*fb);cc=mix(cc,hay,sw*mix(.55,smoothstep(.36,.56,fb+.12*sw),near)*.94);cc=mix(cc,hay,smoothstep(.66,.75,fb)*(.10+.34*exp(-ag/45.))*near*(1.-mk*.6)*smoothstep(.05,.3,D.r));}
 cc=mix(cc,mix(vec3(.40,.345,.24),pv*2.1+.07,isSoil>.5?.15:.6)*(.85+.3*n1.a),far*.85); // 高空回看：割過的地方露出底色
 cc*=mix(1.,.72+.50*smoothstep(-.8,.8,str),.8*smoothstep(.05,.3,D.r)); // 刈痕明暗：茬倒的方向不同，來回兩刀一深一淺
 if(isSoil<.5&&cut>.02){float dm=smoothstep(.40,.60,n1.g*.40+n2.g*.38+n3.b*.22),rt=smoothstep(.10,.02,abs(texture(uNoise,x*.62+.17*n2.rg).b-.5))*smoothstep(.35,.6,n2.b);cc=mix(cc,mix(vec3(.085,.062,.038),vec3(.155,.115,.068),n3.a),sat(dm*.62+rt*.34)*smoothstep(.05,.3,D.r)*(1.-mk*.45)*(1.-isBrick*.4));} /* 草根帶上來的土留在路面，一塊深一塊淺，不是剛鋪好的 */
 float sp=raw.a*(1.-.0);cc=mix(cc,vec3(.10,.20,.04)*(.7+.6*n3.a),sp*.55);
 vec3 c=mix(mix(pv,un,ucov),cc,cut);if(D.r<.045)c=mix(pv,mix(un,pv,.6),.7*smoothstep(.3,.7,n2.r));if(deck)c=mix(c,un*(.8+.5*n3.a),.82*(1.-cut)*smoothstep(.22,.44,n2.r*.6+n1.a*.4)); // 兩百年的高架橋面積滿腐土與青苔
 // 乾裂與塵土
 float ck=texture(uNoise,x*.115+.02*n2.xy).g;float ck2=texture(uNoise,x*.115+.02*n2.xy+vec2(.0035,.002)).g;float seam=smoothstep(.045,.0,abs(ck-ck2)*.0+abs(fract(ck*2.7)-.5)-.40);vec3 dust=mix(vec3(.30,.235,.145),vec3(.42,.335,.215),n2.a)*(.82+.3*n3.a);float dcov=dry*mix(.32,.78,cut)*mix(.7,1.,isSoil)*(.55+.55*n1.a);c=mix(c,dust,sat(dcov));
 if(uGale>.03){vec2 gw=normalize(uWind.xy),gq=vec2(dot(x,gw),dot(x,vec2(-gw.y,gw.x)));gq.y+=(n1.r-.5)*5.;float g1=texture(uNoise,vec2(gq.x*.021-uTime*.13,gq.y*.105)).r,g2=texture(uNoise,vec2(gq.x*.05-uTime*.36,gq.y*.31+.4)).a;c=mix(c,vec3(.60,.49,.33),smoothstep(.50,.74,g1*.62+g2*.38)*uGale*dry*.62);} // 貼地流過去的沙

 float crk=smoothstep(.13,.02,abs(texture(uNoise,x*.09+.03*n2.r).a-texture(uNoise,x*.09+.03*n2.r+.011).a)*6.)*0.;c*=1.-.55*dry*cut*isSoil*smoothstep(.62,.80,ck);
 // 骨材的明暗與落葉：樹蔭下的路不會是乾淨的灰布
 {float bare=(cut+(1.-cut)*step(D.r,.045));c*=mix(1.,agg,sat(bare));float lf=smoothstep(26.,10.,dist);if(lf>.01){float dn=(.05+.60*smoothstep(.44,.68,n2.r*.7+n1.r*.3))*mix(.30,1.,E.a)*(1.-dry*.6)*mix(.55,1.,sat(bare));
  for(int k=0;k<2;k++){vec2 q=mat2(.8,.6,-.6,.8)*x*(k==0?8.:10.7)+float(k)*17.3,id=floor(q);float h=h21(id),h2=h21(id+5.3),h3=h21(id+11.7);if(h3>dn)continue;vec2 f=fract(q)-.5-(vec2(h2,h21(id+9.1))-.5)*.34;float a=h*6.2832,ca=cos(a),sa=sin(a);f=mat2(ca,-sa,sa,ca)*f;f.x+=f.y*f.y*(h2-.5)*1.2;float t=f.y/.36,wd=.125*(1.-t*t)*(1.+.35*t),e=abs(f.x)-wd,aa=max(fwidth(q.x),.012);float m=smoothstep(aa,-aa*.3,e)*step(abs(t),1.),sh=smoothstep(.06,-.02,e)*smoothstep(1.2,.9,abs(t));
   vec3 lc=mix(vec3(.115,.060,.024),vec3(.30,.205,.055),smoothstep(.45,.95,h2));lc=mix(lc,vec3(.115,.150,.035),step(.88,h));lc*=(.72+.5*n3.a)*mix(.62,1.,smoothstep(.0,.018,abs(f.x)))*(1.+.35*sign(f.x)*(h-.5));c=mix(c*(1.-.40*sh*lf),lc,m*lf);agN*=1.-m;agN+=vec2(ca,sa)*sign(f.x)*m*lf*.10;}}}
 // 濕與水窪
 float wet=sat(uWet*(.55+.45*E.r)+.25*smoothstep(.6,.95,E.r)*(1.-cut))*(1.-dry*.8);float pud=smoothstep(.60,.70,n1.r*.72+n2.r*.32+.16*uWet)*smoothstep(.35,.85,uWet)*smoothstep(.93,.99,N.y)*(isSoil>.5?.6:1.);
 c*=mix(1.,.56,wet);s.alb=c;s.rough=mix(.93,.52,wet);s.ao=mix(mix(1.,.42,smoothstep(.05,.5,D.r)),1.,cut);
 vec3 bn=vec3(n3.a-texture(uNoise,x*1.3+vec2(.012,0.)).a,0.,n3.a-texture(uNoise,x*1.3+vec2(0.,.012)).a)*smoothstep(30.,4.,dist);bn.xz=bn.xz*(1.-.5*hard*nf)+agN*.55;s.n=normalize(N+bn*1.6*(1.-pud));
 if(pud>.01){float t=uTime;vec2 rp=vec2(0.);if(uRain>.02){for(int k=0;k<3;k++){vec2 g=x*3.+float(k)*7.7;vec2 id=floor(g);float ph=fract(t*1.4+h21(id+float(k)));vec2 o=fract(g)-.5-.3*(vec2(h21(id+3.),h21(id+9.))-.5);float r=length(o);rp+=o/max(r,.01)*sin((r-ph*.5)*42.)*smoothstep(.09,.0,abs(r-ph*.5))*(1.-ph);}}
  s.n=normalize(mix(s.n,normalize(vec3(rp.x*.35*uRain,1.,rp.y*.35*uRain)),pud));s.rough=mix(s.rough,.04,pud);s.coat=pud;s.alb*=1.-.45*pud;}
}`;
export function makeGround() {
  U.uMark.value = marking(); const grp = new THREE.Group(), CH = 16, CS = SIZE / CH;
  const mat = Mat({ name: 'ground', attr: 'in vec3 position; in vec2 aO; in float aSk;', vary: 'float vSk;', vs: /* glsl */`void vert(inout vec3 p,inout vec3 n){vec2 x=position.xz+aO-HALF;p=vec3(x.x,terr(x)-aSk*1.2,x.y);n=vec3(0,1,0);vSk=aSk;}`,
    fs: GROUND + 'void surf(inout S s){vec3 N=terrN(vW.xz);groundSurf(s,vW,N,false);}' });
  const lods = [64, 32, 16].map(n => {
    const p = [], sk = [], ix = [], w = n + 3; for (let j = -1; j <= n + 1; j++) for (let i = -1; i <= n + 1; i++) { const a = Math.min(n, Math.max(0, i)), b = Math.min(n, Math.max(0, j)); p.push(a * CS / n, 0, b * CS / n); sk.push(i !== a || j !== b ? 1 : 0); }
    for (let j = 0; j < n + 2; j++) for (let i = 0; i < n + 2; i++) { const a = j * w + i, b = a + 1, c = a + w, d = c + 1; ix.push(a, d, b, a, c, d); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aSk', new THREE.Float32BufferAttribute(sk, 1)); g.setIndex(ix); g.setAttribute('aO', new THREE.InstancedBufferAttribute(new Float32Array(CH * CH * 2), 2)); g.instanceCount = 0;
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; grp.add(m); return m;
  });
  // 城外：一路鋪到天邊的樹海（只在高處與街道盡頭看得到）
  { const p = [], ix = [], B = 2300, H0 = HALF - 1, q = (x0, z0, x1, z1) => { const o = p.length / 3; p.push(x0, -.6, z0, x1, -.6, z0, x1, -.6, z1, x0, -.6, z1); ix.push(o, o + 2, o + 1, o, o + 3, o + 2); }; q(-B, -B, B, -H0); q(-B, H0, B, B); q(-B, -H0, -H0, H0); q(H0, -H0, B, H0);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); const m = new THREE.Mesh(g, Mat({ name: 'outer', attr: 'in vec3 position;', vs: 'void vert(inout vec3 p,inout vec3 n){n=vec3(0,1,0);}', fs: /* glsl */`void surf(inout S s){vec2 x=vW.xz;/* 一顆顆樹冠：兩層蜂巢格各轉一個角度，大尺度濃淡再疊兩層，看不出重複 */vec2 y=mat2(.8,.6,-.6,.8)*x,z=mat2(.92,-.39,.39,.92)*x;vec4 a=texture(uNoise,z*.00083+.2),a2=texture(uNoise,y*.0023),b=texture(uNoise,z*.017),d=texture(uNoise,x*.083);
 float g1=texture(uNoise,y*.0052).g,g2=texture(uNoise,z*.0087+.4).g;vec2 gn=vec2(g1-texture(uNoise,y*.0052+vec2(.004,0.)).g,g1-texture(uNoise,y*.0052+vec2(0.,.004)).g)+.7*vec2(g2-texture(uNoise,z*.0087+vec2(.404,.4)).g,g2-texture(uNoise,z*.0087+vec2(.4,.404)).g);
 float h=sat(max(1.05-g1*1.3,.90-g2*1.2))*.75+d.a*.25;h*=.65+.7*a2.r;float hi=smoothstep(60.,220.,uCam.y),roof=0.,shd=0.;vec3 rc=vec3(0.);
 if(hi>0.){vec2 bk=vec2(78.,96.),sx=abs(fract(x/bk+.5)-.5)*bk;float sd=min(sx.x,sx.y);h=mix(h,h*.35,smoothstep(7.,4.,sd+6.*(b.r-.5))*smoothstep(.35,.6,a2.a+.12)*hi); /* 被吞掉的舊街廓只剩樹冠間的縫 */
  float edge=max(abs(x.x),abs(x.y));vec2 cl=vec2(19.5,16.),q=x/cl,id=floor(q);float r1=h21(id),r2=h21(id+3.7),r3=h21(id+8.1);vec2 f=(fract(q)-.5)*cl-(vec2(r2,r3)-.5)*3.,hs=vec2(mix(4.,8.6,r3),mix(3.6,7.,r2));if(r1<.70*smoothstep(560.,300.,edge)*(.35+1.1*a2.r)+.035&&sd>8.){vec2 e=abs(f)-hs;float D=max(e.x,e.y);vec2 e2=abs(f+uSun.xz/max(uSun.y,.25)*-5.)-hs;roof=smoothstep(.4,-.4,D)*hi;shd=smoothstep(1.,-1.,max(e2.x,e2.y))*hi*(1.-roof);
   rc=mix(vec3(.21,.20,.175),r2>.72?vec3(.24,.135,.085):vec3(.13,.15,.155),step(.5,r3))*(.65+.6*d.a);rc*=mix(.55,1.,smoothstep(-.2,-1.1,D));rc=mix(rc,vec3(.045,.075,.018),smoothstep(.46,.62,b.r*.6+d.r*.4+.10*r1));}}float lf=(texture(uEco2,wuv(vec2(0.,150.))).g+texture(uEco2,wuv(vec2(-130.,150.))).g+texture(uEco2,wuv(vec2(150.,100.))).g+texture(uEco2,wuv(vec2(-120.,-30.))).g+texture(uEco2,wuv(vec2(0.,-184.))).g)*.2;vec3 c=mix(vec3(.018,.040,.009),vec3(.085,.140,.028),h*h*1.4);c=mix(c,c*vec3(1.5,1.1,.7),a.a*.6);c=mix(c,vec3(.26,.21,.10)*(.5+.7*h),smoothstep(.45,.06,lf)*.8);c*=1.-.6*shd;c=mix(c,rc,roof);s.alb=c;s.rough=.95;s.n=normalize(mix(vec3(gn.x*2.6+(b.a-.5)*.5,1.,gn.y*2.6+(d.r-.5)*.5),vec3(0.,1.,0.),roof));}` })); m.frustumCulled = false; m.userData.noCast = true; grp.add(m); }
  const sph = new THREE.Sphere(), c = new THREE.Vector3();
  grp.userData.update = (cam, fr) => {
    const n = [0, 0, 0]; for (let j = 0; j < CH; j++) for (let i = 0; i < CH; i++) { const x = (i + .5) * CS - HALF, z = (j + .5) * CS - HALF; c.set(x, 2, z); sph.set(c, CS * .75 + 4); if (!fr.intersectsSphere(sph)) continue; const d = Math.max(0, Math.max(Math.abs(x - cam.x), Math.abs(z - cam.z)) - CS / 2), l = d < 42 ? 0 : d < 120 ? 1 : 2, a = lods[l].geometry.attributes.aO; a.setXY(n[l]++, i * CS, j * CS); }
    lods.forEach((m, i) => { m.geometry.instanceCount = n[i]; m.visible = n[i] > 0; m.geometry.attributes.aO.needsUpdate = true; });
  };
  return grp;
}
