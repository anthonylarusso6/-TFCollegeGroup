import { createClient } from "@supabase/supabase-js";
import { activeSubs, sendToSubs } from "../../lib/pushSend";
import { actionSecretOk, requireSession } from "../../lib/apiGuard";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

// Only allow same-origin relative deep links (no absolute/protocol-relative URLs)
// so a notification can never deep-link a device somewhere off-site.
const safeUrl = (u) =>
  typeof u === "string" && u.startsWith("/") && !u.startsWith("//") ? u : "/athlete";

export default async function handler(req, res) {
  if (req.method === "POST" && !requireSession(req, res, { roles: ["coach"] })) return;
  if (req.method !== "POST") return res.status(405).end();
  if (!actionSecretOk(req)) return res.status(401).json({ error: "unauthorized" });
  const rawTitle = req.body?.title;
  if (!rawTitle || typeof rawTitle !== "string") return res.status(400).json({ error: "title required" });
  const title = rawTitle.slice(0, 120);
  const body = String(req.body?.body || "").slice(0, 500);
  const url = safeUrl(req.body?.url);

  try {
    const subs = await activeSubs(supabase);
    if (!subs.length) return res.status(200).json({ ok: true, sent: 0, total: 0 });
    const r = await sendToSubs(supabase, subs, { title, body, url }, { ttl: 24 * 3600 });
    return res.status(200).json({ ok: true, ...r, total: subs.length });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
