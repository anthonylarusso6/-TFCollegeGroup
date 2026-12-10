// Weekly competition (Mon-Sun, Eastern), men and women separately:
// most calories burned (active calories from watches/rings), most weight
// moved (weight x reps from the rack and Iron Room), fastest bar (best rep
// Avg. vel). Signed-in athletes and coaches only; returns names and totals,
// never anyone's raw health data.
import { admin, sessionFrom } from "../../lib/serverAuth";
import { ymdET } from "../../lib/wellnessServer";
import { ymdAdd } from "../../lib/readiness";
import { isFemale } from "../../lib/teams";
import { fetchAll } from "../../lib/fetchAll";

const TOP = 10;
function monday(today) {
  const dow = new Date(today + "T12:00:00Z").getUTCDay(); // 0 Sun
  return ymdAdd(today, -((dow + 6) % 7));
}

export default async function handler(req, res) {
  if (!sessionFrom(req)) return res.status(401).json({ error: "signin_required" });
  const db = admin();
  if (!db) return res.status(503).json({ error: "not_configured" });
  const today = ymdET();
  const start = req.query.week === "last" ? ymdAdd(monday(today), -7) : monday(today);
  const end = ymdAdd(start, 6);
  try {
    const [{ data: aths }, prs, kc] = await Promise.all([
      db.from("athletes").select("id,name,gender,photo_url,group_idx").in("status", ["active", "sleeping"]),
      fetchAll(() => db.from("pr_log").select("athlete_id,lift,weight,reps,mean_velocity").gte("date", start).lte("date", end).order("id")),
      fetchAll(() => db.from("wellness_daily").select("athlete_id,date,active_kcal").gte("date", start).lte("date", end).not("active_kcal", "is", null).order("athlete_id")),
    ]);
    const A = {}; (aths || []).forEach((a) => { A[a.id] = a; });
    const vol = {}, best = {}, kcal = {}, dayMax = {};
    prs.forEach((r) => {
      if (!A[r.athlete_id]) return;
      const w = parseFloat(r.weight) || 0, n = parseInt(r.reps, 10) || 0;
      if (w > 0 && n > 0 && n <= 50) vol[r.athlete_id] = (vol[r.athlete_id] || 0) + w * n;
      let v = parseFloat(r.mean_velocity) || 0; if (v > 3 && v <= 300) v /= 100;
      if (v > 0 && v < 3 && (!best[r.athlete_id] || v > best[r.athlete_id].v)) best[r.athlete_id] = { v, lift: r.lift, w };
    });
    // One number per athlete per day (two devices on the same day don't double count).
    kc.forEach((r) => { if (!A[r.athlete_id]) return; const k = r.athlete_id + "|" + r.date; dayMax[k] = Math.max(dayMax[k] || 0, Number(r.active_kcal) || 0); });
    Object.entries(dayMax).forEach(([k, v]) => { const id = k.split("|")[0]; kcal[id] = (kcal[id] || 0) + v; });
    const row = (id, value, extra) => ({ id, name: A[id].name, photo_url: A[id].photo_url || null, value, ...(extra || {}) });
    const board = (female) => {
      const mine = (id) => !!A[id] && isFemale(A[id].gender) === female;
      return {
        kcal: Object.keys(kcal).filter(mine).map((id) => row(id, Math.round(kcal[id]))).sort((a, b) => b.value - a.value).slice(0, TOP),
        volume: Object.keys(vol).filter(mine).map((id) => row(id, Math.round(vol[id]))).sort((a, b) => b.value - a.value).slice(0, TOP),
        speed: Object.keys(best).filter(mine).map((id) => row(id, Math.round(best[id].v * 100) / 100, { lift: best[id].lift, w: best[id].w })).sort((a, b) => b.value - a.value).slice(0, TOP),
      };
    };
    res.setHeader("Cache-Control", "private, max-age=60");
    return res.json({ start, end, men: board(false), women: board(true) });
  } catch (e) {
    return res.status(500).json({ error: "failed" });
  }
}
