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
// Two ways in: OAuth sign-in (ULTRAHUMAN_CLIENT_ID/SECRET), or the API token
// (ULTRAHUMAN_API_TOKEN) + the athlete's Ultrahuman email. A link whose email is
// "self" reads the token owner's own ring (Ultrahuman: omit email for your own account).
const UH_AUTH = "https://auth.ultrahuman.com/authorise";
const UH_TOKEN = "https://partner.ultrahuman.com/api/partners/oauth/token";
const UH_METRICS = "https://partner.ultrahuman.com/api/partners/v1/user_data/metrics";
const uhOauth = () => !!(process.env.ULTRAHUMAN_CLIENT_ID && process.env.ULTRAHUMAN_CLIENT_SECRET);
// Ultrahuman's partner API returns { data: { metric_data: [ { type, object } ] } }:
// single numbers in object.value, time series in object.values ([{ value, timestamp }]).
function uhRow(j) {
  const list = j && j.data && Array.isArray(j.data.metric_data) ? j.data.metric_data : null;
  if (list) {
    const by = {};
    list.forEach((m) => { if (m && m.type) by[String(m.type).toLowerCase()] = m.object || {}; });
    const num = (v) => (v == null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
    const one = (t) => { const o = by[t]; if (!o) return null; const v = num(o.value ?? o.avg ?? o.average ?? o.score); return v; };
    const series = (t) => { const o = by[t]; return o && Array.isArray(o.values) ? o.values.map((x) => num(x && typeof x === "object" ? x.value : x)).filter((x) => x != null) : []; };
    const avg = (t) => { const v = series(t); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
    const total = (t) => { const v = series(t); return v.length ? Math.round(v.reduce((a, b) => a + b, 0)) : null; };
    const sl = by.sleep || {};
    const row = {
      readiness: one("recovery_index"),
      hrv_ms: one("avg_sleep_hrv") ?? avg("hrv"),
      rhr: one("sleep_rhr") ?? one("night_rhr") ?? avg("night_rhr"),
      steps: one("steps") ?? total("steps"),
      vo2max: one("vo2_max"),
      exercise_min: one("active_minutes"),
      temp_dev: one("temperature_deviation") ?? one("temp_deviation"),
      sleep_score: pick(sl, ["sleep_score", "score"]),
      sleep_min: asMinutes(pick(sl, ["total_sleep", "total_sleep_minutes", "sleep_duration", "time_asleep"])),
      sleep_eff: pick(sl, ["sleep_efficiency", "efficiency"]),
      deep_min: asMinutes(pick(sl, ["deep_sleep"])), rem_min: asMinutes(pick(sl, ["rem_sleep"])), light_min: asMinutes(pick(sl, ["light_sleep"])),
      spo2: one("spo2") ?? avg("spo2"),
    };
    if (Object.values(row).some((v) => v != null && v !== 0)) return row;
  }
  return {
    readiness: pick(j, ["recovery_index", "recovery_score", "recovery"]),
    sleep_score: pick(j, ["sleep_score"]),
    sleep_min: asMinutes(pick(j, ["total_sleep", "total_sleep_minutes", "sleep_duration"])),
    sleep_eff: pick(j, ["sleep_efficiency"]),
    deep_min: asMinutes(pick(j, ["deep_sleep"])), rem_min: asMinutes(pick(j, ["rem_sleep"])), light_min: asMinutes(pick(j, ["light_sleep"])),
    hrv_ms: pick(j, ["avg_sleep_hrv", "sleep_hrv", "average_hrv", "hrv"]),
    rhr: pick(j, ["night_rhr", "sleep_rhr", "resting_hr", "resting_heart_rate"]),
    temp_dev: pick(j, ["temperature_deviation", "temp_deviation"]),
    steps: pick(j, ["steps", "total_steps"]),
    spo2: pick(j, ["spo2", "avg_spo2"]),
    vo2max: pick(j, ["vo2_max", "vo2max"]),
  };
}
const ultrahuman = {
  enabled: () => uhOauth() || !!process.env.ULTRAHUMAN_API_TOKEN,
  get connectWithEmail() { return !uhOauth(); },
  partnerCode: () => process.env.ULTRAHUMAN_PARTNER_CODE || null,
  authorizeUrl: (state, uri) => UH_AUTH + "?" + form({ response_type: "code", client_id: process.env.ULTRAHUMAN_CLIENT_ID, redirect_uri: uri, state, scope: "profile ring_data ring_extended_data workout sleep_info" }),
  async exchange(code, uri) {
    const t = await http(UH_TOKEN, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form({ grant_type: "authorization_code", code, redirect_uri: uri, client_id: process.env.ULTRAHUMAN_CLIENT_ID, client_secret: process.env.ULTRAHUMAN_CLIENT_SECRET }) });
    return { access_token: t.access_token, refresh_token: t.refresh_token, expires_at: isoIn(t.expires_in || 86400), scope: t.scope || null, ext_user_id: null };
  },
  refresh: (rt) => http(UH_TOKEN, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form({ grant_type: "refresh_token", refresh_token: rt, client_id: process.env.ULTRAHUMAN_CLIENT_ID, client_secret: process.env.ULTRAHUMAN_CLIENT_SECRET }) }),
  async sync(db, link, days) {
    const today = ymdET(); const D = {};
    const oauth = !!link.access_token;
    const tok = oauth ? await freshToken(db, link, ultrahuman.refresh) : null;
    if (!oauth && !link.ext_user_id) throw new Error("missing email");
    const fetchDay = async (i) => {
      const date = ymdAdd(today, -i);
      try {
        const j = oauth
          ? await http(`${UH_METRICS}?` + form({ date }), { headers: { Authorization: `Bearer ${tok}` } })
          : await http(`${UH}?` + form(link.ext_user_id === "self" ? { date } : { email: link.ext_user_id, date }), { headers: { Authorization: process.env.ULTRAHUMAN_API_TOKEN } });
        return { i, date, j };
      } catch (e) { return { i, date, err: e }; }
    };
    const n = Math.min(days, 30);
    const results = [];
    for (let k = 0; k < n; k += 5) results.push(...(await Promise.all(Array.from({ length: Math.min(5, n - k) }, (_, x) => fetchDay(k + x)))));
    const first = results.find((x) => x.i === 0);
    if (first?.err) {
      if (/^40[13]/.test(first.err.message)) throw first.err;
      // Partner token: 404 means Ultrahuman can't find that email or the athlete hasn't allowed sharing.
      if (!oauth && /^404/.test(first.err.message)) throw new Error("404 Ultrahuman has no shared data for " + link.ext_user_id);
    }
    for (const { i, date, j } of results) {
      if (!j) continue;
      const row = uhRow(j);
      if (Object.values(row).some((v) => v != null)) D[date] = { ...row, raw: i === 0 ? j : null };
    }
    await saveDaily(db, link.athlete_id, "ultrahuman", D);
  },
};

// ── Garmin (Connect Developer Program, Health API) ───────────────────────────
// OAuth 2.0 with PKCE. Data is pushed by Garmin to /api/wellness/garmin/<GARMIN_PUSH_SECRET>.
const G_API = "https://apis.garmin.com/wellness-api/rest";
const G_TOKEN = "https://diauth.garmin.com/di-oauth2-service/oauth/token";
const garmin = {
  enabled: () => !!(process.env.GARMIN_CLIENT_ID && process.env.GARMIN_CLIENT_SECRET && process.env.GARMIN_PUSH_SECRET),
  pkce: true,
  authorizeUrl: (state, uri, challenge) => "https://connect.garmin.com/oauth2Confirm?" + form({
    response_type: "code", client_id: process.env.GARMIN_CLIENT_ID, code_challenge: challenge, code_challenge_method: "S256", redirect_uri: uri, state,
  }),
  async exchange(code, uri, verifier) {
    const t = await http(G_TOKEN, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form({ grant_type: "authorization_code", client_id: process.env.GARMIN_CLIENT_ID, client_secret: process.env.GARMIN_CLIENT_SECRET, code, code_verifier: verifier, redirect_uri: uri }) });
    let ext = null;
    try { const u = await http(`${G_API}/user/id`, { headers: { Authorization: `Bearer ${t.access_token}` } }); ext = u?.userId || null; } catch (e) {}
    return { access_token: t.access_token, refresh_token: t.refresh_token, expires_at: isoIn(t.expires_in), scope: t.scope || null, ext_user_id: ext };
  },
  refresh: (rt) => http(G_TOKEN, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form({ grant_type: "refresh_token", client_id: process.env.GARMIN_CLIENT_ID, client_secret: process.env.GARMIN_CLIENT_SECRET, refresh_token: rt }) }),
  async sync() { /* push-only: Garmin sends data to the webhook as athletes sync their watch */ },
  async revoke(link) {
    let tok = link.access_token;
    if (link.expires_at && new Date(link.expires_at).getTime() < Date.now() + 60000 && link.refresh_token) { try { tok = (await garmin.refresh(link.refresh_token)).access_token; } catch (e) {} }
    if (tok) await fetch(`${G_API}/user/registration`, { method: "DELETE", headers: { Authorization: `Bearer ${tok}`, "User-Agent": UA } });
  },
};

// Garmin push payload → wellness rows. Returns { byUser: { userId: { days, workouts } }, deregistered: [userId] }.
export function parseGarminPush(body) {
  const byUser = {}; const dereg = [];
  const u = (id) => (byUser[id] = byUser[id] || { days: {}, workouts: [] });
  const day = (id, d) => (u(id).days[d] = u(id).days[d] || {});
  const sec2min = (x) => (x == null ? null : Math.round(Number(x) / 60));
  for (const x of body?.dailies || []) {
    if (!x.userId || !x.calendarDate) continue;
    const o = day(x.userId, x.calendarDate);
    if (x.steps != null) o.steps = x.steps;
    if (x.activeKilocalories != null) o.active_kcal = x.activeKilocalories;
    if (x.restingHeartRateInBeatsPerMinute != null) o.rhr = x.restingHeartRateInBeatsPerMinute;
    if (x.distanceInMeters != null) o.distance_mi = Math.round((x.distanceInMeters / 1609.34) * 100) / 100;
    if (x.floorsClimbed != null) o.flights = x.floorsClimbed;
    const mod = x.moderateIntensityDurationInSeconds, vig = x.vigorousIntensityDurationInSeconds;
    if (mod != null || vig != null) o.exercise_min = sec2min((mod || 0) + (vig || 0));
  }
  for (const x of body?.sleeps || []) {
    if (!x.userId || !x.calendarDate) continue;
    const o = day(x.userId, x.calendarDate);
    const stages = [x.deepSleepDurationInSeconds, x.lightSleepDurationInSeconds, x.remSleepInSeconds].filter((v) => v != null);
    const asleep = stages.length ? stages.reduce((a, b) => a + b, 0) : x.durationInSeconds;
    if (asleep != null) o.sleep_min = sec2min(asleep);
    if (x.deepSleepDurationInSeconds != null) o.deep_min = sec2min(x.deepSleepDurationInSeconds);
    if (x.lightSleepDurationInSeconds != null) o.light_min = sec2min(x.lightSleepDurationInSeconds);
    if (x.remSleepInSeconds != null) o.rem_min = sec2min(x.remSleepInSeconds);
    if (x.awakeDurationInSeconds != null) o.awake_min = sec2min(x.awakeDurationInSeconds);
    const score = x.overallSleepScore?.value ?? x.sleepScores?.overall?.value;
    if (score != null) o.sleep_score = score;
    if (x.startTimeInSeconds != null) {
      o.bedtime = new Date(x.startTimeInSeconds * 1000).toISOString();
      if (x.durationInSeconds != null) o.waketime = new Date((x.startTimeInSeconds + x.durationInSeconds + (x.awakeDurationInSeconds || 0)) * 1000).toISOString();
    }
  }
  for (const x of body?.hrv || []) {
    if (!x.userId || !x.calendarDate) continue;
    if (x.lastNightAvg != null) day(x.userId, x.calendarDate).hrv_ms = x.lastNightAvg;
  }
  for (const x of body?.activities || body?.activityDetails || []) {
    if (!x.userId || x.startTimeInSeconds == null) continue;
    const start = new Date(x.startTimeInSeconds * 1000);
    u(x.userId).workouts.push({
      ext_id: "garmin:" + (x.summaryId || x.activityId || x.startTimeInSeconds),
      start_at: start.toISOString(),
      end_at: x.durationInSeconds != null ? new Date((x.startTimeInSeconds + x.durationInSeconds) * 1000).toISOString() : null,
      sport: x.activityName || (x.activityType ? String(x.activityType).replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : "Workout"),
      duration_min: x.durationInSeconds != null ? Math.round((x.durationInSeconds / 60) * 10) / 10 : null,
      avg_hr: x.averageHeartRateInBeatsPerMinute ?? null, max_hr: x.maxHeartRateInBeatsPerMinute ?? null,
      kcal: x.activeKilocalories != null ? Math.round(x.activeKilocalories) : null,
      distance_mi: x.distanceInMeters != null ? Math.round((x.distanceInMeters / 1609.34) * 100) / 100 : null,
      raw: null,
    });
  }
  for (const x of body?.deregistrations || []) if (x.userId) dereg.push(x.userId);
  return { byUser, deregistered: dereg };
}

export const ADAPTERS = { oura, whoop, ultrahuman, garmin };

export function providerStatus() {
  return {
    apple: true, // personal upload link, no keys needed
    appleShortcut: process.env.APPLE_SHORTCUT_URL || null, // iCloud link to the shared "TF Health Sync" shortcut
    oura: oura.enabled(), whoop: whoop.enabled(), ultrahuman: ultrahuman.enabled(), garmin: garmin.enabled(),
    ultrahumanCode: ultrahuman.enabled() && ultrahuman.connectWithEmail ? ultrahuman.partnerCode() : null,
  };
}

export function redirectUri(req, provider) {
  const base = process.env.PUBLIC_BASE_URL || `https://${req.headers["x-forwarded-host"] || req.headers.host}`;
  return `${base}/api/wellness/callback/${provider}`;
}
