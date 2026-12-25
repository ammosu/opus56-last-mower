// 瀏覽器入口：平常自己開一個；有 WS 環境變數時連到 check.sh 開的共用那一個（同時仍只有一個瀏覽器）
// 直接執行＝開共用瀏覽器並把位址寫進 logs/ws.txt，收到 SIGTERM 就關
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
const O = { headless: true, executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'] };
export const open = () => process.env.WS ? chromium.connect(process.env.WS) : chromium.launch(O);
// 改檔時若沒有分頁開著，vite 會把「重新載入」留給下一個分頁，測試頁剛載好就被重整。測試頁一律不接熱重載
export const noHMR = p => p.route('**/@vite/client', r => r.fulfill({ contentType: 'text/javascript', body: 'export const createHotContext=()=>({accept(){},prune(){},dispose(){}}),updateStyle=()=>{},removeStyle=()=>{},injectQuery=a=>a' }));
if (process.argv[1]?.endsWith('browser.mjs')) { const s = await chromium.launchServer({ ...O, host: '127.0.0.1' }); writeFileSync('logs/ws.txt', s.wsEndpoint()); for (const k of ['SIGTERM', 'SIGINT']) process.on(k, async () => { await s.close(); process.exit(0); }); }
