// Save or remove this device's push subscription for an athlete.
// An athlete can have several devices (phone, iPad). A device belongs to the
// athlete who last turned it on, so a shared phone doesn't get two athletes' reminders.
import { requireSession } from "../../lib/apiGuard";
import { endpointOf } from "../../lib/pushSend";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);
const MAX_DEVICES = 3;

async function deactivate(rows) {
  const ids = rows.map((r) => r.id);
  if (ids.length) await supabase.from("announcements").update({ active: false }).in("id", ids);
}

export default async function handler(req, res) {
  if (req.method === "POST") {
    const { athleteId, subscription } = req.body || {};
    if (!requireSession(req, res, { athleteId })) return;
    const endpoint = subscription && subscription.endpoint;
    if (!athleteId || !endpoint) return res.status(400).json({ error: "Missing fields" });
    try {
      const { data: all } = await supabase.from("announcements")
        .select("id, day, message, created_at").eq("type", "push_sub").eq("active", true);
      const rows = all || [];
      const sameDevice = rows.filter((r) => endpointOf(r) === endpoint);
      // This device was on someone else's account: it's this athlete's now.
      await deactivate(sameDevice.filter((r) => r.day !== String(athleteId)));
      const mine = rows.filter((r) => r.day === String(athleteId));
      const current = mine.find((r) => endpointOf(r) === endpoint);
      if (current) {
        // Same endpoint; refresh the stored keys only if they changed.
        if (current.message !== JSON.stringify(subscription)) await supabase.from("announcements").update({ message: JSON.stringify(subscription) }).eq("id", current.id);
        return res.status(200).json({ ok: true, unchanged: true });
      }
      const { error } = await supabase.from("announcements").insert({ type: "push_sub", day: String(athleteId), message: JSON.stringify(subscription), active: true });
      if (error) return res.status(500).json({ error: error.message });
      // Keep the newest few devices per athlete.
      const older = mine.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(MAX_DEVICES - 1);
      await deactivate(older);
      return res.status(200).json({ ok: true });
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }
  if (req.method === "DELETE") {
    const { athleteId, endpoint } = req.body || {};
    if (!requireSession(req, res, { athleteId })) return;
    if (!athleteId) return res.status(400).json({ error: "Missing athleteId" });
    try {
      const { data } = await supabase.from("announcements").select("id, message").eq("type", "push_sub").eq("day", String(athleteId)).eq("active", true);
      await deactivate(endpoint ? (data || []).filter((r) => endpointOf(r) === endpoint) : (data || []));
      return res.status(200).json({ ok: true });
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }
  res.status(405).end();
}
