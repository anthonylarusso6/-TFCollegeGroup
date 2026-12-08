import Icon from "./Icon";

// The class week at a glance, at the top of the athlete home screen.
// `now` is the current Eastern time as a Date (nowEST()).
const WEEK = [
  { d: 1, short: "Mon", time: "9:00", doors: "8:30am", what: "Mindset Monday", sub: "Weigh in first" },
  { d: 2, short: "Tue", time: "9:30", doors: "9:00am", what: "Lift" },
  { d: 3, short: "Wed", off: true, what: "Off" },
  { d: 4, short: "Thu", time: "9:30", doors: "9:00am", what: "Lift" },
  { d: 5, short: "Fri", time: "9:00", doors: "8:30am", what: "Fellowship Friday", sub: "Weigh in first" },
];
const FULL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function nextClass(now) {
  for (let i = 0; i < 8; i++) {
    const t = new Date(now); t.setDate(t.getDate() + i);
    const w = WEEK.find((x) => x.d === t.getDay() && !x.off);
    if (!w) continue;
    const [h, m] = w.time.split(":").map(Number);
    const end = new Date(t); end.setHours(11, 20, 0, 0);
    if (i === 0 && now > end) continue; // today's class is over
    return { w, i, live: i === 0 && (now.getHours() * 60 + now.getMinutes()) >= h * 60 + m };
  }
  return null;
}

export default function WeekSchedule({ now, season, before, firstClass }) {
  const today = now.getDay();
  const nx = before ? null : nextClass(now);
  const fc = before && firstClass ? firstClass : null;
  let head, sub;
  if (fc) {
    head = `First class ${FULL[fc.getDay()]}, ${MONTHS[fc.getMonth()]} ${fc.getDate()}`;
    sub = `${season && season.label ? season.label + " · " : ""}${fc.getDay() === 1 || fc.getDay() === 5 ? "9:00am" : "9:30am"}`;
  } else if (nx && nx.live) {
    head = "Class is on now"; sub = `${nx.w.what} · done by 11:20am`;
  } else if (nx) {
    head = nx.i === 0 ? `Today ${nx.w.time}am` : nx.i === 1 ? `Tomorrow ${nx.w.time}am` : `${FULL[nx.w.d]} ${nx.w.time}am`;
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
            <b className="tfx-num">{w.off ? "Off" : w.time}</b>
            <small>{w.off ? "Rest" : w.what === "Lift" ? "Lift" : w.what.split(" ")[0]}</small>
          </li>
        ))}
      </ol>
    </section>
  );
}
