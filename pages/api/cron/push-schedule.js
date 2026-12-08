// Class-day push schedule (Eastern time, all year):
//   Mon/Fri 8:50 AM  weigh-in before lifting
//   Tue/Thu 9:20 AM  session starts soon
//   Mon/Tue/Thu/Fri 11:15 AM  after the session
// Supabase pg_cron calls GET /api/cron/push-schedule?slot=am|pm at both the
// winter and summer UTC times; this checks the Eastern clock so only the right
// one sends, and each slot sends at most once a day. In season only.
import { createClient } from "@supabase/supabase-js";
import { activeSubs, sendToSubs, inSeason, logRun, cronAuthorized, ymdET, dowET } from "../../../lib/pushSend";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

const TIMES = { am: { 1: 530, 5: 530, 2: 560, 4: 560 }, pm: { 1: 675, 2: 675, 4: 675, 5: 675 } }; // minutes after midnight ET
const WINDOW = 12; // minutes either side

function minutesET(d = new Date()) {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d);
  const h = +p.find((x) => x.type === "hour").value % 24, m = +p.find((x) => x.type === "minute").value;
  return h * 60 + m;
}

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).end();
  const keyOk = process.env.PUSH_SCHEDULE_KEY && req.headers["x-push-key"] === process.env.PUSH_SCHEDULE_KEY;
  if (!keyOk && !cronAuthorized(req)) return res.status(401).json({ error: "Unauthorized" });
  const slot = req.query.slot === "pm" ? "pm" : "am";
  const job = "push-" + slot, today = ymdET(), dow = dowET(), at = TIMES[slot][dow];
  const force = req.query.force === "1" && keyOk;
  if (at == null) return res.json({ ok: true, skipped: "not a class day" });
  if (!force && Math.abs(minutesET() - at) > WINDOW) return res.json({ ok: true, skipped: "not this hour (daylight saving twin)" });
  // Once per slot per day.
  const { data: last } = await db.from("announcements").select("message").eq("type", "cron_run").eq("day", job).limit(1).maybeSingle();
  try { if (!force && last && JSON.parse(last.message).date === today) return res.json({ ok: true, skipped: "already sent today" }); } catch (e) {}
  if (!(await inSeason(db, today)).on) { await logRun(db, job, { date: today, skipped: "out of season" }).catch(() => {}); return res.json({ ok: true, skipped: "out of season" }); }

  const subs = await activeSubs(db);
  const { data: logs } = await db.from("weight_log").select("athlete_id").eq("date", today);
  const weighed = new Set((logs || []).map((l) => String(l.athlete_id)));
  let out;
  if (slot === "am" && (dow === 1 || dow === 5)) {
    const todo = subs.filter((s) => !weighed.has(String(s.day)));
    out = await sendToSubs(db, todo, { title: dow === 1 ? "Monday Weigh-In" : "Friday Weigh-In", body: "Log your weight before you hit the iron today.", url: "/athlete" }, { ttl: 2 * 3600 });
    out.skipped = subs.length - todo.length;
  } else if (slot === "am") {
    out = await sendToSubs(db, subs, { title: "Session soon", body: "Lifting starts soon. Check today's lifts in the Iron Room.", url: "/athlete" }, { ttl: 2 * 3600 });
  } else {
    const need = subs.filter((s) => !weighed.has(String(s.day)));
    const rest = subs.filter((s) => weighed.has(String(s.day)));
    const a = await sendToSubs(db, need, { title: "Great work today", body: "Log your weight and finish your accessories on your phone.", url: "/athlete" }, { ttl: 4 * 3600 });
    const b = await sendToSubs(db, rest, { title: "Great work today", body: "Finish your accessories and log today's habits.", url: "/athlete" }, { ttl: 4 * 3600 });
    out = { sent: (a.sent || 0) + (b.sent || 0), failed: (a.failed || 0) + (b.failed || 0) };
  }
  await logRun(db, job, { date: today, ...out }).catch(() => {});
  return res.json({ ok: true, slot, ...out });
}
