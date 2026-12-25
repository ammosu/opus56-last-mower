// 自動降級：餵假的每格時間，檢查會降、會停、不來回跳
import { Governor, QUALITY } from '../src/gfx/view.js';
const mk = () => { let fits = 0; const v = { qname: 'high', q: { ...QUALITY.high }, post: { look: {} } }; const g = new Governor(v, () => fits++); return { g, v, fits: () => fits }; }; const slow = lv => 60 - lv * 6; let fail = 0; const say = (ok, n, d) => { if (!ok) fail++; console.log(`${ok ? '通過' : '失敗'}　gov　${n}　${d}`); };
{ const { g } = mk(); for (let i = 0; i < 3600; i++) g.tick(16.7); say(g.lv === 0, '60 fps 不降級', `階 ${g.lv}（樣本 3600）`); }
{ const { g, v } = mk(), seen = []; for (let i = 0; i < 3000; i++) { g.tick(slow(g.lv)); if (seen.at(-1) !== g.lv) seen.push(g.lv); } say(g.lv === 5 && v.q.scale < 1, '一直很慢會降到底', `階 ${seen.join('→')}，far ${v.q.far}，解析度 ${v.q.scale}（樣本 3000）`); const { g: h, v: w } = mk(); let nn = 0; for (; nn < 1000 && h.lv < 2; nn++) h.tick(slow(h.lv)); say(h.lv === 2 && w.q.far < 1 && w.q.scale === 1, '先降三角形不降解析度', `階 ${h.lv}，far ${w.q.far}，解析度 ${w.q.scale}（樣本 ${nn}）`); }
{ const { g } = mk(); let ch = 0, p = 0; for (let i = 0; i < 40000; i++) { g.tick(g.lv >= 2 ? 16.7 : 28); if (g.lv !== p) { ch++; p = g.lv; } } say(ch <= 5, '不會來回跳', `40000 格內換階 ${ch} 次，停在 ${g.lv}`); }
{ const { g, v } = mk(), seen = []; for (let i = 0; i < 6000; i++) { g.tick(33.3); if (seen.at(-1) !== g.lv) seen.push(g.lv); } say(g.lv === 0 && v.q.far === QUALITY.high.far && seen.length === 7, '系統鎖 30 fps 時退回原畫質', `階 ${seen.join('→')}（樣本 6000）`); let n = 0; for (; n < 2000 && g.lv === 0; n++) g.tick(50); say(g.lv === 1, '鎖住之後真的變慢仍會降', `50 ms 連續 ${n} 格後降到 ${g.lv}`); }
{ const { g } = mk(); let calls = 0; g.onlv = () => calls++; for (let i = 0; i < 600; i++) g.tick(g.lv ? 16.7 : 30); say(calls === 1 && g.lv === 1, '換階時會通知（用來記住）', `通知 ${calls} 次`); }
process.exitCode = fail ? 1 : 0;
