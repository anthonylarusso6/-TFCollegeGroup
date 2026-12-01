// OAuth return for wearable providers. The single-use `state` (stored when the
// athlete tapped Connect) says which athlete this is, so no session header is needed.
import { admin } from "../../../../lib/serverAuth";
import { ADAPTERS, redirectUri } from "../../../../lib/wellnessProviders";

export default async function handler(req, res) {
  const p = String(req.query.provider || "");
  const back = (q) => res.redirect(302, `/athlete?wellness=${q}&p=${encodeURIComponent(p)}`);
  const ad = ADAPTERS[p];
  const db = admin();
  if (!ad || !ad.enabled() || !db) return back("unavailable");
  const state = String(req.query.state || "");
  if (state.length < 8) return back("expired");
  const { data: pend } = await db.from("wellness_links").select("athlete_id,oauth_state_at,status,oauth_verifier").eq("provider", p).eq("oauth_state", state).maybeSingle();
  if (!pend || !pend.oauth_state_at || Date.now() - new Date(pend.oauth_state_at).getTime() > 30 * 60 * 1000) return back("expired");
  const st = { sub: pend.athlete_id };
  await db.from("wellness_links").update({ oauth_state: null }).eq("athlete_id", st.sub).eq("provider", p); // single use
  if (req.query.error) { if (pend.status === "pending") await db.from("wellness_links").delete().eq("athlete_id", st.sub).eq("provider", p); return back("denied"); }
  try {
    const t = await ad.exchange(String(req.query.code || ""), redirectUri(req, p), pend.oauth_verifier || undefined);
    const row = { athlete_id: st.sub, provider: p, status: "connected", access_token: t.access_token, refresh_token: t.refresh_token || null,
      expires_at: t.expires_at || null, ext_user_id: t.ext_user_id || null, scope: t.scope || null, last_error: null, oauth_state: null, oauth_verifier: null };
    const { error } = await db.from("wellness_links").upsert(row, { onConflict: "athlete_id,provider" });
    if (error) throw error;
    try { await ad.sync(db, row, 30); await db.from("wellness_links").update({ last_sync_at: new Date().toISOString() }).eq("athlete_id", st.sub).eq("provider", p); } catch (e) {
      await db.from("wellness_links").update({ last_error: String(e?.message || e).slice(0, 300) }).eq("athlete_id", st.sub).eq("provider", p);
    }
    return back("connected");
  } catch (e) {
    return back("failed");
  }
}
