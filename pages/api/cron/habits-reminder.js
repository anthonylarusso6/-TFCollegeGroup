// Evening habits reminder (7 PM ET in winter). In season only; skips athletes
// who already logged water, nutrition and sleep today.
import { createClient } from "@supabase/supabase-js";
import { activeSubs, sendToSubs, inSeason, logRun, cronAuthorized, ymdET } from "../../../lib/pushSend";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).end();
  if (!cronAuthorized(req)) return res.status(401).json({ error: "Unauthorized" });
  const today = ymdET();
  let out;
  if (!(await inSeason(db, today)).on) out = { skipped: "out of season" };
  else {
    const subs = await activeSubs(db);
    const { data: rows } = await db.from("announcements").select("day, message").eq("type", "habit_log").eq("week_label", today);
    const done = new Set();
    for (const r of rows || []) { try { const p = JSON.parse(r.message); if (p.water === true && p.nutrition === true && p.sleep != null) done.add(String(r.day)); } catch (e) {} }
    const todo = subs.filter((s) => !done.has(String(s.day)));
    out = { ...(await sendToSubs(db, todo, { title: "💧 Daily habits check-in", body: "Log your water, nutrition, and sleep to keep your streak alive.", url: "/athlete" }, { ttl: 3 * 3600 })), skipped: subs.length - todo.length };
  }
  await logRun(db, "habits-reminder", out).catch(() => {});
  return res.status(200).json({ ok: true, ...out });
}
