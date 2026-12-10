// "Ready for the day" engine. Pure functions, used by the server API and the
// Wellness page. Works with whatever an athlete has: a wearable, the morning
// check-in, Iron Room logs, or any mix.

export const PROVIDERS = {
  apple: { name: "Apple Watch", short: "Apple" },
  oura: { name: "Oura Ring", short: "Oura" },
  whoop: { name: "WHOOP", short: "WHOOP" },
  ultrahuman: { name: "Ultrahuman Ring", short: "Ultrahuman" },
  garmin: { name: "Garmin", short: "Garmin" },
  manual: { name: "Morning check-in", short: "Check-in" },
};
// When two sources report the same metric for a day, trust them in this order.
const PRIORITY = ["whoop", "oura", "ultrahuman", "garmin", "apple", "manual"];
const FIELDS = ["readiness", "sleep_min", "sleep_score", "sleep_eff", "deep_min", "rem_min", "light_min", "awake_min",
  "bedtime", "waketime", "hrv_ms", "rhr", "resp_rate", "temp_dev", "spo2", "steps", "active_kcal", "strain", "distance_mi", "exercise_min", "flights", "wrist_temp", "vo2max"];

const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const num = (v) => (v == null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
const median = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); if (!s.length) return null; const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export function ymdAdd(ymd, days) {
  const d = new Date(ymd + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Athletes who wear two devices pick which one to trust for each kind of data.
export const RECOVERY_FIELDS = ["readiness", "sleep_min", "sleep_score", "sleep_eff", "deep_min", "rem_min", "light_min", "awake_min",
  "bedtime", "waketime", "hrv_ms", "rhr", "resp_rate", "temp_dev", "spo2", "wrist_temp"];
export const ACTIVITY_FIELDS = ["steps", "active_kcal", "strain", "distance_mi", "exercise_min", "flights", "vo2max"];
const prefFor = (f, prefs) => {
  if (!prefs) return null;
  const p = RECOVERY_FIELDS.includes(f) ? prefs.recovery_source : ACTIVITY_FIELDS.includes(f) ? prefs.activity_source : null;
  return p && p !== "auto" ? p : null;
};

// Workouts from the chosen activity device win; others are kept only when
// they don't overlap one of its workouts (no double counting).
export function pickWorkouts(workouts, prefs) {
  const pref = prefs?.activity_source && prefs.activity_source !== "auto" ? prefs.activity_source : null;
  const list = workouts || [];
  if (!pref || !list.some((w) => w.source === pref)) return list;
  const mine = list.filter((w) => w.source === pref);
  const span = (w) => [new Date(w.start_at).getTime(), w.end_at ? new Date(w.end_at).getTime() : new Date(w.start_at).getTime() + (Number(w.duration_min) || 30) * 60000];
  return list.filter((w) => {
    if (w.source === pref) return true;
    const [a, b] = span(w);
    return !mine.some((x) => { const [c, d] = span(x); return a < d && c < b; });
  });
}

// Rows from wellness_daily (one per date+source) → one merged record per date.
export function mergeDaily(rows, prefs) {
  const by = {};
  (rows || []).forEach((r) => { (by[r.date] = by[r.date] || []).push(r); });
  const out = {};
  Object.entries(by).forEach(([date, list]) => {
    list.sort((a, b) => PRIORITY.indexOf(a.source) - PRIORITY.indexOf(b.source));
    const m = { date, sources: list.map((r) => r.source), from: {} };
    FIELDS.forEach((f) => { const want = prefFor(f, prefs); const hit = (want && list.find((r) => r.source === want && r[f] != null)) || list.find((r) => r[f] != null); if (hit) { m[f] = f === "bedtime" || f === "waketime" ? hit[f] : num(hit[f]); m.from[f] = hit.source; } });
    m.updated_at = list.map((r) => r.updated_at).filter(Boolean).sort().pop() || null;
    const man = list.find((r) => r.source === "manual" && r.feel);
    if (man) m.feel = man.feel;
    out[date] = m;
  });
  return out;
}

// Daily training load from Iron Room sets + wearable workouts.
// Daily training load from Iron Room sets + wearable workouts. When a day has
// no recorded workout, the watch's exercise minutes stand in for it (Apple
// doesn't let Shortcuts read workouts, but exercise minutes come through).
export function loadByDate(prRows, workouts, toYmd, merged) {
  const load = {};
  (prRows || []).forEach((r) => { if (!r.date) return; load[r.date] = (load[r.date] || 0) + 1; });
  const wkDays = new Set();
  (workouts || []).forEach((w) => {
    const d = toYmd(w.start_at); const mins = num(w.duration_min) || 0;
    wkDays.add(d);
    load[d] = (load[d] || 0) + mins / 5;
  });
  Object.entries(merged || {}).forEach(([d, m]) => {
    const ex = num(m?.exercise_min);
    if (ex && !wkDays.has(d)) load[d] = (load[d] || 0) + Math.min(ex, 240) / 5;
  });
  return load;
}

// Morning score: training load runs through YESTERDAY, so logging today's
// workout never changes today's readiness.
export function acwr(load, date) {
  // Needs 3+ weeks of history: before that, empty weeks would count as zero
  // training and make every week look like a huge spike.
  const days = Object.keys(load || {}).filter((d) => d < date && (load[d] || 0) > 0).sort();
  if (!days.length) return null;
  const span = Math.round((new Date(date + "T12:00:00Z") - new Date(days[0] + "T12:00:00Z")) / 86400000);
  if (span < 21) return null;
  const window = Math.min(28, span);
  let acute = 0, chronic = 0;
  for (let i = 1; i <= window; i++) { const v = load[ymdAdd(date, -i)] || 0; if (i <= 7) acute += v; chronic += v; }
  if (chronic < 8) return null;
  return (acute / 7) / (chronic / window);
}

function baseline(merged, date, field) {
  const vals = [];
  for (let i = 1; i <= 28; i++) { const d = merged[ymdAdd(date, -i)]; if (d && d[field] != null) vals.push(d[field]); }
  return vals.length >= 3 ? median(vals) : null;
}

const fmtMin = (m) => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, "0")}m`;

// Score one day. Returns null when there is nothing to go on.
export function scoreDay(merged, load, date) {
  const d = merged[date] || { date, sources: [] };
  const parts = [];
  const notes = [];

  const hrvB = baseline(merged, date, "hrv_ms");
  if (d.hrv_ms != null && hrvB) {
    const r = d.hrv_ms / hrvB;
    parts.push({ key: "hrv", label: "HRV", w: 30, score: clamp(50 + (r - 1) * 250), value: `${Math.round(d.hrv_ms)} ms`, delta: Math.round((r - 1) * 100), deltaUnit: "%", good: r >= 1 });
    if (r <= 0.88) notes.push({ w: 3, t: `HRV is ${Math.round((1 - r) * 100)}% under your normal. Your body is still recovering.` });
    else if (r >= 1.1) notes.push({ w: 1, t: `HRV is ${Math.round((r - 1) * 100)}% above your normal. Your nervous system is fresh.` });
  } else if (d.hrv_ms != null) parts.push({ key: "hrv", label: "HRV", w: 0, score: null, value: `${Math.round(d.hrv_ms)} ms`, note: "Building your baseline" });

  const rhrB = baseline(merged, date, "rhr");
  if (d.rhr != null && rhrB) {
    const diff = d.rhr - rhrB;
    parts.push({ key: "rhr", label: "Resting HR", w: 20, score: clamp(50 - diff * 8), value: `${Math.round(d.rhr)} bpm`, delta: Math.round(diff), deltaUnit: " bpm", good: diff <= 0 });
    if (diff >= 4) notes.push({ w: 3, t: `Resting heart rate is up ${Math.round(diff)} bpm. Could be fatigue, stress, or something coming on.` });
  } else if (d.rhr != null) parts.push({ key: "rhr", label: "Resting HR", w: 0, score: null, value: `${Math.round(d.rhr)} bpm`, note: "Building your baseline" });

  const sleepMin = d.sleep_min ?? (d.feel?.sleepHours != null ? d.feel.sleepHours * 60 : null);
  if (sleepMin != null) {
    let s = clamp(((sleepMin - 240) / 240) * 100);
    if (d.sleep_score != null) s = (s + d.sleep_score) / 2;
    else if (d.feel?.sleepQuality) s = (s * 2 + ((d.feel.sleepQuality - 1) / 4) * 100) / 3;
    parts.push({ key: "sleep", label: "Sleep", w: 25, score: s, value: fmtMin(sleepMin), good: sleepMin >= 450 });
    if (sleepMin < 390) notes.push({ w: 3, t: `You slept ${fmtMin(sleepMin)}. Aim for lights out 30–45 minutes earlier tonight.` });
    else if (sleepMin >= 480) notes.push({ w: 1, t: `${fmtMin(sleepMin)} of sleep. That's where recovery happens.` });
  }

  // Yesterday's workout compared with a normal training day for this athlete.
  {
    const yd = ymdAdd(date, -1), yLoad = (load || {})[yd] || 0;
    const prev = []; for (let i = 2; i <= 29; i++) { const v = (load || {})[ymdAdd(date, -i)] || 0; if (v > 0) prev.push(v); }
    const typical = prev.length >= 3 ? prev.reduce((a, b) => a + b, 0) / prev.length : null;
    const yKcal = merged[yd]?.active_kcal ?? null;
    if (yLoad > 0 && typical) {
      const rr = yLoad / typical;
      parts.push({ key: "yday", label: "Yesterday's workout", w: 12, score: rr <= 1 ? 85 : clamp(100 - (rr - 1) * 70), value: rr >= 1.25 ? "Big day" : rr <= 0.75 ? "Light day" : "Normal day", note: `${rr.toFixed(1)}× a usual session`, good: rr < 1.3 });
      if (rr >= 1.5) notes.push({ w: 3, t: `Yesterday was a big session (${rr.toFixed(1)}× your usual). Expect some leftover fatigue today.` });
    } else if (yLoad === 0 && prev.length >= 3) {
      parts.push({ key: "yday", label: "Yesterday's workout", w: 12, score: 92, value: "Rest day", note: "Recovery day", good: true });
      if (yKcal == null || yKcal < 600) notes.push({ w: 1, t: "You rested yesterday. Good day to push." });
    }
  }

  const ratio = acwr(load || {}, date);
  if (ratio != null) {
    const s = ratio <= 1.3 ? (ratio < 0.6 ? 80 : 100) : clamp(100 - (ratio - 1.3) * 250);
    parts.push({ key: "load", label: "Last 7 days", w: 10, score: s, value: `${ratio.toFixed(2)}×`, note: ratio > 1.3 ? "Above your usual" : ratio < 0.8 ? "Lighter than usual" : "In your sweet spot", good: ratio <= 1.3 });
    if (ratio > 1.5) notes.push({ w: 3, t: `This week's training load is ${ratio.toFixed(1)}× your usual. Spikes like that are when injuries happen.` });
  }

  const f = d.feel;
  if (f && (f.energy || f.soreness || f.mood || f.stress)) {
    const xs = [];
    if (f.energy) xs.push(f.energy); if (f.soreness) xs.push(6 - f.soreness);
    if (f.mood) xs.push(f.mood); if (f.stress) xs.push(6 - f.stress);
    const s = ((xs.reduce((a, b) => a + b, 0) / xs.length) - 1) / 4 * 100;
    parts.push({ key: "feel", label: "How you feel", w: 15, score: s, value: s >= 70 ? "Good" : s >= 45 ? "OK" : "Rough", good: s >= 60 });
    if (f.soreness >= 4) notes.push({ w: 2, t: "You're sore. Extra warm-up and mobility before you load up." });
    if (f.stress >= 4) notes.push({ w: 2, t: "Stress is high. Training can help, but keep the intensity honest." });
  }

  // Apple Watch reports absolute wrist temperature: compare it to this athlete's normal.
  if (d.temp_dev == null && d.wrist_temp != null) { const wb = baseline(merged, date, "wrist_temp"); if (wb != null) d.temp_dev = d.wrist_temp - wb; }
  // Bedtime drift: going to bed much later than usual hurts recovery even with enough hours.
  if (d.bedtime) {
    const mins = (t) => { const x = new Date(t); const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(x)); return ((h + 12) % 24) * 60 + x.getMinutes(); };
    const prev = []; for (let i = 1; i <= 14; i++) { const p = merged[ymdAdd(date, -i)]; if (p?.bedtime) prev.push(mins(p.bedtime)); }
    if (prev.length >= 4) { const usual = median(prev), drift = mins(d.bedtime) - usual; if (drift >= 75) notes.push({ w: 2, t: `You went to bed about ${Math.round(drift / 15) * 15} minutes later than usual. A steady bedtime helps recovery as much as total hours.` }); }
  }
  if (d.resp_rate != null) { const rb = baseline(merged, date, "resp_rate"); if (rb != null && d.resp_rate - rb >= 1.5) notes.push({ w: 3, t: `Breathing rate overnight was ${(d.resp_rate - rb).toFixed(1)} breaths/min above your normal. Often an early sign of getting sick.` }); }

  let tempFlag = false;
  if (d.temp_dev != null && Math.abs(d.temp_dev) >= 0.5) { tempFlag = true; notes.push({ w: 4, t: `Body temperature is ${d.temp_dev > 0 ? "+" : ""}${d.temp_dev.toFixed(1)}°C off your normal. If you feel off, tell a coach.` }); }

  const scored = parts.filter((p) => p.score != null && p.w > 0);
  // Readiness needs at least one recovery signal. Workouts alone can't say how recovered you are.
  const RECOVERY = ["hrv", "rhr", "sleep", "feel"];
  if (d.readiness == null && !scored.some((p) => RECOVERY.includes(p.key))) return null;
  let ours = null;
  if (scored.length) { const tw = scored.reduce((a, p) => a + p.w, 0); ours = scored.reduce((a, p) => a + p.score * p.w, 0) / tw; }
  if (ours != null && tempFlag) ours -= 10;

  let score = null, basis = "ours";
  if (d.readiness != null) { score = ours != null ? d.readiness * 0.6 + ours * 0.4 : d.readiness; basis = d.from?.readiness || "device"; }
  else score = ours;
  if (score == null) return null;
  score = Math.round(clamp(score));

  const band = score >= 75 ? "ready" : score >= 55 ? "steady" : "easy";
  const plan = {
    ready: { title: "Ready to push", tip: "Green light. Go after a PR on your Tier 1 lift today." },
    steady: { title: "Steady", tip: "Train as planned. Leave 1–2 reps in reserve on your top sets." },
    easy: { title: "Take it easy", tip: "Drop top-set weight about 10%, add mobility, and get to bed early." },
  }[band];
  notes.sort((a, b) => b.w - a.w);
  return { date, score, band, ...plan, basis, provider: d.readiness ?? null, parts, notes: notes.map((n) => n.t).slice(0, 3), sources: d.sources, day: d };
}

// Learning period: no score or advice for an athlete's first 7 days of data;
// days 7–13 give an early read; from 14 days the baselines are settled.
export const CALIBRATION_MIN = 7;
export const CALIBRATION_DAYS = 14;
const DATA_FIELDS = ["readiness", "sleep_min", "hrv_ms", "rhr", "resp_rate", "steps", "active_kcal", "exercise_min", "sleep_score"];
export function calibration(merged, date) {
  let days = 0;
  for (const [d, m] of Object.entries(merged || {})) {
    if (d > date) continue;
    if (DATA_FIELDS.some((f) => m[f] != null) || m.feel) days++;
  }
  return { days: Math.min(days, CALIBRATION_DAYS), min: CALIBRATION_MIN, needed: CALIBRATION_DAYS, done: days >= CALIBRATION_MIN, early: days >= CALIBRATION_MIN && days < CALIBRATION_DAYS };
}

export const BAND_LABEL = { ready: "Ready to push", steady: "Steady", easy: "Take it easy" };
