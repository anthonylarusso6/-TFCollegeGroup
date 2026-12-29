// One place for the class-day schedule (Eastern time). Pure functions, no
// imports, so both the app and the push cron can use it.
//
//   through Sun Dec 27, 2026   Mon/Fri 9:00, Tue/Thu 9:30, done 11:20 (2h20)
//   Dec 28 to Jan 3            Mon, Tue, Wed, Thu at 2:30 PM, 90 minutes (no Friday)
//   from Mon Jan 4, 2027       Mon, Tue, Thu, Fri at 12:00 PM, 90 minutes
//
// Minutes are minutes after midnight.

export const MID_SCHEDULE_FROM = "2026-12-28";
export const NEW_SCHEDULE_FROM = "2027-01-04";
export const CLASS_DOWS = [1, 2, 4, 5]; // the usual class days

export function ymdOf(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

// dow: 0 = Sunday. ymd: "YYYY-MM-DD" in Eastern time. Returns null on a non-class day.
export function classPlan(ymd, dow) {
  const mid = ymd >= MID_SCHEDULE_FROM && ymd < NEW_SCHEDULE_FROM;
  const isNew = ymd >= NEW_SCHEDULE_FROM;
  const days = mid ? [1, 2, 3, 4] : CLASS_DOWS;
  if (!days.includes(dow)) return null;
  if (mid || isNew) {
    const start = mid ? 870 : 720; // 2:30 PM / 12:00 PM
    const end = start + 90;
    return { start, end, doors: start - 30, flowBase: start, short: true, push: { early: start - 90, am: start - 45, pm: end } };
  }
  const start = dow === 1 || dow === 5 ? 540 : 570;
  return { start, end: 680, doors: start - 30, flowBase: 540, short: false, push: { early: 480, am: 525, pm: 680 } };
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
const FLOW_LONG = [0, 30, 40, 90, 135];
const FLOW_SHORT = [0, 20, 30, 55, 85]; // 90-minute class
export const flowTimes = (plan) => (plan.short ? FLOW_SHORT : FLOW_LONG).map((o) => fmtMin(plan.flowBase + o));
// Durations shown next to each block, matching the offsets above.
export const flowDurs = (plan) => (plan.short ? ["20 min", "10 min", "25 min", "30 min", "5 min"] : ["30 min", "10 min", "40–50 min", "30–50 min", "5 min"]);
export const isClassDate = (d) => !!classPlanOn(d);

// The weekly picture for the schedule card and guide.
export function weekTimes(ymd) {
  const base = new Date(ymd + "T12:00:00");
  // On a weekend, show the coming week.
  if (base.getDay() === 6) base.setDate(base.getDate() + 2);
  else if (base.getDay() === 0) base.setDate(base.getDate() + 1);
  const mon = new Date(base); mon.setDate(base.getDate() - ((base.getDay() + 6) % 7));
  const out = {};
  for (const dow of [1, 2, 3, 4, 5]) {
    const d = new Date(mon); d.setDate(mon.getDate() + dow - 1);
    out[dow] = classPlan(ymdOf(d), dow);
  }
  return out;
}

// "Mon/Tue/Fri 11:30am, Thu 1:30pm" for the next (or current) schedule.
export function scheduleSentence(ymd) {
  const w = weekTimes(ymd), N = ["", "Mon", "Tue", "Wed", "Thu", "Fri"];
  const groups = {};
  for (const dow of [1, 2, 3, 4, 5]) if (w[dow]) (groups[fmtMin(w[dow].start)] = groups[fmtMin(w[dow].start)] || []).push(N[dow]);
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
