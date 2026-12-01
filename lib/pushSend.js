// Server-side push helpers shared by reminders and coach messages.
// Subscriptions live in `announcements` rows: type="push_sub", day=<athlete id>,
// message=<subscription JSON>. An athlete can have several devices.
import webpush from "./webpush";

export const endpointOf = (row) => { try { return JSON.parse(row.message).endpoint || null; } catch (e) { return null; } };

export function ymdET(d = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
export function dowET(d = new Date()) {
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short" }).format(d));
}

// The coach-set season ({start,end}). Class reminders only go out inside it.
// No season on file means "always on", so nothing silently stops.
export async function inSeason(db, today = ymdET()) {
  const { data } = await db.from("announcements").select("message").eq("type", "season").order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!data?.message) return { on: true };
  try {
    const s = JSON.parse(data.message);
    const on = (!s.start || today >= s.start) && (!s.end || today <= s.end);
    return { on, season: s };
  } catch (e) { return { on: true }; }
}

export async function activeSubs(db, athleteId) {
  let q = db.from("announcements").select("id, day, message").eq("type", "push_sub").eq("active", true);
  if (athleteId != null) q = q.eq("day", String(athleteId));
  const { data } = await q;
  return data || [];
}

// Send one payload to many subscription rows. Gone or rejected devices are
// switched off one by one, never the athlete's other devices.
// opts.ttl: seconds the push service may hold it (reminders go stale fast).
export async function sendToSubs(db, rows, payload, opts = {}) {
  const body = JSON.stringify(payload);
  let sent = 0, failed = 0;
  const seen = new Set();
  for (const row of rows) {
    const ep = endpointOf(row);
    if (!ep || seen.has(ep)) { if (!ep) await db.from("announcements").update({ active: false }).eq("id", row.id); continue; }
    seen.add(ep);
    try {
      await webpush.sendNotification(JSON.parse(row.message), body, { TTL: opts.ttl ?? 6 * 3600, urgency: opts.urgency || "normal" });
      sent++;
    } catch (e) {
      failed++;
      if ([400, 401, 403, 404, 410].includes(e.statusCode)) await db.from("announcements").update({ active: false }).eq("id", row.id);
    }
  }
  return { sent, failed };
}

// Keep a record of each reminder run (one row per job) so "did it fire?" has an answer.
export async function logRun(db, job, result) {
  const message = JSON.stringify({ at: new Date().toISOString(), ...result });
  const { data } = await db.from("announcements").select("id").eq("type", "cron_run").eq("day", job).limit(1).maybeSingle();
  if (data) await db.from("announcements").update({ message }).eq("id", data.id);
  else await db.from("announcements").insert({ type: "cron_run", day: job, message, active: false });
}

export function cronAuthorized(req) {
  return !process.env.CRON_SECRET || req.headers.authorization === `Bearer ${process.env.CRON_SECRET}`;
}
