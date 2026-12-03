// Face ID / Touch ID (WebAuthn passkeys), checked on the server.
//   POST { action: "challenge" }                    → { challenge, ticket }  (valid 5 minutes)
//   POST { action: "login", ticket, credential }    → { token, kind, id }    who the face belongs to
//   POST { action: "register", ticket, credential } + Bearer → { ok }        save this device's passkey
//   POST { action: "list" } + Bearer                → { count }              passkeys on file for me
// The challenge is random and signed (ticket), so no server state is needed until
// it is used; each challenge works once.
import crypto from "crypto";
import { verifyAuthenticationResponse, verifyRegistrationResponse } from "@simplewebauthn/server";
import { admin, signToken, verifyToken, sessionFrom } from "../../lib/serverAuth";

const COACHES = ["ant", "kevin", "mcastles"];
const b64u = (buf) => Buffer.from(buf).toString("base64url");

function site(req) {
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim().toLowerCase();
  const rpID = host.replace(/:\d+$/, "");
  const proto = rpID === "localhost" ? "http" : "https";
  return { rpID, origin: `${proto}://${host}` };
}

// "athlete:<id>" / "coach:<id>" from a passkey user handle (athlete id, or "coach_<id>").
function whoFromHandle(h) {
  if (!h) return null;
  if (h.startsWith("coach_")) { const c = h.slice(6); return COACHES.includes(c) ? "coach:" + c : null; }
  return "athlete:" + h;
}

async function useChallenge(db, ticket) {
  const t = verifyToken(ticket);
  if (!t || t.p !== "pk" || !t.c) return null;
  // Single use: inserting the same challenge twice fails on the primary key.
  const { error } = await db.from("passkey_challenges_used").insert({ challenge: t.c });
  if (error) return null;
  return t.c;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  const db = admin();
  if (!db) return res.status(503).json({ error: "not_configured" });
  const { action } = req.body || {};
  try {
    if (action === "challenge") {
      const challenge = b64u(crypto.randomBytes(32));
      return res.json({ challenge, ticket: signToken({ p: "pk", c: challenge }, 5 / 1440) });
    }

    if (action === "login") {
      const cred = req.body.credential;
      if (!cred?.id || !cred?.response) return res.status(400).json({ error: "bad_request" });
      const { data: pk } = await db.from("passkeys").select("*").eq("cred_id", cred.id).maybeSingle();
      // Passkeys made before server checks existed aren't on file: the app asks for the PIN once and re-saves Face ID.
      if (!pk) return res.status(404).json({ error: "unknown_credential" });
      const challenge = await useChallenge(db, req.body.ticket);
      if (!challenge) return res.status(400).json({ error: "expired" });
      const { rpID, origin } = site(req);
      const v = await verifyAuthenticationResponse({
        response: cred, expectedChallenge: challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
        credential: { id: pk.cred_id, publicKey: Buffer.from(pk.public_key, "base64url"), counter: Number(pk.counter) || 0, transports: pk.transports || undefined },
      }).catch(() => ({ verified: false }));
      if (!v.verified) return res.status(401).json({ error: "not_verified" });
      await db.from("passkeys").update({ counter: v.authenticationInfo.newCounter, last_used_at: new Date().toISOString() }).eq("cred_id", pk.cred_id);
      const [kind, id] = [pk.who.slice(0, pk.who.indexOf(":")), pk.who.slice(pk.who.indexOf(":") + 1)];
      if (kind === "athlete") {
        const { data: a } = await db.from("athletes").select("id,status").eq("id", id).maybeSingle();
        if (!a || a.status === "archived") return res.status(404).json({ error: "not_found" });
      } else if (!COACHES.includes(id)) return res.status(404).json({ error: "not_found" });
      return res.json({ token: signToken({ role: kind, sub: String(id) }), kind, id: String(id) });
    }

    if (action === "register") {
      const s = sessionFrom(req);
      if (!s || (s.role !== "athlete" && s.role !== "coach")) return res.status(401).json({ error: "signin_required" });
      const cred = req.body.credential;
      if (!cred?.id || !cred?.response) return res.status(400).json({ error: "bad_request" });
      const challenge = await useChallenge(db, req.body.ticket);
      if (!challenge) return res.status(400).json({ error: "expired" });
      const { rpID, origin } = site(req);
      const v = await verifyRegistrationResponse({ response: cred, expectedChallenge: challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true })
        .catch(() => ({ verified: false }));
      if (!v.verified || !v.registrationInfo) return res.status(401).json({ error: "not_verified" });
      const who = s.role + ":" + s.sub;
      // The passkey's user handle must be this person, so it signs in the right account.
      const handle = cred.userHandle ? whoFromHandle(Buffer.from(cred.userHandle, "base64url").toString()) : who;
      if (handle && handle !== who) return res.status(400).json({ error: "wrong_user" });
      const c = v.registrationInfo.credential;
      const { error } = await db.from("passkeys").upsert({
        cred_id: c.id, who, public_key: b64u(c.publicKey), counter: c.counter || 0,
        transports: cred.response?.transports || c.transports || null,
        device: String(req.headers["user-agent"] || "").slice(0, 160),
      }, { onConflict: "cred_id" });
      if (error) throw error;
      return res.json({ ok: true });
    }

    if (action === "list") {
      const s = sessionFrom(req);
      if (!s) return res.status(401).json({ error: "signin_required" });
      const { count } = await db.from("passkeys").select("cred_id", { count: "exact", head: true }).eq("who", s.role + ":" + s.sub);
      return res.json({ count: count || 0 });
    }

    return res.status(400).json({ error: "bad_request" });
  } catch (e) {
    return res.status(500).json({ error: "server_error" });
  }
}
