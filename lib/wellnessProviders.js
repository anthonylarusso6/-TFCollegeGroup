// Wearable provider adapters (server-only). Each provider turns on when its
// keys are set in the Vercel environment. See WELLNESS_SETUP.md.
//   enabled()                → keys present
//   authorizeUrl(state, uri) → URL to send the athlete to (OAuth providers)
//   exchange(code, uri)      → { access_token, refresh_token, expires_at, ext_user_id, scope }
//   sync(db, link, days)     → pulls recent data into wellness_daily / wellness_workouts
//   connectWithEmail         → partner-style provider linked by the athlete's email (Ultrahuman)
import { saveDaily, saveWorkouts, ymdET } from "./wellnessServer";
import { ymdAdd } from "./readiness";

const UA = "TFCollegeGroup/1.0 (+https://www.tfcollegegroup.com)";
const form = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v != null)).toString();
const isoIn = (sec) => (sec ? new Date(Date.now() + Number(sec) * 1000).toISOString() : null);
const ymd = (t) => (t ? ymdET(new Date(t)) : null);
const min = (s) => (s == null ? null : Math.round(Number(s) / 60));      // seconds → minutes
const minMs = (ms) => (ms == null ? null : Math.round(Number(ms) / 60000)); // ms → minutes

async function http(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { "User-Agent": UA, ...(opts.headers || {}) } });
  const text = await r.text();
  let j = null; try { j = text ? JSON.parse(text) : null; } catch (e) {}
  if (!r.ok) throw new Error(`${r.status} ${(j && (j.error_description || j.error || j.message || j.detail)) || text.slice(0, 160)}`);
  return j;
}

// Refresh the access token when it is about to expire and store the new pair
// (Oura and WHOOP refresh tokens are single-use).
async function freshToken(db, link, refreshFn) {
  if (link.access_token && (!link.expires_at || new Date(link.expires_at).getTime() > Date.now() + 120000)) return link.access_token;
  if (!link.refresh_token) throw new Error("401 reconnect needed");
  const t = await refreshFn(link.refresh_token);
  const upd = { access_token: t.access_token, refresh_token: t.refresh_token || link.refresh_token, expires_at: isoIn(t.expires_in) };
  await db.from("wellness_links").update(upd).eq("athlete_id", link.athlete_id).eq("provider", link.provider);
  Object.assign(link, upd);
  return link.access_token;
}

// ── Oura (API v2) ────────────────────────────────────────────────────────────
const OURA = "https://api.ouraring.com";
const oura = {
  enabled: () => !!(process.env.OURA_CLIENT_ID && process.env.OURA_CLIENT_SECRET),
  authorizeUrl: (state, uri) => "https://cloud.ouraring.com/oauth/authorize?" + form({
    response_type: "code", client_id: process.env.OURA_CLIENT_ID, redirect_uri: uri, state,
    scope: "email personal daily heartrate workout spo2",
  }),
  async exchange(code, uri) {
    const t = await http(`${OURA}/oauth/token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form({ grant_type: "authorization_code", code, redirect_uri: uri, client_id: process.env.OURA_CLIENT_ID, client_secret: process.env.OURA_CLIENT_SECRET }) });
    let ext = null;
    try { const p = await http(`${OURA}/v2/usercollection/personal_info`, { headers: { Authorization: `Bearer ${t.access_token}` } }); ext = p?.id || null; } catch (e) {}
    return { access_token: t.access_token, refresh_token: t.refresh_token, expires_at: isoIn(t.expires_in), scope: t.scope || null, ext_user_id: ext };
  },
  refresh: (rt) => http(`${OURA}/oauth/token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form({ grant_type: "refresh_token", refresh_token: rt, client_id: process.env.OURA_CLIENT_ID, client_secret: process.env.OURA_CLIENT_SECRET }) }),
  async sync(db, link, days) {
    const tok = await freshToken(db, link, oura.refresh);
    const end = ymdAdd(ymdET(), 1), start = ymdAdd(ymdET(), -days);
    const all = async (path, q) => {
      let out = [], next = null, guard = 0;
      do {
        const j = await http(`${OURA}${path}?` + form({ ...q, next_token: next }), { headers: { Authorization: `Bearer ${tok}` } });
        out = out.concat(j?.data || []); next = j?.next_token || null;
      } while (next && ++guard < 10);
      return out;
    };
    const range = { start_date: start, end_date: end };
    const [ready, dsleep, periods, act, wk] = await Promise.all([
      all("/v2/usercollection/daily_readiness", range).catch(() => []),
      all("/v2/usercollection/daily_sleep", range).catch(() => []),
      all("/v2/usercollection/sleep", range).catch(() => []),
      all("/v2/usercollection/daily_activity", range).catch(() => []),
      all("/v2/usercollection/workout", range).catch(() => []),
    ]);
    const D = {}; const d = (k) => (D[k] = D[k] || {});
    ready.forEach((r) => { if (!r.day) return; d(r.day).readiness = r.score; if (r.temperature_deviation != null) d(r.day).temp_dev = r.temperature_deviation; });
    dsleep.forEach((r) => { if (r.day) d(r.day).sleep_score = r.score; });
    // Use the main sleep of each night (longest period).
    const best = {};
    periods.forEach((p) => { if (!p.day) return; if (!best[p.day] || (p.total_sleep_duration || 0) > (best[p.day].total_sleep_duration || 0)) best[p.day] = p; });
    Object.entries(best).forEach(([day, p]) => Object.assign(d(day), {
      sleep_min: min(p.total_sleep_duration), deep_min: min(p.deep_sleep_duration), rem_min: min(p.rem_sleep_duration),
      light_min: min(p.light_sleep_duration), awake_min: min(p.awake_time), sleep_eff: p.efficiency,
      hrv_ms: p.average_hrv, rhr: p.lowest_heart_rate, resp_rate: p.average_breath,
      bedtime: p.bedtime_start || null, waketime: p.bedtime_end || null,
    }));
    act.forEach((a) => { if (a.day) Object.assign(d(a.day), { steps: a.steps, active_kcal: a.active_calories }); });
    await saveDaily(db, link.athlete_id, "oura", D);
    await saveWorkouts(db, link.athlete_id, "oura", wk.map((w) => ({
      ext_id: "oura:" + w.id, start_at: w.start_datetime, end_at: w.end_datetime || null, sport: w.activity || null,
      duration_min: w.start_datetime && w.end_datetime ? Math.round((new Date(w.end_datetime) - new Date(w.start_datetime)) / 6000) / 10 : null,
      kcal: w.calories != null ? Math.round(w.calories) : null, raw: null,
    })));
  },
};

// ── WHOOP (API v2) ───────────────────────────────────────────────────────────
const WHOOP = "https://api.prod.whoop.com";
const whoop = {
  enabled: () => !!(process.env.WHOOP_CLIENT_ID && process.env.WHOOP_CLIENT_SECRET),
  authorizeUrl: (state, uri) => `${WHOOP}/oauth/oauth2/auth?` + form({
    response_type: "code", client_id: process.env.WHOOP_CLIENT_ID, redirect_uri: uri, state,
    scope: "offline read:recovery read:cycles read:workout read:sleep read:profile",
  }),
  async exchange(code, uri) {
    const t = await http(`${WHOOP}/oauth/oauth2/token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form({ grant_type: "authorization_code", code, redirect_uri: uri, client_id: process.env.WHOOP_CLIENT_ID, client_secret: process.env.WHOOP_CLIENT_SECRET }) });
    let ext = null;
    try { const p = await http(`${WHOOP}/developer/v2/user/profile/basic`, { headers: { Authorization: `Bearer ${t.access_token}` } }); ext = p?.user_id != null ? String(p.user_id) : null; } catch (e) {}
    return { access_token: t.access_token, refresh_token: t.refresh_token, expires_at: isoIn(t.expires_in), scope: t.scope || null, ext_user_id: ext };
  },
  refresh: (rt) => http(`${WHOOP}/oauth/oauth2/token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form({ grant_type: "refresh_token", refresh_token: rt, client_id: process.env.WHOOP_CLIENT_ID, client_secret: process.env.WHOOP_CLIENT_SECRET, scope: "offline" }) }),
  async revoke(link) {
    if (link.access_token) await fetch(`${WHOOP}/developer/v2/user/access`, { method: "DELETE", headers: { Authorization: `Bearer ${link.access_token}`, "User-Agent": UA } });
  },
  async sync(db, link, days) {
    const tok = await freshToken(db, link, whoop.refresh);
    const start = new Date(Date.now() - days * 86400000).toISOString(), end = new Date().toISOString();
    const all = async (path) => {
      let out = [], next = null, guard = 0;
      do {
        const j = await http(`${WHOOP}/developer${path}?` + form({ start, end, limit: 25, nextToken: next }), { headers: { Authorization: `Bearer ${tok}` } });
        out = out.concat(j?.records || []); next = j?.next_token || null;
      } while (next && ++guard < 12);
      return out;
    };
    const [rec, sleeps, cycles, wk] = await Promise.all([all("/v2/recovery"), all("/v2/activity/sleep"), all("/v2/cycle"), all("/v2/activity/workout")]);
    const D = {}; const d = (k) => (D[k] = D[k] || {});
    const sleepDay = {};
    sleeps.filter((s) => !s.nap && s.score_state === "SCORED" && s.score).forEach((s) => {
      const day = ymd(s.end); sleepDay[s.id] = day;
      const st = s.score.stage_summary || {};
      const asleep = (st.total_light_sleep_time_milli || 0) + (st.total_slow_wave_sleep_time_milli || 0) + (st.total_rem_sleep_time_milli || 0);
      Object.assign(d(day), {
        sleep_min: minMs(asleep), deep_min: minMs(st.total_slow_wave_sleep_time_milli), rem_min: minMs(st.total_rem_sleep_time_milli),
        light_min: minMs(st.total_light_sleep_time_milli), awake_min: minMs(st.total_awake_time_milli),
        sleep_score: s.score.sleep_performance_percentage, sleep_eff: s.score.sleep_efficiency_percentage != null ? Math.round(s.score.sleep_efficiency_percentage) : null,
        resp_rate: s.score.respiratory_rate, bedtime: s.start, waketime: s.end,
      });
    });
    const temps = [];
    rec.filter((r) => r.score_state === "SCORED" && r.score).forEach((r) => {
      const day = sleepDay[r.sleep_id] || ymd(r.created_at);
      Object.assign(d(day), { readiness: r.score.recovery_score, hrv_ms: r.score.hrv_rmssd_milli, rhr: r.score.resting_heart_rate, spo2: r.score.spo2_percentage });
      if (r.score.skin_temp_celsius != null) { d(day)._skin = r.score.skin_temp_celsius; temps.push(r.score.skin_temp_celsius); }
    });
    if (temps.length >= 5) { const s = [...temps].sort((a, b) => a - b), med = s[Math.floor(s.length / 2)]; Object.values(D).forEach((o) => { if (o._skin != null) o.temp_dev = Math.round((o._skin - med) * 100) / 100; }); }
    Object.values(D).forEach((o) => delete o._skin);
    cycles.filter((c) => c.score && c.score_state === "SCORED").forEach((c) => { d(ymd(c.start)).strain = c.score.strain; if (c.score.kilojoule != null) d(ymd(c.start)).active_kcal = Math.round(c.score.kilojoule / 4.184); });
    await saveDaily(db, link.athlete_id, "whoop", D);
    await saveWorkouts(db, link.athlete_id, "whoop", wk.filter((w) => w.score).map((w) => {
      const z = w.score.zone_durations || {};
      return {
        ext_id: "whoop:" + w.id, start_at: w.start, end_at: w.end || null, sport: w.sport_name || null,
        duration_min: w.start && w.end ? Math.round((new Date(w.end) - new Date(w.start)) / 6000) / 10 : null,
        avg_hr: w.score.average_heart_rate ?? null, max_hr: w.score.max_heart_rate ?? null,
        kcal: w.score.kilojoule != null ? Math.round(w.score.kilojoule / 4.184) : null, strain: w.score.strain ?? null,
        zones: { z1: minMs(z.zone_one_milli), z2: minMs(z.zone_two_milli), z3: minMs(z.zone_three_milli), z4: minMs(z.zone_four_milli), z5: minMs(z.zone_five_milli) },
        raw: null,
      };
    }));
  },
};

// ── Ultrahuman (UltraSignal partner API) ─────────────────────────────────────
// Coach creates an API token at vision.ultrahuman.com; each athlete enters the
// partner code in their Ultrahuman app, then gives us their Ultrahuman email.
const UH = "https://partner.ultrahuman.com/api/v1/partner/daily_metrics";
function pick(obj, keys) {
  // Find the first numeric value for any of `keys`, anywhere in the response.
  const seen = new Set(); const stack = [obj];
  while (stack.length) {
    const o = stack.pop(); if (!o || typeof o !== "object" || seen.has(o)) continue; seen.add(o);
    for (const k of keys) {
      if (k in o) { const v = o[k]; const n = typeof v === "object" && v ? (v.value ?? v.avg ?? v.score ?? v.total) : v; if (n != null && !Number.isNaN(Number(n))) return Number(n); }
    }
    Object.values(o).forEach((v) => { if (v && typeof v === "object") stack.push(v); });
  }
  return null;
}
const asMinutes = (v) => (v == null ? null : v > 1440 ? Math.round(v / 60) : v <= 24 ? Math.round(v * 60) : Math.round(v)); // s / h / min
const ultrahuman = {
  enabled: () => !!process.env.ULTRAHUMAN_API_TOKEN,
  connectWithEmail: true,
  partnerCode: () => process.env.ULTRAHUMAN_PARTNER_CODE || null,
  async sync(db, link, days) {
    const email = link.ext_user_id; if (!email) throw new Error("missing email");
    const today = ymdET(); const D = {};
    for (let i = 0; i < Math.min(days, 30); i++) {
      const date = ymdAdd(today, -i);
      let j;
      try { j = await http(`${UH}?` + form({ email, date }), { headers: { Authorization: process.env.ULTRAHUMAN_API_TOKEN } }); }
      catch (e) { if (/^40[13]/.test(e.message) && i === 0) throw e; continue; }
      const row = {
        readiness: pick(j, ["recovery_index", "recovery_score", "recovery"]),
        sleep_score: pick(j, ["sleep_score"]),
        sleep_min: asMinutes(pick(j, ["total_sleep", "total_sleep_minutes"])),
        sleep_eff: pick(j, ["sleep_efficiency"]),
        deep_min: asMinutes(pick(j, ["deep_sleep"])), rem_min: asMinutes(pick(j, ["rem_sleep"])), light_min: asMinutes(pick(j, ["light_sleep"])),
        hrv_ms: pick(j, ["avg_sleep_hrv", "sleep_hrv", "hrv"]),
        rhr: pick(j, ["night_rhr", "sleep_rhr", "resting_hr"]),
        temp_dev: pick(j, ["temperature_deviation"]),
        steps: pick(j, ["steps", "total_steps"]),
        spo2: pick(j, ["spo2"]),
      };
      if (Object.values(row).some((v) => v != null)) D[date] = row;
    }
    await saveDaily(db, link.athlete_id, "ultrahuman", D);
  },
};

export const ADAPTERS = { oura, whoop, ultrahuman };
// Fitbit: the legacy Fitbit Web API was shut down on Nov 2, 2026. Its replacement
// (Google Health API) needs Google verification before more than 100 test users.

export function providerStatus() {
  return {
    apple: true, // personal upload link, no keys needed
    oura: oura.enabled(), whoop: whoop.enabled(), ultrahuman: ultrahuman.enabled(), fitbit: false,
    ultrahumanCode: ultrahuman.enabled() ? ultrahuman.partnerCode() : null,
  };
}

export function redirectUri(req, provider) {
  const base = process.env.PUBLIC_BASE_URL || `https://${req.headers["x-forwarded-host"] || req.headers.host}`;
  return `${base}/api/wellness/callback/${provider}`;
}
