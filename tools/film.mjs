// 精華片：node tools/film.mjs [--still] [--only a,b] [--join]　逐格步進，畫面與聲音同一趟算出來（離線音訊每走 1/60 秒就停下來等這一格畫完、截好），所以一定對得上
// --still：每段只抓 4 格拼總表（挑鏡頭用，約 25 秒）；--only：只重錄這幾段；--join：不重錄，只接片。中間檔在 out/film/，成品 out/demo.mp4（1920×1080、60 fps）
import { open, noHMR } from './browser.mjs';
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
const a = process.argv.slice(2), has = k => a.includes('--' + k), only = has('only') ? a[a.indexOf('--only') + 1].split(',') : null, still = has('still'), t0 = Date.now(), D = 'out/film', PORT = process.env.PORT || 5228; mkdirSync(D, { recursive: true });
// 段落順序、秒數、和下一段的交疊（秒；0＝硬切）
const ORDER = [['boot', 4.8, 0], ['first', 4.2, 0], ['mow', 3.6, 0], ['trace', 4.0, 0], ['deer', 4.6, 0], ['lush', 3.0, .6], ['barren', 3.2, 0], ['storm', 4.2, 0], ['firefly', 4.4, 0], ['end1', 2.8, 0], ['end2', 3.6, 0], ['end3', 2.6, 0]];
// 分頁：同一分頁裡的段落依序跑（boot→first、end1→2→3 是同一局接著演）
const TABS = [['boot', 'first', 'lush', 'barren'], ['mow', 'trace', 'deer'], ['storm', 'firefly'], ['end1', 'end2', 'end3']], TAIL = .3;
const SETUP = () => {
  const G = __game, S = G.sim, PI = Math.PI, W = S.W, V = G.view, lerp = (a, b, t) => a + (b - a) * t, sm = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }, T = (x, z) => W.terrain(x, z);
  const steps = (sec, inp, h = 1 / 60) => { if (inp) G.drv = inp; for (let t = 0; t < sec - 1e-6; t += h) G.step(h, false); }, cam = (p, t, fov, focus, dof = .5) => { V.free = { p, t, fov, focus, dof, part: true }; }, hideUI = h => document.querySelectorAll('body > div').forEach(e => e.style.display = h ? 'none' : ''), clear = (x, z, r) => { const o = {}; for (let q = -r; q <= r; q += .8) S.veg.stamp(x - r, z + q, x + r, z + q, .55, PI / 2, T(x, z), o); };
  const place = (x, z, h = 2.4) => { const s = place.c ??= {}; return s; };
  // setup：擺好；at(t)：每一格先跑（t 從 −warm 起算，0＝第一個錄到的格）
  window.CL = {
    boot: { ui: 1, warm: .95, setup() { }, at() { } },
    first: { ui: 1, warm: 1.2, setup() { G.drv = { mx: 0, mz: -1 }; for (let i = 0; i < 60 * 40 && !(S.robot.z < 236.5); i++) { if (i >= 30 && i < 510) G.input.look((i - 30) % 60 < 30 ? .010 : -.010, 0); G.step(1 / 60, false); } }, at(t) { G.drv = { mx: 0, mz: -1, mow: t > .9 }; } },
    mow: { warm: 2.6, setup() { G.reset(); { const o = {}; for (const x of [-.95, .1, 1.15, 2.2]) for (let z = 176; z < 197; z += .5) S.veg.stamp(x, z, x, z + .5, .56, PI, T(x, z), o); } G.place(-2, 193, PI); S.eco.tod = 10; G.drv = { mx: 0, mz: -1, mow: true }; this.y = null; }, at(t) { const R = S.robot, p = sm((t + .2) / 3.8), y = this.y = this.y === null ? R.y : lerp(this.y, R.y, .06); cam([R.x + lerp(2.0, 1.45, p), y + lerp(.42, .62, p), R.z - lerp(2.15, 1.35, p)], [R.x - .1, y + .30, R.z - .42], 46, lerp(2.5, 1.8, p), .35); } },
    trace: { warm: 2, setup() { G.reset(); S.eco.tod = 10.2; const o = W.zones?.[1]?.order; G.mowFrac(1, .56); const x = -147 + (Math.ceil(30 / 1.1 * .56) + .4) * 1.1; G.place(x, 110, 0); this.x = x; G.drv = { mx: 0, mz: 1, mow: true }; }, at(t) { const R = S.robot, p = sm((t + .4) / 5), y = T(-130, 124); cam([lerp(-127.5, -130, p), y + lerp(12, 25, p), lerp(136, 143, p)], [lerp(R.x, -133, .15 + .5 * p), y + .5, lerp(R.z, 123, .2 + .5 * p)], 44, 30, 0); } },
    deer: { warm: 2, setup() { G.reset(); G.place(-130, 150, -.9); S.eco.tod = 9.2; clear(-133, 152.6, 2.6); clear(-130.6, 149.4, 1.6); clear(-135.6, 153.8, 1.8); const yw = Math.atan2(-131.9 + 135.9, 149.7 - 154.5); V.animals.userData.stage({ deer: [[-135.9, 154.5, yw, 'walk'], [-138.6, 156.2, .9, 'graze'], [-139.5, 152, 2.8, 'graze'], [-141, 158, 1.4, 'idle']] }); this.d = V.animals.userData.agents.find(q => q.kind === 'deer'); G.drv = {}; }, at(t) { const d = this.d, R = S.robot, far = Math.hypot(d.x - R.x, d.z - R.z); if (d.pose === 'walk' && far < 2.2) d.pose = 'look'; const p = sm((t + .3) / 5), y = T(-131, 150); cam([lerp(-126.9, -127.3, p), y + lerp(1.25, 1.0, p), lerp(151.6, 151.9, p)], [lerp(-132.0, -131.1, p), y + .72, lerp(151.8, 150.5, p)], 42, 4.4, .5); } },
    lush: { warm: 2.4, setup() { G.reset(); this.go(); }, go() { G.place(-124.5, -13, PI + .1); S.eco.tod = 11; G.drv = {}; V.ecoT = 9; }, at(t) { same(t); } },
    barren: { warm: 2.4, setup() { G.reset(); G.eco(3, 0); CL.lush.go(); }, at(t) { same(t + 2.4); } },
    storm: { warm: 2.6, setup() { G.reset(); G.place(4, 131, PI + .1); S.eco.tod = 14.7; S.eco.forceStorm = 1; for (let i = 0; i < 120; i++) S.eco.tick(.5, 0, 128, 0, 0, .5); V.pitch = -.02; G.drv = { mx: 0, mz: -.7 }; this.f = 0; }, at(t) { if (t >= .9 && !this.f) { this.f = 1; S.emit('thunder', { d: .42 }); } if (t >= 3.0 && this.f === 1) { this.f = 2; S.emit('thunder', { d: .75 }); } } },
    firefly: { warm: 3, setup() { G.reset(); G.place(-126, 160, -2.2); S.eco.tod = 20.6; V.pitch = .02; steps(1, {}); G.drv = { mx: 0, mz: -.35 }; }, at(t) { V.yaw += .0009; } },
    end1: { warm: 1.2, setup() { G.reset(); const b = G.bot('garden'); S.freezeTime = false; S.t = 0; for (let i = 0; i < 60 * 60 * 45 && !S.ending; i++) S.step(b.input()); G.bot(null); if (S.ending !== 'garden') console.error('結局不對 ' + S.ending); G.drv = {}; this.go(9.6); }, go(t) { while (G.cine.t < t || !G.cine.mode) G.step(1 / 60, false); }, at() { } },
    end2: { warm: 1, setup() { CL.end1.go(16.15 + 11.2); }, at() { } }, end3: { ui: 1, warm: .8, setup() { CL.end1.go(16.15 + 17.1); }, at() { } },
  };
  const same = t => { const y = T(-119, -6), p = sm((t + 1) / 7.5); cam([lerp(-118.2, -119.6, p), y + lerp(3.1, 2.7, p), lerp(-4.4, -6.2, p)], [-126, T(-126, -24) + .9, -24], 50, 10, .15); };
  // CSS 漸變也照影片時間走，否則字會瞬間出現
  const seen = new WeakSet(), css = () => { for (const q of document.getAnimations()) { if (!seen.has(q)) { seen.add(q); q.pause(); q.currentTime = 0; } else if (q.playState !== 'finished') q.currentTime = Math.min((q.currentTime ?? 0) + 1000 / 60, q.effect.getComputedTiming().endTime); } };
  const wav = b => { const L = b.getChannelData(0), R = b.getChannelData(1), D = new Int16Array(L.length * 2); for (let i = 0; i < L.length; i++) { D[i * 2] = Math.max(-1, Math.min(1, L[i])) * 32767; D[i * 2 + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; } const u = new Uint8Array(D.buffer); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
  window.film = async (n, sec, tail, still) => {
    const C = CL[n], SR = 48000, h = 1 / 60, w = Math.round(C.warm * 60), N = Math.round(sec * 60), E = w + N + Math.round(tail * 60); hideUI(!C.ui); C.setup(); hideUI(!C.ui); const keep = G.audio; let k = 0; const pick = new Set([0, 1, 2, 3].map(i => Math.round((N - 1) * i / 3)));
    const tick = async () => { const f = k - w; C.at(f / 60); const rec = f >= 0 && f < N && (!still || pick.has(f)); G.step(h, rec); css(); if (rec) await snap(n); k++; };
    if (still) { while (k < w + N) await tick(); return ''; }
    const oc = new OfflineAudioContext(2, Math.ceil(SR * E / 60), SR), A = new G.audio.constructor(S); A.music = false; A.init(oc); G.audio = A; let err = null;
    for (let i = 0; i < E; i++) oc.suspend(i / 60 + 1e-4).then(async () => { try { await tick(); } catch (e) { err ??= e; } oc.resume(); });
    const b = await oc.startRendering(); G.audio = keep; if (err) throw err; return wav(b);
  };
  // 配樂另外鋪一整條（同一套撥弦），才不會每次換鏡頭就斷掉
  window.bed = async (len, cues) => { const SR = 48000, oc = new OfflineAudioContext(2, Math.ceil(SR * len), SR), A = new G.audio.constructor(S); A.init(oc); for (const l of Object.values(A.L)) l.g.gain.value = 0; for (const [t, life] of cues) oc.suspend(t).then(() => { A.song(life); oc.resume(); }); return wav(await oc.startRendering()); };
};
const args = (n, o) => ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '60', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '13', '-pix_fmt', 'yuv420p', '-threads', '4', '-r', '60', o]; let errs = 0;
if (!has('join')) {
  const b = await open(); try {
    await Promise.all(TABS.map(async list => {
      list = list.filter(n => !only || only.includes(n)); if (!list.length) return; if (list.includes('first') && !list.includes('boot')) list.unshift('boot'); const p = await b.newPage({ viewport: { width: 1920, height: 1080 } }); await noHMR(p); p.on('console', m => { if (['error', 'warning'].includes(m.type())) { errs++; console.log('console', m.text().slice(0, 300)); } }); p.on('pageerror', e => { errs++; console.log('pageerror', e.message); });
      let ff = null, i = 0; await p.exposeFunction('snap', async n => { if (still) { await p.screenshot({ path: `${D}/still_${n}_${i++ % 4}.jpg`, type: 'jpeg', quality: 85 }); return; } const f = await p.screenshot({ type: 'jpeg', quality: 96 }); if (!ff.stdin.write(f)) await new Promise(r => ff.stdin.once('drain', r)); });
      await p.goto(`http://127.0.0.1:${PORT}/?manual=1&q=high${list[0] === 'boot' ? '&novice=1' : ''}`); await p.waitForFunction(() => window.__game?.ready, null, { timeout: 60000 }); await p.evaluate(SETUP);
      for (const n of list) { const sec = ORDER.find(o => o[0] === n)[1], t = Date.now(); let done; if (!still) { ff = spawn('ffmpeg', args(n, `${D}/${n}.mp4`), { stdio: ['pipe', 'inherit', 'inherit'] }); done = new Promise((ok, no) => ff.on('close', c => c ? no(new Error('ffmpeg ' + c)) : ok())); }
        i = 0; const s = await p.evaluate(([n, s, t, q]) => film(n, s, t, q), [n, sec, TAIL, still]); if (!still) { ff.stdin.end(); await done; writeFileSync(`${D}/${n}.pcm`, Buffer.from(s, 'base64')); } console.log(`${n}　${sec} 秒　算了 ${((Date.now() - t) / 1000).toFixed(0)} 秒`); }
      if (list[0] === 'boot' && !still) { /* 配樂的進場點：開場、俯瞰、鹿、荒蕪（稀疏）、螢火蟲、結局 */ let t = 0; const at = {}; for (const [n, s, x] of ORDER) { at[n] = t; t += s - x; } writeFileSync(`${D}/bed.pcm`, Buffer.from(await p.evaluate(([l, c]) => bed(l, c), [t + 1, [[at.boot + 2.6, 1], [at.trace - .2, 1], [at.deer + 1.2, 1], [at.barren + .6, .2], [at.firefly + .4, .9], [at.end1 + .6, 1], [at.end2 + 1.6, 1]]]), 'base64')); }
      await p.close();
    }));
  } finally { await b.close(); }
  if (still) execFileSync('python3', ['tools/sheet.py', `${D}/still.jpg`, '4', '480', ...ORDER.filter(o => !only || only.includes(o[0])).flatMap(([n]) => [0, 1, 2, 3].map(i => `${D}/still_${n}_${i}.jpg`))]);
}
if (!still && ORDER.every(([n]) => existsSync(`${D}/${n}.pcm`))) {
  // 聲音：各段依時間軸疊起來，切點前後 .15 秒等功率交疊
  const SR = 48000, warm = n => ({ boot: .95, first: 1.2, mow: 2.6, trace: 2, deer: 2, lush: 2.4, barren: 2.4, storm: 2.6, firefly: 3, end1: 1.2, end2: 1, end3: .8 })[n], tot = ORDER.reduce((s, o) => s + o[1] - o[2], 0), M = Math.round(tot * SR), out = new Float32Array(M * 2), pcm = f => { const b = readFileSync(f); return new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }; let t = 0;
  ORDER.forEach(([n, s, x], q) => { const d = pcm(`${D}/${n}.pcm`), xi = q ? Math.max(.15, ORDER[q - 1][2] / 2) : .02, xo = Math.max(.15, x / 2), c0 = t + (q ? ORDER[q - 1][2] / 2 : 0), c1 = t + s - x / 2, i0 = Math.round((c0 - (q ? xi : 0)) * SR), i1 = Math.round((c1 + xo) * SR); for (let i = Math.max(0, i0); i < Math.min(M, i1); i++) { const u = i / SR, j = Math.round((u - t + warm(n)) * SR) * 2; if (j < 0 || j + 1 >= d.length) continue; const fi = q ? Math.min(1, Math.max(0, (u - c0 + xi) / (2 * xi))) : Math.min(1, u / .05), fo = q < ORDER.length - 1 ? Math.min(1, Math.max(0, (c1 + xo - u) / (2 * xo))) : Math.min(1, (tot - u) / .8), g = Math.sin(fi * Math.PI / 2) * Math.sin(fo * Math.PI / 2) / 32768; out[i * 2] += d[j] * g; out[i * 2 + 1] += d[j + 1] * g; } t += s - x; });
  const bd = pcm(`${D}/bed.pcm`); for (let i = 0; i < M; i++) { const g = Math.min(1, (M - i) / SR / 1.2) / 32768; out[i * 2] += (bd[i * 2] || 0) * g; out[i * 2 + 1] += (bd[i * 2 + 1] || 0) * g; } writeFileSync(`${D}/mix.f32`, Buffer.from(out.buffer));
  // 畫面：硬切用 concat，有交疊的用 xfade
  const inp = ORDER.flatMap(([n]) => ['-i', `${D}/${n}.mp4`]), fc = ORDER.map((_, i) => `[${i}:v]settb=1/60,setpts=N,fps=60[v${i}]`); let cur = 'v0', at = ORDER[0][1]; ORDER.slice(1).forEach(([, s], k) => { const i = k + 1, x = ORDER[k][2], o = `j${i}`; if (x) { fc.push(`[${cur}][v${i}]xfade=transition=fade:duration=${x}:offset=${(at - x).toFixed(4)}[${o}]`); at += s - x; } else { fc.push(`[${cur}][v${i}]concat=n=2:v=1,settb=1/60[${o}]`); at += s; } cur = o; });
  fc.push(`[${cur}]null[v]`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inp, '-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', `${D}/mix.f32`, '-filter_complex', fc.join(';') + `;[${ORDER.length}:a]loudnorm=I=-18:TP=-1.5:LRA=14,aresample=48000[a]`, '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-pix_fmt', 'yuv420p', '-threads', '8', '-r', '60', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', 'out/demo.mp4'], { stdio: 'inherit' }); console.log(`out/demo.mp4　${tot.toFixed(1)} 秒`);
}
console.log(`錯誤 ${errs}　${((Date.now() - t0) / 1000).toFixed(0)}s`); process.exitCode = errs ? 1 : 0;
