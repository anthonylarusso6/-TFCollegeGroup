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
  "hrv_ms", "rhr", "resp_rate", "temp_dev", "spo2", "steps", "active_kcal", "strain", "feel", "raw"];

// Upsert per-day rows for one athlete + source. `days` = { "YYYY-MM-DD": {field: value} }.
export async function saveDaily(db, athleteId, source, days) {
  const rows = Object.entries(days).filter(([d]) => /^\d{4}-\d{2}-\d{2}$/.test(d)).map(([date, v]) => {
    const r = { athlete_id: athleteId, date, source, updated_at: new Date().toISOString() };
    DAILY_COLS.forEach((c) => { if (v[c] !== undefined && v[c] !== null && !(typeof v[c] === "number" && Number.isNaN(v[c]))) r[c] = v[c]; });
    ["sleep_min", "sleep_score", "sleep_eff", "deep_min", "rem_min", "light_min", "awake_min", "rhr", "steps", "active_kcal", "readiness"].forEach((c) => { if (r[c] != null) r[c] = Math.round(r[c]); });
    return r;
  });
  if (!rows.length) return 0;
  const { error } = await db.from("wellness_daily").upsert(rows, { onConflict: "athlete_id,date,source" });
  if (error) throw error;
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
  const m = String(v).replace(",", ".").match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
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

  const data = body?.data || body;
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
        raw: null,
      });
    }
  } else if (data && (data.date || data.sleep_hours != null || data.hrv != null || data.resting_hr != null)) {
    // Simple payload from the TF Health Sync shortcut (one morning's numbers).
    const d = /^\d{4}-\d{2}-\d{2}$/.test(String(data.date || "").trim()) ? String(data.date).trim() : ymdET();
    const o = day(d);
    const sleep = hoursOf(data.sleep_hours);
    if (sleep != null && sleep > 0 && sleep < 16) o.sleep_min = sleep * 60;
    if (data.sleep_minutes != null) o.sleep_min = loose(data.sleep_minutes);
    const set = (f, v, lo, hi) => { const x = loose(v); if (x != null && x >= lo && x <= hi) o[f] = x; };
    set("hrv_ms", data.hrv, 5, 300);
    set("rhr", data.resting_hr, 25, 120);
    set("steps", data.steps, 0, 100000);
    set("active_kcal", data.active_kcal, 0, 10000);
    set("resp_rate", data.respiratory_rate, 4, 40);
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
  return { days, workouts };
}
