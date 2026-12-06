// Coach view: who finished their accessories. Accessories are logged on each
// athlete's phone after the workout (the rack only takes the compound lift),
// so this is the accountability check. Shows everyone who checked in (or
// logged anything) on a class day, split into finished / still to go / not started.
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import Icon from "./Icon";
import { loadProgram, setsFor, isTopSetLift, nowET, ymd } from "../lib/lifting";

const CLASS_DOW = { 1: "Mon", 2: "Tue", 4: "Thu", 5: "Fri" };

// The last few class days, newest first (today included if it's one).
function recentClassDays(n = 4) {
  const out = [];
  const d = nowET();
  for (let i = 0; i < 14 && out.length < n; i++) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() - i);
    const wd = CLASS_DOW[x.getDay()];
    if (wd) out.push({ date: ymd(x), wd, label: i === 0 ? "Today" : x.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) });
  }
  return out;
}

export default function AccessoryBoard({ athletes = [] }) {
  const days = useMemo(() => recentClassDays(), []);
  const [sel, setSel] = useState(0);
  const [program, setProgram] = useState(null);
  const [data, setData] = useState(null); // { att, rows, marks }
  const [err, setErr] = useState("");
  const [open, setOpen] = useState(null);
  const day = days[sel];

  useEffect(() => { loadProgram().then((p) => setProgram(p.program)).catch(() => setProgram({})); }, []);
  useEffect(() => {
    if (!day) return;
    let live = true;
    setData(null); setErr("");
    Promise.all([
      supabase.from("attendance").select("athlete_id,status").eq("date", day.date),
      supabase.from("pr_log").select("athlete_id,lift,set_num").eq("date", day.date),
      supabase.from("announcements").select("day,message").eq("type", "lift_done").eq("week_label", day.date),
    ]).then(([a, r, m]) => {
      if (!live) return;
      if (a.error || r.error) { setErr("Couldn't load today's logs. Check your connection."); return; }
      setData({ att: a.data || [], rows: r.data || [], marks: m.data || [] });
    }).catch(() => live && setErr("Couldn't load today's logs. Check your connection."));
    return () => { live = false; };
  }, [sel]);

  const board = useMemo(() => {
    if (!data || !program || !day) return null;
    const lifts = program[day.wd] || [];
    const acc = lifts.filter((l) => !isTopSetLift(l));
    const comp = lifts.filter(isTopSetLift);
    const byId = Object.fromEntries(athletes.map((a) => [String(a.id), a]));
    const ids = new Set([...data.att.map((x) => String(x.athlete_id)), ...data.rows.map((x) => String(x.athlete_id)), ...data.marks.map((x) => String(x.day))]);
    const people = [...ids].map((id) => {
      const a = byId[id];
      if (!a) return null;
      const mine = data.rows.filter((x) => String(x.athlete_id) === id);
      const marked = new Set(data.marks.filter((x) => String(x.day) === id).map((x) => x.message));
      const isDone = (l) => marked.has(l.name) || mine.filter((x) => x.lift === l.name).length >= setsFor(l).length;
      const accDone = acc.filter(isDone);
      const missing = acc.filter((l) => !isDone(l));
      const compSets = comp.reduce((n, l) => n + Math.min(setsFor(l).length, mine.filter((x) => x.lift === l.name).length), 0);
      const compTotal = comp.reduce((n, l) => n + setsFor(l).length, 0);
      const state = acc.length && accDone.length === acc.length ? "done" : accDone.length || mine.length ? "part" : "none";
      return { a, accDone: accDone.length, accTotal: acc.length, missing, compSets, compTotal, state };
    }).filter(Boolean).sort((x, y) => (x.a.name || "").localeCompare(y.a.name || ""));
    return { acc, people, done: people.filter((p) => p.state === "done"), part: people.filter((p) => p.state === "part"), none: people.filter((p) => p.state === "none") };
  }, [data, program, athletes, sel]);

  const Row = ({ p }) => {
    const pct = p.accTotal ? p.accDone / p.accTotal : 0;
    const isOpen = open === p.a.id;
    return (
      <li className={"cab-row is-" + p.state}>
        <button className="cab-row-btn tfx-press" onClick={() => setOpen(isOpen ? null : p.a.id)} aria-expanded={isOpen} disabled={!p.missing.length}>
          <span className="cab-av">{p.a.photo_url ? <img src={p.a.photo_url} alt="" /> : (p.a.name || "?")[0]}</span>
          <span className="cab-name"><b>{p.a.name}</b><small className="tfx-num">{p.compTotal ? `Rack ${p.compSets}/${p.compTotal} sets · ` : ""}Accessories {p.accDone}/{p.accTotal}</small></span>
          <span className="cab-bar" aria-hidden="true"><i style={{ width: pct * 100 + "%" }} /></span>
          <span className="cab-state">{p.state === "done" ? <Icon name="checkCircle" size={20} color="currentColor" /> : <span className="tfx-num">{p.accTotal - p.accDone} left</span>}</span>
        </button>
        {isOpen && p.missing.length > 0 && <div className="cab-missing">Still to log: {p.missing.map((l) => l.name).join(", ")}</div>}
      </li>
    );
  };

  return (
    <section className="tfx-card cab" aria-label="Accessory accountability">
      <div className="cab-head">
        <div>
          <div className="tfx-eyebrow">Accountability</div>
          <h3>Who finished their accessories</h3>
        </div>
        {board && board.people.length > 0 && <div className="cab-score tfx-num"><b>{board.done.length}</b><span>/{board.people.length} done</span></div>}
      </div>
      <div className="ir-seg cab-days" role="tablist" aria-label="Class day">
        {days.map((d, i) => <button key={d.date} role="tab" aria-selected={sel === i} className={"tfx-press" + (sel === i ? " is-on" : "")} onClick={() => { setSel(i); setOpen(null); }}>{d.label}</button>)}
      </div>
      {err && <div className="ir-err">{err}</div>}
      {!board && !err && <div className="cab-empty">Loading…</div>}
      {board && !board.acc.length && <div className="cab-empty">No accessories programmed for {day.wd === "Mon" ? "Monday" : day.wd === "Tue" ? "Tuesday" : day.wd === "Thu" ? "Thursday" : "Friday"}.</div>}
      {board && board.acc.length > 0 && !board.people.length && <div className="cab-empty">Nobody has checked in or logged yet{day.label === "Today" ? " today" : ""}.</div>}
      {board && board.acc.length > 0 && board.people.length > 0 && (
        <div className="cab-groups">
          {board.part.length > 0 && <div><div className="cab-gh is-part">Still to go · {board.part.length}</div><ul>{board.part.map((p) => <Row key={p.a.id} p={p} />)}</ul></div>}
          {board.none.length > 0 && <div><div className="cab-gh is-none">Checked in, nothing logged · {board.none.length}</div><ul>{board.none.map((p) => <Row key={p.a.id} p={p} />)}</ul></div>}
          {board.done.length > 0 && <div><div className="cab-gh is-done">Finished · {board.done.length}</div><ul>{board.done.map((p) => <Row key={p.a.id} p={p} />)}</ul></div>}
        </div>
      )}
    </section>
  );
}
