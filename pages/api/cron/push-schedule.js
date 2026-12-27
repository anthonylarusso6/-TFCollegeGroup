// Class-day push schedule (Mon/Tue/Thu/Fri, Eastern time). The times come from
// lib/classSchedule.js and change by date:
//   early  get ready for the workout
//   am     log weight, habits, stretch
//   pm     weight room (when class lets out)
// Supabase pg_cron calls GET /api/cron/push-schedule?slot=early|am|pm every 15
// minutes across the possible hours; this checks the Eastern clock against the
// day's plan so only the right call sends, and each slot sends at most once a
// day. In season only.
import { createClient } from "@supabase/supabase-js";
import { classPlan } from "../../../lib/classSchedule";
import { activeSubs, sendToSubs, inSeason, logRun, cronAuthorized, ymdET, dowET } from "../../../lib/pushSend";

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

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
  const slot = ["early", "am", "pm"].includes(req.query.slot) ? req.query.slot : "am";
  const job = "push-" + slot, today = ymdET(), dow = dowET(), plan = classPlan(today, dow), at = plan ? plan.push[slot] : null;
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
  if (slot === "early") {
    out = await sendToSubs(db, subs, { title: "Class today", body: "Get ready and prepare for today's workout. Eat, hydrate and get there early.", url: "/athlete" }, { ttl: 2 * 3600 });
  } else if (slot === "am") {
    const need = subs.filter((s) => !weighed.has(String(s.day)));
    const rest = subs.filter((s) => weighed.has(String(s.day)));
    const a = await sendToSubs(db, need, { title: "Before class", body: "Log your weight, do your habits and stretch out so you're ready to go.", url: "/athlete" }, { ttl: 2 * 3600 });
    const b = await sendToSubs(db, rest, { title: "Before class", body: "Do your habits and stretch out so you're ready to go.", url: "/athlete" }, { ttl: 2 * 3600 });
    out = { sent: (a.sent || 0) + (b.sent || 0), failed: (a.failed || 0) + (b.failed || 0) };
  } else {
    out = await sendToSubs(db, subs, { title: "Weight room", body: "Time for your weight room. Log your accessories in the Iron Room.", url: "/athlete" }, { ttl: 4 * 3600 });
  }
  await logRun(db, job, { date: today, ...out }).catch(() => {});
  return res.json({ ok: true, slot, ...out });
}
