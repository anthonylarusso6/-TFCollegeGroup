// Early-morning sync of connected wearables so readiness is ready before class.
import { admin } from "../../../lib/serverAuth";
import { ADAPTERS } from "../../../lib/wellnessProviders";

export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  if (process.env.CRON_SECRET && req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).json({ error: "Unauthorized" });
  const db = admin();
  if (!db) return res.status(503).json({ error: "not_configured" });
  const { data: links } = await db.from("wellness_links").select("*").in("status", ["connected"]).neq("provider", "apple");
  const out = { ok: 0, failed: 0, skipped: 0 };
  for (const l of links || []) {
    const ad = ADAPTERS[l.provider];
    if (!ad || !ad.enabled()) { out.skipped++; continue; }
    try {
      await ad.sync(db, l, 3);
      await db.from("wellness_links").update({ last_sync_at: new Date().toISOString(), last_error: null }).eq("athlete_id", l.athlete_id).eq("provider", l.provider);
      out.ok++;
    } catch (e) {
      const msg = String(e?.message || e).slice(0, 300);
      await db.from("wellness_links").update({ last_error: msg, status: /^401|invalid_grant|revoked/i.test(msg) ? "reconnect" : "connected" }).eq("athlete_id", l.athlete_id).eq("provider", l.provider);
      out.failed++;
    }
  }
  return res.json(out);
}
