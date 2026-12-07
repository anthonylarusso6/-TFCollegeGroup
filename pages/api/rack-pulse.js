// Team-level numbers for the TF Rack group screen. No sign-in (the rack iPads
// are shared), so it only returns group averages, never one athlete's score:
// a group's readiness shows only once at least 3 athletes in it have a score.
//   GET → { today, team: {score, band, scored, total}, groups: {[group_idx]: {...}}, weather }
import { admin } from "../../lib/serverAuth";
import { ymdET } from "../../lib/wellnessServer";
import { mergeDaily, loadByDate, scoreDay, ymdAdd, pickWorkouts, calibration } from "../../lib/readiness";

const MIN_SHOWN = 3;
const LAT = 35.9606, LON = -83.9207; // Knoxville, same as the home screen

const WX = {
  0: ["Clear", "sun"], 1: ["Mostly clear", "cloudSun"], 2: ["Partly cloudy", "cloudSun"], 3: ["Cloudy", "cloud"],
  45: ["Fog", "fog"], 48: ["Fog", "fog"], 51: ["Drizzle", "cloudRain"], 53: ["Drizzle", "cloudRain"], 55: ["Drizzle", "cloudRain"],
  56: ["Freezing drizzle", "cloudRain"], 57: ["Freezing drizzle", "cloudRain"], 61: ["Light rain", "cloudRain"], 63: ["Rain", "cloudRain"],
  65: ["Heavy rain", "cloudRain"], 66: ["Freezing rain", "cloudRain"], 67: ["Freezing rain", "cloudRain"], 71: ["Light snow", "snow"],
  73: ["Snow", "snow"], 75: ["Heavy snow", "snow"], 77: ["Snow", "snow"], 80: ["Showers", "cloudRain"], 81: ["Showers", "cloudRain"],
  82: ["Heavy showers", "cloudRain"], 85: ["Snow showers", "snow"], 86: ["Snow showers", "snow"], 95: ["Storms", "zap"], 96: ["Storms", "zap"], 99: ["Storms", "zap"],
};

async function weather() {
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 4000);
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=America%2FNew_York&forecast_days=1`, { signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    const d = await r.json(), c = d.current || {}, dy = d.daily || {};
    const [text, icon] = WX[c.weather_code] || ["", "cloud"];
    const n = (v) => (v == null ? null : Math.round(v));
    return { temp: n(c.temperature_2m), feels: n(c.apparent_temperature), wind: n(c.wind_speed_10m), text, icon,
      hi: n(dy.temperature_2m_max?.[0]), lo: n(dy.temperature_2m_min?.[0]), rain: n(dy.precipitation_probability_max?.[0]) };
  } catch (e) { return null; }
}

const band = (s) => (s >= 75 ? "ready" : s >= 55 ? "steady" : "easy");
const summary = (scores, total) => {
  const ok = scores.filter((s) => s != null);
  if (ok.length < MIN_SHOWN) return { score: null, band: null, scored: ok.length, total };
  const avg = Math.round(ok.reduce((a, b) => a + b, 0) / ok.length);
  return { score: avg, band: band(avg), scored: ok.length, total };
};

async function readiness(db, today) {
  const from = ymdAdd(today, -35);
  const [{ data: aths }, { data: daily }, { data: prs }, { data: wk }, { data: prefs }] = await Promise.all([
    db.from("athletes").select("id,group_idx").eq("status", "active"),
    db.from("wellness_daily").select("athlete_id,date,source,readiness,sleep_min,sleep_score,hrv_ms,rhr,resp_rate,temp_dev,wrist_temp,bedtime,steps,active_kcal,strain,exercise_min,feel").gte("date", from),
    db.from("pr_log").select("athlete_id,date,weight,reps").gte("date", from),
    db.from("wellness_workouts").select("athlete_id,source,start_at,end_at,duration_min").gte("start_at", from + "T00:00:00Z"),
    db.from("wellness_prefs").select("athlete_id,recovery_source,activity_source"),
  ]);
  const toY = (t) => ymdET(new Date(t));
  const rows = (aths || []).map((a) => {
    const pf = (prefs || []).find((p) => p.athlete_id === a.id) || null;
    const merged = mergeDaily((daily || []).filter((r) => r.athlete_id === a.id), pf);
    if (!merged[today]) return { g: a.group_idx, s: null };
    const load = loadByDate((prs || []).filter((r) => r.athlete_id === a.id), pickWorkouts((wk || []).filter((w) => w.athlete_id === a.id), pf), toY, merged);
    const sc = calibration(merged, today).done ? scoreDay(merged, load, today) : null;
    return { g: a.group_idx, s: sc ? sc.score : null };
  });
  const groups = {};
  const keys = [...new Set(rows.map((r) => r.g).filter((g) => g != null))];
  keys.forEach((g) => { const m = rows.filter((r) => r.g === g); groups[g] = summary(m.map((r) => r.s), m.length); });
  return { team: summary(rows.map((r) => r.s), rows.length), groups };
}

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).end();
  const today = ymdET();
  const db = admin();
  const [wx, rd] = await Promise.all([weather(), db ? readiness(db, today).catch(() => null) : null]);
  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
  return res.json({ today, weather: wx, team: rd ? rd.team : null, groups: rd ? rd.groups : {} });
}
