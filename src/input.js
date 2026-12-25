// 鍵盤滑鼠、手把、觸控 → 同一組輸入 {mx,mz,mow,water,boost}
import { clamp, damp, wrapPi } from './sim/util.js';
export class Input {
  constructor(el, view) {
    this.el = el; this.view = view; this.k = {}; this.lmb = false; this.rmb = false; this.t = { move: null, look: null, mx: 0, my: 0, mow: false, water: false }; this.idle = 0; this.dev = 'key'; this.used = { move: 0, mow: 0, water: 0, look: 0 }; this.hooks = {};
    const on = (t, e, f, o) => t.addEventListener(e, f, o);
    on(window, 'keydown', e => { if (e.repeat) return; this.k[e.code] = 1; this.dev = 'key'; if (!this.modal?.() && ['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code)) e.preventDefault(); /* 選單開著時要讓方向鍵、Tab、空白鍵照常操作按鈕 */ this.hooks.key?.(e.code, e); }); on(window, 'keyup', e => { this.k[e.code] = 0; }); on(window, 'blur', () => { this.k = {}; this.lmb = this.rmb = false; });
    on(el, 'mousedown', e => { this.dev = 'key'; if (document.pointerLockElement !== el) el.requestPointerLock?.()?.catch?.(() => { }); if (e.button === 0) this.lmb = true; if (e.button === 2) this.rmb = true; this.hooks.any?.(); }); on(window, 'mouseup', e => { if (e.button === 0) this.lmb = false; if (e.button === 2) this.rmb = false; }); on(el, 'contextmenu', e => e.preventDefault());
    /* 滑鼠鎖定時按 Esc，瀏覽器只解除鎖定、不送按鍵：解除就當成要暫停 */ on(document, 'pointerlockchange', () => { const l = document.pointerLockElement === el; if (!l && this.locked && !this.unlock) this.hooks.unlock?.(); this.locked = l; this.unlock = false; });
    on(window, 'mousemove', e => { if (document.pointerLockElement === el || this.lmb || this.rmb) this.look(e.movementX * .0024, e.movementY * .0021); }); on(el, 'wheel', e => { view.dist = clamp(view.dist + e.deltaY * .0015, 1.7, 4.2); }, { passive: true });
    const th = e => { this.dev = 'touch'; for (const t of e.changedTouches) { if (e.type === 'touchstart') { if (t.target !== el) continue; if (t.clientX < innerWidth * .45 && !this.t.move) this.t.move = { id: t.identifier, x: t.clientX, y: t.clientY }; else if (!this.t.look) this.t.look = { id: t.identifier, x: t.clientX, y: t.clientY }; }
      else if (e.type === 'touchmove') { if (this.t.move?.id === t.identifier) { const m = this.t.move; const dx = t.clientX - m.x, dy = t.clientY - m.y, d = Math.hypot(dx, dy); this.t.mx = clamp(dx / 55, -1, 1); this.t.my = clamp(dy / 55, -1, 1); this.t.run = d > 78; if (d > 92) { m.x += dx * (1 - 92 / d); m.y += dy * (1 - 92 / d); } /* 推到底是快走；手指滑遠了，圓心跟著走 */ m.kx = t.clientX; m.ky = t.clientY; } if (this.t.look?.id === t.identifier) { const l = this.t.look; this.look((t.clientX - l.x) * .005, (t.clientY - l.y) * .004); l.x = t.clientX; l.y = t.clientY; } }
      else { if (this.t.move?.id === t.identifier) { this.t.move = null; this.t.mx = this.t.my = 0; this.t.run = false; } if (this.t.look?.id === t.identifier) this.t.look = null; } } if (e.cancelable && e.target === el) e.preventDefault(); };
    for (const n of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) on(el, n, th, { passive: false }); on(window, 'touchend', th);
  }
  clear() { this.k = {}; this.lmb = this.rmb = false; Object.assign(this.t, { move: null, look: null, mx: 0, my: 0, mow: false, water: false, run: false }); }
  pad() { try { return [...navigator.getGamepads()].find(p => p && p.connected) || null; } catch { return null; } }
  // 選單、開始畫面、相片模式的手把：回傳這一格剛按下的動作（遊戲暫停時主迴圈仍會呼叫）
  padUI() { const p = this.pad(); if (!p) return null; const b = i => !!p.buttons[i]?.pressed, now = { up: b(12) || p.axes[1] < -.6, down: b(13) || p.axes[1] > .6, left: b(14), right: b(15), ok: b(0), back: b(1), start: b(9), any: p.buttons.some(q => q.pressed) }, o = this.pu || now; this.pu = now; this.pb = b(9); for (const k in now) if (now[k] && !o[k]) { this.dev = 'pad'; const r = {}; for (const j in now) r[j] = now[j] && !o[j]; return r; } return null; }
  // 手感回饋：割草時手把低頻微震隨負載變重；劈枝、落地一下重的。手機只在劈枝時輕震
  feel(R, dt, ev) { const hit = ev.some(e => e.type === 'chop' || e.type === 'land' || e.type === 'fell'); if (this.dev === 'touch') { if (hit) navigator.vibrate?.(14); return; } if (this.dev !== 'pad') return; this.ft = (this.ft || 0) - dt; if (!hit && (this.ft > 0 || !R.mowing)) return; this.ft = .1; const l = clamp(R.cutNow * 60); try { this.pad()?.vibrationActuator?.playEffect?.('dual-rumble', { duration: hit ? 90 : 130, strongMagnitude: hit ? .7 : .06 + .20 * l, weakMagnitude: hit ? .5 : .10 + .18 * l })?.catch?.(() => { }); } catch { } }
  look(dx, dy) { const v = this.view; v.yaw = wrapPi(v.yaw - dx); v.pitch = clamp(v.pitch - dy, -.75, .5); this.idle = 0; this.used.look += Math.abs(dx); }
  read(dt, raw) {
    const k = this.k, v = this.view; let x = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + this.t.mx, y = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) - this.t.my, mow = !!(this.lmb || k.Space || this.t.mow), water = !!(this.rmb || k.KeyF || this.t.water), boost = !!(k.ShiftLeft || k.ShiftRight || this.t.run); const pad = this.pad();
    if (pad) { const dz = a => Math.abs(a) < .16 ? 0 : (a - Math.sign(a) * .16) / .84, a = pad.axes; if (dz(a[0]) || dz(a[1])) { x += dz(a[0]); y -= dz(a[1]); this.dev = 'pad'; } if (dz(a[2]) || dz(a[3])) this.look(dz(a[2]) * dt * 2.6, dz(a[3]) * dt * 1.9); const b = i => pad.buttons[i]?.pressed; mow ||= b(7) || b(0); water ||= b(6) || b(2); boost ||= b(10) || b(5); if (b(9) && !this.pb) this.hooks.key?.('Escape'); this.pb = b(9); }
    const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; } this.ax = x; this.ay = y; if (raw) return null; this.idle += dt; const s = Math.sin(v.yaw), c = Math.cos(v.yaw), mx = s * y - c * x, mz = c * y + s * x;
    if (m > .1) { this.used.move += dt; if (this.idle > 1.1 && y > .2) { const w = Math.atan2(mx, mz), d = wrapPi(w - v.yaw); v.yaw = wrapPi(v.yaw + d * (1 - Math.exp(-.9 * dt))); } } if (mow) this.used.mow += dt; if (water) this.used.water += dt;
    return { mx, mz, mow, water, boost };
  }
}
