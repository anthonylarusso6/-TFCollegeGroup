// Apple Health upload. Each athlete gets a private URL (/api/wellness/ingest/<key>)
// to paste into Health Auto Export (REST API automation) or an Apple Shortcut.
import { admin } from "../../../../lib/serverAuth";
import { parseAppleIngest, saveDaily, saveWorkouts } from "../../../../lib/wellnessServer";

export const config = { api: { bodyParser: { sizeLimit: "10mb" } } };

export default async function handler(req, res) {
  if (req.method === "GET") return res.status(200).json({ ok: true, hint: "POST your Apple Health data here." });
  if (req.method !== "POST") return res.status(405).end();
  const db = admin();
  if (!db) return res.status(503).json({ error: "not_configured" });
  const key = String(req.query.key || "");
  if (key.length < 20) return res.status(404).json({ error: "unknown_link" });
  const { data: link } = await db.from("wellness_links").select("athlete_id").eq("provider", "apple").eq("ingest_key", key).maybeSingle();
  if (!link) return res.status(404).json({ error: "unknown_link" });
  try {
    let body = req.body;
    if (typeof body === "string") {
      try { body = JSON.parse(body); }
      catch (e) {
        await db.from("wellness_links").update({ last_sync_at: new Date().toISOString(), last_error: "not JSON: " + body.slice(0, 1500) }).eq("athlete_id", link.athlete_id).eq("provider", "apple");
        return res.status(400).json({ error: "bad_json", note: "Set Request Body to JSON in Get Contents of URL." });
      }
    }
    // "?for=today": a copy of the yesterday shortcut pointed at today. Its y_* totals belong to today.
    if (String(req.query.for || "").toLowerCase() === "today" && body && typeof body === "object" && !Array.isArray(body)) {
      const t = {};
      for (const [k, v] of Object.entries(body)) t[/^y_/i.test(k) ? "t_" + k.slice(2) : k] = v;
      body = t;
    }
    // Keep the latest upload (this athlete's own data) so setup problems can be seen and fixed.
    await db.from("wellness_links").update({ last_payload: (typeof body === "string" ? body : JSON.stringify(body)).slice(0, 4000), last_payload_at: new Date().toISOString() })
      .eq("athlete_id", link.athlete_id).eq("provider", "apple").then(() => {}, () => {});
    const { days, workouts } = parseAppleIngest(body);
    const nDays = await saveDaily(db, link.athlete_id, "apple", days);
    const nW = await saveWorkouts(db, link.athlete_id, "apple", workouts);
    // Nothing recognized? Keep a short preview of what arrived so setup problems can be fixed.
    const preview = !nDays && !nW ? "nothing recognized: " + (typeof body === "string" ? body : JSON.stringify(body)).slice(0, 1500) : null;
    await db.from("wellness_links").update({ status: "connected", last_sync_at: new Date().toISOString(), last_error: preview }).eq("athlete_id", link.athlete_id).eq("provider", "apple");
    return res.json({ ok: true, days: nDays, workouts: nW, note: !nDays && !nW ? "Nothing recognized. Send fields like sleep_hours, hrv and resting_hr as numbers." : undefined });
  } catch (e) {
    await db.from("wellness_links").update({ last_error: String(e?.message || e).slice(0, 300) }).eq("athlete_id", link.athlete_id).eq("provider", "apple");
    return res.status(500).json({ error: "server_error" });
  }
}
