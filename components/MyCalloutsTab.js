import { useState, useEffect } from "react";
import { supabase } from "../lib/supabase";
import Icon from "./Icon";
import { Skeleton, SkeletonList } from "./Skeleton";
import { hTap, hSuccess } from "../lib/haptics";

const VIOLATIONS = ["Cussing", "Talking / Socializing 1min+", "Walking (jog everywhere)", "Hands on head", "Bending over", "Hands on hips", "Standing around", "Not listening", "Drill incorrectly", "Other"];

// Call out yourself (self report, 25 crunches each) or a teammate (30 each).
function CalloutForm({ athleteId, athleteName, onLogged }) {
  const [open, setOpen] = useState(false);
  const [team, setTeam] = useState([]);
  const [who, setWho] = useState(null); // athlete row; athleteId = self
  const [q, setQ] = useState("");
  const [v, setV] = useState(null);
  const [other, setOther] = useState("");
  const [count, setCount] = useState(1);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (!open || team.length) return;
    supabase.from("athletes").select("id,name,photo_url").eq("status", "active").order("name").then(({ data }) => setTeam(data || []), () => {});
  }, [open]);
  const self = who && who.id === athleteId;
  const label = v === "Other" ? other.trim() : v;
  const submit = async () => {
    if (!who || !label || busy) return;
    setBusy(true); setMsg("");
    const type = self ? "selfreport" : "calledout", crunches = (self ? 25 : 30) * count;
    try {
      const { error } = await supabase.from("callouts").insert({ athlete_id: who.id, violation: label, count, type, crunches, reported_by: athleteId, logged_at: new Date().toISOString() });
      if (error) throw error;
      try {
        fetch("/api/send-notification", { method: "POST", headers: { "Content-Type": "application/json", "x-app-secret": process.env.NEXT_PUBLIC_APP_ACTION_SECRET || "" },
          body: JSON.stringify({ athleteId: who.id, title: self ? "Self report logged" : "You got called out", body: `${crunches} crunches · ${label}${self ? "" : " · from " + (athleteName || "a teammate").split(" ")[0]}`, url: "/athlete" }) });
      } catch (e) {}
      try {
        const { data: lb } = await supabase.from("leaderboard").select("id,callout_count").eq("athlete_id", who.id);
        if (lb && lb.length) await supabase.from("leaderboard").update({ callout_count: (lb[0].callout_count || 0) + count }).eq("athlete_id", who.id);
        else await supabase.from("leaderboard").insert({ athlete_id: who.id, callout_count: count });
      } catch (e) {}
      hSuccess();
      setMsg(self ? `Logged: ${crunches} crunches for you. Respect for owning it.` : `Logged: ${crunches} crunches for ${who.name.split(" ")[0]}.`);
      setWho(null); setV(null); setOther(""); setCount(1); setQ("");
      onLogged && onLogged(self);
    } catch (e) { setMsg("Couldn't save. Check your connection and try again."); }
    setBusy(false);
  };
  if (!open) return (
    <button className="tfx-card af-co-cta tfx-press" onClick={() => { hTap(); setOpen(true); setMsg(""); }}>
      <span className="af-empty-ic"><Icon name="megaphone" size={22} /></span>
      <span><b>Call out</b><small>Yourself or a teammate. Hold the standard.</small></span>
      <Icon name="chevronRight" size={18} />
    </button>
  );
  const others = team.filter((a) => a.id !== athleteId && (!q || a.name.toLowerCase().includes(q.toLowerCase())));
  const me = team.find((a) => a.id === athleteId) || { id: athleteId, name: athleteName || "Me" };
  return (
    <section className="tfx-card af-co-form">
      <div className="af-co-form-head"><b>Call out</b><button className="tfx-btn-ghost tfx-press" onClick={() => setOpen(false)}>Close</button></div>
      <div className="tfx-eyebrow">Who</div>
      <div className="af-co-who">
        <button className={"tfx-chipbtn tfx-press" + (self ? " is-on" : "")} onClick={() => { hTap(); setWho(me); }}>Myself (self report)</button>
      </div>
      <input className="af-co-search" placeholder="Search a teammate" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="af-co-who is-list">
        {others.slice(0, q ? 20 : 12).map((a) => (
          <button key={a.id} className={"tfx-chipbtn tfx-press" + (who && who.id === a.id ? " is-on" : "")} onClick={() => { hTap(); setWho(a); }}>{a.name}</button>
        ))}
      </div>
      <div className="tfx-eyebrow">What for</div>
      <div className="af-co-who">
        {VIOLATIONS.map((x) => <button key={x} className={"tfx-chipbtn tfx-press" + (v === x ? " is-on" : "")} onClick={() => { hTap(); setV(x); }}>{x}</button>)}
      </div>
      {v === "Other" && <input className="af-co-search" placeholder="What happened?" value={other} onChange={(e) => setOther(e.target.value)} maxLength={80} />}
      <div className="af-co-count">
        <span className="tfx-eyebrow">How many times</span>
        <div><button className="tfx-chipbtn tfx-press" onClick={() => setCount((c) => Math.max(1, c - 1))}>−</button><b className="tfx-num">{count}</b><button className="tfx-chipbtn tfx-press" onClick={() => setCount((c) => Math.min(5, c + 1))}>+</button></div>
      </div>
      <button className="tfx-btn tfx-press af-co-send" disabled={!who || !label || busy} onClick={submit}>
        {busy ? "Saving…" : !who ? "Pick who" : !label ? "Pick what for" : `Log ${(self ? 25 : 30) * count} crunches for ${self ? "me" : who.name.split(" ")[0]}`}
      </button>
      {msg && <p className="af-co-msg" role="status">{msg}</p>}
    </section>
  );
}

function relDate(iso) {
  if (!iso) return "";
  const base = new Date(iso);
  if (isNaN(base)) return "";
  const d = Math.floor((Date.now() - base.getTime()) / 86400000);
  if (d <= 0) return "today";
  if (d === 1) return "yesterday";
  if (d < 7) return d + "d ago";
  return base.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export default function MyCalloutsTab({ athleteId, athleteName }) {
  const [rows, setRows] = useState(null);

  const [reload, setReload] = useState(0);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { data } = await supabase
          .from("callouts")
          .select("*")
          .eq("athlete_id", athleteId)
          .order("logged_at", { ascending: false })
          .limit(200);
        if (alive) setRows(data || []);
      } catch (e) { if (alive) setRows([]); }
    })();
    return () => { alive = false; };
  }, [athleteId, reload]);
  const form = <CalloutForm athleteId={athleteId} athleteName={athleteName} onLogged={(self) => { if (self) setReload((n) => n + 1); }} />;

  const Header = () => (
    <header className="tfx-hb-head">
      <div>
        <div className="tfx-eyebrow">Accountability</div>
        <h2>Callouts</h2>
        <p className="af-sub">Your crunches and what earned them.</p>
      </div>
    </header>
  );

  if (rows === null) {
    return (<div className="tfx af af-co"><Header /><Skeleton height={92} radius={22} /><SkeletonList rows={4} avatar={false} /></div>);
  }

  if (rows.length === 0) {
    return (
      <div className="tfx af af-co">
        <Header />
        {form}
        <section className="tfx-card af-empty" style={{ "--c": "var(--green)" }}>
          <span className="af-empty-ic"><Icon name="checkSquare" size={24} /></span>
          <b>All clear — no callouts.</b>
          <p>Keep showing up early and holding the standard. Nothing owed.</p>
        </section>
      </div>
    );
  }

  const total = rows.reduce((s, r) => s + (r.crunches || 0), 0);
  const weekAgo = Date.now() - 7 * 86400000;
  const weekTotal = rows.filter(r => new Date(r.logged_at).getTime() >= weekAgo).reduce((s, r) => s + (r.crunches || 0), 0);

  return (
    <div className="tfx af af-co">
      <Header />
      {form}

      {/* Hero — crunches owed */}
      <section className="tfx-card af-co-hero">
        <div className="af-co-total">
          <div className="tfx-eyebrow">Total crunches</div>
          <b className="tfx-num">{total}</b>
          <p>across {rows.length} callout{rows.length !== 1 ? "s" : ""}</p>
        </div>
        <div className={"af-co-week " + (weekTotal > 0 ? "is-owed" : "is-clear")}>
          <b className="tfx-num">{weekTotal}</b>
          <small>This week</small>
        </div>
      </section>

      {/* Log */}
      <section className="tfx-card af-co-list">
        <div className="af-sec-head"><div className="tfx-eyebrow">History</div><span>{rows.length} total</span></div>
        <ul>
          {rows.map((r, i) => {
            const self = r.type === "selfreport";
            return (
              <li key={r.id || i} className={"af-co-row tf-fade-up " + (self ? "is-self" : "is-called")} style={{ animationDelay: (i * 0.03) + "s" }}>
                <i aria-hidden="true" />
                <div className="af-co-txt">
                  <b>{r.violation || "Callout"}{r.count > 1 ? " · ×" + r.count : ""}</b>
                  <div className="af-co-meta">
                    <span className="af-pill">{self ? "Self-report" : "Called out"}</span>
                    <span>{relDate(r.logged_at)}</span>
                  </div>
                </div>
                <div className="af-co-n">
                  <b className="tfx-num">{r.crunches}</b>
                  <small>crunches</small>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <p className="af-foot">Knock them out and hold the standard. Iron sharpens iron.</p>
    </div>
  );
}
