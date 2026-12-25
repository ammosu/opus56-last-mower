// 機器人身上的字與貼紙（一張 1024² 透明底）：市政噴字、歷年檢驗貼紙、小學生的蠟筆畫、平安符、銘牌
import * as THREE from 'three';
import { RNG } from '../sim/util.js';
const FONT = '"Noto Sans CJK TC","Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
// 區塊（像素）→ uv：[u0, v0, u1, v1]，v 往上
export const RECT = Object.fromEntries(Object.entries({ mark: [0, 0, 512, 256], warn: [512, 0, 512, 128], num: [512, 128, 512, 128], stA: [0, 256, 512, 128], stB: [0, 384, 512, 128], charm: [512, 256, 256, 384], plate: [768, 256, 256, 192], kid: [0, 512, 512, 384] }).map(([k, [x, y, w, h]]) => [k, [(x + 3) / 1024, 1 - (y + h - 3) / 1024, (x + w - 3) / 1024, 1 - (y + 3) / 1024]]));
const cache = new Map();
// num：機身編號；years：檢驗貼紙貼到第幾張（報廢的同型機各自停在不同年份，也沒有蠟筆畫與平安符）
export function botDecal(num = '0417', years = 8) {
  if (cache.has(num)) return cache.get(num); const own = num === '0417', px = own ? 1024 : 512, c = document.createElement('canvas'); c.width = c.height = px; const g = c.getContext('2d'), rng = RNG(+num); g.scale(px / 1024, px / 1024); g.textAlign = 'center'; g.textBaseline = 'middle';
  const T = (t, x, y, s, col, w = 900) => { g.fillStyle = col; g.font = `${w} ${s}px ${FONT}`; g.fillText(t, x, y); };
  // 噴字：市徽（三片葉、一條地平線）＋單位名
  const G = '#1d4a38'; g.strokeStyle = g.fillStyle = G; g.lineWidth = 9; g.beginPath(); g.arc(112, 128, 88, 0, 7); g.stroke(); for (const a of [-.95, 0, .95]) { g.save(); g.translate(112, 172); g.rotate(a); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(-34, -56, 0, -112); g.quadraticCurveTo(34, -56, 0, 0); g.fill(); g.restore(); } g.fillRect(48, 180, 128, 9); T('市政綠地', 358, 88, 70, G); T('維護機', 312, 172, 56, G); T(num, 446, 174, 50, G);
  // 警語、編號
  g.fillStyle = '#d9a51c'; g.fillRect(516, 4, 504, 120); g.strokeStyle = '#181614'; g.lineWidth = 7; g.strokeRect(526, 14, 484, 100); g.fillStyle = '#181614'; g.beginPath(); g.moveTo(588, 26); g.lineTo(634, 104); g.lineTo(542, 104); g.fill(); T('!', 588, 78, 50, '#d9a51c'); T('小心刀片', 820, 66, 82, '#181614'); T(num, 768, 194, 122, '#efe6d0');
  // 檢驗貼紙：民國 171 年起年年有人貼，後來就停了
  const pal = ['#c8452f', '#2d6fa3', '#e0b23a', '#3f8a57', '#8a4f8f', '#d77a35', '#4a9a9a', '#b23a5a']; for (let k = 0; k < years; k++) { const x = 64 + k % 4 * 128, y = 320 + (k >> 2) * 128; g.save(); g.translate(x, y); g.rotate((rng() - .5) * .34); g.fillStyle = '#e9e2cf'; g.beginPath(); g.arc(0, 0, 57, 0, 7); g.fill(); g.fillStyle = pal[k]; g.beginPath(); g.arc(0, 0, 50, 0, 7); g.fill(); T('檢驗合格', 0, -20, 23, '#f6f0df'); T(String(171 + k * 6), 0, 15, 42, '#f6f0df'); g.restore(); if (k > 4) { g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.moveTo(x + 10, y + 64); g.lineTo(x + 64, y - 6 - k * 3); g.lineTo(x + 64, y + 64); g.fill(); g.globalCompositeOperation = 'source-over'; } }
  // 平安符
  g.fillStyle = '#a81f1c'; g.fillRect(512, 256, 256, 384); g.strokeStyle = '#d8a83c'; g.lineWidth = 8; g.strokeRect(530, 274, 220, 348); g.lineWidth = 3; g.strokeRect(544, 288, 192, 320); T('平', 640, 390, 128, '#e2b64a'); T('安', 640, 520, 128, '#e2b64a');
  // 銘牌
  g.fillStyle = '#a9a89f'; g.fillRect(768, 256, 256, 192); g.strokeStyle = '#33322e'; g.lineWidth = 4; g.strokeRect(780, 268, 232, 168); T('綠地維護機', 896, 300, 36, '#2a2926'); T('機號 ' + num, 896, 350, 32, '#2a2926', 700); T('民國 171 年製', 896, 398, 30, '#2a2926', 700);
  // 蠟筆畫：太陽、花、戴斗笠的機器人，「謝謝你」
  const cr = (col, w, pts) => { g.strokeStyle = col; g.lineCap = 'round'; for (let p = 0; p < 3; p++) { g.globalAlpha = .55; g.lineWidth = w * (.7 + rng() * .4); g.beginPath(); pts.forEach(([x, y], i) => { const X = x + (rng() - .5) * 5, Y = y + 512 + (rng() - .5) * 5; i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.stroke(); } g.globalAlpha = 1; }, ring = (x, y, r, n = 14, sq = 1) => Array.from({ length: n + 1 }, (_, i) => [x + Math.cos(i / n * 6.283) * r, y + Math.sin(i / n * 6.283) * r * sq]);
  cr('#e08a1e', 10, ring(84, 78, 34)); for (let k = 0; k < 8; k++) { const a = k * .785; cr('#e08a1e', 8, [[84 + Math.cos(a) * 46, 78 + Math.sin(a) * 46], [84 + Math.cos(a) * 66, 78 + Math.sin(a) * 66]]); }
  cr('#2e6db0', 11, [[176, 168], [250, 112], [324, 168], [176, 168]]); cr('#5a4a3a', 9, ring(250, 192, 22)); cr('#5a4a3a', 10, [[206, 220], [294, 220], [306, 296], [194, 296], [206, 220]]); cr('#333333', 10, ring(206, 322, 22)); cr('#333333', 10, ring(294, 322, 22));
  for (const [x, col] of [[396, '#c93a5e'], [456, '#7a4bb0'], [60, '#c93a5e']]) { cr('#3c8a3c', 8, [[x, 340], [x + 3, 262]]); for (let k = 0; k < 5; k++) { const a = k * 1.257; cr(col, 11, [[x + 3 + Math.cos(a) * 9, 246 + Math.sin(a) * 9], [x + 3 + Math.cos(a) * 24, 246 + Math.sin(a) * 24]]); } } cr('#3c8a3c', 10, [[16, 350], [140, 344], [300, 352], [496, 344]]); g.globalAlpha = .9; T('謝謝你', 408, 512 + 76, 66, '#b8323a', 700); T('三年二班', 408, 512 + 146, 44, '#2e5fa0', 700); g.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c); cache.set(num, tex); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; return tex;
}
