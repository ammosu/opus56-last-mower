// 生態時間表（Node）：node tools/ecotime.mjs　照真人速度割、停手、澆水，每 15 秒印一列，看「一分鐘內感覺得到嗎」。約 5 秒
import { Sim } from '../src/sim/sim.js';
import { Bot } from '../src/sim/bot.js';
const K = ['cover', 'moist', 'heat', 'dust', 'flower', 'insect', 'butterfly', 'bird', 'squirrel', 'frog', 'deer', 'trust', 'life'], f = v => v.toFixed(2).replace(/^0/, '').padStart(5);
const head = () => console.log('秒'.padEnd(6) + K.map(k => k.slice(0, 5).padStart(5)).join(' ') + ' ｜此格 濕 熱 塵 ｜天 霾  濕  ｜割m²');
const row = (s, t) => { const r = s.robot, e = s.eco, Z = e.z[s.zone]; console.log(String(Math.round(t)).padEnd(6) + K.map(k => f(Z[k])).join(' ') + ' ｜' + [e.moist, e.heat, e.dust].map(a => f(e.at(a, r.x, r.z))).join(' ') + ' ｜' + f(e.haze) + f(e.humid) + ' ｜' + s.cutArea.toFixed(0)); };
const go = (s, sec, inp) => { for (let i = 0; i < sec * 60; i++) { s.step(typeof inp === 'function' ? inp() : inp); s.events.length = 0; } };
const s = new Sim(), b = new Bot(s, 'comply'); while (!s.robot.mowing && s.t < 200) { s.step(b.input()); s.events.length = 0; }
console.log(`一、開始割（${s.t.toFixed(0)} 秒起，區 ${s.zone}）`); head(); row(s, 0); let t = 0;
for (; t < 240 && !s.orders[0].reported; t += 15) { go(s, 15, () => b.input()); row(s, t + 15); }
console.log('二、停手不動'); head(); for (let k = 0; k <= 90; k += 15) { row(s, k); go(s, 15, {}); }
console.log('三、原地慢慢繞圈澆水（水用完就等）'); head(); for (let k = 0; k <= 120; k += 15) { row(s, k); go(s, 15, () => ({ mx: Math.sin(s.t * .35) * .3, mz: Math.cos(s.t * .35) * .3, water: true })); }
console.log('水量', s.robot.water.toFixed(2), '新芽', (s.sprouted || 0).toFixed(1), 'm²');
