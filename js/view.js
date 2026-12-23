// One place that knows how the page sits on the screen. The game follows the phone, upright or on its side. With 'Always landscape'
// on, a phone held upright gets the whole stage turned a quarter: turn the phone to the left. Everything else works in stage pixels, never in window pixels.
const cbs = new Set(), S = { rot: false, W: 0, H: 0, mode: 'desk', force: false, el: null };
export const view = S;                                     // mode: 'land' (phone landscape), 'phone' (upright), 'desk'
export const pt = e => S.rot ? [e.clientY, innerWidth - e.clientX] : [e.clientX, e.clientY];
export function rect(el) { const r = el.getBoundingClientRect(); return S.rot ? { left: r.top, top: innerWidth - r.right, width: r.height, height: r.width, right: r.bottom, bottom: innerWidth - r.left } : r; }
export const onView = f => { cbs.add(f); return () => cbs.delete(f); };
export function fit() {
  const w = innerWidth, h = innerHeight, coarse = matchMedia('(pointer: coarse)').matches, small = Math.min(w, h) < 560, typing = document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName);
  if (typing && coarse && S.W && w === S.pw) return;       // the on-screen keyboard shrinks the window: leave the stage alone
  S.pw = w; const rot = S.force && coarse && small && h > w * 1.05, W = rot ? h : w, H = rot ? w : h, mode = small && coarse || Math.min(W, H) < 480 ? (W > H ? 'land' : 'phone') : W < 900 ? 'phone' : 'desk';
  const same = rot === S.rot && W === S.W && H === S.H && mode === S.mode; S.rot = rot; S.W = W; S.H = H; S.mode = mode;
  const st = S.el; if (st) { st.style.width = W + 'px'; st.style.height = H + 'px'; st.style.transform = rot ? `translateX(${w}px) rotate(90deg)` : ''; st.dataset.layout = mode; st.dataset.rot = rot ? '1' : '0'; }
  if (st) { // a phone on its side with the page out to both edges: keep the controls clear of the camera even if the frame reports no inset
    const long = Math.max(screen.width, screen.height), short = Math.min(screen.width, screen.height), iph = /iPhone/.test(navigator.userAgent); st.style.setProperty('--ia', iph && w > h && w >= long - 2 && long / short > 2 ? '59px' : '0px');
  }
  if (!same) for (const f of cbs) f(S);
}
export function mount(el, force) { S.el = el; S.force = force; fit(); addEventListener('resize', fit); addEventListener('orientationchange', () => setTimeout(fit, 120)); for (const e of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(e, () => setTimeout(fit, 60)); }
// Ask the browser for the whole screen where it can give it; quietly nothing where it cannot, as on most iPhones.
export function screenFill(on) {
  try { const d = document, e = d.documentElement, cur = d.fullscreenElement || d.webkitFullscreenElement; if (on === !!cur) return; const f = on ? e.requestFullscreen || e.webkitRequestFullscreen : d.exitFullscreen || d.webkitExitFullscreen, p = f && f.call(on ? e : d); if (p && p.catch) p.catch(() => {}); } catch (_) { /* not here */ }
}
export function setForce(v) { S.force = v; fit(); }
