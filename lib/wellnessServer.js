// Server-only wellness helpers: storage + Apple Health ingest parsing.
// Never import from a page or component (uses the service key via admin()).
import crypto from "crypto";

export const ET = "America/New_York";
export function ymdET(d = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ET, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
// "2026-12-10 06:41:00 -0500" / ISO strings → local calendar date of the reading.
export function ymdOf(s) {
  if (!s) return null;
  const str = String(s);
  if (/^\d{4}-\d{2}-\d{2}/.test(str) && /[+-]\d{4}$|[+-]\d{2}:\d{2}$/.test(str.trim()) && !str.includes("T")) return str.slice(0, 10);
  const d = new Date(str.replace(" ", "T").replace(/ ([+-]\d{2})(\d{2})$/, "$1:$2"));
  return Number.isNaN(d.getTime()) ? str.slice(0, 10) : ymdET(d);
}
export function toDate(s) {
  if (!s) return null;
  const d = new Date(String(s).replace(" ", "T").replace(/ ([+-]\d{2})(\d{2})$/, "$1:$2"));
  return Number.isNaN(d.getTime()) ? null : d;
}

const DAILY_COLS = ["readiness", "sleep_min", "sleep_score", "sleep_eff", "deep_min", "rem_min", "light_min", "awake_min", "bedtime", "waketime",
  "hrv_ms", "rhr", "resp_rate", "temp_dev", "spo2", "steps", "active_kcal", "strain", "distance_mi", "exercise_min", "flights", "wrist_temp", "vo2max", "feel", "raw"];

// Upsert per-day rows for one athlete + source. `days` = { "YYYY-MM-DD": {field: value} }.
export async function saveDaily(db, athleteId, source, days) {
  const rows = Object.entries(days).filter(([d]) => /^\d{4}-\d{2}-\d{2}$/.test(d)).map(([date, v]) => {
    const r = { athlete_id: athleteId, date, source, updated_at: new Date().toISOString() };
    DAILY_COLS.forEach((c) => { if (v[c] !== undefined && v[c] !== null && !(typeof v[c] === "number" && Number.isNaN(v[c]))) r[c] = v[c]; });
    if (r.distance_mi != null) r.distance_mi = Math.round(r.distance_mi * 100) / 100;
    ["sleep_min", "sleep_score", "sleep_eff", "deep_min", "rem_min", "light_min", "awake_min", "rhr", "steps", "active_kcal", "readiness", "exercise_min", "flights"].forEach((c) => { if (r[c] != null) r[c] = Math.round(r[c]); });
    return r;
  });
  if (!rows.length) return 0;
  // Upsert rows with the same set of fields together. Mixing them in one call
  // would blank out fields a day already has (e.g. last night's sleep when
  // yesterday's step totals arrive the next morning).
  const groups = {};
  rows.forEach((r) => { const k = Object.keys(r).sort().join(","); (groups[k] = groups[k] || []).push(r); });
  for (const g of Object.values(groups)) {
    const { error } = await db.from("wellness_daily").upsert(g, { onConflict: "athlete_id,date,source" });
    if (error) throw error;
  }
  return rows.length;
}

export async function saveWorkouts(db, athleteId, source, list) {
  const rows = (list || []).filter((w) => w.ext_id && w.start_at).map((w) => ({ athlete_id: athleteId, source, ...w }));
  if (!rows.length) return 0;
  const { error } = await db.from("wellness_workouts").upsert(rows, { onConflict: "source,ext_id" });
  if (error) throw error;
  return rows.length;
}

export const newIngestKey = () => crypto.randomBytes(24).toString("base64url");

// ── Apple Health ─────────────────────────────────────────────────────────────
// Accepts the "Health Auto Export" REST payload ({data:{metrics:[...], workouts:[...]}})
// and a simple format from an Apple Shortcut ({date, sleep_hours, hrv, resting_hr, ...}).
const n = (v) => (v == null || v === "" ? null : Number(v));
// Lenient number: 52, "52", "52 ms", "52,5" → 52 / 52.5; a list → its average.
function loose(v) {
  if (v == null || v === "") return null;
  if (Array.isArray(v)) { const xs = v.map(loose).filter((x) => x != null); return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null; }
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "object") return loose(v.value ?? v.quantity ?? v.qty ?? v.Value ?? v.Quantity ?? v.amount ?? v.number ?? null);
  // "10,432" is ten thousand; "52,5" (European decimal) is fifty-two and a half.
  const m = String(v).replace(/(\d),(?=\d{3}(\D|$))/g, "$1").replace(",", ".").match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
}
// Totals (steps, calories, miles…): a list of readings is added up, not averaged.
function looseSum(v) {
  if (Array.isArray(v)) { const xs = v.map(loose).filter((x) => x != null); return xs.length ? xs.reduce((a, b) => a + b, 0) : null; }
  return loose(v);
}
function milesOf(v, unitsText) {
  if (v == null || Number.isNaN(v)) return null;
  const u = String(unitsText || "").toLowerCase();
  const mi = /\bkm\b|kilomet/.test(u) ? v * 0.621371 : /\bm\b|meter|metre/.test(u) && !/mi/.test(u) ? v / 1609.34 : v;
  return Math.round(mi * 100) / 100;
}
function ymdAddET(ymd, days) { const d = new Date(ymd + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); }
// Minutes America/New_York is behind UTC at instant `d` (300 in winter, 240 in summer).
function etOffsetMin(d) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: ET, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(d).map((x) => [x.type, x.value]));
  const asUTC = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return Math.round((d.getTime() - asUTC) / 60000);
}
// Dates from Shortcuts: ISO, "2026-11-28 09:31:00 -0500", or "Nov 28, 2026 at 9:31 AM" (Eastern time).
function looseDate(v) {
  if (v == null || v === "") return null;
  let s = String(v).trim().replace(/\u202f/g, " ");
  const rel = /^(today|yesterday)\b/i.exec(s);
  if (rel) {
    const base = ymdET(new Date(Date.now() - (rel[1].toLowerCase() === "yesterday" ? 86400000 : 0)));
    const [Y, M, D] = base.split("-").map(Number);
    s = new Date(Date.UTC(Y, M - 1, D)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) + s.slice(rel[0].length);
  }
  if (/^\d{4}-\d{2}-\d{2}[T ]\d/.test(s)) { const d = toDate(s); if (d) return d; }
  const plain = s.replace(/\s+at\s+/i, " ").replace(/\u202f/g, " ");
  const asUtc = new Date(plain + " UTC");
  if (!Number.isNaN(asUtc.getTime())) return new Date(asUtc.getTime() + etOffsetMin(asUtc) * 60000);
  const d = new Date(plain);
  return Number.isNaN(d.getTime()) ? null : d;
}
// Hours from 7.2, "7.2", "7 hr 12 min", "7:12" or seconds (> 1000).
function hoursOf(v) {
  if (v == null || v === "") return null;
  if (typeof v === "string") {
    const hm = v.match(/(\d+)\s*(?:h|hr|hrs|hour|hours)\b(?:\D+(\d+)\s*(?:m|min|mins|minutes)\b)?/i);
    if (hm) return Number(hm[1]) + (hm[2] ? Number(hm[2]) / 60 : 0);
    const colon = v.match(/^(\d+):(\d{2})/);
    if (colon) return Number(colon[1]) + Number(colon[2]) / 60;
  }
  const x = loose(v);
  if (x == null) return null;
  return x > 1000 ? x / 3600 : x;
}
const qty = (x) => (x == null ? null : typeof x === "object" ? n(x.qty ?? x.value) : n(x));


// "Sampled" upload (the TF Activity Sync shortcut): for each metric, the raw
// readings of the last two days plus, line for line, when each started and
// which device recorded it:  steps, steps_dates, steps_sources, active_kcal, …
// The server sorts readings into Eastern-time days, so the shortcut needs no
// date filters or sums. iPhone and Watch both count steps and distance; Apple
// Health shows one of them, so per day we keep the device with the larger total.
const SAMPLED = { steps: "steps", active_kcal: "active_kcal", active_energy: "active_kcal", exercise_min: "exercise_min", exercise_minutes: "exercise_min",
  distance_mi: "distance_mi", distance: "distance_mi", walking_running_distance: "distance_mi", flights: "flights", flights_climbed: "flights" };
const lines = (v) => (Array.isArray(v) ? v.flatMap(lines) : v == null ? [] : String(v).split(/\r?\n/).map((x) => x.trim()).filter((x) => x !== ""));
function parseSampled(data) {
  if (!data || typeof data !== "object") return null;
  const days = {};
  let used = false;
  for (const [key, field] of Object.entries(SAMPLED)) {
    const datesKey = [key + "_dates", key + "_date", key + "_start", key + "_starts"].find((k) => data[k] != null);
    if (data[key] == null || !datesKey) continue;
    const vals = lines(data[key]), dates = lines(data[datesKey]);
    const srcs = lines(data[key + "_sources"] ?? data[key + "_source"]);
    if (!vals.length || vals.length !== dates.length) continue;
    used = true;
    const per = {}; // day -> source -> total
    vals.forEach((raw, i) => {
      const v = loose(raw), d = looseDate(dates[i]);
      if (v == null || !d) return;
      const day = ymdET(d), src = srcs.length === vals.length ? (/watch/i.test(srcs[i]) ? "watch" : srcs[i]) : "all";
      ((per[day] = per[day] || {})[src] = (per[day][src] || 0) + v);
    });
    for (const [day, bySrc] of Object.entries(per)) {
      let best = Math.max(...Object.values(bySrc));
      if (field === "distance_mi") best = Math.round(best * 100) / 100; else best = Math.round(best);
      (days[day] = days[day] || {})[field] = best;
    }
  }
  // A "last 2 days" window only partly covers its oldest day, so keep today and
  // yesterday (Eastern) and never overwrite an earlier day's full total with a partial one.
  const keepFrom = ymdET(new Date(Date.now() - 86400000));
  for (const d of Object.keys(days)) if (d < keepFrom || d > ymdET(new Date(Date.now() + 86400000))) delete days[d];
  return used ? { days, workouts: [] } : null;
}

export function parseAppleIngest(body) {
  const days = {};
  const day = (d) => (days[d] = days[d] || {});
  const workouts = [];
  const add = (d, f, v, mode) => {
    if (!d || v == null || Number.isNaN(v)) return;
    const o = day(d);
    if (mode === "sum") o[f] = (o[f] || 0) + v;
    else if (mode === "avg") { o["_" + f] = (o["_" + f] || []).concat(v); }
    else o[f] = v;
  };

  let data = body?.data || body;
  if (typeof data === "string") { try { data = JSON.parse(data); } catch (e) { data = {}; } }
  if (Array.isArray(data) && data.length && typeof data[0] === "object" && !data[0]?.name) data = Object.assign({}, ...data);
  if (data && typeof data === "object" && !Array.isArray(data) && !Array.isArray(data.metrics)) {
    const norm = {};
    for (const [k, v] of Object.entries(data)) {
      const nk = String(k).trim().replace(/([a-z])([A-Z])/g, "$1_$2").replace(/[\s\-]+/g, "_").toLowerCase();
      norm[nk] = v;
    }
    const alias = { heart_rate_variability: "hrv", resting_heart_rate: "resting_hr", rhr: "resting_hr", breathing_rate: "respiratory_rate", sleep: "sleep_hours", hours_asleep: "sleep_hours", blood_oxygen: "spo2", oxygen: "spo2" };
    for (const [a, b] of Object.entries(alias)) if (norm[a] != null && norm[b] == null) norm[b] = norm[a];
    data = norm;
  }
  const sampled = parseSampled(data);
  if (sampled) return sampled;
  const metrics = Array.isArray(data?.metrics) ? data.metrics : null;
  if (metrics) {
    for (const m of metrics) {
      const name = String(m.name || "").toLowerCase();
      const units = String(m.units || "").toLowerCase();
      for (const p of m.data || []) {
        const d = ymdOf(p.date || p.sleepEnd || p.endDate);
        const v = n(p.qty ?? p.Avg ?? p.avg);
        switch (name) {
          case "heart_rate_variability": case "heart_rate_variability_sdnn": add(d, "hrv_ms", v, "avg"); break;
          case "resting_heart_rate": add(d, "rhr", v, "avg"); break;
          case "step_count": add(d, "steps", v, "sum"); break;
          case "active_energy": add(d, "active_kcal", units.includes("kj") ? v / 4.184 : v, "sum"); break;
          case "walking_running_distance": case "distance_walking_running": add(d, "distance_mi", units.includes("km") ? v * 0.621371 : units === "m" ? v / 1609.34 : v, "sum"); break;
          case "apple_exercise_time": add(d, "exercise_min", v, "sum"); break;
          case "flights_climbed": add(d, "flights", v, "sum"); break;
          case "respiratory_rate": add(d, "resp_rate", v, "avg"); break;
          case "blood_oxygen_saturation": add(d, "spo2", v != null && v <= 1 ? v * 100 : v, "avg"); break;
          case "apple_sleeping_wrist_temperature": add(d, "_wristTemp", v, "avg"); break;
          case "sleep_analysis": {
            // Aggregated entries carry totals in hours; attribute to the morning you woke up.
            const wake = ymdOf(p.sleepEnd || p.inBedEnd || p.date);
            const hrs = (k) => (p[k] == null ? null : n(p[k]) * 60);
            const total = hrs("totalSleep") ?? hrs("asleep") ?? ((hrs("core") || 0) + (hrs("deep") || 0) + (hrs("rem") || 0) || null);
            if (total != null) add(wake, "sleep_min", total, "sum");
            if (hrs("deep") != null) add(wake, "deep_min", hrs("deep"), "sum");
            if (hrs("rem") != null) add(wake, "rem_min", hrs("rem"), "sum");
            if (hrs("core") != null) add(wake, "light_min", hrs("core"), "sum");
            if (hrs("awake") != null) add(wake, "awake_min", hrs("awake"), "sum");
            const bt = toDate(p.sleepStart || p.inBedStart), wt = toDate(p.sleepEnd || p.inBedEnd);
            if (bt && wake) day(wake).bedtime = day(wake).bedtime && new Date(day(wake).bedtime) < bt ? day(wake).bedtime : bt.toISOString();
            if (wt && wake) day(wake).waketime = wt.toISOString();
            break;
          }
          default: break;
        }
      }
    }
    for (const w of data.workouts || []) {
      const s = toDate(w.start), e = toDate(w.end);
      if (!s) continue;
      const durS = n(w.duration) ?? (e ? (e - s) / 1000 : null);
      workouts.push({
        ext_id: "apple:" + (w.id || s.toISOString() + ":" + (w.name || "")),
        start_at: s.toISOString(), end_at: e ? e.toISOString() : null,
        sport: w.name || null,
        duration_min: durS != null ? Math.round((durS / 60) * 10) / 10 : null,
        avg_hr: qty(w.avgHeartRate ?? w.heartRate?.avg) != null ? Math.round(qty(w.avgHeartRate ?? w.heartRate?.avg)) : null,
        max_hr: qty(w.maxHeartRate ?? w.heartRate?.max) != null ? Math.round(qty(w.maxHeartRate ?? w.heartRate?.max)) : null,
        kcal: qty(w.activeEnergyBurned ?? w.activeEnergy) != null ? Math.round(qty(w.activeEnergyBurned ?? w.activeEnergy)) : null,
        distance_mi: w.distance ? milesOf(qty(w.distance), String(w.distance.units || "mi")) : null,
        raw: null,
      });
    }
  } else if (data && (data.date || data.sleep_hours != null || data.hrv != null || data.resting_hr != null || data.workout || Array.isArray(data.workouts) || data.yesterday || data.steps != null || data.active_kcal != null || data.distance_mi != null || Object.keys(data).some((k) => k.startsWith("y_") || k.startsWith("t_")))) {
    // Simple payload from the TF Health Sync shortcut (one morning's numbers).
    const d = /^\d{4}-\d{2}-\d{2}$/.test(String(data.date || "").trim()) ? String(data.date).trim() : ymdET();
    const o = day(d);
    const sleep = hoursOf(data.sleep_hours);
    if (sleep != null && sleep > 0 && sleep < 16) o.sleep_min = sleep * 60;
    if (data.sleep_minutes != null) o.sleep_min = loose(data.sleep_minutes);
    const set = (f, v, lo, hi) => { const x = loose(v); if (x != null && x >= lo && x <= hi) o[f] = x; };
    set("hrv_ms", data.hrv, 5, 300);
    set("rhr", data.resting_hr, 25, 120);
    // Today so far (TF Today Sync). Lists of readings are added up. The next
    // morning's y_* totals replace these with the full day.
    const setSum = (f, v, lo, hi) => { const x = looseSum(v); if (x != null && x >= lo && x <= hi) o[f] = x; };
    setSum("steps", data.steps ?? data.t_steps, 0, 100000);
    setSum("active_kcal", data.active_kcal ?? data.t_active_kcal, 0, 10000);
    const tDist = data.distance_mi ?? data.t_distance_mi;
    if (tDist != null) { const mi = milesOf(looseSum(tDist), Array.isArray(tDist) ? "" : String(tDist)); if (mi != null && mi >= 0 && mi < 200) o.distance_mi = mi; }
    setSum("exercise_min", data.exercise_min ?? data.t_exercise_min, 0, 1440);
    setSum("flights", data.flights ?? data.t_flights, 0, 1000);
    set("resp_rate", data.respiratory_rate, 4, 40);
    // Sleep stages (hours or "1 hr 5 min" text), bed and wake times.
    const stage = (f, v) => { const h = hoursOf(v); if (h != null && h >= 0 && h < 16) o[f] = Math.round(h * 60); };
    stage("deep_min", data.deep_hours ?? data.deep_sleep); stage("rem_min", data.rem_hours ?? data.rem_sleep);
    stage("light_min", data.core_hours ?? data.core_sleep ?? data.light_hours); stage("awake_min", data.awake_hours ?? data.awake_time);
    const bt = looseDate(data.bedtime ?? data.sleep_start), wt = looseDate(data.wake_time ?? data.waketime ?? data.sleep_end);
    if (bt) o.bedtime = bt.toISOString();
    if (wt) o.waketime = wt.toISOString();
    // Blood oxygen as 0.97 or 97; wrist temperature in °C (°F converted); VO2 max.
    const sp = loose(data.spo2 ?? data.blood_oxygen); if (sp != null) { const pct = sp <= 1 ? sp * 100 : sp; if (pct >= 70 && pct <= 100) o.spo2 = pct; }
    const wtmp = loose(data.wrist_temp ?? data.wrist_temperature);
    if (wtmp != null) { const c = wtmp > 50 || /°?f\b/i.test(String(data.wrist_temp ?? data.wrist_temperature)) ? (wtmp - 32) * 5 / 9 : wtmp; if (c > 28 && c < 42) o.wrist_temp = Math.round(c * 100) / 100; }
    set("vo2max", data.vo2max ?? data.vo2_max ?? data.cardio_fitness, 10, 95);
    // Yesterday's totals (y_* fields or a "yesterday" object) belong to the day before.
    const yd = ymdAddET(d, -1), y = data.yesterday && typeof data.yesterday === "object" ? data.yesterday : {};
    const Y = day(yd);
    const sety = (f, v, lo, hi) => { const x = looseSum(v); if (x != null && x >= lo && x <= hi) Y[f] = x; };
    sety("steps", data.y_steps ?? y.steps, 0, 100000);
    sety("active_kcal", data.y_active_kcal ?? y.active_kcal ?? y.calories, 0, 10000);
    const yDist = data.y_distance_mi ?? y.distance_mi ?? y.distance;
    if (yDist != null) { const mi = milesOf(looseSum(yDist), Array.isArray(yDist) ? "" : String(yDist)); if (mi != null && mi >= 0 && mi < 200) Y.distance_mi = mi; }
    sety("exercise_min", data.y_exercise_min ?? y.exercise_min, 0, 1440);
    sety("flights", data.y_flights ?? y.flights, 0, 1000);
    if (!Object.keys(Y).length) delete days[yd];
    // Workouts from the shortcut: one object or a list, values as numbers or text.
    const list = Array.isArray(data.workouts) ? data.workouts : data.workout ? [data.workout] : [];
    for (const w of list) {
      if (!w || typeof w !== "object") continue;
      let durMin = loose(w.duration_min ?? w.duration);
      if (durMin != null && (/sec|\bs\b/i.test(String(w.duration)) || durMin > 600)) durMin = durMin / 60;
      if (durMin != null && /hr|hour/i.test(String(w.duration))) durMin = hoursOf(w.duration) * 60;
      const end = looseDate(w.end ?? w.end_date ?? w.endDate);
      let start = looseDate(w.start ?? w.start_date ?? w.startDate ?? w.date);
      if (!start && end && durMin) start = new Date(end.getTime() - durMin * 60000);
      if (!start) start = new Date(Date.now() - (durMin || 0) * 60000);
      if (!durMin && end) durMin = (end - start) / 60000;
      const dist = w.distance_mi ?? w.distance;
      const kcal = loose(w.kcal ?? w.calories ?? w.active_kcal ?? w.active_calories);
      const avg = loose(w.avg_hr ?? w.average_heart_rate ?? w.avgHeartRate), max = loose(w.max_hr ?? w.max_heart_rate ?? w.maxHeartRate);
      const sport = String(w.type ?? w.name ?? w.sport ?? w.activity ?? "Workout").slice(0, 60);
      workouts.push({
        ext_id: "apple:" + new Date(Math.round(start.getTime() / 60000) * 60000).toISOString() + ":" + sport.toLowerCase().replace(/\W+/g, "-"),
        start_at: start.toISOString(), end_at: end ? end.toISOString() : new Date(start.getTime() + (durMin || 0) * 60000).toISOString(),
        sport, duration_min: durMin != null ? Math.round(durMin * 10) / 10 : null,
        kcal: kcal != null && kcal < 5000 ? Math.round(kcal) : null,
        distance_mi: dist != null ? milesOf(loose(dist), String(dist)) : null,
        avg_hr: avg != null && avg > 30 && avg < 230 ? Math.round(avg) : null,
        max_hr: max != null && max > 30 && max < 240 ? Math.round(max) : null,
        raw: null,
      });
    }
  }

  // Finish averages; wrist temperature becomes a deviation from this upload's own median.
  const temps = [];
  Object.values(days).forEach((o) => {
    Object.keys(o).filter((k) => k.startsWith("_") && k !== "_wristTemp").forEach((k) => { const a = o[k]; o[k.slice(1)] = a.reduce((x, y) => x + y, 0) / a.length; delete o[k]; });
    if (o._wristTemp) { o._wt = o._wristTemp.reduce((x, y) => x + y, 0) / o._wristTemp.length; temps.push(o._wt); delete o._wristTemp; }
  });
  if (temps.length >= 3) {
    const s = [...temps].sort((a, b) => a - b); const med = s[Math.floor(s.length / 2)];
    Object.values(days).forEach((o) => { if (o._wt != null) o.temp_dev = Math.round((o._wt - med) * 100) / 100; delete o._wt; });
  } else Object.values(days).forEach((o) => delete o._wt);
  Object.keys(days).forEach((k) => { if (!Object.keys(days[k]).length) delete days[k]; });
  return { days, workouts };
}
