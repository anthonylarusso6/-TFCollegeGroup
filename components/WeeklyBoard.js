import { useState, useEffect } from "react";
import Icon from "./Icon";
import { hTap } from "../lib/haptics";

// This week's competition: calories burned, weight moved, fastest bar.
const CATS = [
  { k: "kcal", title: "Most calories burned", icon: "flame", fmt: (r) => r.value.toLocaleString() + " cal", empty: "Connect your watch or ring to get on this board." },
  { k: "volume", title: "Most weight moved", icon: "barbell", fmt: (r) => r.value.toLocaleString() + " lb", empty: "Log your sets on the rack or in the Iron Room." },
  { k: "speed", title: "Fastest bar", icon: "zap", fmt: (r) => r.value.toFixed(2) + " m/s", sub: (r) => (r.lift || "").replace(/^Barbell /i, "") + (r.w ? " · " + r.w + " lb" : ""), empty: "Enter your best rep speed from Vitruve." },
];
const fmtD = (ymd) => new Date(ymd + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });

export default function WeeklyBoard({ athleteId, female }) {
  const [side, setSide] = useState(female ? "women" : "men");
  const [week, setWeek] = useState("this");
  const [d, setD] = useState(null);
  useEffect(() => {
    let alive = true; setD(null);
    fetch("/api/weekly-board" + (week === "last" ? "?week=last" : "")).then((r) => (r.ok ? r.json() : null)).then((j) => { if (alive) setD(j || { error: true }); }, () => alive && setD({ error: true }));
    return () => { alive = false; };
  }, [week]);
  const b = d && d[side];
  return (
    <section className="tfx-card wb">
      <div className="wb-head">
        <div>
          <div className="tfx-eyebrow">Weekly competition{d && d.start ? ` · ${fmtD(d.start)} – ${fmtD(d.end)}` : ""}</div>
          <h3>Who's winning the week</h3>
        </div>
      </div>
      <div className="wb-toggles">
        <div className="wb-seg">{[["men", "Men"], ["women", "Women"]].map(([k, l]) => <button key={k} className={side === k ? "is-on" : ""} onClick={() => { hTap(); setSide(k); }}>{l}</button>)}</div>
        <div className="wb-seg">{[["this", "This week"], ["last", "Last week"]].map(([k, l]) => <button key={k} className={week === k ? "is-on" : ""} onClick={() => { hTap(); setWeek(k); }}>{l}</button>)}</div>
      </div>
      {!d ? <p className="wb-empty">Loading…</p> : d.error ? <p className="wb-empty">Couldn't load the board. Pull down to refresh.</p> : CATS.map((c) => {
        const list = (b && b[c.k]) || [];
        const meIdx = list.findIndex((r) => r.id === athleteId);
        return (
          <div key={c.k} className="wb-cat">
            <div className="wb-cat-head"><span className="wb-ic"><Icon name={c.icon} size={16} /></span><b>{c.title}</b></div>
            {list.length === 0 ? <p className="wb-empty">{c.empty}</p> : (
              <ol className="wb-list">
                {list.slice(0, 5).map((r, i) => (
                  <li key={r.id} className={(i === 0 ? "is-first " : "") + (r.id === athleteId ? "is-me" : "")}>
                    <span className="wb-rank tfx-num">{i + 1}</span>
                    <span className="wb-name">{r.name}{c.sub && <small>{c.sub(r)}</small>}</span>
                    <b className="tfx-num">{c.fmt(r)}</b>
                  </li>
                ))}
                {meIdx >= 5 && <li className="is-me"><span className="wb-rank tfx-num">{meIdx + 1}</span><span className="wb-name">You</span><b className="tfx-num">{c.fmt(list[meIdx])}</b></li>}
              </ol>
            )}
          </div>
        );
      })}
    </section>
  );
}
