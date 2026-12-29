import Icon from "./Icon";
import { weekTimes, ymdOf, fmtMin, classPlanOn } from "../lib/classSchedule";

// The class week at a glance, at the top of the athlete home screen.
// `now` is the current Eastern time as a Date (nowEST()).
const WHAT = { 1: ["Mon", "Mindset Monday", "Weigh in first"], 2: ["Tue", "Lift"], 3: ["Wed", "Lift"], 4: ["Thu", "Lift"], 5: ["Fri", "Fellowship Friday", "Weigh in first"] };
function buildWeek(now) {
  const t = weekTimes(ymdOf(now));
  const row = (d) => {
    const [short, what, sub] = WHAT[d], p = t[d];
    return { d, short, time: fmtMin(p.start).replace(/am|pm/, ""), ampm: fmtMin(p.start).slice(-2), doors: fmtMin(p.doors), what, sub, plan: p };
  };
  const off = (d) => ({ d, short: ["", "Mon", "Tue", "Wed", "Thu", "Fri"][d], off: true, what: "Off" });
  return [1, 2, 3, 4, 5].map((d) => (t[d] ? row(d) : off(d)));
}
const FULL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function nextClass(now, WEEK) {
  for (let i = 0; i < 8; i++) {
    const t = new Date(now); t.setDate(t.getDate() + i);
    const plan = classPlanOn(t);
    if (!plan) continue;
    const w = { ...WHAT_FOR(t, plan) };
    if (i === 0 && now.getHours() * 60 + now.getMinutes() > plan.end) continue; // today's class is over
    return { w, i, live: i === 0 && (now.getHours() * 60 + now.getMinutes()) >= plan.start, plan };
  }
  return null;
}
function WHAT_FOR(t, plan) {
  const [short, what, sub] = WHAT[t.getDay()];
  return { d: t.getDay(), short, what, sub, time: fmtMin(plan.start), doors: fmtMin(plan.doors) };
}

export default function WeekSchedule({ now, season, before, firstClass }) {
  const today = now.getDay();
  const WEEK = buildWeek(now);
  const nx = before ? null : nextClass(now, WEEK);
  const fc = before && firstClass ? firstClass : null;
  let head, sub;
  if (fc) {
    head = `First class ${FULL[fc.getDay()]}, ${MONTHS[fc.getMonth()]} ${fc.getDate()}`;
    sub = `${season && season.label ? season.label + " · " : ""}${fmtMin(classPlanOn(fc).start)}`;
  } else if (nx && nx.live) {
    head = "Class is on now"; sub = `${nx.w.what} · done by ${fmtMin(nx.plan.end)}`;
  } else if (nx) {
    head = nx.i === 0 ? `Today ${nx.w.time}` : nx.i === 1 ? `Tomorrow ${nx.w.time}` : `${FULL[nx.w.d]} ${nx.w.time}`;
    sub = `${nx.w.what} · doors open ${nx.w.doors} · on time is late`;
  }
  return (
    <section className="tfx-card ag-week" aria-label="Class schedule">
      <div className="ag-week-top">
        <span className="ag-tile" style={{ "--c": "var(--ember)" }}><Icon name="calendar" size={18} /></span>
        <div className="ag-week-next">
          <div className="tfx-eyebrow">{fc ? "Schedule" : nx && nx.live ? "Right now" : "Next class"}</div>
          {head && <b className="tfx-num">{head}</b>}
          {sub && <small>{sub}</small>}
        </div>
      </div>
      <ol className="ag-week-days">
        {WEEK.map((w) => (
          <li key={w.d} className={(w.d === today ? "is-today " : "") + (w.off ? "is-off" : "")}>
            <span className="ag-week-d">{w.short}</span>
            <b className="tfx-num">{w.off ? "Off" : w.time}{!w.off && w.ampm === "pm" ? <small>pm</small> : null}</b>
            <small>{w.off ? "Rest" : w.what === "Lift" ? "Lift" : w.what.split(" ")[0]}</small>
          </li>
        ))}
      </ol>
    </section>
  );
}
