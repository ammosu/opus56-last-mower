// 時段、天氣、塵霾 → 太陽、天光、霧的顏色；加上天空穹頂
import * as THREE from 'three';
import { U, LIB, FLIB, Mat } from './core.js';
import { clamp, lerp, smooth } from '../sim/util.js';
// [時刻, 太陽色, 強度, 天頂, 地平（太陽側）, 地面反光, 地平（背太陽側）]
const K = [
  [0, [.42, .55, .82], .42, [.009, .018, .042], [.020, .036, .062], [.007, .011, .010], [.020, .036, .062]],
  [4.6, [.4, .5, .85], .32, [.016, .032, .085], [.075, .075, .12], [.01, .014, .014], [.026, .042, .085]],
  [4.95, [.4, .5, .85], .02, [.030, .060, .155], [.24, .17, .165], [.018, .022, .021], [.06, .085, .165]],
  [5.05, [1, .42, .2], .02, [.034, .068, .175], [.29, .20, .18], [.020, .024, .022], [.07, .095, .185]],
  [5.5, [1, .46, .24], .7, [.055, .115, .28], [.52, .345, .25], [.028, .032, .03], [.13, .16, .29]],
  [6.4, [1, .60, .30], 3.0, [.12, .24, .52], [.92, .62, .38], [.055, .056, .038], [.36, .41, .56]],
  [8.4, [1, .80, .55], 4.7, [.135, .31, .70], [.74, .76, .72], [.09, .10, .06], [.47, .62, .80]],
  [12, [1, .94, .82], 5.5, [.085, .265, .74], [.47, .66, .86], [.10, .118, .062], [.47, .66, .86]],
  [15.5, [1, .87, .66], 5.0, [.11, .275, .69], [.66, .72, .74], [.095, .105, .058], [.45, .61, .82]],
  [17.2, [1, .66, .36], 4.8, [.14, .27, .58], [.98, .68, .40], [.085, .08, .05], [.44, .47, .62]],
  [18.2, [1, .44, .18], 3.4, [.085, .165, .42], [1.05, .47, .19], [.05, .048, .036], [.27, .27, .46]],
  [18.7, [1, .32, .14], .9, [.045, .085, .25], [.62, .25, .14], [.024, .027, .027], [.11, .13, .28]],
  [18.98, [1, .30, .12], .02, [.034, .066, .20], [.42, .19, .135], [.019, .023, .023], [.080, .105, .235]],
  [19.05, [.42, .53, .84], .02, [.031, .061, .185], [.37, .175, .13], [.018, .022, .022], [.075, .098, .222]],
  [19.6, [.42, .53, .84], .34, [.015, .030, .085], [.10, .070, .085], [.011, .015, .015], [.030, .048, .105]],
  [20.4, [.42, .55, .82], .42, [.009, .019, .046], [.022, .038, .068], [.007, .011, .010], [.020, .036, .066]],
  [24, [.42, .55, .82], .42, [.009, .018, .042], [.020, .036, .062], [.007, .011, .010], [.020, .036, .062]]];
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
// 太陽方向（與時刻對應）；鏡頭附近有沒有照到太陽，給自動曝光用
export function sunVis(W, x, y, z) { const s = U.uSun.value; let n = 0; for (let k = 0; k < 9; k++) { const a = k * 2.4, r = 3 * Math.sqrt(k), px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r; let hit = 0; for (const b of W.buildings) { const X = (s.x < 0 ? b.x - b.w / 2 : b.x + b.w / 2), x0 = ((s.x < 0 ? b.x + b.w / 2 : b.x - b.w / 2) - px) / (s.x || 1e-6), x1 = (X - px) / (s.x || 1e-6), z0 = ((s.z < 0 ? b.z + b.d / 2 : b.z - b.d / 2) - pz) / (s.z || 1e-6), z1 = ((s.z < 0 ? b.z - b.d / 2 : b.z + b.d / 2) - pz) / (s.z || 1e-6), t0 = Math.max(x0, z0, (b.y0 - y) / s.y), t1 = Math.min(x1, z1, (b.h - y) / s.y); if (t1 > Math.max(t0, .1)) { hit = 1; break; } } n += 1 - hit; } return n / 9; }
export function applySky(eco, dt = 1, vis = 1) {
  const t = eco.tod, tc = eco.lightTod ?? t; let i = 0; while (i < K.length - 2 && K[i + 1][0] <= tc) i++; const a = K[i], b = K[i + 1], k = clamp((tc - a[0]) / (b[0] - a[0])); // 結局可以借用別的時段的光色
  let sc = mix3(a[1], b[1], k), si = lerp(a[2], b[2], k), zen = mix3(a[3], b[3], k), hor = mix3(a[4], b[4], k), gnd = mix3(a[5], b[5], k), anti = mix3(a[6], b[6], k);
  const lum = c => c[0] * .3 + c[1] * .59 + c[2] * .11, st = eco.storm, hz = clamp(eco.haze * 1.35), low = Math.max(smooth(16.4, 18, t) * smooth(20.2, 19.3, t), smooth(4.3, 5.2, t) * smooth(7.8, 6.3, t)) * (1 - .92 * st), dry = clamp((.55 - eco.humid) * 2.2), day = clamp(lum(zen) * 4);
  // 塵霾：濁黃、刺眼、天頂發白；暴雨：鉛灰；濕潤：清藍
  const lz = lum(zen), lh = lum(hor); zen = mix3(zen, [lz * 2.1 + .02 * day, lz * 1.75 + .015 * day, lz * 1.15], hz * .85); hor = mix3(hor, [lh * lerp(1.28, 1.85, low), lh * lerp(1.02, .80, low), lh * lerp(.62, .33, low)], Math.max(hz * .95, dry * .4)); /* 塵多的黃昏燒得更紅 */ { const la = lum(anti); anti = mix3(anti, [la * 1.24, la * 1.02, la * .68], Math.max(hz * .95, dry * .4)); }
  zen = mix3(zen, [lz * .40, lz * .47, lz * .55], st * .94); hor = mix3(hor, [lh * .285, lh * .335, lh * .37], st * .96); anti = mix3(anti, [lh * .25, lh * .30, lh * .345], st * .96); { const g = low * (1 - hz) * (1 - st); sc = [sc[0], sc[1] * (1 - .17 * g), sc[2] * (1 - .42 * g)]; hor = [hor[0] * (1 + .10 * g), hor[1] * (1 - .05 * g), hor[2] * (1 - .26 * g)]; } /* 夕照更金 */ { const rd = hz * low; sc = mix3(sc, [1, .93, .80], dry * .5 * (1 - low)); sc = mix3(sc, [1, .40, .115], rd * .9); si *= 1 - .42 * rd; zen = mix3(zen, [lz * 1.55, lz * .98, lz * .84], rd * .45); anti = mix3(anti, [lz * 1.9, lz * 1.18, lz * 1.05], rd * .45); } /* 塵霾裡的落日：光被濾成橘紅，看得見圓盤 */ si *= (1 - .93 * st) * (1 - .25 * hz) * (1 + .22 * dry); gnd = mix3(gnd, [gnd[0] * 1.9, gnd[1] * 1.4, gnd[2] * 1.15], Math.max(dry, hz));
  // 太陽路徑：清晨從北北東迎面照進大街，黃昏在身後
  const night = eco.night(); let ang = clamp((t - 5.5) / 13.2, .0, 1) * Math.PI; const moon = t < 5 || t > 19; if (moon) ang = lerp(.9, 2.2, ((t + 5) % 24) / 10);
  const rot = -.95, x0 = Math.cos(ang), z0 = -.30, y0 = Math.max(.06, Math.sin(ang) * (moon ? .72 : 1)), x = x0 * Math.cos(rot) - z0 * Math.sin(rot), z = x0 * Math.sin(rot) + z0 * Math.cos(rot);
  U.uSun.value.set(x, y0, z).normalize();
  // 太陽貼近地平線：兩側天空分色，影子裡吃到的是冷的天光，不是橘色地平線（否則綠草會變泥色）
  const ga = t > 12 ? Math.PI * .97 : Math.PI * .03, gx = Math.cos(ga) * Math.cos(rot) + .30 * Math.sin(rot), gz = Math.cos(ga) * Math.sin(rot) - .30 * Math.cos(rot), gl = Math.hypot(gx, gz);
  U.uDuskD.value.set(gx / gl, gz / gl); const cool = mix3(anti, [zen[0] * 1.8, zen[1] * 1.8, zen[2] * 1.7], .4); U.uLow.value = low; U.uAnti.value.set(...anti); U.uAmH.value.set(...mix3(mix3(hor, anti, .25), [cool[0] * 1.12, cool[1] * 1.12, cool[2] * 1.05], low * .82));
  U.uCloud.value.set(lerp(lerp(.58, .47, eco.humid) - .055 * eco.humid * smooth(8.5, 11, t) * smooth(17, 15.5, t), .16, clamp(st * 1.15)) + .10 * hz, (.34 + .66 * smooth(8.5, 13, t)) * (1 - .55 * night) * (.35 + .65 * eco.humid) * (1 - .7 * hz), st); U.uSunCol.value.set(sc[0] * si, sc[1] * si, sc[2] * si); U.uZen.value.set(...zen); U.uHor.value.set(...hor); U.uGnd.value.set(...gnd); U.uNight.value = night; U.uClear.value = 1 - .64 * smooth(7.9, 10.4, tc) * smooth(16.8, 15.6, tc) * (1 - .6 * hz); /* 中午空氣乾淨，體積光收到約三成五，免得樓面蒙一層灰 */ U.uBow.value = smooth(.24, .62, eco.wet) * (1 - smooth(.10, .5, st)) * smooth(15.2, 15.7, tc) * smooth(18.1, 17.5, tc) * smooth(.45, .62, eco.humid) * (1 - hz); U.uHaze.value = hz;
  const hum = eco.humid, mist = smooth(9.6, 6.5, tc) * smooth(.4, .75, hum) + night * .5 * smooth(.4, .8, hum);
  U.uFog.value.set(.0016 + .0075 * mist + .006 * st + .0065 * hz + .0012 * hum, .055 - .03 * hz, .00016 + .0009 * hz + .0012 * st, 0);
  const f = mix3(hor, zen, .28 - .16 * low).map(v => v * (1 + .12 * low)); U.uFogCol.value.set(f[0] * .92, f[1] * .92, f[2] * .95); U.uWet.value = eco.wet; U.uRain.value = eco.rain; U.uGale.value = eco.gale; U.uWind.value.z = eco.wind; U.uAmb.value = 1.05 + .15 * st + .50 * night;
  // 自動曝光：依天光與直射光估亮度，暗的時段拉高、但仍保留時段感
  const est = lum(hor) * .42 + lum(zen) * .3 + lum(sc) * si * .075 * lerp(.12, 1, vis); return { night, day, exposure: clamp(Math.pow(.62 / Math.max(est, .004), .62) * (1 + .30 * low * (1 - vis)) * (1 - .20 * st) * (1 - .34 * hz * low) * (1 - .11 * smooth(8.2, 11, tc) * smooth(16.6, 15, tc) * (1 - st)), .8, lerp(3.4, 2.8, night)) };
}
export function makeSky() {
  const m = Mat({ name: 'sky', cast: false, side: THREE.BackSide, depthWrite: false, raw: true, attr: 'in vec3 position;', vs: 'void vert(inout vec3 p,inout vec3 n){p=p*2450.+uCam;}', fs: /* glsl */`
float fb(vec2 p){return texture(uNoise,p).r*.6+texture(uNoise,p*2.7+.2).a*.28+texture(uNoise,p*7.1).a*.12;}
void main(){vec3 d=normalize(vW-uCam);vec3 c=sky(d);float s=max(dot(d,uSun),0.);
 float day=1.-uNight;c+=uSunCol*mix(vec3(1),vec3(1.,.52,.22),uHaze*uLow)*day*(smoothstep(.99978,.99988,s)*14.+.50*pow(s,900.))*(1.-.75*uHaze-.17*uHaze*uLow)*(1.-uRain);
 float st=uCloud.z;{float mc=max(dot(d,normalize(uSun*vec3(1.,.52,1.))),0.),md=smoothstep(.99955,.99966,mc);vec2 mq=d.xz*9.;c+=uNight*(1.-st)*(md*vec3(.95,.97,1.)*(.62+.5*texture(uNoise,mq*.35).r)+vec3(.10,.13,.20)*pow(mc,220.)+vec3(.022,.030,.050)*pow(mc,18.));} /* 月亮與月暈 */
 float cl=0.;if(d.y>.0){vec2 q=d.xz/(d.y+.16)*.055+uWind.xy*uTime*.00045;float cov=uCloud.x;
  float n=fb(q)+.10*(texture(uNoise,q*13.).a-.5);vec2 sd2=normalize(uSun.xz+1e-5)*.016;float n2=fb(q+sd2),n3=fb(q+sd2*2.3);float a=smoothstep(cov,cov+.17,n)*smoothstep(.0,.13,d.y);cl=a;
  float th=sat((n-cov)*3.2),li=exp(-(max(n2-cov,0.)*3.4+max(n3-cov,0.)*2.2));
  vec3 sh=mix(mix(uAnti,uHor,azi(d.xz)),uZen,.52)*(1.-.30*th),lt=uSunCol*(.165+.45*pow(s,8.)*(1.-th))*mix(1.,.80,uLow)+mix(uHor,uZen,.3)*.35;vec3 cc=sh*.80+lt*li;
  cc=mix(cc,mix(uZen*.42,uHor*1.18,smoothstep(.22,.78,n)*(.7+.6*texture(uNoise,q*3.3+.4).r)),st);c=mix(c,cc,a*mix(.90,.97,st));
  vec3 sg=d*210.,sd=floor(sg),sf=fract(sg)-.5;float h=h21(sd.xy+sd.z*17.3),sr=smoothstep(.42,.05,length(sf));c+=step(.9965,h)*sr*uNight*(1.-a)*(.35+1.3*fract(h*7919.))*(.75+.25*sin(uTime*2.+sd.x))*mix(vec3(.75,.85,1.),vec3(1.,.88,.7),fract(h*313.));}
 if(d.y<.62&&uCloud.y>.02&&d.y>-.02){float u=atan(d.x,d.z)/6.2831853+uTime*.00003;vec2 P=vec2(u,d.y*.1592);float hp=.03+.36*uCloud.y*smoothstep(.34,.74,textureLod(uNoise,vec2(u*2.,.31),0.).r)*(.75+.5*textureLod(uNoise,vec2(u*7.,.77),0.).r);float sa=atan(uSun.x,uSun.z)/6.2831853-u;vec2 ld=normalize(vec2(sin(sa*6.2831853),uSun.y-d.y+.35))*.0048;
  #define CU(q) (.50*textureLod(uNoise,(q)*4.,0.).r+.34*(1.-textureLod(uNoise,(q)*3.+.13,0.).g)+.20*(1.-textureLod(uNoise,(q)*8.+.41,0.).g)+.10*textureLod(uNoise,(q)*21.,0.).a)
  float n0=CU(P),n1=CU(P+ld),e0=hp-d.y+(n0-.62)*(.16+.35*hp);float a=smoothstep(0.,.013,e0)*smoothstep(.62,.40,d.y);float li=sat(.34+(n0-n1)*4.2+.38*smoothstep(.10,.0,e0)*smoothstep(.0,.10,d.y));
  vec3 hz2=mix(uAnti,uHor,azi(d.xz)),sh=mix(hz2,uZen,.40)*.82,lt=uSunCol*(.17+.22*pow(s,10.))+hz2*.55;vec3 cc=mix(sh,lt,li);cc=mix(cc,hz2,exp(-d.y*13.)*.65);c=mix(c,cc,a*(1.-st)*(1.-.75*uHaze)*.94);} /* 盆地外的積雲：午後長高，黃昏被照成橘粉 */
 float f=exp(-max(d.y,0.)*9.);c=mix(c,mix(uFogCol,uAnti*.72+uZen*.24,uLow*(1.-azi(d.xz)))+uSunCol*.09*pow(s,8.),f*sat(.35+uFog.x*60.)*(1.-.45*uLow)); if(uFlash>.004){vec2 fd=normalize(d.xz+1e-5);float ca=dot(fd,uBolt.xy),fx=fd.x*uBolt.y-fd.y*uBolt.x,cn=fb(d.xz/(max(d.y,0.)+.16)*.075+uBolt.z);
  c+=uFlash*vec3(.52,.62,.92)*(.10+(.25+2.6*cn*cn)*pow(sat(.5+.5*ca),7.));
  if(ca>0.&&uBolt.w>0.){float y=d.y,sd=uBolt.z,pa=.20*(texture(uNoise,vec2(sd,y*.42)).r-.5)+.055*(texture(uNoise,vec2(sd+.31,y*1.9)).r-.5)+.018*(texture(uNoise,vec2(sd+.67,y*7.)).a-.5),y1=.19+.12*fract(sd*7.),y2=.10+.10*fract(sd*13.),r1=max(y1-y,0.),r2=max(y2-y,0.);
   float w1=.0011/(abs(fx-pa)+.0011),w2=step(y,y1)*.0007/(abs(fx-pa-r1*(.55+.3*fract(sd*5.))-.05*(texture(uNoise,vec2(sd+.9,y*3.)).r-.5)*step(.004,r1))+.0007)*sat(1.-r1*7.),w3=step(y,y2)*.0006/(abs(fx-pa+r2*.8)+.0006)*sat(1.-r2*11.);
   c+=min(uFlash*uFlash*1.5,1.2)*uBolt.w*vec3(.80,.86,1.)*(pow(w1,1.5)*9.+pow(w2,1.6)*5.+pow(w3,1.6)*4.)*smoothstep(.62,.30,y+.12*cn);}} /* 閃電：照亮那一側的雲，近的看得見分岔 */
 if(uBow>.01)c+=bow(d);
 vec2 rp=normalize(d.xz+1e-5);for(int i=0;i<3;i++){float k=float(i);vec2 rq=rp*(.23+.11*k)+k*.37;float h=.150-.040*k-.02+.13*(texture(uNoise,rq).r-.42)+.05*(texture(uNoise,rq*4.1).a-.5)+.014*(texture(uNoise,rq*15.).r-.5);h*=.75+.45*smoothstep(-.6,.9,rp.x);vec3 mc=mix(uFogCol,mix(uZen*.30+vec3(.0,.012,.004),uFogCol,.30),.62-.0*k)*(1.-.10*k);mc=mix(mc,uFogCol,smoothstep(h,-.02,d.y)*.55+.12*(2.-k));c=mix(c,mc,smoothstep(h+.0025,h-.0025,d.y)*(1.-.85*uHaze)*(1.-.75*uRain));} /* 盆地邊緣的山：三層稜線 */
 oC=vec4(c,1.);}` });
  const g = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), m); g.frustumCulled = false; g.renderOrder = 10; return g;
}
