// After class (Mon/Tue/Thu/Fri, 11:30 AM ET in winter): log your weight.
// In season only; skips athletes who already logged weight today.
import { createClient } from "@supabase/supabase-js";
import { activeSubs, sendToSubs, inSeason, logRun, cronAuthorized, ymdET, dowET } from "../../../lib/pushSend";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).end();
  if (!cronAuthorized(req)) return res.status(401).json({ error: "Unauthorized" });
  const today = ymdET();
  let out;
  if (![1, 2, 4, 5].includes(dowET())) out = { skipped: "not a class day" };
  else if (!(await inSeason(db, today)).on) out = { skipped: "out of season" };
  else {
    const subs = await activeSubs(db);
    const { data: logs } = await db.from("weight_log").select("athlete_id").eq("date", today);
    const done = new Set((logs || []).map((l) => String(l.athlete_id)));
    const todo = subs.filter((s) => !done.has(String(s.day)));
    out = { ...(await sendToSubs(db, todo, { title: "⚖️ Log Your Weight", body: "Great work today. Don't forget to log your weight before you leave!", url: "/athlete" }, { ttl: 4 * 3600 })), skipped: subs.length - todo.length };
  }
  await logRun(db, "session-end-reminder", out).catch(() => {});
  return res.status(200).json({ ok: true, ...out });
}
