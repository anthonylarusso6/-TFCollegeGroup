// Coach view: an athlete's bar speed over time (Vitruve average velocity, MPV)
// on each compound lift. One point per session: the average MPV of that day's
// working sets. The program's target shows as a band (range) or a dashed line
// (minimum). Weight lives in the tooltip and the table, never on a second axis.
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { smoothPath } from "../lib/chart";
import { loadProgram, isTopSetLift, fmtD } from "../lib/lifting";

const LINE = "#8e7cf0"; // Iron Room primary-lift hue (one series)

// The program's MPV target for a lift: { lo, hi } for a range, { lo } for a minimum.
function targetOf(lift) {
  const t = String(lift?.sets || "");
  if (!t || /peak/i.test(t)) return null;
  const n = "(\\d*\\.\\d+|\\d+(?:\\.\\d+)?)";
  const range = new RegExp(n + "\\s*(?:to|-|–)\\s*" + n + "\\s*m\\/s", "i").exec(t);
  if (range) return { lo: parseFloat(range[1]), hi: parseFloat(range[2]) };
  const min = new RegExp(">\\s*" + n + "\\s*m\\/s", "i").exec(t);
  return min ? { lo: parseFloat(min[1]) } : null;
}

// Measures the plot area (a callback ref, so it works when the plot appears later).
function useWidth() {
  const [el, setEl] = useState(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    if (!el) return;
    setW(Math.max(260, Math.round(el.getBoundingClientRect().width)));
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, w];
}

// athleteId: the athlete's own Iron Room — locked to them, no picker, only their rows.
export default function SpeedChart({ athletes = [], athleteId = null }) {
  const [rows, setRows] = useState(null);
  const [lifts, setLifts] = useState([]); // compound lifts in the program
  const [aid, setAid] = useState(athleteId ? String(athleteId) : "");
  const [lift, setLift] = useState("");
  const [hover, setHover] = useState(null);
  const [showTable, setShowTable] = useState(false);
  const [ref, W] = useWidth();

  useEffect(() => {
    let q = supabase.from("pr_log").select("athlete_id,lift,weight,reps,date,set_num,mean_velocity").not("mean_velocity", "is", null);
    if (athleteId) q = q.eq("athlete_id", String(athleteId));
    q.order("date")
      .then(({ data }) => setRows((data || []).filter((r) => r.mean_velocity != null && Number(r.mean_velocity) > 0)), () => setRows([]));
    loadProgram().then((p) => setLifts(Object.values(p.program || {}).flat().filter(isTopSetLift))).catch(() => {});
  }, [athleteId]);

  // Athletes with speed data first (most sessions first), then everyone else.
  const people = useMemo(() => {
    const n = {};
    (rows || []).forEach((r) => { n[r.athlete_id] = (n[r.athlete_id] || 0) + 1; });
    return athletes.filter((a) => a.status === "active" || n[a.id])
      .map((a) => ({ a, n: n[a.id] || 0 }))
      .sort((x, y) => (y.n > 0) - (x.n > 0) || (x.a.name || "").localeCompare(y.a.name || ""));
  }, [rows, athletes]);
  useEffect(() => { if (!aid && people.length && people[0].n) setAid(String(people[0].a.id)); }, [people]);

  const mine = useMemo(() => (rows || []).filter((r) => String(r.athlete_id) === aid), [rows, aid]);
  const liftNames = useMemo(() => [...new Set(mine.map((r) => r.lift))], [mine]);
  useEffect(() => { if (!liftNames.includes(lift)) setLift(liftNames[0] || ""); setHover(null); }, [aid, liftNames.join("|")]);

  const sessions = useMemo(() => {
    const by = {};
    mine.filter((r) => r.lift === lift).forEach((r) => { const d = String(r.date).slice(0, 10); (by[d] = by[d] || []).push(r); });
    return Object.keys(by).sort().map((d) => {
      const sets = by[d].sort((a, b) => (a.set_num || 0) - (b.set_num || 0));
      const v = sets.reduce((s, x) => s + Number(x.mean_velocity), 0) / sets.length;
      return { d, v: Math.round(v * 100) / 100, sets, top: Math.max(...sets.map((x) => Number(x.weight) || 0)) };
    });
  }, [mine, lift]);

  const target = targetOf(lifts.find((l) => l.name === lift));
  const H = 210, pad = { l: 40, r: 14, t: 14, b: 26 };
  const vals = sessions.map((s) => s.v).concat(target ? [target.lo, target.hi].filter((x) => x != null) : []);
  const lo = vals.length ? Math.max(0, Math.floor((Math.min(...vals) - 0.05) * 20) / 20) : 0;
  const hi = vals.length ? Math.ceil((Math.max(...vals) + 0.05) * 20) / 20 : 1;
  const x = (i) => pad.l + (sessions.length < 2 ? (W - pad.l - pad.r) / 2 : (i / (sessions.length - 1)) * (W - pad.l - pad.r));
  const y = (v) => pad.t + (1 - (v - lo) / Math.max(0.01, hi - lo)) * (H - pad.t - pad.b);
  const pts = sessions.map((s, i) => ({ x: x(i), y: y(s.v) }));
  const ticks = [lo, (lo + hi) / 2, hi].map((t) => Math.round(t * 100) / 100);
  const last = sessions[sessions.length - 1], prev = sessions[sessions.length - 2];
  const delta = last && prev ? Math.round((last.v - prev.v) * 100) / 100 : null;

  const onMove = (e) => {
    if (!sessions.length) return;
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    let best = 0;
    pts.forEach((p, i) => { if (Math.abs(p.x - px) < Math.abs(pts[best].x - px)) best = i; });
    setHover(best);
  };
  const hs = hover != null ? sessions[hover] : null;

  return (
    <section className="tfx-card csc" aria-label="Bar speed by athlete">
      <div className="csc-head">
        <div>
          <div className="tfx-eyebrow">{athleteId ? "Your bar speed · Vitruve" : "Vitruve · bar speed"}</div>
          <h3>{lift ? lift + " · fastest rep (MPV)" : "Bar speed"}</h3>
        </div>
        {last && (
          <div className="csc-stat tfx-num">
            <b>{last.v.toFixed(2)}<small> m/s</small></b>
            {delta != null && <span className={delta > 0 ? "is-up" : delta < 0 ? "is-down" : ""}>{delta > 0 ? "▲ +" : delta < 0 ? "▼ " : ""}{delta.toFixed(2)} vs last session</span>}
          </div>
        )}
      </div>

      <div className="csc-controls">
        {!athleteId && <select className="tfx-field csc-pick" value={aid} onChange={(e) => setAid(e.target.value)} aria-label="Athlete">
          <option value="">Choose an athlete</option>
          {people.map(({ a, n }) => <option key={a.id} value={a.id}>{a.name}{n ? "" : " · no speed yet"}</option>)}
        </select>}
        {liftNames.length > 1 && (
          <div className="ir-seg csc-lifts" role="tablist" aria-label="Lift">
            {liftNames.map((l) => <button key={l} role="tab" aria-selected={lift === l} className={"tfx-press" + (lift === l ? " is-on" : "")} onClick={() => { setLift(l); setHover(null); }}>{l.replace(/^(Barbell|BB|SSB)\s+/i, "")}</button>)}
          </div>
        )}
      </div>

      {rows === null ? <div className="csc-empty">Loading…</div>
        : !aid ? <div className="csc-empty">Pick an athlete to see their bar speed.</div>
        : !sessions.length ? <div className="csc-empty">{athleteId ? "No bar speeds yet. Enter your fastest rep (MPV) from Vitruve on your working sets and your speed chart builds here." : "No Vitruve speeds logged yet. They show up here once working sets are logged with an average velocity."}</div>
        : (
          <div className="csc-plot" ref={ref}>
            <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${lift} fastest rep velocity across ${sessions.length} sessions, latest ${last.v.toFixed(2)} m/s`}
              onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
              {ticks.map((t) => <g key={t}><line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="csc-grid" /><text x={pad.l - 8} y={y(t) + 4} className="csc-axis" textAnchor="end">{t.toFixed(2)}</text></g>)}
              {target && target.hi != null && <rect x={pad.l} width={W - pad.l - pad.r} y={y(target.hi)} height={Math.max(1, y(target.lo) - y(target.hi))} className="csc-band" />}
              {target && target.hi == null && <line x1={pad.l} x2={W - pad.r} y1={y(target.lo)} y2={y(target.lo)} className="csc-min" />}
              {target && <text x={W - pad.r} y={(target.hi != null ? y(target.hi) : y(target.lo)) - 5} className="csc-axis" textAnchor="end">target {target.hi != null ? `${target.lo}–${target.hi}` : `above ${target.lo}`} m/s</text>}
              {pts.length > 1 && <path d={smoothPath(pts)} fill="none" stroke={LINE} strokeWidth="2" strokeLinecap="round" />}
              {hs && <line x1={pts[hover].x} x2={pts[hover].x} y1={pad.t} y2={H - pad.b} className="csc-cross" />}
              {pts.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={hover === i ? 6 : 4.5} fill={LINE} className="csc-dot" />)}
              {sessions.length > 0 && <text x={pad.l} y={H - 8} className="csc-axis">{fmtD(sessions[0].d)}</text>}
              {sessions.length > 1 && <text x={W - pad.r} y={H - 8} className="csc-axis" textAnchor="end">{fmtD(last.d)}</text>}
            </svg>
            {hs && (
              <div className="csc-tip" style={{ left: Math.min(Math.max(pts[hover].x, 90), W - 90), top: pts[hover].y < H / 2 ? pts[hover].y + 14 : 4 }}>
                <b>{fmtD(hs.d, { weekday: "short", month: "short", day: "numeric" })} · {hs.v.toFixed(2)} m/s avg</b>
                {hs.sets.map((s, k) => <span key={k} className="tfx-num">Set {s.set_num || k + 1}: {s.weight} × {s.reps} · {Number(s.mean_velocity).toFixed(2)}</span>)}
              </div>
            )}
          </div>
        )}

      {sessions.length > 0 && (
        <>
          <button className="csc-tablebtn tfx-press" onClick={() => setShowTable((v) => !v)} aria-expanded={showTable}>{showTable ? "Hide" : "Show"} sessions as a table</button>
          {showTable && (
            <div className="csc-tablewrap">
              <table className="csc-table">
                <thead><tr><th>Date</th><th>Avg. MPV</th><th>Top weight</th><th>Sets</th></tr></thead>
                <tbody>{sessions.slice().reverse().map((s) => (
                  <tr key={s.d}><td>{fmtD(s.d)}</td><td className="tfx-num">{s.v.toFixed(2)} m/s</td><td className="tfx-num">{s.top} lb</td><td className="tfx-num">{s.sets.map((x) => `${x.weight}×${x.reps} @ ${Number(x.mean_velocity).toFixed(2)}`).join(", ")}</td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
