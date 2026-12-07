// Slim live bar-speed meter (Vitruve avg. velocity) with the program's target
// zone and a verdict. Used on the rack and in the phone Iron Room.
export default function SpeedMeter({ lift, value, prev }) {
  const t = String(lift?.sets || "");
  const n = "(\\d*\\.\\d+|\\d+(?:\\.\\d+)?)";
  const range = !/peak/i.test(t) && new RegExp(n + "\\s*(?:to|-|–)\\s*" + n + "\\s*m\\/s", "i").exec(t);
  const min = !/peak/i.test(t) && new RegExp(">\\s*" + n + "\\s*m\\/s", "i").exec(t);
  const lo = range ? parseFloat(range[1]) : min ? parseFloat(min[1]) : null, hi = range ? parseFloat(range[2]) : null;
  const raw = parseFloat(value) || 0;
  const v = raw > 3 && raw <= 300 ? Math.round(raw) / 100 : raw; // "51" means 0.51
  const max = Math.max(1, Math.ceil(Math.max(v * 1.15, (hi || lo || 0.6) * 1.35) * 10) / 10);
  const pc = (x) => Math.min(100, Math.max(0, (x / max) * 100)) + "%";
  const state = !v || lo == null ? null : v < lo ? "low" : hi != null && v > hi ? "high" : "in";
  const delta = v && prev ? Math.round((v - prev) * 100) / 100 : null;
  return (
    <div className={"rk-meter" + (state ? " is-" + state : "")} aria-live="polite">
      <div className="rk-meter-bar">
        {lo != null && <span className="rk-meter-zone" style={{ left: pc(lo), width: hi != null ? `calc(${pc(hi)} - ${pc(lo)})` : `calc(100% - ${pc(lo)})` }} />}
        {v > 0 && <span className="rk-meter-fill" style={{ width: pc(v) }} />}
      </div>
      <span className="rk-meter-txt">{raw > 3 && raw <= 300 ? `Reading ${v.toFixed(2)} m/s · ` : ""}{state === "in" ? "In the zone" : state === "low" ? "Below target" : state === "high" ? "Above range" : "Type the Vitruve number"}{delta != null && delta !== 0 ? ` · ${delta > 0 ? "+" : ""}${delta.toFixed(2)} vs last time` : ""}</span>
    </div>
  );
}

