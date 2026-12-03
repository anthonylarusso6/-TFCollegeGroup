// Haptic feedback. Android uses navigator.vibrate. iPhone Safari ignores that,
// but (iOS 18+) toggling a hidden switch control plays the system haptic, so
// that's used instead. Works inside a tap; never throws; no-op elsewhere.
let sw = null, lastAt = 0;
function iosTick() {
  try {
    if (typeof document === "undefined") return false;
    if (!sw) {
      const label = document.createElement("label");
      label.setAttribute("aria-hidden", "true");
      label.style.cssText = "position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none";
      const input = document.createElement("input");
      input.type = "checkbox"; input.setAttribute("switch", ""); input.tabIndex = -1;
      label.appendChild(input); document.body.appendChild(label);
      sw = label;
    }
    sw.click();
    return true;
  } catch (e) { return false; }
}
const isIOS = () => typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent || "");
const buzz = (pattern) => {
  const now = Date.now();
  if (now - lastAt < 60) return; // one tap, one buzz (components and the global listener can both fire)
  lastAt = now;
  try {
    if (typeof navigator !== "undefined" && navigator.vibrate && !isIOS()) { navigator.vibrate(pattern); return; }
    if (isIOS()) {
      const pulses = Array.isArray(pattern) ? Math.ceil(pattern.length / 2) : 1;
      iosTick();
      for (let i = 1; i < Math.min(pulses, 3); i++) setTimeout(iosTick, i * 90);
    }
  } catch (e) {}
};

export const hTap = () => buzz(8);           // light UI tap (nav, toggle, pick)
export const hSelect = () => buzz(14);       // a deliberate selection
export const hSuccess = () => buzz([12, 40, 24]); // action confirmed (check-in, save)
export const hError = () => buzz([30, 50, 30]);   // something went wrong
export const hCelebrate = () => buzz([10, 30, 10, 30, 40]); // milestone / streak

// Every button, tab and switch in the app gives a light tap.
export function installTapHaptics() {
  if (typeof window === "undefined" || window.__tfHaptics) return;
  window.__tfHaptics = true;
  document.addEventListener("click", (e) => {
    const t = e.target && e.target.closest && e.target.closest("button, a, [role=button], [role=tab], [role=switch], input[type=checkbox], input[type=radio], .tfx-press");
    if (!t || t === sw || (sw && sw.contains(t)) || t.disabled) return;
    hTap();
  }, true);
}

export default { hTap, hSelect, hSuccess, hError, hCelebrate, installTapHaptics };
