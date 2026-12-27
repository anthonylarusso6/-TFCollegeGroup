// One place for the class-day schedule (Mon/Tue/Thu/Fri, Eastern time).
// Pure functions, no imports, so both the app and the push cron can use it.
//
// Through Sun Jan 3, 2027 (holiday break):  Mon/Fri 9:00, Tue/Thu 9:30, done 11:20.
// From Mon Jan 4, 2027 (works around adult classes, Ben's private training and
// the combine group):  Mon/Tue/Fri 11:30, Thu 1:30, same 2h20 session.
//
// Minutes are minutes after midnight.

export const NEW_SCHEDULE_FROM = "2027-01-04";
export const CLASS_DOWS = [1, 2, 4, 5];

export function ymdOf(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

// dow: 0 = Sunday. ymd: "YYYY-MM-DD" in Eastern time. Returns null on a non-class day.
export function classPlan(ymd, dow) {
  if (!CLASS_DOWS.includes(dow)) return null;
  const isNew = ymd >= NEW_SCHEDULE_FROM;
  const start = isNew ? (dow === 4 ? 810 : 690) : (dow === 1 || dow === 5 ? 540 : 570);
  const end = isNew ? start + 140 : 680;
  return {
    start,
    end,
    doors: start - 30,
    flowBase: isNew ? start : 540, // the class-flow list is laid out from here
    push: isNew ? { early: start - 90, am: start - 45, pm: end } : { early: 480, am: 525, pm: 680 },
  };
}

export function classPlanOn(date) {
  const d = new Date(date);
  return classPlan(ymdOf(d), d.getDay());
}

// 540 -> "9:00am", 810 -> "1:30pm"
export function fmtMin(min) {
  const h = Math.floor(min / 60) % 24, m = min % 60;
  return ((h % 12) || 12) + ":" + String(m).padStart(2, "0") + (h < 12 ? "am" : "pm");
}

// The class-flow list: offsets (minutes after the flow base) for the five blocks.
export const FLOW_OFFSETS = [0, 30, 40, 90, 135];
export const flowTimes = (plan) => FLOW_OFFSETS.map((o) => fmtMin(plan.flowBase + o));

// The weekly picture for the schedule card and guide.
export function weekTimes(ymd) {
  const base = new Date(ymd + "T12:00:00");
  // On a weekend, show the coming week.
  if (base.getDay() === 6) base.setDate(base.getDate() + 2);
  else if (base.getDay() === 0) base.setDate(base.getDate() + 1);
  const mon = new Date(base); mon.setDate(base.getDate() - ((base.getDay() + 6) % 7));
  const out = {};
  for (const dow of CLASS_DOWS) {
    const d = new Date(mon); d.setDate(mon.getDate() + dow - 1);
    out[dow] = classPlan(ymdOf(d), dow);
  }
  return out;
}

// "Mon/Tue/Fri 11:30am, Thu 1:30pm" for the next (or current) schedule.
export function scheduleSentence(ymd) {
  const w = weekTimes(ymd), N = ["", "Mon", "Tue", "", "Thu", "Fri"];
  const groups = {};
  for (const dow of CLASS_DOWS) (groups[fmtMin(w[dow].start)] = groups[fmtMin(w[dow].start)] || []).push(N[dow]);
  return Object.entries(groups).map(([t, ds]) => ds.join("/") + " " + t).join(", ");
}

// "8:00 get ready, 8:45 log weight, habits and stretch, 11:20 weight room"
export function pushSentence(ymd) {
  const w = weekTimes(ymd);
  const one = (p) => `${fmtMin(p.push.early)} get ready for the workout, ${fmtMin(p.push.am)} log your weight, habits and stretch out, ${fmtMin(p.push.pm)} weight room`;
  const a = one(w[1]), b = one(w[4]);
  return a === b ? a : `${a} (Thursday: ${b})`;
}

// The next class that hasn't finished yet: { date, plan } or null.
export function nextClassPlan(now = new Date()) {
  for (let i = 0; i < 8; i++) {
    const d = new Date(now); d.setDate(d.getDate() + i);
    const plan = classPlanOn(d);
    if (!plan) continue;
    if (i === 0 && now.getHours() * 60 + now.getMinutes() > plan.end) continue;
    return { date: d, plan, i };
  }
  return null;
}
