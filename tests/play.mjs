// 自動玩法跑一局：node tests/play.mjs comply|defy|garden（三種一起跑用 tools/play-all.sh，各自一個行程）
import { Sim, DT } from '../src/sim/sim.js';
import { Bot } from '../src/sim/bot.js';
const modes = process.argv.slice(2).length ? process.argv.slice(2) : ['comply', 'defy', 'garden'];
for (const m of modes) {
  const t0 = Date.now(), sim = new Sim(), bot = new Bot(sim, m); let max = 60 * 60 * 45, lastq = -1; const marks = [];
  while (max-- && !sim.ending) { sim.step(bot.input()); sim.events.length = 0; if (bot.q.length !== lastq) { lastq = bot.q.length; const s = bot.q[0]; marks.push(`${sim.t | 0}s:${s ? s.t + (s.z ?? 'g' + s.g?.id) : '完'}`); } }
  const M = sim.metrics();
  console.log(`\n[${m}] 結局=${sim.ending} ${(sim.t / 60).toFixed(1)} 分　ord=${M.seen.toFixed(2)} life=${M.life.toFixed(2)} 回報=${M.reported} 割=${sim.veg.cutTotal | 0}m² 行走=${sim.robot.travel | 0}m 砍倒=${sim.felled} 回禮=${sim.gifts} 等級=${sim.level} 電=${sim.robot.battery.toFixed(2)} 脫困=${bot.unstick || 0} 失敗=${bot.fails}　(${Date.now() - t0} ms)`);
  console.log(marks.join(' ')); if (bot.log.length) console.log(bot.log.slice(0, 5).join('\n'), bot.log.length > 5 ? `…共 ${bot.log.length} 筆` : ''); console.log('關卡', JSON.stringify(bot.gateBy), '區', sim.eco.z.map(z => `c${z.cover.toFixed(2)} m${z.moist.toFixed(2)} L${z.life.toFixed(2)} 鹿${z.deer.toFixed(2)} 虎${z.civet.toFixed(2)}`).join(' | '));
}
