import { useEffect, useState } from "react";
import { PROVIDERS } from "../lib/readiness";

const BAND = { ready: "#4cc38a", steady: "#e3b04b", easy: "#e06a5a" };
const LABEL = { ready: "Ready to push", steady: "Steady", easy: "Take it easy" };
const fmtMin = (m) => (m == null ? null : `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, "0")}m`);

// Coach view: this morning's readiness for every active athlete.
export default function CoachWellnessTab() {
  const [d, setD] = useState(null), [err, setErr] = useState(""), [open, setOpen] = useState(null);
  const load = async () => {
    setErr("");
    try {
      const r = await fetch("/api/wellness?team=1");
      if (!r.ok) throw new Error(r.status === 401 ? "Sign out and back in to load readiness." : "Couldn't load readiness.");
      setD(await r.json());
    } catch (e) { setErr(e.message); }
  };
  useEffect(() => { load(); }, []);
  if (err) return <div className="tfx wl"><div className="ir-err">{err}</div><button className="tfx-btn-ghost tfx-press" onClick={load}>Try again</button></div>;
  if (!d) return <div className="tfx wl"><div className="tfx-card wl-skel is-short" /><div className="tfx-card wl-skel" /></div>;
  const rows = [...d.team].sort((a, b) => (a.today?.score ?? 999) - (b.today?.score ?? 999));
  const count = (b) => d.team.filter((a) => a.today?.band === b).length;
  const none = d.team.filter((a) => !a.today && !a.learning).length;
  const learning = d.team.filter((a) => a.learning).length;
  const withDevice = d.team.filter((a) => a.devices.length).length;
  return (
    <div className="tfx wl">
      <header className="wl-head">
        <div><div className="tfx-eyebrow">Wellness</div><h2>Team readiness</h2><p>{new Date(d.today + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" })} · {withDevice} of {d.team.length} with a wearable</p></div>
        <button className="wl-iconbtn tfx-press" onClick={load} aria-label="Refresh">↻</button>
      </header>
      <div className="wl-stats is-4 cwl-sum">
        {["ready", "steady", "easy"].map((b) => <div key={b} style={{ "--c": BAND[b] }}><b className="tfx-num">{count(b)}</b><small>{LABEL[b]}</small></div>)}
        <div><b className="tfx-num">{none + learning}</b><small>{learning ? `${learning} learning` : "No data"}</small></div>
      </div>
      <section className="tfx-card wl-card">
        <div className="tfx-eyebrow">Lowest first</div>
        <div className="cwl-list">
          {rows.map((a) => {
            const t = a.today, col = t ? BAND[t.band] : "var(--tx3)", isOpen = open === a.id;
            return (
              <button key={a.id} className={"cwl-row tfx-press" + (isOpen ? " is-open" : "")} style={{ "--c": col }} onClick={() => setOpen(isOpen ? null : a.id)} aria-expanded={isOpen}>
                <span className="cwl-score tfx-num">{t ? t.score : a.learning ? a.learning + "d" : "—"}</span>
                <span className="cwl-txt">
                  <b>{a.name}</b>
                  <small>{t ? LABEL[t.band] + (a.early ? " · early read" : "") + (t.sleep_min != null ? " · slept " + fmtMin(t.sleep_min) : "") : a.learning ? `Learning their normal · day ${a.learning} of 7` : "No check-in or device data today"}</small>
                  {isOpen && (
                    <span className="cwl-more">
                      {t?.notes?.length ? t.notes.map((n, i) => <span key={i}>{n}</span>) : <span>{t ? "Nothing flagged." : "Ask them to do the morning check-in."}</span>}
                      <em>{a.devices.length ? "Devices: " + a.devices.map((p) => PROVIDERS[p]?.short || p).join(", ") : "No wearable connected"}</em>
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
