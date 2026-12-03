// Face ID / Touch ID sign-in (WebAuthn passkeys), shared by the athlete and
// coach pages. The server checks every Face ID (/api/passkey) and says who it
// belongs to, so it works on any phone the passkey syncs to, with nothing saved
// in the browser.
//
// IMPORTANT (iOS): call passkeySignIn / passkeyRegister directly inside the tap
// handler with nothing awaited before it, or Safari drops the user gesture and
// the Face ID sheet won't appear. That's why the server challenge is fetched
// ahead of time (primePasskey) and used synchronously.

const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const rpId = () => window.location.hostname;

let cached = null; // { challenge, ticket, at }
let inflight = null;
const FRESH_MS = 4 * 60 * 1000;

// Fetch a server challenge so the next Face ID tap can start instantly.
export function primePasskey() {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (cached && Date.now() - cached.at < FRESH_MS) return Promise.resolve(cached);
  if (inflight) return inflight;
  inflight = fetch("/api/passkey", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "challenge" }) })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => { cached = j?.challenge && j?.ticket ? { ...j, at: Date.now() } : null; return cached; })
    .catch(() => null)
    .finally(() => { inflight = null; });
  return inflight;
}
function takeChallenge() {
  const c = cached && Date.now() - cached.at < FRESH_MS ? cached : null;
  cached = null;
  setTimeout(() => primePasskey(), 0); // ready for the next tap
  return c;
}
// Keep a challenge ready while the page is open (they last 5 minutes).
export function keepPasskeyReady() {
  if (typeof window === "undefined") return () => {};
  primePasskey();
  const t = setInterval(primePasskey, FRESH_MS - 30000);
  const onVis = () => { if (document.visibilityState === "visible") primePasskey(); };
  document.addEventListener("visibilitychange", onVis);
  return () => { clearInterval(t); document.removeEventListener("visibilitychange", onVis); };
}

export async function passkeyAvailable() {
  try {
    if (typeof window === "undefined" || !window.PublicKeyCredential || !navigator.credentials) return false;
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch (e) { return false; }
}

// Face ID prompt. Resolves to { userHandle, credId, credential, ticket } — throws on cancel/error.
// Called without a tap (as the app opens), browsers that require one reject it; the button stays.
export function passkeySignIn({ signal } = {}) {
  const ch = takeChallenge();
  const p = navigator.credentials.get({
    signal,
    publicKey: {
      challenge: ch ? fromB64u(ch.challenge) : crypto.getRandomValues(new Uint8Array(32)),
      rpId: rpId(),
      allowCredentials: [],               // any passkey for this site: the server says whose it is
      userVerification: "required",
      timeout: 60000,
      hints: ["client-device"],
    },
  });
  return p.then((a) => {
    if (!a) throw Object.assign(new Error("No passkey returned"), { name: "NotAllowedError" });
    let userHandle = null;
    try { if (a.response.userHandle && a.response.userHandle.byteLength) userHandle = new TextDecoder().decode(a.response.userHandle); } catch (e) {}
    const credential = {
      id: a.id, rawId: b64u(a.rawId), type: a.type,
      response: {
        clientDataJSON: b64u(a.response.clientDataJSON), authenticatorData: b64u(a.response.authenticatorData),
        signature: b64u(a.response.signature), userHandle: a.response.userHandle && a.response.userHandle.byteLength ? b64u(a.response.userHandle) : undefined,
      },
      clientExtensionResults: (a.getClientExtensionResults && a.getClientExtensionResults()) || {},
      authenticatorAttachment: a.authenticatorAttachment || undefined,
    };
    return { userHandle, credId: a.id, credential, ticket: ch?.ticket || null };
  });
}

// Ask the server who this Face ID belongs to. → { token, kind, id } | { error, status }
export async function passkeyServerLogin(res) {
  if (!res?.ticket) return { error: "expired", status: 400 };
  try {
    const r = await fetch("/api/passkey", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "login", ticket: res.ticket, credential: res.credential }) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? j : { ...j, status: r.status, error: j.error || "server_error" };
  } catch (e) { return { error: "network", status: 0 }; }
}

// Create a passkey on this device and save it on the server for the signed-in
// person (the session token rides along via installFetchAuth). → credId — throws on cancel/error.
export function passkeyRegister({ userId, name }) {
  const ch = takeChallenge();
  if (!ch) return Promise.reject(Object.assign(new Error("Not ready yet. Try again in a second."), { name: "NotReadyError" }));
  const userHandle = String(userId);
  return navigator.credentials.create({
    publicKey: {
      challenge: fromB64u(ch.challenge),
      rp: { name: "TF College Group", id: rpId() },
      user: { id: new TextEncoder().encode(userHandle), name: name || userHandle, displayName: name || userHandle },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      // platform + resident key → Face ID / Touch ID saved in Apple Passwords
      authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "required" },
      attestation: "none",
      hints: ["client-device"],
      timeout: 60000,
    },
  }).then(async (c) => {
    const credential = {
      id: c.id, rawId: b64u(c.rawId), type: c.type,
      response: { clientDataJSON: b64u(c.response.clientDataJSON), attestationObject: b64u(c.response.attestationObject), transports: (c.response.getTransports && c.response.getTransports()) || [] },
      clientExtensionResults: (c.getClientExtensionResults && c.getClientExtensionResults()) || {},
      authenticatorAttachment: c.authenticatorAttachment || undefined,
      userHandle: b64u(new TextEncoder().encode(userHandle)),
    };
    const r = await fetch("/api/passkey", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "register", ticket: ch.ticket, credential }) });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      throw Object.assign(new Error(j.error || "save_failed"), { name: j.error === "signin_required" ? "SignInError" : "SaveError" });
    }
    return c.id;
  });
}

// How many Face ID passkeys the server has for the signed-in person (null if unknown).
export async function passkeyCount() {
  try {
    const r = await fetch("/api/passkey", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "list" }) });
    if (!r.ok) return null;
    return (await r.json()).count ?? null;
  } catch (e) { return null; }
}

// Remember (per browser) that this person uses Face ID. Only a hint for the UI
// (and for trying Face ID as soon as the app opens); sign-in never depends on it.
export function rememberPasskey(key, credId) {
  try { localStorage.setItem(key, JSON.stringify({ credId, rpId: rpId() })); localStorage.setItem("tf_bio_any", "1"); } catch (e) {}
}

export const isCancel = (e) => !e || e.name === "NotAllowedError" || e.name === "AbortError";

export function passkeyErrorText(e, action = "sign in") {
  const n = (e && e.name) || "Error";
  if (n === "SecurityError") return `Face ID can't ${action} on this web address. Open www.tfcollegegroup.com in Safari and try again.`;
  if (n === "NotSupportedError") return "This browser doesn't support Face ID sign-in. Open the site in Safari (not an in-app browser).";
  if (n === "InvalidStateError") return "Face ID is already set up for this account on this phone.";
  if (n === "NotReadyError") return "Face ID is getting ready. Tap again in a second.";
  if (n === "SignInError") return "Sign in with your PIN first, then turn on Face ID.";
  if (n === "SaveError") return "Face ID was set up on your phone but didn't save. Check your connection and try again.";
  return `Face ID couldn't ${action} (${n}). Check that Face ID is on and Settings → [your name] → iCloud → Passwords & Keychain is turned on, then try again.`;
}

// Plain-English text for a server-side Face ID result.
export function passkeyLoginText(r) {
  if (!r) return "Face ID didn't work. Use your PIN.";
  if (r.error === "network") return "Can't reach the server. Check your connection and try again.";
  if (r.error === "expired") return "Face ID took too long. Try again.";
  if (r.error === "not_found") return "That Face ID isn't linked to anyone on the roster. Find your name and use your PIN.";
  return "Face ID didn't work. Try again or use your PIN.";
}
