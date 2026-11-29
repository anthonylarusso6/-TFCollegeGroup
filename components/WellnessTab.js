import { useEffect, useMemo, useState } from "react";
import Icon from "./Icon";
import { smoothPath } from "../lib/chart";
import { PROVIDERS, mergeDaily, loadByDate, scoreDay, ymdAdd } from "../lib/readiness";

const TZ = "America/New_York";
const ymdOf = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
const fmtMin = (m) => (m == null ? "—" : `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, "0")}m`);
const dayLabel = (ymd) => new Date(ymd + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const BAND = { ready: "#4cc38a", steady: "#e3b04b", easy: "#e06a5a" };
const bandOf = (s) => (s >= 75 ? "ready" : s >= 55 ? "steady" : "easy");
const DEVICE_ORDER = ["apple", "garmin", "oura", "whoop", "ultrahuman"];

function Dial({ value, size = 228, stroke = 12, color, children }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, arc = 0.78; // 280° gauge
  const v = value == null ? 0 : Math.max(0, Math.min(100, value)) / 100;
  const rot = 90 + (360 * (1 - arc)) / 2;
  return (
    <div className="wl-dial" style={{ width: size, height: size, "--c": color }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <defs><linearGradient id={"wlg" + size} x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor={color} stopOpacity="0.55" /><stop offset="1" stopColor={color} /></linearGradient></defs>
        <g transform={`rotate(${rot} ${size / 2} ${size / 2})`}>
          <circle className="wl-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${c * arc} ${c}`} />
          {value != null && <circle className="wl-arc" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" strokeLinecap="round" stroke={`url(#wlg${size})`} strokeDasharray={`${c * arc * v} ${c}`} />}
        </g>
      </svg>
      <div className="wl-dial-in">{children}</div>
    </div>
  );
}

function Ring({ pct, color, size = 66, stroke = 6, children }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, v = pct == null ? 0 : Math.max(0, Math.min(1, pct));
  return (
    <div className="wl-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden="true">
        <circle className="wl-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" />
        {pct != null && <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" stroke={color} strokeLinecap="round" strokeDasharray={`${c * v} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />}
      </svg>
      <div className="wl-ring-in">{children}</div>
    </div>
  );
}

function Trend({ title, unit, points, color, fmt = (v) => Math.round(v), goodUp = true, baseline }) {
  const W = 320, H = 110, PX = 6, PY = 12;
  const vals = points.filter((p) => p.v != null);
  if (vals.length < 2) return (
    <section className="tfx-card wl-trend"><div className="wl-trend-top"><div><div className="tfx-eyebrow">{title}</div><b className="tfx-num">{vals.length ? fmt(vals[0].v) : "—"}<small>{unit}</small></b></div></div><p className="wl-empty">Not enough data yet. Keep it synced for a few days.</p></section>
  );
  const ys = vals.map((p) => p.v).concat(baseline != null ? [baseline] : []);
  let lo = Math.min(...ys), hi = Math.max(...ys); if (hi - lo < 1) { hi += 1; lo -= 1; } const pad = (hi - lo) * 0.15; lo -= pad; hi += pad;
  const X = (i) => PX + (i / (points.length - 1)) * (W - 2 * PX), Y = (v) => PY + (1 - (v - lo) / (hi - lo)) * (H - 2 * PY);
  const P = points.map((p, i) => (p.v == null ? null : { x: X(i), y: Y(p.v) })).filter(Boolean);
  const line = smoothPath(P);
  const area = `${line}L${P[P.length - 1].x.toFixed(1)},${H}L${P[0].x.toFixed(1)},${H}Z`;
  const last = vals[vals.length - 1].v, first = vals[0].v, diff = last - first;
  const up = diff >= 0, good = goodUp ? up : !up;
  const gid = "wlt" + title.replace(/\W/g, "");
  return (
    <section className="tfx-card wl-trend" style={{ "--c": color }}>
      <div className="wl-trend-top">
        <div><div className="tfx-eyebrow">{title}</div><b className="tfx-num">{fmt(last)}<small>{unit}</small></b></div>
        {Math.abs(diff) > 0.01 && <span className={"wl-chip " + (good ? "is-good" : "is-bad")}>{up ? "▲" : "▼"} {fmt(Math.abs(diff))}{unit} over {points.length} days</span>}
      </div>
      <svg className="wl-chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity="0.32" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
        {baseline != null && <line x1="0" x2={W} y1={Y(baseline)} y2={Y(baseline)} className="wl-base" />}
        <path d={area} fill={`url(#${gid})`} />
        <path d={line} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        <circle cx={P[P.length - 1].x} cy={P[P.length - 1].y} r="3.6" fill={color} />
      </svg>
      <div className="wl-axis"><span>{dayLabel(points[0].d)}</span>{baseline != null && <span>- - your normal</span>}<span>{dayLabel(points[points.length - 1].d)}</span></div>
    </section>
  );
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

function DevicesSheet({ links, enabled, onClose, onChanged }) {
  const [apple, setApple] = useState(null), [busy, setBusy] = useState(""), [msg, setMsg] = useState(""), [copied, setCopied] = useState(false);
  const [uh, setUh] = useState(false), [uhEmail, setUhEmail] = useState("");
  const linkOf = (p) => links.find((l) => l.provider === p);
  const post = async (body) => {
    const r = await fetch("/api/wellness", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error === "not_configured" ? "This one isn't switched on yet. Coach Ant is setting it up." : j.error === "email_required" ? "Enter the email on your Ultrahuman account." : r.status === 401 ? "Sign out and back in, then try again." : "Something went wrong. Try again.");
    return j;
  };
  const openApple = async (reset) => { setUh(false); setBusy("apple"); setMsg(""); try { const j = await post({ action: reset ? "apple-reset" : "apple" }); setApple(j.uploadUrl); onChanged(); } catch (e) { setMsg(e.message); } setBusy(""); };
  const connect = async (p) => { if (p === "ultrahuman" && !uh) { setUh(true); setApple(null); return; } setBusy(p); setMsg(""); try { const j = await post({ action: "connect", provider: p, email: p === "ultrahuman" ? uhEmail : undefined }); if (p === "ultrahuman") setUh(false); if (j.url) { try { sessionStorage.setItem("tf_wellness_return", "1"); } catch (e) {} window.location.href = j.url; } else onChanged(); } catch (e) { setMsg(e.message); } setBusy(""); };
  const disconnect = async (p) => { if (!window.confirm(`Disconnect ${PROVIDERS[p].name}? Data already synced stays.`)) return; setBusy(p); try { await post({ action: "disconnect", provider: p }); if (p === "apple") setApple(null); onChanged(); } catch (e) { setMsg(e.message); } setBusy(""); };
  const copy = async () => { try { await navigator.clipboard.writeText(apple); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch (e) {} };
  const appleLink = linkOf("apple");
  return (
    <div className="cs-scrim is-sheet" onClick={onClose}>
      <div className="cs-sheet wl-sheet" role="dialog" aria-label="Connect a device" onClick={(e) => e.stopPropagation()}>
        <div className="cs-grab" aria-hidden="true" />
        <div className="wl-sheet-head"><div><div className="tfx-eyebrow">Devices</div><h3>Connect your wearable</h3></div><button className="cs-x tfx-press" onClick={onClose} aria-label="Close">✕</button></div>
        <p className="wl-sub">Only you and your coaches can see your data. Disconnect any time.</p>
        <div className="wl-devs">
          {DEVICE_ORDER.filter((p) => p !== "garmin" || enabled?.garmin).map((p) => {
            const l = linkOf(p), on = l && l.status !== "waiting";
            const avail = enabled?.[p];
            return (
              <div key={p} className={"wl-dev" + (on ? " is-on" : "")}>
                <span className={"wl-dev-ic is-" + p} aria-hidden="true">{PROVIDERS[p].short.slice(0, 1)}</span>
                <div className="wl-dev-txt">
                  <b>{PROVIDERS[p].name}</b>
                  <small>{l?.status === "reconnect" ? "Needs reconnecting" : on ? (l.last_sync_at ? "Synced " + new Date(l.last_sync_at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Connected") : l?.status === "waiting" ? "Waiting for first upload" : avail ? "Not connected" : "Coming soon"}</small>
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
            <ol>
              <li>In the Ultrahuman app, go to <b>Profile → Settings → Partner ID</b>.</li>
              <li>Enter the code <b className="tfx-num">{enabled?.ultrahumanCode || "from Coach Ant"}</b> and save.</li>
              <li>Type the email on your Ultrahuman account below.</li>
            </ol>
            <input className="tfx-field wl-email" type="email" inputMode="email" autoComplete="email" placeholder="you@example.com" value={uhEmail} onChange={(e) => setUhEmail(e.target.value)} aria-label="Ultrahuman account email" />
            <div className="wl-row-btns">
              <button className="tfx-btn tfx-press" disabled={busy === "ultrahuman"} onClick={() => connect("ultrahuman")}>{busy === "ultrahuman" ? "Connecting…" : "Connect Ultrahuman"}</button>
              <button className="tfx-btn-ghost tfx-press" onClick={() => setUh(false)}>Cancel</button>
            </div>
          </section>
        )}
        {apple && (
          <section className="wl-apple">
            <div className="tfx-eyebrow">Apple Watch · free, takes 2 minutes</div>
            <p>Apple doesn't let websites read Health, so a free Shortcut on your iPhone sends your sleep, HRV and resting heart rate here every morning.</p>
            <ol>
              <li>Tap <b>Copy</b> to copy your private link.</li>
              <li>{enabled?.appleShortcut
                ? <><a className="wl-linkbtn" href={enabled.appleShortcut} target="_blank" rel="noreferrer">Get the TF Health Sync shortcut</a>, tap <b>Add Shortcut</b>, and paste your link when it asks.</>
                : <>Get the <b>TF Health Sync</b> shortcut from Coach Ant, tap <b>Add Shortcut</b>, and paste your link when it asks.</>}</li>
              <li>Run it once and tap <b>Allow</b> so it can read Health.</li>
              <li>In Shortcuts → <b>Automation</b> → <b>+</b> → <b>Alarm</b> → <b>Is Stopped</b>, choose <b>Run Immediately</b> and pick TF Health Sync. Now it runs every morning when you turn off your alarm.</li>
            </ol>
            <div className="wl-url"><code>{apple}</code><button className="tfx-btn tfx-press" onClick={copy}>{copied ? "Copied" : "Copy"}</button></div>
            <p className="wl-fine">Wear your watch to sleep. Already use Health Auto Export? Paste the same link into a REST API automation there.</p>
            <p className="wl-fine">This link is private to you. Anyone with it can add data to your account. <button className="wl-linkbtn" onClick={() => openApple(true)}>Make a new link</button>{appleLink && <> · <button className="wl-linkbtn" onClick={() => disconnect("apple")}>Disconnect</button></>}</p>
          </section>
        )}
      </div>
    </div>
  );
}

export default function WellnessTab({ athleteId, notice, onNavigate }) {
  const [data, setData] = useState(null), [err, setErr] = useState(""), [view, setView] = useState("today"), [range, setRange] = useState(14);
  const [sheet, setSheet] = useState(null), [toast, setToast] = useState(notice || "");
  const load = async () => {
    setErr("");
    try {
      const r = await fetch("/api/wellness?days=60");
      if (r.status === 401) { setErr("Sign out and back in to see your wellness data."); return; }
      if (!r.ok) throw new Error();
      setData(await r.json());
    } catch (e) { setErr("Couldn't load your wellness data. Pull down to retry."); }
  };
  useEffect(() => { load(); }, [athleteId]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 4000); return () => clearTimeout(t); }, [toast]);

  const m = useMemo(() => {
    if (!data) return null;
    const merged = mergeDaily(data.daily);
    const load = loadByDate(data.prs, data.workouts, ymdOf);
    const today = data.today;
    const sc = scoreDay(merged, load, today);
    const last = sc || (() => { for (let i = 1; i <= 7; i++) { const s = scoreDay(merged, load, ymdAdd(today, -i)); if (s) return s; } return null; })();
    const series = (n) => Array.from({ length: n }, (_, i) => ymdAdd(today, -(n - 1 - i)));
    const base = (f) => { const v = []; for (let i = 1; i <= 28; i++) { const d = merged[ymdAdd(today, -i)]; if (d && d[f] != null) v.push(d[f]); } if (v.length < 3) return null; v.sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; };
    // Workout insight: today's lifting vs your recent sessions
    const sessions = {};
    data.prs.forEach((r) => { const s = (sessions[r.date] = sessions[r.date] || { sets: 0, vol: 0, lifts: new Set() }); s.sets++; s.lifts.add(r.lift); const w = parseFloat(r.weight), rp = parseInt(r.reps, 10); if (w > 0 && rp > 0) s.vol += w * rp; });
    const sessDates = Object.keys(sessions).sort();
    // Focus on the most recent training day, whether it has logged sets, a wearable workout, or both.
    const wkDates = data.workouts.map((w) => ymdOf(w.start_at)).sort();
    const lastSessDate = [sessDates[sessDates.length - 1], wkDates[wkDates.length - 1]].filter(Boolean).sort().pop() || null;
    const prev = sessDates.filter((d) => d !== lastSessDate).slice(-8).map((d) => sessions[d]);
    const avgSets = prev.length ? prev.reduce((a, s) => a + s.sets, 0) / prev.length : null;
    const avgVol = prev.length ? prev.reduce((a, s) => a + s.vol, 0) / prev.length : null;
    const wk = lastSessDate ? data.workouts.filter((w) => ymdOf(w.start_at) === lastSessDate) : [];
    let acute = 0, chronic = 0; for (let i = 0; i < 28; i++) { const v = load[ymdAdd(today, -i)] || 0; if (i < 7) acute += v; chronic += v; }
    const acwr = chronic >= 8 ? (acute / 7) / (chronic / 28) : null;
    const checkedIn = !!merged[today]?.feel;
    return { merged, load, today, sc, last, series, base, sessions, lastSessDate, avgSets, avgVol, wk, acwr, checkedIn };
  }, [data]);

  if (err) return <div className="tfx wl"><div className="ir-err">{err}</div><button className="tfx-btn-ghost tfx-press" onClick={load}>Try again</button></div>;
  if (!data || !m) return <div className="tfx wl"><div className="tfx-card wl-skel" /><div className="tfx-card wl-skel is-short" /></div>;

  const show = m.sc || m.last;
  const isOld = !m.sc && m.last;
  const col = show ? BAND[show.band] : "var(--tx3)";
  const d = show?.day || m.merged[m.today] || {};
  const connected = data.links.filter((l) => l.status !== "waiting");
  const hrvB = m.base("hrv_ms"), rhrB = m.base("rhr");
  const sess = m.lastSessDate ? m.sessions[m.lastSessDate] : null;
  const pctVs = (a, b) => (a != null && b ? Math.round(((a - b) / b) * 100) : null);

  const S = m.series(range);
  const pts = (f) => S.map((dd) => ({ d: dd, v: m.merged[dd]?.[f] ?? null }));
  // Daily totals (calories, miles, steps) end yesterday: today isn't over yet.
  const ptsDone = (f) => S.map((dd) => ymdAdd(dd, -1)).map((dd) => ({ d: dd, v: m.merged[dd]?.[f] ?? null }));
  const scorePts = S.map((dd) => ({ d: dd, v: scoreDay(m.merged, m.load, dd)?.score ?? null }));

  return (
    <div className="tfx wl">
      {toast && <div className="wl-toast" role="status">{toast}</div>}
      <header className="wl-head">
        <div><div className="tfx-eyebrow">Wellness</div><h2>{view === "today" ? "Ready for the day" : "Trends"}</h2><p>{dayLabel(m.today)}{connected.length ? " · " + connected.map((l) => PROVIDERS[l.provider].short).join(", ") : ""}</p></div>
        <button className="wl-iconbtn tfx-press" onClick={() => setSheet("devices")} aria-label="Devices"><Icon name="smartphone" size={18} color="currentColor" /></button>
      </header>
      <div className="ir-seg" role="tablist" aria-label="View">
        {[["today", "Today"], ["trends", "Trends"]].map(([k, l]) => <button key={k} role="tab" aria-selected={view === k} className={view === k ? "is-on" : ""} onClick={() => setView(k)}>{l}</button>)}
      </div>

      {view === "today" ? (<>
        <section className="tfx-card wl-hero" style={{ "--c": col }}>
          <Dial value={show?.score ?? null} color={col}>
            <span className="wl-dial-lbl">Readiness</span>
            <b className="tfx-num wl-score">{show ? show.score : "—"}</b>
            <span className="wl-dial-sub">{show ? show.title : "No data yet"}</span>
          </Dial>
          {show ? <p className="wl-tip">{show.tip}</p> : <p className="wl-tip">Do the 20-second check-in or connect a device to get your first score.</p>}
          {isOld && <p className="wl-fine">From {dayLabel(show.date)}. Check in or sync to update today.</p>}
          <div className="wl-srcs">
            {(show?.sources || []).map((s) => <span key={s} className="wl-src">{PROVIDERS[s]?.short || s}</span>)}
            {show?.provider != null && <span className="wl-src is-dim">{PROVIDERS[show.basis]?.short || "Device"} score {Math.round(show.provider)}</span>}
          </div>
          <div className="wl-hero-act">
            {!m.checkedIn && <button className="tfx-btn tfx-press" onClick={() => setSheet("checkin")}>Morning check-in</button>}
            {m.checkedIn && <button className="tfx-btn-ghost tfx-press" onClick={() => setSheet("checkin")}>Update check-in</button>}
            {!connected.length && <button className="tfx-btn-ghost tfx-press" onClick={() => setSheet("devices")}>Connect a device</button>}
          </div>
        </section>

        <div className="wl-trio">
          <div className="tfx-card wl-mini" style={{ "--c": "#8b7cf6" }}>
            <Ring pct={d.sleep_min != null ? d.sleep_min / 480 : null} color="#8b7cf6"><Icon name="clock" size={16} color="currentColor" /></Ring>
            <span>Sleep</span><b className="tfx-num">{fmtMin(d.sleep_min)}</b>
            <small>{d.sleep_score != null ? "Score " + d.sleep_score : d.sleep_min != null ? Math.round((d.sleep_min / 480) * 100) + "% of 8h" : "No data"}</small>
          </div>
          <div className="tfx-card wl-mini" style={{ "--c": "#4cc38a" }}>
            <Ring pct={d.hrv_ms != null && hrvB ? Math.min(1, (d.hrv_ms / hrvB) * 0.6) : d.hrv_ms != null ? 0.6 : null} color="#4cc38a"><Icon name="activity" size={16} color="currentColor" /></Ring>
            <span>HRV</span><b className="tfx-num">{d.hrv_ms != null ? Math.round(d.hrv_ms) : "—"}<em>ms</em></b>
            <small>{pctVs(d.hrv_ms, hrvB) != null ? (pctVs(d.hrv_ms, hrvB) >= 0 ? "+" : "") + pctVs(d.hrv_ms, hrvB) + "% vs normal" : d.hrv_ms != null ? "Learning your normal" : "Needs a wearable"}</small>
          </div>
          <div className="tfx-card wl-mini" style={{ "--c": "#e07a5f" }}>
            <Ring pct={d.rhr != null && rhrB ? Math.min(1, Math.max(0.1, 0.6 - (d.rhr - rhrB) * 0.05)) : d.rhr != null ? 0.6 : null} color="#e07a5f"><Icon name="heart" size={16} color="currentColor" /></Ring>
            <span>Resting HR</span><b className="tfx-num">{d.rhr != null ? Math.round(d.rhr) : "—"}<em>bpm</em></b>
            <small>{d.rhr != null && rhrB ? (d.rhr - rhrB >= 0 ? "+" : "") + Math.round(d.rhr - rhrB) + " vs normal" : d.rhr != null ? "Learning your normal" : "Needs a wearable"}</small>
          </div>
        </div>

        {(d.deep_min != null || d.rem_min != null || d.bedtime || d.resp_rate != null || d.spo2 != null || d.wrist_temp != null) && (() => {
          const st = [["deep_min", "Deep", "is-deep"], ["rem_min", "REM", "is-rem"], ["light_min", "Core", "is-core"], ["awake_min", "Awake", "is-awake"]].filter(([f]) => d[f] != null);
          const tot = st.reduce((a, [f]) => a + d[f], 0) || 1;
          const tm = (t) => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: TZ });
          const wb = m.base("wrist_temp"), rrB = m.base("resp_rate");
          const tdev = d.temp_dev != null ? d.temp_dev : d.wrist_temp != null && wb != null ? d.wrist_temp - wb : null;
          return (
            <section className="tfx-card wl-card">
              <div className="wl-row"><div className="tfx-eyebrow">Last night</div>{d.bedtime && d.waketime && <span className="wl-fine tfx-num">{tm(d.bedtime)} → {tm(d.waketime)}</span>}</div>
              {st.length > 0 && (<>
                <div className="wl-stages" aria-label="Sleep stages">{st.map(([f, , c]) => <i key={f} className={c} style={{ flexGrow: d[f] / tot }} />)}</div>
                <div className="wl-legend">{st.map(([f, l, c]) => <span key={f}><i className={c} />{l} <b className="tfx-num">{fmtMin(d[f])}</b></span>)}</div>
              </>)}
              {(d.resp_rate != null || d.spo2 != null || tdev != null) && (
                <div className="wl-stats is-3s">
                  {d.resp_rate != null && <div><b className="tfx-num">{Number(d.resp_rate).toFixed(1)}</b><small>breaths/min{rrB != null ? ` · ${d.resp_rate - rrB >= 0 ? "+" : ""}${(d.resp_rate - rrB).toFixed(1)}` : ""}</small></div>}
                  {d.spo2 != null && <div><b className="tfx-num">{Math.round(d.spo2)}%</b><small>blood oxygen</small></div>}
                  {tdev != null && <div><b className="tfx-num">{tdev >= 0 ? "+" : ""}{Number(tdev).toFixed(1)}°</b><small>temp vs normal</small></div>}
                </div>
              )}
            </section>
          );
        })()}

        {(() => {
          const yd = ymdAdd(m.today, -1), Y = m.merged[yd] || {};
          const yW = data.workouts.filter((w) => ymdOf(w.start_at) === yd);
          const has = ["active_kcal", "distance_mi", "steps", "exercise_min"].some((f) => Y[f] != null) || yW.length;
          if (!has) return null;
          const kcalAvg = (() => { const v = []; for (let i = 2; i <= 29; i++) { const x = m.merged[ymdAdd(m.today, -i)]?.active_kcal; if (x != null) v.push(x); } return v.length >= 3 ? v.reduce((a, b) => a + b, 0) / v.length : null; })();
          return (
            <section className="tfx-card wl-card">
              <div className="wl-row"><div className="tfx-eyebrow">Yesterday</div><span className="wl-fine">{dayLabel(yd)}</span></div>
              <div className="wl-stats is-4">
                <div><b className="tfx-num">{Y.active_kcal != null ? Math.round(Y.active_kcal).toLocaleString() : "—"}</b><small>active kcal</small></div>
                <div><b className="tfx-num">{Y.distance_mi != null ? Number(Y.distance_mi).toFixed(1) : "—"}</b><small>miles</small></div>
                <div><b className="tfx-num">{Y.steps != null ? (Y.steps >= 1000 ? (Y.steps / 1000).toFixed(1) + "k" : Math.round(Y.steps)) : "—"}</b><small>steps</small></div>
                <div><b className="tfx-num">{Y.exercise_min != null ? Math.round(Y.exercise_min) : "—"}</b><small>exercise min</small></div>
              </div>
              {Y.active_kcal != null && kcalAvg && <p className="wl-line">{(() => { const p = pctVs(Y.active_kcal, kcalAvg); return p >= 15 ? `You burned ${p}% more than your usual day. Refuel with extra carbs and protein today.` : p <= -15 ? `${Math.abs(p)}% less active than your usual day.` : "A normal activity day for you."; })()}</p>}
              {yW.length > 0 && (
                <ul className="wl-wlist">
                  {yW.map((w, i) => (
                    <li key={i}><b>{w.sport || "Workout"}</b><span className="tfx-num">{[w.duration_min != null ? Math.round(w.duration_min) + " min" : null, w.distance_mi != null ? Number(w.distance_mi).toFixed(1) + " mi" : null, w.kcal != null ? w.kcal + " kcal" : null, w.avg_hr != null ? w.avg_hr + " bpm" : null].filter(Boolean).join(" · ")}</span></li>
                  ))}
                </ul>
              )}
            </section>
          );
        })()}

        {show?.notes?.length > 0 && (
          <section className="tfx-card wl-card">
            <div className="tfx-eyebrow">Insights</div>
            <ul className="wl-notes">{show.notes.map((t, i) => <li key={i}>{t}</li>)}</ul>
          </section>
        )}

        {show?.parts?.length > 0 && (
          <section className="tfx-card wl-card">
            <div className="tfx-eyebrow">What's driving your score</div>
            <div className="wl-parts">
              {show.parts.map((p) => (
                <div key={p.key} className="wl-part" style={{ "--c": p.score == null ? "var(--tx3)" : BAND[bandOf(p.score)], "--p": p.score == null ? 0 : p.score / 100 }}>
                  <div className="wl-part-top"><span>{p.label}</span><b className="tfx-num">{p.value}</b></div>
                  <div className="wl-bar"><i /></div>
                  <small>{p.note || (p.delta != null ? `${p.delta > 0 ? "+" : ""}${p.delta}${p.deltaUnit} vs your normal` : p.score >= 70 ? "Helping" : p.score >= 45 ? "Neutral" : "Holding you back")}</small>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="tfx-card wl-card wl-work">
          <div className="wl-row"><div className="tfx-eyebrow">Workout insights</div>{m.lastSessDate && <span className="wl-fine">{m.lastSessDate === m.today ? "Today" : dayLabel(m.lastSessDate)}</span>}</div>
          {sess ? (
            <div className="wl-stats">
              <div><b className="tfx-num">{sess.sets}</b><small>sets</small></div>
              <div><b className="tfx-num">{sess.lifts.size}</b><small>lifts</small></div>
              <div><b className="tfx-num">{sess.vol >= 1000 ? (sess.vol / 1000).toFixed(1) + "k" : Math.round(sess.vol)}</b><small>lb moved</small></div>
            </div>
          ) : m.wk.length ? null : <p className="wl-empty">Log your sets in the Iron Room to see session insights here.</p>}
          {sess && m.avgVol > 0 && <p className="wl-line">{(() => { const p = pctVs(sess.vol, m.avgVol); return p == null ? null : p >= 5 ? `${p}% more volume than your average session. Big day — prioritize protein and sleep tonight.` : p <= -5 ? `${Math.abs(p)}% less volume than your average session.` : "Right in line with your usual session volume."; })()}</p>}
          {m.wk.map((w, i) => (
            <div key={i} className="wl-wk">
              <div className="wl-row"><b>{w.sport || "Workout"}</b><span className="wl-fine">{PROVIDERS[w.source]?.short}</span></div>
              <div className="wl-stats is-4">
                <div><b className="tfx-num">{w.duration_min != null ? Math.round(w.duration_min) : "—"}</b><small>min</small></div>
                {w.distance_mi != null
                  ? <div><b className="tfx-num">{Number(w.distance_mi).toFixed(1)}</b><small>miles</small></div>
                  : <div><b className="tfx-num">{w.max_hr ?? "—"}</b><small>max bpm</small></div>}
                <div><b className="tfx-num">{w.avg_hr ?? "—"}</b><small>avg bpm</small></div>
                <div><b className="tfx-num">{w.kcal ?? (w.strain != null ? Number(w.strain).toFixed(1) : "—")}</b><small>{w.kcal != null ? "kcal" : "strain"}</small></div>
              </div>
              {w.zones && (() => { const z = ["z1", "z2", "z3", "z4", "z5"].map((k) => Number(w.zones[k] || 0)); const t = z.reduce((a, b) => a + b, 0) || 1; return (
                <div className="wl-zones" aria-label="Heart rate zones">{z.map((v, j) => <i key={j} className={"is-z" + (j + 1)} style={{ flexGrow: v / t || 0.0001 }} title={`Zone ${j + 1}: ${Math.round(v)} min`} />)}</div>); })()}
            </div>
          ))}
          {sess && !m.wk.length && <p className="wl-fine">Wear your watch or ring during class to add heart rate and calories here.</p>}
          {onNavigate && <button className="wl-linkbtn" onClick={() => onNavigate("prs")}>Open the Iron Room →</button>}
        </section>

        <section className="tfx-card wl-card">
          <div className="wl-row"><div className="tfx-eyebrow">Training load</div>{m.acwr != null && <b className="tfx-num wl-acwr">{m.acwr.toFixed(2)}×</b>}</div>
          {m.acwr != null ? (<>
            <div className="wl-gauge" style={{ "--p": Math.min(1, m.acwr / 2) }}><span className="wl-sweet" /><i /></div>
            <div className="wl-axis"><span>Light</span><span>Sweet spot 0.8–1.3</span><span>Spike</span></div>
            <p className="wl-line">{m.acwr > 1.5 ? "This week is a big jump from your usual. Spikes like this are when injuries happen — keep intensity in check." : m.acwr > 1.3 ? "Building fast. Make sure sleep and food keep up." : m.acwr < 0.8 ? "Lighter than your usual week. Good for recovery; don't let it become a habit." : "Your last 7 days match your last 4 weeks. This is where you get better without breaking down."}</p>
          </>) : <p className="wl-empty">Compares your last 7 days of training to your last 4 weeks. Shows up after a couple of weeks of logged sessions.</p>}
        </section>
      </>) : (<>
        <div className="wl-range">
          {[7, 14, 30].map((n) => <button key={n} className={"tfx-chipbtn tfx-press" + (range === n ? " is-on" : "")} onClick={() => setRange(n)}>{n} days</button>)}
        </div>
        <Trend title="Readiness" unit="" points={scorePts} color="#4cc38a" />
        <Trend title="HRV" unit=" ms" points={pts("hrv_ms")} color="#4cc38a" baseline={hrvB} />
        <Trend title="Resting heart rate" unit=" bpm" points={pts("rhr")} color="#e07a5f" goodUp={false} baseline={rhrB} />
        <Trend title="Sleep" unit="" points={pts("sleep_min")} color="#8b7cf6" fmt={(v) => fmtMin(v)} baseline={480} />
        <Trend title="VO2 max" unit="" points={pts("vo2max")} color="#4cc38a" fmt={(v) => Number(v).toFixed(1)} />
        <Trend title="Active calories" unit=" kcal" points={ptsDone("active_kcal")} color="#e8863c" fmt={(v) => Math.round(v).toLocaleString()} />
        <Trend title="Distance" unit=" mi" points={ptsDone("distance_mi")} color="#5aa9e6" fmt={(v) => Number(v).toFixed(1)} />
        <Trend title="Steps" unit="" points={ptsDone("steps")} color="#e3b04b" fmt={(v) => (v >= 1000 ? (v / 1000).toFixed(1) + "k" : Math.round(v))} />
      </>)}

      <section className="tfx-card wl-card wl-devrow">
        <div><div className="tfx-eyebrow">Devices</div><p className="wl-line">{connected.length ? connected.map((l) => PROVIDERS[l.provider].name).join(" · ") : "No wearable yet. Apple Watch, Garmin, Oura, WHOOP and Ultrahuman work here."}</p></div>
        <button className="tfx-btn-ghost tfx-press" onClick={() => setSheet("devices")}>{connected.length ? "Manage" : "Connect"}</button>
      </section>

      {sheet === "checkin" && <CheckinSheet initial={m.merged[m.today]?.feel} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); setToast("Check-in saved"); load(); }} />}
      {sheet === "devices" && <DevicesSheet links={data.links} enabled={data.enabled} onClose={() => setSheet(null)} onChanged={load} />}
    </div>
  );
}

// Compact "Ready for the day" card for the athlete home screen.
export function WellnessHomeCard({ onOpen }) {
  const [s, setS] = useState(undefined);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const r = await fetch("/api/wellness?days=35");
        if (!r.ok) { if (live) setS(null); return; }
        const j = await r.json();
        const merged = mergeDaily(j.daily);
        const sc = scoreDay(merged, loadByDate(j.prs, j.workouts, ymdOf), j.today);
        if (live) setS({ sc, checked: !!merged[j.today]?.feel, devices: j.links.filter((l) => l.status !== "waiting").length });
      } catch (e) { if (live) setS(null); }
    })();
    return () => { live = false; };
  }, []);
  if (s === undefined) return null;
  const sc = s?.sc, col = sc ? BAND[sc.band] : "var(--tx3)";
  return (
    <button className="wl-home tfx-press" onClick={onOpen} style={{ "--c": col }}>
      <Ring pct={sc ? sc.score / 100 : null} color={col} size={58} stroke={6}><span className="wl-home-n tfx-num">{sc ? sc.score : "—"}</span></Ring>
      <span className="wl-home-txt">
        <span>Ready for the day</span>
        <b>{sc ? sc.title : "How are you today?"}</b>
        <small>{sc ? sc.tip : s?.devices ? "Waiting on your device to sync." : "20-second check-in or connect your watch or ring."}</small>
      </span>
      <Icon name="chevronRight" size={18} color="currentColor" />
    </button>
  );
}
