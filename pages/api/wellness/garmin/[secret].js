// Garmin Health API push endpoint. Garmin doesn't sign pushes, so the URL
// carries a long secret (GARMIN_PUSH_SECRET). Register this same URL for
// dailies, sleeps, HRV, activities, deregistrations and permission changes.
import { admin } from "../../../../lib/serverAuth";
import { parseGarminPush } from "../../../../lib/wellnessProviders";
import { saveDaily, saveWorkouts } from "../../../../lib/wellnessServer";

export const config = { api: { bodyParser: { sizeLimit: "10mb" } }, maxDuration: 30 };

export default async function handler(req, res) {
  const secret = process.env.GARMIN_PUSH_SECRET;
  if (!secret || String(req.query.secret || "") !== secret) return res.status(404).end();
  if (req.method !== "POST") return res.status(200).json({ ok: true });
  const db = admin();
  if (!db) return res.status(503).end();
  try {
    const { byUser, deregistered } = parseGarminPush(req.body || {});
    const ids = Object.keys(byUser).concat(deregistered);
    if (!ids.length) return res.status(200).json({ ok: true });
    const { data: links } = await db.from("wellness_links").select("athlete_id,ext_user_id").eq("provider", "garmin").in("ext_user_id", ids);
    const ath = Object.fromEntries((links || []).map((l) => [l.ext_user_id, l.athlete_id]));
    for (const [uid, v] of Object.entries(byUser)) {
      const aid = ath[uid]; if (!aid) continue; // someone not connected to this app
      await saveDaily(db, aid, "garmin", v.days);
      await saveWorkouts(db, aid, "garmin", v.workouts);
      await db.from("wellness_links").update({ last_sync_at: new Date().toISOString(), last_error: null, status: "connected" }).eq("athlete_id", aid).eq("provider", "garmin");
    }
    for (const uid of deregistered) if (ath[uid]) await db.from("wellness_links").delete().eq("athlete_id", ath[uid]).eq("provider", "garmin");
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(200).json({ ok: false }); // Garmin retries non-200s; don't loop on our own errors
  }
}
