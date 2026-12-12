// Coach: who still has work to do today (or a recent class day).
// Five checks per athlete: checked in, weight, habits, rack (barbell sets),
// accessories. Shows the people with something missing first.
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import Icon from "./Icon";
import { loadProgram, setsFor, isTopSetLift, nowET, ymd } from "../lib/lifting";

const CLASS_DOW = { 1: "Mon", 2: "Tue", 4: "Thu", 5: "Fri" };
function recentClassDays(n = 4) {
  const out = []; const d = nowET();
  for (let i = 0; i < 14 && out.length < n; i++) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() - i);
    const wd = CLASS_DOW[x.getDay()];
    if (wd) out.push({ date: ymd(x), wd, label: i === 0 ? "Today" : x.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) });
  }
  return out;
}
const CHECKS = [["in", "Checked in"], ["weight", "Weight"], ["habits", "Habits"], ["rack", "Rack"], ["acc", "Accessories"]];

export default function FinishBoard({ athletes = [] }) {
  const days = useMemo(() => recentClassDays(), []);
  const [sel, setSel] = useState(0);
  const [program, setProgram] = useState(null);
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [showAll, setShowAll] = useState(false);
  const day = days[sel];

  useEffect(() => { loadProgram().then((p) => setProgram(p.program || {})).catch(() => setProgram({})); }, []);
  useEffect(() => {
    if (!day) return;
    let live = true; setData(null); setErr("");
    Promise.all([
      supabase.from("attendance").select("athlete_id,status").eq("date", day.date),
      supabase.from("pr_log").select("athlete_id,lift").eq("date", day.date),
      supabase.from("announcements").select("day,message").eq("type", "lift_done").eq("week_label", day.date),
      supabase.from("weight_log").select("athlete_id").eq("date", day.date),
      supabase.from("announcements").select("day,message").eq("type", "habit_log").eq("week_label", day.date),
    ]).then(([a, r, m, w, h]) => {
      if (!live) return;
      if (a.error || r.error) { setErr("Couldn't load the logs. Check your connection."); return; }
      setData({ att: a.data || [], rows: r.data || [], marks: m.data || [], weights: w.data || [], habits: h.data || [] });
    }).catch(() => live && setErr("Couldn't load the logs. Check your connection."));
    return () => { live = false; };
  }, [sel]);

  const board = useMemo(() => {
    if (!data || !program || !day) return null;
    const lifts = program[day.wd] || [];
    const comp = lifts.filter(isTopSetLift), acc = lifts.filter((l) => !isTopSetLift(l));
    const habitOk = {};
    data.habits.forEach((x) => { try { const v = JSON.parse(x.message || "{}"); habitOk[String(x.day)] = v.water === true && v.nutrition === true && typeof v.sleep === "number" && v.sleep > 0; } catch (e) {} });
    const att = {}; data.att.forEach((x) => { att[String(x.athlete_id)] = x.status; });
    const wt = new Set(data.weights.map((x) => String(x.athlete_id)));
    const people = athletes.filter((a) => a.status === "active" || a.status == null).map((a) => {
      const id = String(a.id);
      const mine = data.rows.filter((x) => String(x.athlete_id) === id);
      const marks = new Set(data.marks.filter((x) => String(x.day) === id).map((x) => x.message));
      const liftDone = (l) => marks.has(l.name) || mine.filter((x) => x.lift === l.name).length >= setsFor(l).length;
      const rackDone = comp.filter(liftDone).length, accDone = acc.filter(liftDone).length;
      const c = {
        in: !!att[id],
        weight: wt.has(id),
        habits: !!habitOk[id],
        rack: comp.length ? rackDone >= comp.length : null,
        acc: acc.length ? accDone >= acc.length : null,
      };
      const missing = CHECKS.filter(([k]) => c[k] === false).map(([, l]) => l);
      return { a, c, late: att[id] === "late", rack: `${rackDone}/${comp.length}`, accTxt: `${accDone}/${acc.length}`, missing, here: c.in || mine.length > 0 };
    });
    // Show people who were here (or should have done habits/weight); not-here people last.
    people.sort((x, y) => (y.here - x.here) || (y.missing.length - x.missing.length) || x.a.name.localeCompare(y.a.name));
    const here = people.filter((p) => p.here);
    return { people, done: here.filter((p) => !p.missing.length).length, here: here.length, todo: here.filter((p) => p.missing.length).length, absent: people.length - here.length };
  }, [data, program, sel, athletes]);

  const list = board ? board.people.filter((p) => showAll || (p.here && p.missing.length)) : [];
  return (
    <div className="tfx cd fb">
      <section className="tfx-card cd-head">
        <div className="cd-head-txt">
          <div className="tfx-eyebrow">Accountability</div>
          <h2>Who's not done</h2>
          <p>{board ? `${board.todo} still have work · ${board.done} all done · ${board.absent} not here` : "Loading…"}</p>
        </div>
      </section>
      <div className="wb-toggles">
        <div className="wb-seg">{days.map((d, i) => <button key={d.date} className={sel === i ? "is-on" : ""} onClick={() => setSel(i)}>{d.label}</button>)}</div>
        <div className="wb-seg">{[[false, "Not done"], [true, "Everyone"]].map(([k, l]) => <button key={l} className={showAll === k ? "is-on" : ""} onClick={() => setShowAll(k)}>{l}</button>)}</div>
      </div>
      {err && <p className="cd-sub">{err}</p>}
      {board && list.length === 0 && <section className="tfx-card fb-empty"><Icon name="checkCircle" size={22} /> <b>{board.here ? "Everyone who was here is done." : "No one has checked in yet."}</b></section>}
      {list.map((p) => (
        <section key={p.a.id} className={"tfx-card fb-row" + (p.missing.length ? "" : " is-done") + (p.here ? "" : " is-away")}>
          <div className="fb-who">
            <b>{p.a.name}</b>
            <small>{!p.here ? "Not checked in" : p.missing.length ? "Missing: " + p.missing.join(", ") : "All done"}{p.late ? " · late" : ""}</small>
          </div>
          <div className="fb-checks">
            {CHECKS.map(([k, l]) => p.c[k] === null ? null : (
              <span key={k} className={"fb-chip " + (p.c[k] ? "is-ok" : "is-no")}>{p.c[k] ? "✓" : "✗"} {l}{k === "rack" ? " " + p.rack : k === "acc" ? " " + p.accTxt : ""}</span>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
