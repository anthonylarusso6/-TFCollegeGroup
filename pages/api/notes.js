// Study notes (Mindset Monday / Fellowship Friday), private to each athlete.
//   GET                      athlete → { notes: [{ series, week, body, updated_at }] }
//   GET ?counts=1            coach   → { counts: { <athleteId>: { mm, ff } } }   (counts only, never the text)
//   POST { series, week, body }  athlete → saves (empty body deletes)
import { admin, sessionFrom } from "../../lib/serverAuth";

const okSeries = (s) => s === "mm" || s === "ff";
const okWeek = (w) => typeof w === "string" && /^(w\d{2}-)?\d{1,2}$/.test(w);

export default async function handler(req, res) {
  const s = sessionFrom(req);
  if (!s) return res.status(401).json({ error: "signin_required" });
  const db = admin();
  if (!db) return res.status(503).json({ error: "not_configured" });
  try {
    if (req.method === "GET") {
      if (req.query.counts) {
        if (s.role !== "coach") return res.status(403).json({ error: "forbidden" });
        const { data, error } = await db.from("study_notes").select("athlete_id,series");
        if (error) throw error;
        const counts = {};
        (data || []).forEach((r) => { const c = (counts[r.athlete_id] = counts[r.athlete_id] || { mm: 0, ff: 0 }); c[r.series]++; });
        return res.json({ counts });
      }
      if (s.role !== "athlete") return res.status(403).json({ error: "forbidden" });
      const { data, error } = await db.from("study_notes").select("series,week,body,updated_at").eq("athlete_id", s.sub);
      if (error) throw error;
      return res.json({ notes: data || [] });
    }
    if (req.method === "POST") {
      if (s.role !== "athlete") return res.status(403).json({ error: "forbidden" });
      const { series, week } = req.body || {};
      const body = String((req.body || {}).body || "").slice(0, 8000);
      if (!okSeries(series) || !okWeek(String(week))) return res.status(400).json({ error: "bad_request" });
      if (!body.trim()) {
        await db.from("study_notes").delete().eq("athlete_id", s.sub).eq("series", series).eq("week", String(week));
        return res.json({ ok: true, deleted: true });
      }
      const updated_at = new Date().toISOString();
      const { error } = await db.from("study_notes").upsert({ athlete_id: s.sub, series, week: String(week), body, updated_at }, { onConflict: "athlete_id,series,week" });
      if (error) throw error;
      return res.json({ ok: true, updated_at });
    }
    return res.status(405).end();
  } catch (e) {
    return res.status(500).json({ error: "server_error" });
  }
}
