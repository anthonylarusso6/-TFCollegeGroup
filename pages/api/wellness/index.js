// Wellness data for the signed-in athlete (or a coach looking at athletes).
//   GET  ?days=42                 → athlete: own data
//   GET  ?athleteId=…             → coach: one athlete
//   GET  ?team=1                  → coach: today's readiness for every active athlete
//   POST {action:"checkin", sleepHours, sleepQuality, energy, soreness, mood, stress, date?}
//   POST {action:"apple"}         → personal Apple Health upload link (creates one if needed)
//   POST {action:"apple-reset"}   → new upload link (old one stops working)
//   POST {action:"connect", provider} → { url } to start a provider sign-in
//   POST {action:"sync", provider?}   → pull latest from connected providers (the app calls this in the background)
//   POST {action:"disconnect", provider}
import crypto from "crypto";
import { admin, sessionFrom } from "../../../lib/serverAuth";
import { saveDaily, ymdET, newIngestKey } from "../../../lib/wellnessServer";
import { ADAPTERS, providerStatus, redirectUri } from "../../../lib/wellnessProviders";
import { mergeDaily, loadByDate, scoreDay, ymdAdd, pickWorkouts, calibration } from "../../../lib/readiness";

const PROVIDERS = ["apple", "oura", "whoop", "ultrahuman", "garmin"];
const SYNC_GAP_MS = 10 * 60 * 1000;

function baseUrl(req) {
  return process.env.PUBLIC_BASE_URL || `https://${req.headers["x-forwarded-host"] || req.headers.host}`;
}
const linkView = (l, req) => ({
  provider: l.provider, status: l.status, last_sync_at: l.last_sync_at, last_error: l.last_error,
  uploadUrl: l.provider === "apple" && l.ingest_key ? `${baseUrl(req)}/api/wellness/ingest/${l.ingest_key}` : undefined,
});

async function athleteBundle(db, req, aid, days) {
  const today = ymdET();
  const from = ymdAdd(today, -Math.max(days, 35));
  const [{ data: daily }, { data: workouts }, { data: prs }, { data: links }] = await Promise.all([
    db.from("wellness_daily").select("*").eq("athlete_id", aid).gte("date", from).order("date"),
    db.from("wellness_workouts").select("id,source,start_at,end_at,sport,duration_min,avg_hr,max_hr,kcal,strain,zones,distance_mi").eq("athlete_id", aid).gte("start_at", from + "T00:00:00Z").order("start_at", { ascending: false }),
    db.from("pr_log").select("date,lift,weight,reps,set_num").eq("athlete_id", aid).gte("date", from),
    db.from("wellness_links").select("provider,status,last_sync_at,last_error,ingest_key").eq("athlete_id", aid),
  ]);
  const { data: prefs } = await db.from("wellness_prefs").select("recovery_source,activity_source").eq("athlete_id", aid).maybeSingle();
  return { today, daily: (daily || []).map(({ raw, ...r }) => r), workouts: workouts || [], prs: prs || [], links: (links || []).filter((l) => l.status !== "pending").map((l) => linkView(l, req)), enabled: providerStatus(), prefs: prefs || { recovery_source: "auto", activity_source: "auto" } };
}

async function syncLinks(db, aid, only) {
  const { data: links } = await db.from("wellness_links").select("*").eq("athlete_id", aid);
  const results = {};
  for (const l of links || []) {
    if (l.provider === "apple" || l.status === "pending" || (only && l.provider !== only)) continue;
    const ad = ADAPTERS[l.provider];
    if (!ad || !ad.enabled()) { results[l.provider] = "not_configured"; continue; }
    if (!only && l.last_sync_at && Date.now() - new Date(l.last_sync_at).getTime() < SYNC_GAP_MS) { results[l.provider] = "recent"; continue; }
    try {
      await ad.sync(db, l, 10);
      await db.from("wellness_links").update({ last_sync_at: new Date().toISOString(), last_error: null, status: "connected" }).eq("athlete_id", aid).eq("provider", l.provider);
      results[l.provider] = "ok";
    } catch (e) {
      const msg = String(e?.message || e).slice(0, 300);
      await db.from("wellness_links").update({ last_error: msg, status: /401|invalid_grant|revoked/i.test(msg) ? "reconnect" : l.status }).eq("athlete_id", aid).eq("provider", l.provider);
      results[l.provider] = "error";
    }
  }
  return results;
}

export default async function handler(req, res) {
  const s = sessionFrom(req);
  if (!s) return res.status(401).json({ error: "signin_required" });
  const db = admin();
  if (!db) return res.status(503).json({ error: "not_configured" });
  const isCoach = s.role === "coach";

  try {
    if (req.method === "GET") {
      const days = Math.min(120, Math.max(7, parseInt(req.query.days || "42", 10) || 42));
      if (req.query.team) {
        if (!isCoach) return res.status(403).json({ error: "forbidden" });
        const today = ymdET(), from = ymdAdd(today, -35);
        const [{ data: aths }, { data: daily }, { data: prs }, { data: wk }, { data: links }] = await Promise.all([
          db.from("athletes").select("id,name,photo_url,role,status").eq("status", "active"),
          db.from("wellness_daily").select("athlete_id,date,source,readiness,sleep_min,sleep_score,hrv_ms,rhr,resp_rate,temp_dev,wrist_temp,bedtime,steps,active_kcal,strain,exercise_min,feel").gte("date", from),
          db.from("pr_log").select("athlete_id,date").gte("date", from),
          db.from("wellness_workouts").select("athlete_id,source,start_at,end_at,duration_min").gte("start_at", from + "T00:00:00Z"),
          db.from("wellness_links").select("athlete_id,provider,status"),
        ]);
        const { data: allPrefs } = await db.from("wellness_prefs").select("athlete_id,recovery_source,activity_source");
        const prefOf = (id) => (allPrefs || []).find((p) => p.athlete_id === id) || null;
        const toY = (t) => ymdET(new Date(t));
        const team = (aths || []).map((a) => {
          const pf = prefOf(a.id);
          const merged = mergeDaily((daily || []).filter((r) => r.athlete_id === a.id), pf);
          const load = loadByDate((prs || []).filter((r) => r.athlete_id === a.id), pickWorkouts((wk || []).filter((w) => w.athlete_id === a.id), pf), toY, merged);
          const cal = calibration(merged, today);
          const sc = cal.done ? scoreDay(merged, load, today) : null;
          return {
            id: a.id, name: a.name, photo_url: a.photo_url, role: a.role,
            devices: (links || []).filter((l) => l.athlete_id === a.id).map((l) => l.provider),
            today: sc ? { score: sc.score, band: sc.band, notes: sc.notes, sleep_min: sc.day.sleep_min ?? null, sources: sc.sources } : null,
            learning: !cal.done && cal.days > 0 ? cal.days : null,
            early: cal.early ? cal.days : null,
          };
        });
        return res.json({ today, team });
      }
      const aid = isCoach ? req.query.athleteId : s.sub;
      if (!aid) return res.status(400).json({ error: "bad_request" });
      // Saved data comes back right away; the app asks for a device sync separately (POST sync).
      return res.json(await athleteBundle(db, req, aid, days));
    }

    if (req.method !== "POST") return res.status(405).end();
    if (s.role !== "athlete") return res.status(403).json({ error: "athletes_only" });
    const aid = s.sub;
    const { action } = req.body || {};

    if (action === "checkin") {
      const b = req.body;
      const i15 = (v) => (v == null || v === "" ? null : Math.max(1, Math.min(5, Math.round(Number(v)))));
      const hrs = b.sleepHours == null || b.sleepHours === "" ? null : Math.max(0, Math.min(14, Number(b.sleepHours)));
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || "")) ? b.date : ymdET();
      const feel = { sleepHours: hrs, sleepQuality: i15(b.sleepQuality), energy: i15(b.energy), soreness: i15(b.soreness), mood: i15(b.mood), stress: i15(b.stress), at: new Date().toISOString() };
      await saveDaily(db, aid, "manual", { [date]: { feel, sleep_min: hrs != null ? hrs * 60 : null } });
      return res.json({ ok: true });
    }

    if (action === "apple" || action === "apple-reset") {
      const { data: cur } = await db.from("wellness_links").select("ingest_key").eq("athlete_id", aid).eq("provider", "apple").maybeSingle();
      let key = cur?.ingest_key;
      if (!key || action === "apple-reset") {
        key = newIngestKey();
        const { error } = await db.from("wellness_links").upsert({ athlete_id: aid, provider: "apple", status: "waiting", ingest_key: key }, { onConflict: "athlete_id,provider" });
        if (error) throw error;
      }
      return res.json({ uploadUrl: `${baseUrl(req)}/api/wellness/ingest/${key}` });
    }

    if (action === "connect") {
      const p = req.body.provider;
      const ad = ADAPTERS[p];
      if (!ad || !ad.enabled()) return res.status(400).json({ error: "not_configured" });
      if (ad.connectWithEmail) {
        // Partner-style providers (no OAuth): link by the email on the athlete's account.
        const email = String(req.body.email || "").trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: "email_required" });
        // One Ultrahuman account per athlete: nobody can link a teammate's ring.
        const { data: taken } = await db.from("wellness_links").select("athlete_id").eq("provider", p).eq("ext_user_id", email).neq("athlete_id", aid).limit(1);
        if (taken?.length) return res.status(409).json({ error: "email_taken" });
        await db.from("wellness_links").upsert({ athlete_id: aid, provider: p, status: "connected", ext_user_id: email }, { onConflict: "athlete_id,provider" });
        const r = await syncLinks(db, aid, p);
        if (r[p] === "error") {
          const { data: l } = await db.from("wellness_links").select("last_error").eq("athlete_id", aid).eq("provider", p).maybeSingle();
          if (/^404/.test(l?.last_error || "")) { // wrong email or sharing not allowed: don't leave a dead link behind
            await db.from("wellness_links").delete().eq("athlete_id", aid).eq("provider", p);
            return res.status(400).json({ error: "uh_not_found" });
          }
        }
        return res.json({ ok: true, sync: r[p] });
      }
      // Short single-use state (WHOOP requires 8 characters), matched on return.
      const state = Array.from(crypto.randomBytes(8), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"[b % 57]).join("");
      const { data: cur } = await db.from("wellness_links").select("status").eq("athlete_id", aid).eq("provider", p).maybeSingle();
      const row = { athlete_id: aid, provider: p, oauth_state: state, oauth_state_at: new Date().toISOString() };
      let challenge;
      if (ad.pkce) { // Garmin: PKCE verifier kept server-side until the athlete comes back
        row.oauth_verifier = crypto.randomBytes(48).toString("base64url");
        challenge = crypto.createHash("sha256").update(row.oauth_verifier).digest("base64url");
      }
      if (!cur) row.status = "pending";
      const { error } = await db.from("wellness_links").upsert(row, { onConflict: "athlete_id,provider" });
      if (error) throw error;
      return res.json({ url: ad.authorizeUrl(state, redirectUri(req, p), challenge) });
    }

    if (action === "sync") {
      const r = await syncLinks(db, aid, req.body.provider || null);
      return res.json({ ok: true, results: r });
    }

    if (action === "prefs") {
      const ok = (v) => v === "auto" || PROVIDERS.includes(v);
      const rec = req.body.recovery_source, act = req.body.activity_source;
      if ((rec != null && !ok(rec)) || (act != null && !ok(act))) return res.status(400).json({ error: "bad_request" });
      const row = { athlete_id: aid, updated_at: new Date().toISOString() };
      if (rec != null) row.recovery_source = rec;
      if (act != null) row.activity_source = act;
      const { error } = await db.from("wellness_prefs").upsert(row, { onConflict: "athlete_id" });
      if (error) throw error;
      return res.json({ ok: true });
    }

    if (action === "disconnect") {
      const p = req.body.provider;
      if (!PROVIDERS.includes(p)) return res.status(400).json({ error: "bad_request" });
      const ad = ADAPTERS[p];
      if (ad?.revoke) {
        const { data: l } = await db.from("wellness_links").select("*").eq("athlete_id", aid).eq("provider", p).maybeSingle();
        if (l) await ad.revoke(l).catch(() => {});
      }
      await db.from("wellness_links").delete().eq("athlete_id", aid).eq("provider", p);
      return res.json({ ok: true });
    }

    return res.status(400).json({ error: "bad_request" });
  } catch (e) {
    return res.status(500).json({ error: "server_error" });
  }
}
