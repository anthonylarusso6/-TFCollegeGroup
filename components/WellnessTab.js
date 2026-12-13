import { useEffect, useMemo, useRef, useState } from "react";
import Icon from "./Icon";
import { smoothPath } from "../lib/chart";
import { setMood } from "../lib/ambient";
import { hSuccess } from "../lib/haptics";
import { PROVIDERS, mergeDaily, loadByDate, scoreDay, ymdAdd, acwr as acwrOf, pickWorkouts, calibration, CALIBRATION_DAYS, CALIBRATION_MIN } from "../lib/readiness";

const TZ = "America/New_York";
const ymdOf = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
const fmtMin = (m) => (m == null ? "—" : `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, "0")}m`);
const dayLabel = (ymd) => new Date(ymd + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const BAND = { ready: "#4cc38a", steady: "#e3b04b", easy: "#e06a5a" };
const bandOf = (s) => (s >= 75 ? "ready" : s >= 55 ? "steady" : "easy");
const DEVICE_ORDER = ["apple", "garmin", "oura", "whoop", "ultrahuman"];

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Animate a number from 0 to `target` whenever `key` changes.
function useCountUp(target, key, ms = 1100) {
  const [v, setV] = useState(target == null ? null : reducedMotion() ? target : 0);
  useEffect(() => {
    if (target == null) { setV(null); return; }
    if (reducedMotion()) { setV(target); return; }
    let raf, start;
    const step = (t) => {
      if (start == null) start = t;
      const p = Math.min(1, (t - start) / ms), e = 1 - Math.pow(1 - p, 3);
      setV(Math.round(target * e));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    setV(0); raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, key]);
  return v;
}
// true one frame after mount / key change, so CSS transitions run from zero.
function useArmed(key) {
  const [on, setOn] = useState(false);
  useEffect(() => { setOn(false); const r = requestAnimationFrame(() => requestAnimationFrame(() => setOn(true))); return () => cancelAnimationFrame(r); }, [key]);
  return on;
}

function Dial({ value, size = 232, stroke = 12, color, animKey, children }) {
  const armed = useArmed(animKey);
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, arc = 0.78; // 280° gauge
  const v = value == null ? 0 : Math.max(0, Math.min(100, value)) / 100;
  const shown = armed ? v : 0;
  const rot = 90 + (360 * (1 - arc)) / 2;
  const ang = 2 * Math.PI * arc * v, cx = size / 2 + r * Math.cos(ang), cy = size / 2 + r * Math.sin(ang);
  return (
    <div className="wl-dial" style={{ width: size, height: size, "--c": color }}>
      <span className="wl-aura" aria-hidden="true" />
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <defs><linearGradient id={"wlg" + size} x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor={color} stopOpacity="0.45" /><stop offset="1" stopColor={color} /></linearGradient></defs>
        <g transform={`rotate(${rot} ${size / 2} ${size / 2})`}>
          <circle className="wl-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${c * arc} ${c}`} />
          {Array.from({ length: 29 }, (_, i) => { const a = (2 * Math.PI * arc * i) / 28; const r1 = r - stroke / 2 - 7, r2 = r1 - (i % 7 === 0 ? 7 : 3.5);
            return <line key={i} className="wl-tick" x1={size / 2 + r1 * Math.cos(a)} y1={size / 2 + r1 * Math.sin(a)} x2={size / 2 + r2 * Math.cos(a)} y2={size / 2 + r2 * Math.sin(a)} />; })}
          {value != null && <circle className="wl-arc" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" strokeLinecap="round" stroke={`url(#wlg${size})`} strokeDasharray={`${c * arc * shown} ${c}`} />}
          {value != null && <circle className={"wl-tipdot" + (armed ? " is-on" : "")} cx={cx} cy={cy} r={stroke / 2 + 2.5} fill={color} />}
        </g>
      </svg>
      <div className="wl-dial-in">{children}</div>
    </div>
  );
}

function Ring({ pct, color, size = 66, stroke = 6, animKey, children }) {
  const armed = useArmed(animKey);
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, v = pct == null ? 0 : Math.max(0, Math.min(1, pct));
  return (
    <div className="wl-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden="true">
        <circle className="wl-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" />
        {pct != null && <circle className="wl-ring-arc" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" stroke={color} strokeLinecap="round" strokeDasharray={`${c * (armed ? v : 0)} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />}
      </svg>
      <div className="wl-ring-in">{children}</div>
    </div>
  );
}

// Week strip: tap a day to see it. Dots show that day's score.
function DayStrip({ days, sel, onPick }) {
  return (
    <div className="wl-strip" role="tablist" aria-label="Pick a day">
      {days.map((x) => {
        const col = x.score != null ? BAND[bandOf(x.score)] : null;
        return (
          <button key={x.d} role="tab" aria-selected={sel === x.d} className={"wl-day tfx-press" + (sel === x.d ? " is-on" : "") + (x.score == null ? " is-empty" : "")} style={col ? { "--c": col } : undefined} onClick={() => onPick(x.d)}
            aria-label={dayLabel(x.d) + (x.score != null ? `, readiness ${x.score}` : ", no data")}>
            <small>{x.isToday ? "Today" : new Date(x.d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" })}</small>
            <span className="wl-day-dot tfx-num">{x.score != null ? x.score : "·"}</span>
          </button>
        );
      })}
    </div>
  );
}

// Trend chart: draws in, and a finger drag scrubs through the days.
function Trend({ title, unit, points, color, fmt = (v) => Math.round(v), goodUp = true, baseline }) {
  const W = 320, H = 112, PX = 6, PY = 14;
  const [hover, setHover] = useState(null);
  const ref = useRef(null);
  const vals = points.filter((p) => p.v != null);
  if (vals.length < 2) return (
    <section className="tfx-card wl-trend wl-in"><div className="wl-trend-top"><div><div className="tfx-eyebrow">{title}</div><b className="tfx-num">{vals.length ? fmt(vals[0].v) : "—"}<small>{unit}</small></b></div></div><p className="wl-empty">Not enough data yet. Keep it synced for a few days.</p></section>
  );
  const ys = vals.map((p) => p.v).concat(baseline != null ? [baseline] : []);
  let lo = Math.min(...ys), hi = Math.max(...ys); if (hi - lo < 1) { hi += 1; lo -= 1; } const pad = (hi - lo) * 0.15; lo -= pad; hi += pad;
  const X = (i) => PX + (i / (points.length - 1)) * (W - 2 * PX), Y = (v) => PY + (1 - (v - lo) / (hi - lo)) * (H - 2 * PY);
  const P = points.map((p, i) => (p.v == null ? null : { x: X(i), y: Y(p.v), i })).filter(Boolean);
  const line = smoothPath(P);
  const area = `${line}L${P[P.length - 1].x.toFixed(1)},${H}L${P[0].x.toFixed(1)},${H}Z`;
  const last = vals[vals.length - 1].v, first = vals[0].v, diff = last - first;
  const up = diff >= 0, good = goodUp ? up : !up;
  const gid = "wlt" + title.replace(/\W/g, "");
  const pick = (e) => {
    const el = ref.current; if (!el) return;
    const rect = el.getBoundingClientRect(), x = ((e.clientX - rect.left) / rect.width) * W;
    let best = P[0]; P.forEach((p) => { if (Math.abs(p.x - x) < Math.abs(best.x - x)) best = p; });
    setHover(best);
  };
  const hp = hover ? points[hover.i] : null;
  return (
    <section className="tfx-card wl-trend wl-in" style={{ "--c": color }}>
      <div className="wl-trend-top">
        <div><div className="tfx-eyebrow">{title}</div><b className="tfx-num">{fmt(hp ? hp.v : last)}<small>{unit}</small></b><span className="wl-trend-when">{hp ? dayLabel(hp.d) : "Latest"}</span></div>
        {!hp && Math.abs(diff) > 0.01 && <span className={"wl-chip " + (good ? "is-good" : "is-bad")}>{up ? "▲" : "▼"} {fmt(Math.abs(diff))}{unit} over {points.length} days</span>}
      </div>
      <div className="wl-chart-wrap" ref={ref} onPointerDown={pick} onPointerMove={(e) => (e.pointerType === "mouse" || e.buttons) && pick(e)} onPointerLeave={() => setHover(null)} onPointerUp={(e) => e.pointerType !== "mouse" && setTimeout(() => setHover(null), 1200)}>
        <svg className="wl-chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity="0.34" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
          {baseline != null && <line x1="0" x2={W} y1={Y(baseline)} y2={Y(baseline)} className="wl-base" />}
          <path className="wl-area" d={area} fill={`url(#${gid})`} />
          <path className="wl-line" d={line} fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" vectorEffect="non-scaling-stroke" pathLength="1" />
          {hover && <line x1={hover.x} x2={hover.x} y1="0" y2={H} className="wl-scrub" />}
        </svg>
        <span className={"wl-cursor" + (hover ? " is-hover" : "")} style={{ left: `${((hover || P[P.length - 1]).x / W) * 100}%`, top: `${((hover || P[P.length - 1]).y / H) * 100}%` }} aria-hidden="true" />
      </div>
      <div className="wl-axis"><span>{dayLabel(points[0].d)}</span>{baseline != null && <span>- - your normal</span>}<span>{dayLabel(points[points.length - 1].d)}</span></div>
    </section>
  );
}

// ── Apple: the app can start the athlete's shortcut ────────────────────────
// Opening TF College hands off to Shortcuts (phone is unlocked, so Health is
// readable); the athlete taps "◀ TF College" to come back and the page refreshes.
const AUTO_KEY = "tf_apple_autosync", NAME_KEY = "tf_apple_shortcut", LAST_KEY = "tf_apple_last_run";
const AUTO_GAP_MS = 30 * 60 * 1000;   // since the last data that actually arrived
const RETRY_GAP_MS = 10 * 60 * 1000;  // since the last try (a failed run retries soon, never loops)
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };
const isIOS = () => typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent || "");
export function appleShortcutName() { return lsGet(NAME_KEY) || "TF Activity Sync"; }
export function runAppleShortcut() {
  lsSet(LAST_KEY, String(Date.now()));
  try { sessionStorage.setItem("tf_apple_syncing", String(Date.now())); } catch (e) {}
  window.location.href = "shortcuts://run-shortcut?name=" + encodeURIComponent(appleShortcutName());
}
// Called when the app opens: runs the shortcut if auto-sync is on and it's been a while.
function maybeAutoSync(links) {
  // On by default once the Apple Watch has sent data; only an explicit "off" stops it
  // (this phone's storage can be wiped by iOS, which must not switch syncing off).
  if (!isIOS() || lsGet(AUTO_KEY) === "0") return false;
  const apple = (links || []).find((l) => l.provider === "apple");
  if (!apple || apple.status === "waiting") return false;
  const arrived = apple.last_sync_at ? new Date(apple.last_sync_at).getTime() : 0;
  if (Date.now() - arrived < AUTO_GAP_MS) return false;
  if (Date.now() - Number(lsGet(LAST_KEY) || 0) < RETRY_GAP_MS) return false;
  runAppleShortcut();
  return true;
}
// Run from the athlete page as soon as someone is signed in, whatever screen
// they land on (check-in, habits, profile), and again when they come back to
// the app later. Cheap: one small request; runs when the last data is 30+ minutes old.
let appleCheckAt = 0;
export async function autoSyncAppleOnOpen() {
  if (!isIOS() || lsGet(AUTO_KEY) === "0" || Date.now() - appleCheckAt < 60 * 1000) return;
  appleCheckAt = Date.now();
  try {
    const r = await fetch("/api/wellness?days=7");
    if (!r.ok) return;
    const j = await r.json();
    maybeAutoSync(j.links);
  } catch (e) {}
}
// Reload when the athlete comes back to the app (e.g. from Shortcuts).
function useOnReturn(fn) {
  useEffect(() => {
    let lastRun = Date.now();
    const h = () => { if (document.visibilityState === "visible" && Date.now() - lastRun > 4000) { lastRun = Date.now(); fn(); } };
    document.addEventListener("visibilitychange", h);
    return () => document.removeEventListener("visibilitychange", h);
  }, []);
}

// Text an athlete pastes into Shortcuts ("Describe a shortcut"), with their link filled in.
// The shortcut sends raw Health readings; the app adds them up (Shortcuts' own
// math step tended to send empty numbers). Two short descriptions build more
// reliably than one long one.
function shortcutText(url, which) {
  if (which === "sleep") return `Make a shortcut called TF Sleep Sync. Find my Heart Rate Variability, Resting Heart Rate and Respiratory Rate samples from the last 24 hours. Find my Sleep Analysis samples from the last 24 hours where the value is asleep, and add up their durations in hours. Send one POST request to ${url} with a JSON body: hrv, resting_hr and respiratory_rate set to those samples, and sleep_hours set to the hours asleep. Then run TF Activity Sync.`;
  return `Make a shortcut called TF Activity Sync. Step 1: Find Health Samples where Type is Steps and Start Date is in the last 2 days, grouped by Hour, no limit, then save the result to a variable named steps. Get the Start Date of steps and save it to a variable named steps_dates. Step 2: do the same for Active Energy (variables kcal and kcal_dates). Step 3: do the same for Exercise Minutes (variables exmin and exmin_dates). Step 4: do the same for Walking + Running Distance (variables miles and miles_dates). Step 5: Get Contents of URL ${url} with Method POST and Request Body JSON, with eight text fields: steps = steps, steps_dates = steps_dates, active_kcal = kcal, active_kcal_dates = kcal_dates, exercise_min = exmin, exercise_min_dates = exmin_dates, distance_mi = miles, distance_mi_dates = miles_dates. Do not add anything up. Step 6: Open URL https://www.tfcollegegroup.com/athlete.`;
}

const SCALES = {
  sleepQuality: ["Awful", "Poor", "OK", "Good", "Great"],
  energy: ["Drained", "Low", "OK", "Good", "Fired up"],
  soreness: ["None", "Light", "Some", "Sore", "Very sore"],
  mood: ["Down", "Meh", "OK", "Good", "Great"],
  stress: ["Calm", "Low", "Some", "High", "Maxed"],
};

function CheckinSheet({ initial, onClose, onSaved }) {
  const [v, setV] = useState({ sleepHours: initial?.sleepHours ?? 7.5, sleepQuality: initial?.sleepQuality ?? null, energy: initial?.energy ?? null, soreness: initial?.soreness ?? null, mood: initial?.mood ?? null, stress: initial?.stress ?? null });
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const set = (k, x) => setV((o) => ({ ...o, [k]: x }));
  const save = async () => {
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/wellness", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "checkin", ...v }) });
      if (!r.ok) throw new Error(r.status === 401 ? "Sign out and back in, then try again." : "Didn't save. Check your connection and try again.");
      onSaved();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const rows = [["sleepQuality", "How did you sleep?"], ["energy", "Energy"], ["soreness", "Soreness"], ["mood", "Mood"], ["stress", "Stress"]];
  return (
    <div className="cs-scrim is-sheet" onClick={onClose}>
      <div className="cs-sheet wl-sheet" role="dialog" aria-label="Morning check-in" onClick={(e) => e.stopPropagation()}>
        <div className="cs-grab" aria-hidden="true" />
        <div className="wl-sheet-head"><div><div className="tfx-eyebrow">Morning check-in</div><h3>How are you today?</h3></div><button className="cs-x tfx-press" onClick={onClose} aria-label="Close">✕</button></div>
        <div className="wl-q">
          <span>Hours of sleep</span>
          <div className="wl-stepper">
            <button className="tfx-press" onClick={() => set("sleepHours", Math.max(0, Math.round((v.sleepHours - 0.25) * 4) / 4))} aria-label="Less sleep">−</button>
            <b className="tfx-num">{fmtMin(v.sleepHours * 60)}</b>
            <button className="tfx-press" onClick={() => set("sleepHours", Math.min(14, Math.round((v.sleepHours + 0.25) * 4) / 4))} aria-label="More sleep">+</button>
          </div>
        </div>
        {rows.map(([k, label]) => (
          <div key={k} className="wl-q">
            <span>{label}</span>
            <div className="wl-scale" role="radiogroup" aria-label={label}>
              {SCALES[k].map((t, i) => (
                <button key={t} role="radio" aria-checked={v[k] === i + 1} className={"tfx-press" + (v[k] === i + 1 ? " is-on" : "")} onClick={() => set(k, i + 1)}>{t}</button>
              ))}
            </div>
          </div>
        ))}
        {err && <div className="ir-err" role="alert">{err}</div>}
        <button className="tfx-btn tfx-press wl-wide" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save check-in"}</button>
      </div>
    </div>
  );
}

// Two devices? Pick which one to trust for recovery and for activity.
function SourcePicker({ links, prefs, onSaved }) {
  const have = Array.from(new Set(links.filter((l) => l.status !== "waiting" && l.status !== "pending").map((l) => l.provider)));
  const [v, setV] = useState({ recovery_source: prefs?.recovery_source || "auto", activity_source: prefs?.activity_source || "auto" });
  const [busy, setBusy] = useState("");
  if (have.length < 2) return null;
  const save = async (k, val) => {
    setV((o) => ({ ...o, [k]: val })); setBusy(k);
    try { await fetch("/api/wellness", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "prefs", [k]: val }) }); onSaved(); } catch (e) {}
    setBusy("");
  };
  const row = (k, label, hint) => (
    <div className="wl-q">
      <span>{label} <em className="wl-fine">{hint}</em></span>
      <div className="wl-scale wl-pick" role="radiogroup" aria-label={label}>
        {["auto", ...have].map((p) => (
          <button key={p} role="radio" aria-checked={v[k] === p} className={"tfx-press" + (v[k] === p ? " is-on" : "")} disabled={busy === k} onClick={() => save(k, p)}>{p === "auto" ? "Auto" : PROVIDERS[p]?.short === "Apple" ? "Watch" : PROVIDERS[p]?.short}</button>
        ))}
      </div>
    </div>
  );
  return (
    <section className="wl-apple wl-sources">
      <div className="tfx-eyebrow">You wear more than one</div>
      {row("recovery_source", "Sleep & recovery from", "sleep, HRV, resting HR, temp")}
      {row("activity_source", "Activity & workouts from", "steps, calories, miles, workouts")}
      <p className="wl-fine">If the chosen device has nothing for a day, the other one fills in.</p>
    </section>
  );
}

function AutoSyncSetting() {
  const [on, setOn] = useState(lsGet(AUTO_KEY) !== "0");
  const [name, setName] = useState(appleShortcutName());
  return (
    <div className="wl-auto">
      <label className="wl-switch">
        <input type="checkbox" checked={on} onChange={(e) => { setOn(e.target.checked); lsSet(AUTO_KEY, e.target.checked ? "1" : "0"); }} />
        <span><b>Sync when I open TF College</b><small>Runs your shortcut, then tap "◀ TF College" to come back. At most every 3 hours.</small></span>
      </label>
      <div className="wl-scale wl-pick" role="radiogroup" aria-label="Which shortcut">
        {["TF Activity Sync", "TF Sleep Sync"].map((n) => (
          <button key={n} role="radio" aria-checked={name === n} className={"tfx-press" + (name === n ? " is-on" : "")} onClick={() => { setName(n); lsSet(NAME_KEY, n); }}>{n.replace("TF ", "")}</button>
        ))}
      </div>
      <button className="tfx-btn-ghost tfx-press wl-wide" onClick={runAppleShortcut}>Run it now</button>
    </div>
  );
}

function DevicesSheet({ links, enabled, prefs, onClose, onChanged }) {
  const [apple, setApple] = useState(null), [busy, setBusy] = useState(""), [msg, setMsg] = useState(""), [copied, setCopied] = useState("");
  const [uh, setUh] = useState(false), [uhEmail, setUhEmail] = useState("");
  const linkOf = (p) => links.find((l) => l.provider === p);
  const post = async (body) => {
    const r = await fetch("/api/wellness", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error === "not_configured" ? "This one isn't switched on yet. Coach Ant is setting it up." : j.error === "email_required" ? "Enter the email on your Ultrahuman account." : j.error === "email_taken" ? "That Ultrahuman account is already linked to another athlete. If it's yours, tell Coach Ant." : j.error === "uh_not_found" ? "Ultrahuman didn't find data for that email. Check the spelling, and make sure data sharing is allowed in the Ultrahuman app." : r.status === 401 ? "Sign out and back in, then try again." : "Something went wrong. Try again.");
    return j;
  };
  const openApple = async (reset) => { setUh(false); setBusy("apple"); setMsg(""); try { const j = await post({ action: reset ? "apple-reset" : "apple" }); setApple(j.uploadUrl); onChanged(); } catch (e) { setMsg(e.message); } setBusy(""); };
  const connect = async (p) => { if (p === "ultrahuman" && !uh) { setUh(true); setApple(null); return; } setBusy(p); setMsg(""); try { const j = await post({ action: "connect", provider: p, email: p === "ultrahuman" ? uhEmail : undefined }); if (p === "ultrahuman") setUh(false); if (j.url) { try { sessionStorage.setItem("tf_wellness_return", "1"); } catch (e) {} window.location.href = j.url; } else onChanged(); } catch (e) { setMsg(e.message); } setBusy(""); };
  const disconnect = async (p) => { if (!window.confirm(`Disconnect ${PROVIDERS[p].name}? Data already synced stays.`)) return; setBusy(p); try { await post({ action: "disconnect", provider: p }); if (p === "apple") setApple(null); onChanged(); } catch (e) { setMsg(e.message); } setBusy(""); };
  const copy = async (what) => {
    const text = what === "act" ? shortcutText(apple, "activity") : what === "sleep" ? shortcutText(apple, "sleep") : apple;
    try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(""), 2200); }
    catch (e) { setMsg("Couldn't copy automatically. Press and hold the link to copy it."); }
  };
  const appleLink = linkOf("apple");
  return (
    <div className="cs-scrim is-sheet" onClick={onClose}>
      <div className="cs-sheet wl-sheet" role="dialog" aria-label="Connect a device" onClick={(e) => e.stopPropagation()}>
        <div className="cs-grab" aria-hidden="true" />
        <div className="wl-sheet-head"><div><div className="tfx-eyebrow">Devices</div><h3>Connect your wearable</h3></div><button className="cs-x tfx-press" onClick={onClose} aria-label="Close">✕</button></div>
        <p className="wl-sub">Only you and your coaches can see your data. Disconnect any time.</p>
        <SourcePicker links={links} prefs={prefs} onSaved={onChanged} />
        <div className="wl-devs">
          {DEVICE_ORDER.filter((p) => p === "apple" || enabled?.[p] || linkOf(p)).map((p) => {
            const l = linkOf(p), on = l && l.status !== "waiting";
            const avail = enabled?.[p];
            return (
              <div key={p} className={"wl-dev" + (on ? " is-on" : "")}>
                <span className={"wl-dev-ic is-" + p} aria-hidden="true">{PROVIDERS[p].short.slice(0, 1)}</span>
                <div className="wl-dev-txt">
                  <b>{PROVIDERS[p].name}</b>
                  {l?.last_sync_at && <small className={"wl-dev-last" + (l.last_error ? " is-warn" : " is-ok")}>{(() => {
                    const t = new Date(l.last_sync_at).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" });
                    if (!l.last_error) return "✓ Last data " + t;
                    if (/^nothing recognized/.test(l.last_error)) return "Last upload " + t + " had no numbers. Check the shortcut.";
                    if (/^not JSON/.test(l.last_error)) return "Last upload " + t + " wasn't JSON. Set Request Body to JSON.";
                    return "Last sync " + t + " had a problem. Try again.";
                  })()}</small>}
                  <small>{l?.status === "reconnect" ? "Needs reconnecting" : on ? "Connected" : l?.status === "waiting" ? "Waiting for first upload" : avail ? "Not connected" : "Coming soon"}</small>
                </div>
                {p === "apple"
                  ? <button className="tfx-btn-ghost tfx-press wl-dev-btn" disabled={busy === p} onClick={() => openApple(false)}>{appleLink ? "Setup" : "Set up"}</button>
                  : l ? <button className="tfx-btn-ghost tfx-press wl-dev-btn" disabled={busy === p} onClick={() => (l.status === "reconnect" ? connect(p) : disconnect(p))}>{l.status === "reconnect" ? "Reconnect" : "Disconnect"}</button>
                    : <button className="tfx-btn tfx-press wl-dev-btn" disabled={!avail || busy === p} onClick={() => connect(p)}>{busy === p ? "…" : "Connect"}</button>}
              </div>
            );
          })}
        </div>
        {msg && <div className="ir-err" role="alert">{msg}</div>}
        {uh && (
          <section className="wl-apple">
            <div className="tfx-eyebrow">Ultrahuman Ring</div>
            {enabled?.ultrahumanCode ? (
              <ol>
                <li>In the Ultrahuman app, go to <b>Profile → Settings → Partner ID</b>.</li>
                <li>Enter the code <b className="tfx-num">{enabled.ultrahumanCode}</b> and save.</li>
                <li>Type the email on your Ultrahuman account below.</li>
              </ol>
            ) : <p>Type the email on your Ultrahuman account. Your ring's sleep, HRV, resting heart rate and recovery sync every morning.</p>}
            <input className="tfx-field wl-email" type="email" inputMode="email" autoComplete="email" placeholder="you@example.com" value={uhEmail} onChange={(e) => setUhEmail(e.target.value)} aria-label="Ultrahuman account email" />
            <div className="wl-row-btns">
              <button className="tfx-btn tfx-press" disabled={busy === "ultrahuman"} onClick={() => connect("ultrahuman")}>{busy === "ultrahuman" ? "Connecting…" : "Connect Ultrahuman"}</button>
              <button className="tfx-btn-ghost tfx-press" onClick={() => setUh(false)}>Cancel</button>
            </div>
          </section>
        )}
        {apple && (
          <section className="wl-apple">
            <div className="tfx-eyebrow">Apple Watch · free, about 5 minutes</div>
            <p>Apple doesn't let websites read Health, so free Shortcuts on your iPhone send it here.</p>
            <ol>
              <li><b>Settings → Apps → Shortcuts → Advanced</b> → turn on <b>Allow Sharing Large Amounts of Data</b>.</li>
              <li><b>Health</b> app → your picture → <b>Apps → Shortcuts → Turn On All</b>.</li>
              <li>Tap <b>Copy activity shortcut</b>, open <b>Shortcuts</b>, tap <b>+</b> and paste. It sends calories, miles, steps and exercise minutes.</li>
              <li>If your watch is how you track sleep, tap <b>Copy sleep shortcut</b> and do the same. Skip it if a ring tracks your sleep.</li>
              <li>Turn on <b>Sync when I open TF College</b> below. Opening the app then sends your latest numbers (your phone is unlocked, so Health can be read) and you tap <b>◀ TF College</b> to come back.</li>
            </ol>
            <div className="wl-row-btns">
              <button className="tfx-btn tfx-press" onClick={() => copy("act")}>{copied === "act" ? "Copied ✓" : "Copy activity shortcut"}</button>
              <button className="tfx-btn-ghost tfx-press" onClick={() => copy("sleep")}>{copied === "sleep" ? "Copied ✓" : "Copy sleep shortcut"}</button>
            </div>
            <AutoSyncSetting />
            <div className="wl-url"><code>{apple}</code><button className="tfx-btn-ghost tfx-press" onClick={() => copy("link")}>{copied === "link" ? "Copied" : "Copy link"}</button></div>
            <p className="wl-fine">Wear your watch to sleep. Already use Health Auto Export? Paste the same link into a REST API automation there.</p>
            <p className="wl-fine">This link is private to you. Anyone with it can add data to your account. <button className="wl-linkbtn" onClick={() => openApple(true)}>Make a new link</button>{appleLink && <> · <button className="wl-linkbtn" onClick={() => disconnect("apple")}>Disconnect</button></>}</p>
          </section>
        )}
      </div>
    </div>
  );
}


// Pull fresh ring/watch data in the background after the saved data is on screen.
// Calls `then` only if something new arrived. One try per 10 minutes per phone.
let lastBgSync = 0;
function bgSync(links, then) {
  const due = (links || []).some((l) => l.provider !== "apple" && l.status !== "waiting" && (!l.last_sync_at || Date.now() - new Date(l.last_sync_at).getTime() > 10 * 60 * 1000));
  if (!due || Date.now() - lastBgSync < 10 * 60 * 1000) return;
  lastBgSync = Date.now();
  fetch("/api/wellness", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "sync" }) })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => { if (j && Object.values(j.results || {}).includes("ok")) then(); })
    .catch(() => {});
}

export default function WellnessTab({ athleteId, notice, onNavigate }) {
  const [data, setData] = useState(null), [err, setErr] = useState(""), [view, setView] = useState("today"), [range, setRange] = useState(14);
  const [sheet, setSheet] = useState(null), [toast, setToast] = useState(notice || ""), [sel, setSel] = useState(null);
  const load = async () => {
    setErr("");
    try {
      const r = await fetch("/api/wellness?days=60");
      if (r.status === 401) { setErr("Sign out and back in to see your wellness data."); return; }
      if (!r.ok) throw new Error();
      const j = await r.json();
      setData(j);
      bgSync(j.links, load);
    } catch (e) { setErr("Couldn't load your wellness data. Check your connection and try again."); }
  };
  useEffect(() => { load(); }, [athleteId]);
  useOnReturn(() => load());
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 4000); return () => clearTimeout(t); }, [toast]);

  const m = useMemo(() => {
    if (!data) return null;
    const merged = mergeDaily(data.daily, data.prefs);
    const workouts = pickWorkouts(data.workouts, data.prefs);
    const load = loadByDate(data.prs, workouts, ymdOf, merged);
    const today = data.today;
    const scoreCache = {};
    // No score or advice until the athlete has 14 days of data.
    const calOf = (dd) => calibration(merged, dd);
    const scoreOf = (dd) => (dd in scoreCache ? scoreCache[dd] : (scoreCache[dd] = calOf(dd).done ? scoreDay(merged, load, dd) : null));
    const series = (n, end = today) => Array.from({ length: n }, (_, i) => ymdAdd(end, -(n - 1 - i)));
    const baseAt = (f, at) => { const v = []; for (let i = 1; i <= 28; i++) { const x = merged[ymdAdd(at, -i)]; if (x && x[f] != null) v.push(Number(x[f])); } if (v.length < 3) return null; v.sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; };
    const sessions = {};
    data.prs.forEach((r) => { const s = (sessions[r.date] = sessions[r.date] || { sets: 0, vol: 0, lifts: new Set() }); s.sets++; s.lifts.add(r.lift); const w = parseFloat(r.weight), rp = parseInt(r.reps, 10); if (w > 0 && rp > 0) s.vol += w * rp; });
    const wkByDay = {};
    workouts.forEach((w) => { const k = ymdOf(w.start_at); (wkByDay[k] = wkByDay[k] || []).push(w); });
    const acwrAt = (at) => acwrOf(load, at);
    // Default view: today, or the latest day with a score this week.
    let start = today;
    if (!scoreOf(today)) for (let i = 1; i < 7; i++) { const dd = ymdAdd(today, -i); if (scoreOf(dd)) { start = dd; break; } }
    return { merged, load, today, scoreOf, calOf, series, baseAt, sessions, wkByDay, acwrAt, start };
  }, [data]);

  const day = sel || m?.start;
  const sc = m && day ? m.scoreOf(day) : null;
  // The room takes on the day's color.
  useEffect(() => { if (view === "today") setMood(sc ? "wl-" + sc.band : "wl"); else setMood("wl"); }, [sc?.band, view, !!m]);

  if (err) return <div className="tfx wl"><div className="ir-err">{err}</div><button className="tfx-btn-ghost tfx-press" onClick={load}>Try again</button></div>;
  if (!data || !m) return <div className="tfx wl"><div className="tfx-card wl-skel" /><div className="tfx-card wl-skel is-short" /></div>;

  const isToday = day === m.today;
  const cal = m.calOf(day);
  const col = sc ? BAND[sc.band] : "var(--tx3)";
  const d = m.merged[day] || {};
  const connected = data.links.filter((l) => l.status !== "waiting");
  const hrvB = m.baseAt("hrv_ms", day), rhrB = m.baseAt("rhr", day);
  const pctVs = (a, b) => (a != null && b ? Math.round(((a - b) / b) * 100) : null);
  const checkedIn = !!m.merged[m.today]?.feel;
  const works = DEVICE_ORDER.filter((p) => p === "apple" || data.enabled?.[p]).map((p) => PROVIDERS[p].short === "Apple" ? "Apple Watch" : PROVIDERS[p].short);

  // Workout insights for the picked day (lifting from the Iron Room + wearable workouts).
  const exOf = (x) => (m.merged[x]?.exercise_min != null && Number(m.merged[x].exercise_min) > 0 ? m.merged[x] : null);
  const hasOwn = !!(m.sessions[day] || m.wkByDay[day] || (!isToday && exOf(day)));
  const wDay = hasOwn ? day : ymdAdd(day, -1);
  const sess = m.sessions[wDay] || null;
  const wk = m.wkByDay[wDay] || [];
  const watchDay = !sess && !wk.length ? exOf(wDay) : null; // watch exercise when no workout was recorded
  const prevSess = Object.keys(m.sessions).filter((x) => x < wDay).sort().slice(-8).map((x) => m.sessions[x]);
  const avgVol = prevSess.length ? prevSess.reduce((a, s) => a + s.vol, 0) / prevSess.length : null;
  const acwr = m.acwrAt(day);
  const strip = m.series(7).map((x) => ({ d: x, score: m.scoreOf(x)?.score ?? null, isToday: x === m.today }));

  const S = m.series(range);
  const pts = (f) => S.map((x) => ({ d: x, v: m.merged[x]?.[f] != null ? Number(m.merged[x][f]) : null }));
  const ptsDone = (f) => S.map((x) => ymdAdd(x, -1)).map((x) => ({ d: x, v: m.merged[x]?.[f] != null ? Number(m.merged[x][f]) : null })); // totals end yesterday
  const scorePts = S.map((x) => ({ d: x, v: m.scoreOf(x)?.score ?? null }));

  let i = 0; const rise = () => ({ "--i": i++ });

  return (
    <div className="tfx wl">
      {toast && <div className="wl-toast" role="status">{toast}</div>}
      <header className="wl-head">
        <div><div className="tfx-eyebrow">Wellness</div><h2>{view === "today" ? (isToday ? "Ready for the day" : dayLabel(day)) : "Trends"}</h2><p>{view === "today" ? (isToday ? dayLabel(day) : "Tap Today to come back") : `Last ${range} days`}{connected.length ? " · " + connected.map((l) => PROVIDERS[l.provider].short).join(", ") : ""}</p></div>
        {isIOS() && data?.links?.some((l) => l.provider === "apple") && <button className="wl-iconbtn tfx-press" onClick={runAppleShortcut} aria-label="Sync Apple Watch now" title="Sync Apple Watch now"><Icon name="refreshCw" size={17} color="currentColor" /></button>}
        <button className="wl-iconbtn tfx-press" onClick={() => setSheet("devices")} aria-label="Devices"><Icon name="smartphone" size={18} color="currentColor" /></button>
      </header>
      <div className="ir-seg" role="tablist" aria-label="View">
        {[["today", "Day"], ["trends", "Trends"]].map(([k, l]) => <button key={k} role="tab" aria-selected={view === k} className={view === k ? "is-on" : ""} onClick={() => setView(k)}>{l}</button>)}
      </div>

      {view === "today" ? (<>
        <DayStrip days={strip} sel={day} onPick={setSel} />

        <section key={"hero" + day} className="tfx-card wl-hero wl-in" style={{ "--c": col, ...rise() }}>
          {!cal.done ? (
            <Dial value={(cal.days / CALIBRATION_MIN) * 100} color="#6aa7c8" animKey={day}>
              <span className="wl-dial-lbl">Learning your normal</span>
              <b className="tfx-num wl-score wl-cal">{cal.days}<small>/{CALIBRATION_MIN}</small></b>
              <span className="wl-dial-sub wl-cal-sub">days of data</span>
            </Dial>
          ) : (
          <Dial value={sc?.score ?? null} color={col} animKey={day}>
            <span className="wl-dial-lbl">Readiness</span>
            <HeroScore score={sc?.score ?? null} animKey={day} />
            <span className="wl-dial-sub">{sc ? sc.title : isToday ? "No data yet" : "No data"}</span>
          </Dial>
          )}
          {sc && <p className="wl-basis">Last night's sleep · recovery · yesterday's training</p>}
          {cal.early && sc && <span className="wl-early">Early read · day {cal.days} of {CALIBRATION_DAYS} · sharpens at {CALIBRATION_DAYS} days</span>}
          {!cal.done ? <p className="wl-tip">{cal.days === 0 ? "Wear your device every day (or do the morning check-in). Your readiness score starts after 7 days of data and sharpens by day 14." : `${CALIBRATION_MIN - cal.days} more day${CALIBRATION_MIN - cal.days === 1 ? "" : "s"} of data until your first readiness score. Keep wearing your device to sleep.`}</p> : sc ? <p className="wl-tip">{sc.tip}</p> : <p className="wl-tip">{isToday ? "Do the 20-second check-in or connect a device to get your score." : "Nothing was logged this day."}</p>}
          <div className="wl-srcs">
            {(sc?.sources || []).map((s) => <span key={s} className="wl-src">{PROVIDERS[s]?.short || s}</span>)}
            {sc?.provider != null && <span className="wl-src is-dim">{PROVIDERS[sc.basis]?.short || "Device"} score {Math.round(sc.provider)}</span>}
          </div>
          {isToday && (
            <div className="wl-hero-act">
              <button className={(checkedIn ? "tfx-btn-ghost" : "tfx-btn") + " tfx-press"} onClick={() => setSheet("checkin")}>{checkedIn ? "Update check-in" : "Morning check-in"}</button>
              {!connected.length && <button className="tfx-btn-ghost tfx-press" onClick={() => setSheet("devices")}>Connect a device</button>}
            </div>
          )}
        </section>

        <div className="wl-trio">
          {[
            { k: "sleep", c: "#8b7cf6", icon: "clock", label: "Sleep", val: fmtMin(d.sleep_min), unit: "", pct: d.sleep_min != null ? d.sleep_min / 480 : null,
              sub: d.sleep_score != null ? "Score " + d.sleep_score : d.sleep_min != null ? Math.round((d.sleep_min / 480) * 100) + "% of 8h" : "No data" },
            { k: "hrv", c: "#4cc38a", icon: "activity", label: "HRV", val: d.hrv_ms != null ? Math.round(d.hrv_ms) : "—", unit: "ms", pct: d.hrv_ms != null ? (hrvB ? Math.min(1, (d.hrv_ms / hrvB) * 0.6) : 0.6) : null,
              sub: pctVs(d.hrv_ms, hrvB) != null ? (pctVs(d.hrv_ms, hrvB) >= 0 ? "+" : "") + pctVs(d.hrv_ms, hrvB) + "% vs normal" : d.hrv_ms != null ? "Learning your normal" : "Needs a wearable" },
            { k: "rhr", c: "#e07a5f", icon: "heart", label: "Resting HR", val: d.rhr != null ? Math.round(d.rhr) : "—", unit: "bpm", pct: d.rhr != null ? (rhrB ? Math.min(1, Math.max(0.1, 0.6 - (d.rhr - rhrB) * 0.05)) : 0.6) : null,
              sub: d.rhr != null && rhrB ? (d.rhr - rhrB >= 0 ? "+" : "") + Math.round(d.rhr - rhrB) + " vs normal" : d.rhr != null ? "Learning your normal" : "Needs a wearable" },
          ].map((t) => (
            <div key={t.k} className="tfx-card wl-mini wl-in" style={{ "--c": t.c, ...rise() }}>
              <Ring pct={t.pct} color={t.c} animKey={day}><Icon name={t.icon} size={16} color="currentColor" /></Ring>
              <span>{t.label}</span><b className="tfx-num">{t.val}{t.unit && <em>{t.unit}</em>}</b>
              <small>{t.sub}</small>
            </div>
          ))}
        </div>

        {sc?.notes?.length > 0 && (
          <section className="tfx-card wl-card wl-in" style={rise()}>
            <div className="tfx-eyebrow">Insights</div>
            <ul className="wl-notes">{sc.notes.map((t, k) => <li key={k}>{t}</li>)}</ul>
          </section>
        )}

        {(d.deep_min != null || d.rem_min != null || d.bedtime || d.resp_rate != null || d.spo2 != null || d.wrist_temp != null || d.temp_dev != null) && (() => {
          const st = [["deep_min", "Deep", "is-deep"], ["rem_min", "REM", "is-rem"], ["light_min", "Core", "is-core"], ["awake_min", "Awake", "is-awake"]].filter(([f]) => d[f] != null);
          const tot = st.reduce((a, [f]) => a + Number(d[f]), 0) || 1;
          const tm = (t) => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: TZ });
          const wb = m.baseAt("wrist_temp", day), rrB = m.baseAt("resp_rate", day);
          const tdev = d.temp_dev != null ? Number(d.temp_dev) : d.wrist_temp != null && wb != null ? d.wrist_temp - wb : null;
          return (
            <section className="tfx-card wl-card wl-in" style={rise()}>
              <div className="wl-row"><div className="tfx-eyebrow">{isToday ? "Last night" : "Sleep"}</div>{d.bedtime && d.waketime && <span className="wl-fine tfx-num">{tm(d.bedtime)} → {tm(d.waketime)}</span>}</div>
              {st.length > 0 && (<>
                <div className="wl-stages" aria-label="Sleep stages">{st.map(([f, , c], k) => <i key={f} className={c} style={{ flexGrow: Number(d[f]) / tot, "--k": k }} />)}</div>
                <div className="wl-legend">{st.map(([f, l, c]) => <span key={f}><i className={c} />{l} <b className="tfx-num">{fmtMin(Number(d[f]))}</b></span>)}</div>
              </>)}
              {(d.resp_rate != null || d.spo2 != null || tdev != null) && (
                <div className="wl-stats is-3s">
                  {d.resp_rate != null && <div><b className="tfx-num">{Number(d.resp_rate).toFixed(1)}</b><small>breaths/min{rrB != null ? ` · ${d.resp_rate - rrB >= 0 ? "+" : ""}${(d.resp_rate - rrB).toFixed(1)}` : ""}</small></div>}
                  {d.spo2 != null && <div><b className="tfx-num">{Math.round(d.spo2)}%</b><small>blood oxygen</small></div>}
                  {tdev != null && <div><b className="tfx-num">{tdev >= 0 ? "+" : ""}{tdev.toFixed(1)}°</b><small>temp vs normal</small></div>}
                </div>
              )}
            </section>
          );
        })()}

        {isToday && ["active_kcal", "distance_mi", "steps", "exercise_min"].some((f) => d[f] != null) && (
          <section className="tfx-card wl-card wl-in" style={rise()}>
            <div className="wl-row"><div className="tfx-eyebrow">Today so far</div>{d.updated_at && <span className="wl-fine">as of {new Date(d.updated_at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: TZ })}</span>}</div>
            <div className="wl-stats is-4">
              <div><b className="tfx-num">{d.active_kcal != null ? Math.round(d.active_kcal).toLocaleString() : "—"}</b><small>active kcal</small></div>
              <div><b className="tfx-num">{d.distance_mi != null ? Number(d.distance_mi).toFixed(1) : "—"}</b><small>miles</small></div>
              <div><b className="tfx-num">{d.steps != null ? (d.steps >= 1000 ? (d.steps / 1000).toFixed(1) + "k" : Math.round(d.steps)) : "—"}</b><small>steps</small></div>
              <div><b className="tfx-num">{d.exercise_min != null ? Math.round(d.exercise_min) : "—"}</b><small>exercise min</small></div>
            </div>
          </section>
        )}

        {(() => {
          const yd = ymdAdd(day, -1), Y = m.merged[yd] || {};
          const yW = m.wkByDay[yd] || [];
          if (!["active_kcal", "distance_mi", "steps", "exercise_min"].some((f) => Y[f] != null) && !yW.length) return null;
          const kv = []; for (let k = 2; k <= 29; k++) { const x = m.merged[ymdAdd(day, -k)]?.active_kcal; if (x != null) kv.push(Number(x)); }
          const kcalAvg = kv.length >= 3 ? kv.reduce((a, b) => a + b, 0) / kv.length : null;
          return (
            <section className="tfx-card wl-card wl-in" style={rise()}>
              <div className="wl-row"><div className="tfx-eyebrow">{isToday ? "Yesterday" : "Day before"}</div><span className="wl-fine">{dayLabel(yd)}</span></div>
              <div className="wl-stats is-4">
                <div><b className="tfx-num">{Y.active_kcal != null ? Math.round(Y.active_kcal).toLocaleString() : "—"}</b><small>active kcal</small></div>
                <div><b className="tfx-num">{Y.distance_mi != null ? Number(Y.distance_mi).toFixed(1) : "—"}</b><small>miles</small></div>
                <div><b className="tfx-num">{Y.steps != null ? (Y.steps >= 1000 ? (Y.steps / 1000).toFixed(1) + "k" : Math.round(Y.steps)) : "—"}</b><small>steps</small></div>
                <div><b className="tfx-num">{Y.exercise_min != null ? Math.round(Y.exercise_min) : "—"}</b><small>exercise min</small></div>
              </div>
              {Y.active_kcal != null && kcalAvg && <p className="wl-line">{(() => { const p = pctVs(Y.active_kcal, kcalAvg); return p >= 15 ? `${p}% more active than your usual day. Refuel with extra carbs and protein.` : p <= -15 ? `${Math.abs(p)}% less active than your usual day.` : "A normal activity day for you."; })()}</p>}
              {yW.length > 0 && (
                <ul className="wl-wlist">
                  {yW.map((w, k) => (
                    <li key={k}><b>{w.sport || "Workout"}</b><span className="tfx-num">{[w.duration_min != null ? Math.round(w.duration_min) + " min" : null, w.distance_mi != null ? Number(w.distance_mi).toFixed(1) + " mi" : null, w.kcal != null ? w.kcal + " kcal" : null, w.avg_hr != null ? w.avg_hr + " bpm" : null].filter(Boolean).join(" · ")}</span></li>
                  ))}
                </ul>
              )}
            </section>
          );
        })()}

        {sc?.parts?.length > 0 && (
          <section className="tfx-card wl-card wl-in" style={rise()}>
            <div className="tfx-eyebrow">What's driving your score</div>
            <div className="wl-parts">
              {sc.parts.map((p) => (
                <div key={p.key} className="wl-part" style={{ "--c": p.score == null ? "var(--tx3)" : BAND[bandOf(p.score)], "--p": p.score == null ? 0 : p.score / 100 }}>
                  <div className="wl-part-top"><span>{p.label}</span><b className="tfx-num">{p.value}</b></div>
                  <div className="wl-bar"><i /></div>
                  <small>{p.note || (p.delta != null ? `${p.delta > 0 ? "+" : ""}${p.delta}${p.deltaUnit} vs your normal` : p.score >= 70 ? "Helping" : p.score >= 45 ? "Neutral" : "Holding you back")}</small>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="tfx-card wl-card wl-work wl-in" style={rise()}>
          <div className="wl-row"><div className="tfx-eyebrow">{wDay === day ? "Workout" : "Yesterday's workout"}</div><span className="wl-fine">{wDay === m.today ? "Today" : dayLabel(wDay)}</span></div>
          {sess && (
            <div className="wl-stats">
              <div><b className="tfx-num">{sess.sets}</b><small>sets</small></div>
              <div><b className="tfx-num">{sess.lifts.size}</b><small>lifts</small></div>
              <div><b className="tfx-num">{sess.vol >= 1000 ? (sess.vol / 1000).toFixed(1) + "k" : Math.round(sess.vol)}</b><small>lb moved</small></div>
            </div>
          )}
          {sess && avgVol > 0 && <p className="wl-line">{(() => { const p = pctVs(sess.vol, avgVol); return p >= 5 ? `${p}% more volume than your average session. Prioritize protein and sleep tonight.` : p <= -5 ? `${Math.abs(p)}% less volume than your average session.` : "Right in line with your usual session volume."; })()}</p>}
          {wk.map((w, k) => (
            <div key={k} className="wl-wk">
              <div className="wl-row"><b>{w.sport || "Workout"}</b><span className="wl-fine">{PROVIDERS[w.source]?.short}</span></div>
              <div className="wl-stats is-4">
                <div><b className="tfx-num">{w.duration_min != null ? Math.round(w.duration_min) : "—"}</b><small>min</small></div>
                {w.distance_mi != null
                  ? <div><b className="tfx-num">{Number(w.distance_mi).toFixed(1)}</b><small>miles</small></div>
                  : <div><b className="tfx-num">{w.max_hr ?? "—"}</b><small>max bpm</small></div>}
                <div><b className="tfx-num">{w.avg_hr ?? "—"}</b><small>avg bpm</small></div>
                <div><b className="tfx-num">{w.kcal ?? (w.strain != null ? Number(w.strain).toFixed(1) : "—")}</b><small>{w.kcal != null ? "kcal" : "strain"}</small></div>
              </div>
              {w.zones && (() => { const z = ["z1", "z2", "z3", "z4", "z5"].map((x) => Number(w.zones[x] || 0)); const t = z.reduce((a, b) => a + b, 0) || 1; return (
                <div className="wl-zones" aria-label="Heart rate zones">{z.map((v, j) => <i key={j} className={"is-z" + (j + 1)} style={{ flexGrow: v / t || 0.0001 }} title={`Zone ${j + 1}: ${Math.round(v)} min`} />)}</div>); })()}
            </div>
          ))}
          {watchDay && (<>
            <div className="wl-stats is-4">
              <div><b className="tfx-num">{Math.round(watchDay.exercise_min)}</b><small>exercise min</small></div>
              <div><b className="tfx-num">{watchDay.active_kcal != null ? Math.round(watchDay.active_kcal).toLocaleString() : "—"}</b><small>active kcal</small></div>
              <div><b className="tfx-num">{watchDay.distance_mi != null ? Number(watchDay.distance_mi).toFixed(1) : "—"}</b><small>miles</small></div>
              <div><b className="tfx-num">{watchDay.steps != null ? (watchDay.steps >= 1000 ? (watchDay.steps / 1000).toFixed(1) + "k" : Math.round(watchDay.steps)) : "—"}</b><small>steps</small></div>
            </div>
            <p className="wl-fine">From your {PROVIDERS[watchDay.from?.exercise_min]?.name || "watch"}. Log your lifts in the Iron Room to see sets and volume too.</p>
          </>)}
          {!sess && !wk.length && !watchDay && <p className="wl-empty">{isToday ? "No workout yesterday. Log your sets in the Iron Room and they show up here." : "No training logged this day or the day before."}</p>}
          {sess && !wk.length && !exOf(wDay) && <p className="wl-fine">Wear your watch during class to add heart rate and calories.</p>}
          {onNavigate && isToday && <button className="wl-linkbtn" onClick={() => onNavigate("prs")}>Open the Iron Room →</button>}
        </section>

        <section className="tfx-card wl-card wl-in" style={rise()}>
          <div className="wl-row"><div className="tfx-eyebrow">Training load</div>{acwr != null && <b className="tfx-num wl-acwr">{acwr.toFixed(2)}×</b>}</div>
          {acwr != null ? (<>
            <div className="wl-gauge" style={{ "--p": Math.min(1, acwr / 2) }}><span className="wl-sweet" /><i /></div>
            <div className="wl-axis"><span>Light</span><span>Sweet spot 0.8–1.3</span><span>Spike</span></div>
            <p className="wl-line">{acwr > 1.5 ? "A big jump from your usual. Spikes like this are when injuries happen, so keep intensity in check." : acwr > 1.3 ? "Building fast. Make sure sleep and food keep up." : acwr < 0.8 ? "Lighter than your usual week. Good for recovery; don't let it become a habit." : "Your last 7 days match your last 4 weeks. This is where you get better without breaking down."}</p>
          </>) : <p className="wl-empty">Compares your last 7 days of training with your last 4 weeks. Shows up after a couple of weeks of logged sessions.</p>}
        </section>
      </>) : (<>
        <div className="wl-range">
          {[7, 14, 30].map((n) => <button key={n} className={"tfx-chipbtn tfx-press" + (range === n ? " is-on" : "")} onClick={() => setRange(n)}>{n} days</button>)}
        </div>
        <p className="wl-fine wl-hint">Drag across a chart to see each day.</p>
        <Trend key={"r" + range} title="Readiness" unit="" points={scorePts} color="#4cc38a" />
        <Trend key={"h" + range} title="HRV" unit=" ms" points={pts("hrv_ms")} color="#4cc38a" baseline={m.baseAt("hrv_ms", m.today)} />
        <Trend key={"rh" + range} title="Resting heart rate" unit=" bpm" points={pts("rhr")} color="#e07a5f" goodUp={false} baseline={m.baseAt("rhr", m.today)} />
        <Trend key={"s" + range} title="Sleep" unit="" points={pts("sleep_min")} color="#8b7cf6" fmt={(v) => fmtMin(v)} baseline={480} />
        <Trend key={"v" + range} title="VO2 max" unit="" points={pts("vo2max")} color="#4cc38a" fmt={(v) => Number(v).toFixed(1)} />
        <Trend key={"k" + range} title="Active calories" unit=" kcal" points={ptsDone("active_kcal")} color="#e8863c" fmt={(v) => Math.round(v).toLocaleString()} />
        <Trend key={"d" + range} title="Distance" unit=" mi" points={ptsDone("distance_mi")} color="#5aa9e6" fmt={(v) => Number(v).toFixed(1)} />
        <Trend key={"st" + range} title="Steps" unit="" points={ptsDone("steps")} color="#e3b04b" fmt={(v) => (v >= 1000 ? (v / 1000).toFixed(1) + "k" : Math.round(v))} />
      </>)}

      <section className="tfx-card wl-card wl-devrow wl-in" style={rise()}>
        <div><div className="tfx-eyebrow">Devices</div><p className="wl-line">{connected.length ? connected.map((l) => PROVIDERS[l.provider].name).join(" · ") : `No wearable yet. ${works.join(", ")} work${works.length === 1 ? "s" : ""} here.`}</p></div>
        <button className="tfx-btn-ghost tfx-press" onClick={() => setSheet("devices")}>{connected.length ? "Manage" : "Connect"}</button>
      </section>

      {sheet === "checkin" && <CheckinSheet initial={m.merged[m.today]?.feel} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); setSel(m.today); setToast("Check-in saved"); load(); }} />}
      {sheet === "devices" && <DevicesSheet links={data.links} enabled={data.enabled} prefs={data.prefs} onClose={() => setSheet(null)} onChanged={load} />}
    </div>
  );
}

function HeroScore({ score, animKey }) {
  const v = useCountUp(score, animKey);
  return <b className="tfx-num wl-score">{score == null ? "—" : v}</b>;
}

export function WellnessHomeCard({ onOpen }) {
  const [s, setS] = useState(undefined);
  const [tick, setTick] = useState(0);
  const autoTried = useRef(false);
  useOnReturn(() => setTick((t) => t + 1));
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        let r = await fetch("/api/wellness?days=35");
        if (r.status === 401) { await new Promise((ok) => setTimeout(ok, 900)); r = await fetch("/api/wellness?days=35"); } // sign-in not attached yet on first load
        if (!r.ok) { if (live) setS(null); return; }
        const j = await r.json();
        const merged = mergeDaily(j.daily, j.prefs);
        const cal = calibration(merged, j.today);
        const sc = cal.done ? scoreDay(merged, loadByDate(j.prs, pickWorkouts(j.workouts, j.prefs), ymdOf, merged), j.today) : null;
        if (live) setS({ sc, cal, checked: !!merged[j.today]?.feel, devices: j.links.filter((l) => l.status !== "waiting").length });
        if (live && !autoTried.current) { autoTried.current = true; maybeAutoSync(j.links); }
        if (live) bgSync(j.links, () => setTick((t) => t + 1));
      } catch (e) { if (live) setS(null); }
    })();
    return () => { live = false; };
  }, [tick]);
  if (s === undefined) return null;
  const sc = s?.sc, cal = s?.cal, learning = cal && !cal.done;
  const col = sc ? BAND[sc.band] : learning ? "#6aa7c8" : "var(--tx3)";
  return (
    <button className="wl-home tfx-press" onClick={onOpen} style={{ "--c": col }}>
      <Ring pct={sc ? sc.score / 100 : learning ? cal.days / cal.min : null} color={col} size={58} stroke={6} animKey={sc ? sc.score : learning ? "l" + cal.days : "none"}><span className="wl-home-n tfx-num">{sc ? sc.score : learning ? cal.days : "—"}</span></Ring>
      <span className="wl-home-txt">
        <span>{learning ? "Learning your normal" : "Ready for the day"}</span>
        <b>{sc ? sc.title + (cal?.early ? " · early read" : "") : learning ? `Day ${cal.days} of ${cal.min}` : "How are you today?"}</b>
        <small>{sc ? sc.tip : learning ? "Your first readiness score comes after 7 days of data." : s?.devices ? "Needs sleep data: wear your watch to bed, or do the 20-second check-in." : "20-second check-in or connect your watch or ring."}</small>
      </span>
      <Icon name="chevronRight" size={18} color="currentColor" />
    </button>
  );
}

// "Your morning" — readiness (or how far along "learning your normal" is), last
// night's sleep and yesterday's training in one card. Shown on the habits
// screen so the morning log and the overnight data live together.
// onData({ sleepHours, sleepFrom }) lets the habits screen fill in sleep.
export function MorningBrief({ onOpenWellness, onData }) {
  const [j, setJ] = useState(undefined);
  const [tick, setTick] = useState(0);
  useOnReturn(() => setTick((t) => t + 1));
  useEffect(() => { const h = () => setTick((t) => t + 1); window.addEventListener("tf-wellness-updated", h); return () => window.removeEventListener("tf-wellness-updated", h); }, []);
  useEffect(() => {
    let live = true;
    fetch("/api/wellness?days=35").then((r) => (r.ok ? r.json() : null)).then((x) => {
      if (!live) return;
      setJ(x);
      if (x) bgSync(x.links, () => setTick((t) => t + 1));
    }).catch(() => live && setJ(null));
    return () => { live = false; };
  }, [tick]);
  const m = useMemo(() => {
    if (!j) return null;
    const merged = mergeDaily(j.daily, j.prefs);
    const workouts = pickWorkouts(j.workouts, j.prefs);
    const load = loadByDate(j.prs, workouts, ymdOf, merged);
    const cal = calibration(merged, j.today);
    const sc = cal.done ? scoreDay(merged, load, j.today) : null;
    const yd = ymdAdd(j.today, -1);
    const sess = j.prs.filter((r) => r.date === yd);
    let vol = 0; const lifts = new Set();
    sess.forEach((r) => { lifts.add(r.lift); const w = parseFloat(r.weight), rp = parseInt(r.reps, 10); if (w > 0 && rp > 0) vol += w * rp; });
    return { merged, cal, sc, today: j.today, yd, night: merged[j.today] || {}, Y: merged[yd] || {}, yW: workouts.filter((w) => ymdOf(w.start_at) === yd), sess: sess.length ? { sets: sess.length, lifts: lifts.size, vol } : null, devices: j.links.filter((l) => l.status !== "waiting").length };
  }, [j]);
  const sentRef = useRef(null);
  useEffect(() => {
    if (!m || !onData) return;
    const min = m.night.sleep_min;
    const key = min == null ? "none" : String(min);
    if (sentRef.current === key) return;
    sentRef.current = key;
    onData({ sleepHours: min != null ? Math.round((Number(min) / 60) * 2) / 2 : null, sleepFrom: PROVIDERS[m.night.from?.sleep_min]?.name || null });
  }, [m]);
  if (j === undefined) return <div className="tfx-card wl-skel is-short" />;
  if (!m) return null;
  const { cal, sc, night: n, Y, yW, sess } = m;
  const apple = (j.links || []).find((l) => l.provider === "apple" && l.status !== "waiting");
  const appleAt = apple?.last_sync_at ? new Date(apple.last_sync_at) : null;
  const appleStale = apple && (!appleAt || Date.now() - appleAt.getTime() > 30 * 60 * 1000);
  const col = sc ? BAND[sc.band] : "#6aa7c8";
  const hasNight = n.sleep_min != null || n.hrv_ms != null || n.rhr != null;
  const hasY = sess || yW.length || Y.active_kcal != null || Y.exercise_min != null || Y.steps != null;
  const k = (v) => (v >= 1000 ? (v / 1000).toFixed(1) + "k" : Math.round(v));
  return (
    <section className="tfx-card wl-brief" style={{ "--c": col }}>
      <button className="wl-brief-top tfx-press" onClick={onOpenWellness}>
        <Ring pct={sc ? sc.score / 100 : cal.days / cal.min} color={col} size={58} stroke={6} animKey={sc ? sc.score : "l" + cal.days}>
          <span className="wl-home-n tfx-num">{sc ? sc.score : cal.days}</span>
        </Ring>
        <span className="wl-home-txt">
          <span>{"Insights · " + (sc ? "ready for the day" + (cal.early ? " (early read)" : "") : "learning your normal")}</span>
          <b>{sc ? sc.title : `Day ${cal.days} of ${cal.min}`}</b>
          <small>{sc ? sc.tip : cal.days === 0 ? (m.devices ? "Wear your device to sleep. Your score starts after 7 days of data." : "Connect your watch or ring. Your score starts after 7 days of data.") : `${cal.min - cal.days} more day${cal.min - cal.days === 1 ? "" : "s"} until your first readiness score.`}</small>
        </span>
        <Icon name="chevronRight" size={18} color="currentColor" />
      </button>
      {apple && (
        <div className={"wl-brief-sync" + (appleStale ? " is-stale" : "")}>
          <span>Apple Watch · {appleAt ? (appleStale ? "last data " : "synced ") + appleAt.toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" }) : "no data yet"}</span>
          {appleStale && <button className="tfx-btn tfx-press" onClick={runAppleShortcut}><Icon name="refreshCw" size={14} color="currentColor" /> Sync now</button>}
        </div>
      )}
      <div className="wl-brief-grid">
        <div className="wl-brief-col">
          <div className="tfx-eyebrow">Last night</div>
          {hasNight ? (
            <div className="wl-brief-stats">
              <div><b className="tfx-num">{fmtMin(n.sleep_min)}</b><small>sleep</small></div>
              <div><b className="tfx-num">{n.hrv_ms != null ? Math.round(n.hrv_ms) : "—"}</b><small>HRV ms</small></div>
              <div><b className="tfx-num">{n.rhr != null ? Math.round(n.rhr) : "—"}</b><small>resting HR</small></div>
            </div>
          ) : <p className="wl-fine">No sleep data yet today.</p>}
        </div>
        <div className="wl-brief-col">
          <div className="tfx-eyebrow">Yesterday</div>
          {hasY ? (<>
            <div className="wl-brief-stats">
              {sess
                ? <><div><b className="tfx-num">{sess.sets}</b><small>sets</small></div><div><b className="tfx-num">{k(sess.vol)}</b><small>lb moved</small></div></>
                : <div><b className="tfx-num">{Y.exercise_min != null ? Math.round(Y.exercise_min) : "—"}</b><small>exercise min</small></div>}
              <div><b className="tfx-num">{Y.active_kcal != null ? k(Y.active_kcal) : "—"}</b><small>active kcal</small></div>
              <div><b className="tfx-num">{Y.distance_mi != null ? Number(Y.distance_mi).toFixed(1) : "—"}</b><small>miles</small></div>
            </div>
            {yW.length > 0 && <p className="wl-fine">{yW.map((w) => (w.sport || "Workout") + (w.duration_min != null ? " · " + Math.round(w.duration_min) + " min" : "")).join(", ")}</p>}
          </>) : <p className="wl-fine">No workout logged yesterday.</p>}
        </div>
      </div>
    </section>
  );
}

// While the Apple shortcut runs: a "Syncing your Apple Watch…" screen when the
// athlete lands back in the app, until the new data arrives (or it gives up).
export function AppleSyncOverlay() {
  const [st, setSt] = useState(null); // null | "syncing" | "done" | "failed"
  useEffect(() => {
    let timer = null, stopped = false;
    const check = async () => {
      let since = 0; try { since = Number(sessionStorage.getItem("tf_apple_syncing") || 0); } catch (e) {}
      if (!since || Date.now() - since > 3 * 60 * 1000) { setSt(null); return; }
      if (document.visibilityState !== "visible") return;
      setSt("syncing");
      const until = Date.now() + 25000;
      const poll = async () => {
        if (stopped) return;
        try {
          const r = await fetch("/api/wellness?days=7");
          const j = r.ok ? await r.json() : null;
          const a = j?.links?.find((l) => l.provider === "apple");
          if (a?.last_sync_at && new Date(a.last_sync_at).getTime() >= since - 5000) {
            try { sessionStorage.removeItem("tf_apple_syncing"); } catch (e) {}
            setSt("done"); hSuccess();
            window.dispatchEvent(new Event("tf-wellness-updated"));
            timer = setTimeout(() => setSt(null), 1400); return;
          }
        } catch (e) {}
        if (Date.now() > until) { try { sessionStorage.removeItem("tf_apple_syncing"); } catch (e) {} setSt("failed"); timer = setTimeout(() => setSt(null), 4000); return; }
        timer = setTimeout(poll, 1500);
      };
      poll();
    };
    check();
    const onVis = () => { if (document.visibilityState === "visible") { clearTimeout(timer); check(); } };
    document.addEventListener("visibilitychange", onVis);
    return () => { stopped = true; clearTimeout(timer); document.removeEventListener("visibilitychange", onVis); };
  }, []);
  if (!st) return null;
  return (
    <div className={"wl-syncov is-" + st} role="status" aria-live="polite">
      <div className="wl-syncov-card">
        {st === "syncing" && <span className="wl-syncov-spin" aria-hidden="true" />}
        {st === "done" && <span className="wl-syncov-ok" aria-hidden="true">✓</span>}
        <b>{st === "syncing" ? "Syncing your Apple Watch…" : st === "done" ? "Apple Watch synced" : "Sync didn't finish"}</b>
        <small>{st === "syncing" ? "Pulling today's and yesterday's activity" : st === "done" ? "Your insights are up to date" : "Tap Sync now on Insights to try again"}</small>
      </div>
    </div>
  );
}
