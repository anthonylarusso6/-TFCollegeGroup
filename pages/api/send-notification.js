import { createClient } from "@supabase/supabase-js";
import { activeSubs, sendToSubs } from "../../lib/pushSend";
import { actionSecretOk, requireSession } from "../../lib/apiGuard";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

// Only allow same-origin relative deep links (no absolute/protocol-relative URLs).
const safeUrl = (u) =>
  typeof u === "string" && u.startsWith("/") && !u.startsWith("//") ? u : "/athlete";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  if (!actionSecretOk(req)) return res.status(401).json({ error: "unauthorized" });
  const { athleteId } = req.body || {};
  const url = safeUrl(req.body?.url);
  if (!athleteId || !req.body?.title) return res.status(400).json({ error: "Missing fields" });
  if (!requireSession(req, res, { roles: ["athlete", "coach"], athleteId })) return;
  const title = String(req.body.title).slice(0, 120);
  const body = String(req.body?.body || "").slice(0, 500);

  try {
    // Every device this athlete has turned notifications on for.
    const subs = await activeSubs(supabase, athleteId);
    if (!subs.length) return res.status(200).json({ ok: true, sent: false, reason: "no_sub" });
    const r = await sendToSubs(supabase, subs, { title, body, url }, { ttl: 24 * 3600 });
    return res.status(200).json({ ok: true, sent: r.sent > 0, ...r });
  } catch (e) {
    return res.status(200).json({ ok: true, sent: false, error: e.message });
  }
}
