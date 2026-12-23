// One place that knows how the page sits on the screen. The game follows the phone, upright or on its side. With 'Always landscape'
// on, a phone held upright gets the whole stage turned a quarter: turn the phone to the left. Everything else works in stage pixels, never in window pixels.
const APP = navigator.standalone === true, inset = () => { const d = document.createElement('i'); d.style.cssText = 'position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top,0px)'; document.body.append(d); const v = parseFloat(getComputedStyle(d).paddingTop) || 0; d.remove(); return v; };
const cbs = new Set(), S = { rot: false, W: 0, H: 0, mode: 'desk', force: false, el: null };
export const view = S;                                     // mode: 'land' (phone landscape), 'phone' (upright), 'desk'
export const pt = e => S.rot ? [e.clientY, innerWidth - e.clientX] : [e.clientX, e.clientY];
export function rect(el) { const r = el.getBoundingClientRect(); return S.rot ? { left: r.top, top: innerWidth - r.right, width: r.height, height: r.width, right: r.bottom, bottom: innerWidth - r.left } : r; }
export const onView = f => { cbs.add(f); return () => cbs.delete(f); };
export function fit() {
  if (APP) document.documentElement.classList.add('app'); const w = innerWidth, h = APP ? Math.max(innerHeight, Math.min(screen.height, Math.round(document.documentElement.getBoundingClientRect().height))) : innerHeight, coarse = matchMedia('(pointer: coarse)').matches, small = Math.min(w, h) < 560, typing = document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName);
  if (typing && coarse && S.W && w === S.pw) return;       // the on-screen keyboard shrinks the window: leave the stage alone
  S.pw = w; const rot = S.force && coarse && small && h > w * 1.05, W = rot ? h : w, H = rot ? w : h, mode = small && coarse || Math.min(W, H) < 480 ? (W > H ? 'land' : 'phone') : W < 900 ? 'phone' : 'desk';
  const same = rot === S.rot && W === S.W && H === S.H && mode === S.mode; S.rot = rot; S.W = W; S.H = H; S.mode = mode;
  const st = S.el; if (st) { st.style.width = W + 'px'; st.style.height = H + 'px'; st.style.transform = rot ? `translateX(${w}px) rotate(90deg)` : ''; st.dataset.layout = mode; st.dataset.rot = rot ? '1' : '0'; }
  if (st) { // A phone on its side reports the same margin left and right, but the camera sits in the middle of one side only. So: little room on the clear side, just
    // enough beside the camera (it ends 51 px in), and a top bar that runs nearly from corner to corner, well above it.
    const long = Math.max(screen.width, screen.height), short = Math.min(screen.width, screen.height), iph = /iPhone/.test(navigator.userAgent) && long / short > 2, wide = iph && (rot || w > h && w >= long - 2), o = typeof window.orientation === 'number' ? window.orientation : null, set = (k, v) => v === null ? st.style.removeProperty(k) : st.style.setProperty(k, v);
    const left = wide && (rot || o !== -90 && o !== 270), right = wide && !rot && o !== 90; S.cam = left && right ? 'both' : left ? 'left' : right ? 'right' : '';
    set('--ia', wide ? '59px' : '0px'); set('--sa-l', wide ? (left ? '55px' : '12px') : null); set('--sa-r', wide ? (right ? '55px' : '12px') : null); set('--gr', wide && right ? '55px' : '0px'); set('--wp', wide ? (right ? '0px' : '10px') : null); set('--bp', wide ? '30px' : null); st.dataset.cam = S.cam;
  }
  if (st) st.style.setProperty('--tb', APP && h > w && inset() > 40 ? '22px' : '0px'); // iOS 26 blurs a little way below the status bar: keep the cash and the clock out of it
  if (!same) for (const f of cbs) f(S);
}
export function mount(el, force) { S.el = el; S.force = force; fit(); addEventListener('resize', fit); addEventListener('orientationchange', () => { fit(); setTimeout(fit, 120); setTimeout(fit, 600); }); if (APP) for (const t of [60, 400, 1500]) setTimeout(fit, t); for (const e of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(e, () => setTimeout(fit, 60)); }
// Ask the browser for the whole screen where it can give it; quietly nothing where it cannot, as on most iPhones.
export function screenFill(on) {
  try { const d = document, e = d.documentElement, cur = d.fullscreenElement || d.webkitFullscreenElement; if (on === !!cur) return; const f = on ? e.requestFullscreen || e.webkitRequestFullscreen : d.exitFullscreen || d.webkitExitFullscreen, p = f && f.call(on ? e : d); if (p && p.catch) p.catch(() => {}); } catch (_) { /* not here */ }
}
export function setForce(v) { S.force = v; fit(); }
