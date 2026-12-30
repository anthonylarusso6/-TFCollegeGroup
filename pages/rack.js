import { useState, useEffect, useRef, useMemo } from "react";
import Head from "next/head";
import { supabase } from "../lib/supabase";
import { setMood, pulseMood } from "../lib/ambient";
import { hSuccess, hTap, hError } from "../lib/haptics";
import { GROUP_COLORS, BRACELETS, getTier } from "../lib/teams";
import Icon from "../components/Icon";
import SpeedMeter from "../components/SpeedMeter";
import { fetchAll } from "../lib/fetchAll";
import { isNewPR, DAYS, DAY_LABELS, TIERS, KB_COLORS, MB_WEIGHTS, epley, isVert, loadProgram, parseSets, todayET, weekdayET, setsFor, isTopSetLift, heaviest, weightPresets, centerPreset, velocityTarget, normVel } from "../lib/lifting";

// ─────────────────────────────────────────────────────────────────────
// RACK STATION — a shared screen at the rack (built to sit in split view
// next to Vitruve). Pick your team → tap your name → log each set.
// Every set is a pr_log row with set_num, so it shows up on the athlete's
// phone in the Iron Room too.
// ─────────────────────────────────────────────────────────────────────

const IDLE_MS = 10 * 60 * 1000; // back to team picker after 10 quiet minutes
const POLL_MS = 20000;          // pick up sets logged from phones
const byName = (a, b) => (a.name || "").localeCompare(b.name || "");
const firstName = (n) => (n || "").split(" ")[0];
const bySet = (a, b) => (a.set_num || 0) - (b.set_num || 0) || String(a.created_at || "").localeCompare(String(b.created_at || ""));
const setsOf = setsFor; // compound lifts: one "Top set"; accessories: every set
const isLocalOnly = (lift) => lift.inputType === "bodyweight" || lift.inputType === "band";
const higherIsBetter = (lift) => lift.inputType === "rsi" || lift.inputType === "vert_lr" || isVert(lift.name);
const metricOf = (lift, w, r) => (higherIsBetter(lift) ? w : epley(w, r || 1));
const rowText = (lift, h) => {
  const it = lift.inputType;
  if (it === "rsi") return "RSI " + h.weight;
  if (it === "vert_lr") return "L " + h.weight + "″ · R " + (h.reps || 0) + "″";
  if (isVert(lift.name)) return h.weight + " in";
  const spd = h.peak_velocity ? " · " + h.peak_velocity + " m/s" : h.mean_velocity ? " · " + h.mean_velocity + " m/s" : "";
  return h.weight + " × " + (h.reps || 1) + (it === "kb2_yards" || it === "weight_yards" ? " yds" : "") + spd;
};

const BAND_TXT = { ready: "Ready to push", steady: "Steady", easy: "Take it easy" };

// Small version of the bar-speed gauge on the lifting screen, so the tiles
// above the groups read the same way.
function MiniGauge({ value, max, tone }) {
  const cx = 50, cy = 50, R = 40;
  const pt = (x) => { const a = Math.PI * (1 - Math.min(Math.max(x, 0), max) / max); return [cx + R * Math.cos(a), cy - R * Math.sin(a)]; };
  const arc = (a2, b2) => { const [x1, y1] = pt(a2), [x2, y2] = pt(b2); return `M${x1.toFixed(1)} ${y1.toFixed(1)} A${R} ${R} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`; };
  const v = Math.min(value || 0, max);
  return (
    <svg className={"rk-mg" + (tone ? " is-" + tone : "")} viewBox="0 0 100 58" aria-hidden="true">
      <path d={arc(0, max)} className="rk-g-track" />
      {v > 0 && <path d={arc(0, v)} className="rk-g-fill" />}
    </svg>
  );
}

function PulseTile({ label, visual, big, unit, status, tone, sub }) {
  return (
    <section className={"tfx-card rk-pt" + (tone ? " is-" + tone : "")}>
      <div className="tfx-eyebrow">{label}</div>
      <div className="rk-pt-row">
        <span className="rk-pt-vis">{visual}</span>
        <div className="rk-pt-read">
          <b className="tfx-num">{big}{unit ? <small>{unit}</small> : null}</b>
          <span className="rk-pt-status">{status}</span>
        </div>
      </div>
      <small className="rk-pt-sub">{sub}</small>
    </section>
  );
}

// The tiles above the groups: team readiness, weather, today's lifts, fastest bar.
function PulseStrip({ pulse, lifts, todayAll, athletes, setsOf, assignedIds }) {
  const team = pulse && pulse.team, wx = pulse && pulse.weather;
  const active = athletes.filter((a) => a.status === "active" && (assignedIds ? assignedIds.has(a.id) : a.group_idx != null));
  const each = lifts.reduce((n, l) => n + setsOf(l).length, 0);
  const total = each * active.length;
  const done = active.reduce((n, a) => n + lifts.reduce((m, l) => m + Math.min(setsOf(l).length, todayAll.filter((x) => x.athlete_id === a.id && x.lift === l.name).length), 0), 0);
  let fast = null;
  todayAll.forEach((x) => { const v = normVel(x.mean_velocity); if (v > 0 && v < 3 && (!fast || v > fast.v)) fast = { v, x }; });
  const fastName = fast ? ((athletes.find((a) => a.id === fast.x.athlete_id) || {}).name || "") : "";
  const short = (n) => String(n || "").replace(/^Barbell /i, "");
  const scored = team && team.score != null;
  const toneOf = { ready: "good", steady: "warn", easy: "bad" };
  return (
    <div className="rk-pulse">
      <PulseTile label="Team readiness" tone={scored ? toneOf[team.band] : null}
        visual={<MiniGauge value={scored ? team.score : 0} max={100} />}
        big={scored ? team.score : "–"} status={scored ? BAND_TXT[team.band] : "Waiting on scores"}
        sub={team ? `${team.scored} of ${team.total} scored today` : "Rings, watches and check-ins"} />
      <PulseTile label="Weather"
        visual={<Icon name={wx ? wx.icon : "cloudSun"} size={40} color="currentColor" />}
        big={wx && wx.temp != null ? wx.temp : "–"} unit="°" status={wx && wx.text ? wx.text : "Knoxville"}
        sub={wx ? [wx.hi != null && wx.lo != null ? `H ${wx.hi}° · L ${wx.lo}°` : null, wx.rain ? `${wx.rain}% rain` : null].filter(Boolean).join(" · ") : " "} />
      <PulseTile label="Today on the rack" tone={done > 0 ? "good" : null}
        visual={<MiniGauge value={done} max={Math.max(1, total)} />}
        big={total ? done : "–"} unit={total ? ` / ${total}` : ""} status={total ? "working sets done" : "No barbell lifts today"}
        sub={lifts.map((l) => short(l.name)).join(" · ") || " "} />
      <PulseTile label="Fastest bar today" tone={fast ? "good" : null}
        visual={<MiniGauge value={fast ? fast.v : 0} max={1.2} />}
        big={fast ? fast.v.toFixed(2) : "–"} unit=" m/s" status={fast ? fastName : "Nobody yet"}
        sub={fast ? `${short(fast.x.lift)}${fast.x.weight ? " · " + fast.x.weight + " lb" : ""}` : "Enter your fastest rep speed to get on the board"} />
    </div>
  );
}

// "Who's here": check off who is on this rack today. The group starts checked;
// anyone missing gets unchecked and athletes from other groups can be added.
function WhoHere({ team, teams, sleepers = [], onSave, onClose, onPermanent }) {
  const [pick, setPick] = useState(() => new Set(team.members.map((a) => a.id)));
  const [showAll, setShowAll] = useState(() => (team.guests || []).length > 0);
  const flip = (id) => { hTap(); setPick((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; }); };
  const home = team.base || team.members;
  const others = teams.filter((t) => t.key !== team.key).map((t) => ({ t, list: (t.base || t.members).filter((a) => a.status !== "archived") })).filter((g) => g.list.length);
  const Chip = ({ a }) => (
    <button type="button" className={"rk-wh-chip tfx-press" + (pick.has(a.id) ? " is-on" : "")} onClick={() => flip(a.id)} aria-pressed={pick.has(a.id)}>
      <Avatar a={a} />
      <span>{a.name}</span>
      <i aria-hidden="true">{pick.has(a.id) ? <Icon name="checkCircle" size={22} color="currentColor" /> : null}</i>
    </button>
  );
  const [sq, setSq] = useState("");
  const [showSleep, setShowSleep] = useState(false);
  const sleepList = sleepers.filter((a) => !sq || a.name.toLowerCase().includes(sq.toLowerCase()));
  const ids = [...pick];
  const homeIds = new Set(home.map((a) => a.id));
  const guests = ids.filter((id) => !homeIds.has(id));
  const find = (id) => { for (const o of others) { const a = o.list.find((x) => x.id === id); if (a) return a; } return sleepers.find((x) => x.id === id) || null; };
  const names = guests.map((id) => { const a = find(id); return a ? a.name.split(" ")[0] : ""; }).filter(Boolean);
  const leaderGuests = guests.map((id) => { const a = find(id); return a && a.role === "forge" ? a.name.split(" ")[0] : null; }).filter(Boolean);
  const [confirmPerm, setConfirmPerm] = useState(false);
  const [permBusy, setPermBusy] = useState(false);
  return (
    <div className="rk-wh" role="dialog" aria-modal="true" aria-label="Who's on this rack today" onClick={onClose}>
      <div className="rk-wh-card" style={{ "--c": team.color, "--ink": inkOn(team.color) }} onClick={(e) => e.stopPropagation()}>
        <header className="rk-wh-head">
          <div>
            <div className="rk-hero-eyebrow">{team.label} · Today</div>
            <h2>Who's on this rack?</h2>
          </div>
          <button className="rk-wh-x tfx-press" onClick={onClose} aria-label="Close"><Icon name="xCircle" size={26} color="currentColor" /></button>
        </header>
        <div className="rk-wh-body">
          <div className="rk-wh-sec">
            <div className="rk-wh-sec-head"><span className="tfx-eyebrow">{team.label}</span>
              <button className="ir-mini tfx-press" onClick={() => { hTap(); setPick((p) => { const n = new Set(p); const all = home.every((a) => n.has(a.id)); home.forEach((a) => (all ? n.delete(a.id) : n.add(a.id))); return n; }); }}>{home.every((a) => pick.has(a.id)) ? "Clear group" : "Whole group"}</button>
            </div>
            <div className="rk-wh-grid">{home.map((a) => <Chip key={a.id} a={a} />)}</div>
          </div>
          {others.length > 0 && (!showAll ? (
            <button className="rk-wh-more tfx-press" onClick={() => { hTap(); setShowAll(true); }}><Icon name="users" size={18} color="currentColor" /> Add someone from another group</button>
          ) : others.map(({ t, list }) => (
            <div key={t.key} className="rk-wh-sec">
              <div className="rk-wh-sec-head"><span className="tfx-eyebrow"><i className="rk-wh-dot" style={{ background: t.color }} />{t.label}</span></div>
              <div className="rk-wh-grid">{list.map((a) => <Chip key={a.id} a={a} />)}</div>
            </div>
          )))}
          {sleepers.length > 0 && (!showSleep ? (
            <button className="rk-wh-more tfx-press" onClick={() => { hTap(); setShowSleep(true); }}><Icon name="search" size={18} /> Find someone not active yet ({sleepers.length})</button>
          ) : (
            <div className="rk-wh-sec">
              <div className="rk-wh-sec-head"><span className="tfx-eyebrow">Not active yet</span></div>
              <input className="rk-wh-search" placeholder="Search a name" value={sq} onChange={(e) => setSq(e.target.value)} />
              <div className="rk-wh-grid">{sleepList.slice(0, sq ? 30 : 12).map((a) => <Chip key={a.id} a={a} />)}</div>
              {!sleepList.length && <p className="rk-note">No one matches.</p>}
            </div>
          ))}
        </div>
        {guests.length > 0 && onPermanent && /^g\d+$/.test(team.key) && (
          <div className="rk-wh-perm">
            {!confirmPerm ? (
              <button className="tfx-btn-ghost tfx-press" onClick={() => { hTap(); setConfirmPerm(true); }}><Icon name="users" size={16} color="currentColor" /> Make {names.join(", ")} part of {team.label} for good</button>
            ) : (
              <div className="rk-wh-perm-ask">
                <span>Move <b>{names.join(", ")}</b> to <b>{team.label}</b> permanently? They leave their old group.{leaderGuests.length > 0 && <em className="rk-wh-perm-note"> {leaderGuests.join(", ")} leads a group. That group will need a new leader in the coach Teams tab.</em>}</span>
                <div>
                  <button className="ir-mini tfx-press" disabled={permBusy} onClick={() => setConfirmPerm(false)}>Not yet</button>
                  <button className="tfx-btn tfx-press" disabled={permBusy} onClick={async () => { setPermBusy(true); await onPermanent(guests); setPermBusy(false); }}>{permBusy ? "Moving…" : "Yes, move them"}</button>
                </div>
              </div>
            )}
          </div>
        )}
        <footer className="rk-wh-foot">
          <button className="ir-mini tfx-press" onClick={() => onSave(null)}>Reset to {team.label}</button>
          <button className="tfx-btn tfx-press rk-wh-save" disabled={!ids.length} onClick={() => onSave(ids)}>{ids.length ? `Save · ${ids.length} here` : "Pick at least one"}</button>
        </footer>
      </div>
    </div>
  );
}

// Picks how many columns the pick screens use so the cards fill the iPad.
// --cl is for landscape, --cp for portrait and split screen, --s scales the type.
function gridFit(n, kind) {
  n = Math.max(1, n || 1);
  if (kind === "team") {
    const cl = n <= 3 ? n : n === 4 ? 2 : 3;
    const cp = n <= 2 ? 1 : 2;
    const s = n === 1 ? 1.3 : n === 2 ? 1.15 : 1;
    return { "--cl": cl, "--cp": cp, "--s": s };
  }
  const cl = n <= 3 ? n : n === 4 ? 2 : n <= 6 ? 3 : n <= 8 ? 4 : Math.ceil(Math.sqrt(n * 1.5));
  const cp = n <= 3 ? 1 : n <= 8 ? 2 : 3;
  const s = n <= 4 ? 1.7 : n <= 6 ? 1.5 : n <= 9 ? 1.25 : 1;
  return { "--cl": cl, "--cp": cp, "--s": s };
}

function Avatar({ a, big }) {
  return (
    <span className={"rk-av" + (big ? " is-big" : "")} style={{ "--c": a.role === "forge" ? "#C0392B" : "#708090" }}>
      {a.photo_url ? <img src={a.photo_url} alt="" onError={(e) => { e.target.style.display = "none"; }} /> : (a.name || "?")[0]}
    </span>
  );
}

function MiniRing({ done, total }) {
  const R = 9, C = 2 * Math.PI * R, p = total ? Math.min(1, done / total) : 0;
  return (
    <svg className={"rk-mring" + (p >= 1 ? " is-full" : "")} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r={R} className="track" />
      <circle cx="12" cy="12" r={R} className="arc" strokeDasharray={C} strokeDashoffset={C * (1 - p)} transform="rotate(-90 12 12)" />
    </svg>
  );
}

// Big touch stepper. Typing works too (tap the number).
function Big({ label, value, onChange, steps = [5], decimal, unit, placeholder }) {
  const adj = (d) => {
    hTap();
    const cur = parseFloat(value === "" ? placeholder || 0 : value) || 0;
    onChange(String(Math.max(0, Math.round((cur + d) * 100) / 100)));
  };
  return (
    <div className="rk-big">
      <div className="rk-big-label">{label}</div>
      <div className="rk-big-row">
        <button type="button" className="rk-big-btn tfx-press" onClick={() => adj(-steps[0])} aria-label={"Minus " + steps[0]}>−{steps[0] !== 1 ? steps[0] : ""}</button>
        <label className="rk-big-val">
          <input type="text" inputMode={decimal ? "decimal" : "numeric"} value={value} placeholder={placeholder || "0"} aria-label={label}
            onChange={(e) => onChange(e.target.value.replace(decimal ? /[^0-9.]/g : /[^0-9]/g, ""))} />
          {unit && <small>{unit}</small>}
        </label>
        <button type="button" className="rk-big-btn tfx-press" onClick={() => adj(steps[0])} aria-label={"Plus " + steps[0]}>+{steps[0] !== 1 ? steps[0] : ""}</button>
      </div>
      {steps.length > 1 && (
        <div className="rk-fine">
          {steps.slice(1).map((s) => (
            <span key={s}><button type="button" className="tfx-press" onClick={() => adj(-s)}>−{s}</button><button type="button" className="tfx-press" onClick={() => adj(s)}>+{s}</button></span>
          ))}
        </div>
      )}
    </div>
  );
}

function KbGrid({ value, onPick, label }) {
  return (
    <div className="ir-pick">
      <div className="ir-flabel"><span>{label}</span></div>
      <div className="ir-sw-grid is-kb">
        {KB_COLORS.map((k) => (
          <button key={k.id} type="button" className={"ir-sw tfx-press" + (value === k.id ? " is-on" : "") + (k.id === "white" ? " is-white" : "")} style={{ "--sw": k.hex }} aria-pressed={value === k.id} onClick={() => onPick(k)}>
            <i /><b>{k.label}</b><small>{k.weight}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

// One set's entry panel. Keyed by athlete + lift + set number, so it resets
// for each set — starting from the last set's weight (or last session's).
function Entry({ lift, sets, today, last, onLog, onMarkDone, busy, onVel }) {
  const it = lift.inputType || "weight";
  const nextIdx = today.length;
  const st = sets[Math.min(nextIdx, sets.length - 1)] || { target: null, label: "Set" };
  const prevToday = today[today.length - 1] || null;
  const lastSame = last.find((r) => r.set_num === nextIdx + 1) || last[Math.min(nextIdx, last.length - 1)] || null;
  // Start from what they did on this set last session (programs ramp set to set);
  // fall back to today's previous set.
  const startW = lastSame ? String(lastSame.weight) : prevToday ? String(prevToday.weight) : "";
  const kbMatch = (w) => (KB_COLORS.find((k) => String(k.weight) === String(w)) || {}).id || "";
  const [w, setW] = useState(it === "rsi" || it === "vert_lr" ? "" : startW);
  const [r, setR] = useState(st.timed ? "1" : st.target != null ? String(st.target) : "");
  const [kb, setKb] = useState(kbMatch(startW));
  const [kb2, setKb2] = useState("");
  const [vel, setVelRaw] = useState("");
  const [fewer, setFewer] = useState(false); // "Got fewer?" opened for a fixed-rep set
  const setVel = (v) => { setVelRaw(v); if (onVel) onVel(v); };
  useEffect(() => { if (onVel) onVel(""); }, []);
  const topOnly = isTopSetLift(lift);
  const vt = topOnly ? velocityTarget(lift) : null;
  const [kbMode, setKbMode] = useState(it === "kb" || it === "band_kb" || (it === "weight_kb" && !!kbMatch(startW)));
  const setNum = nextIdx + 1;
  const extra = nextIdx >= sets.length;
  const noun = it === "rsi" ? "trial" : "set";
  const yards = it === "kb2_yards" || it === "weight_yards" || st.yards;

  if (isLocalOnly(lift)) {
    return (
      <div className="rk-entry">
        <p className="rk-note">Bodyweight · nothing to load. Tap when all {sets.length} sets are done.</p>
        <button className="tfx-btn tfx-press rk-log" style={{ "--t": "var(--green)" }} onClick={onMarkDone}>✓ Mark {lift.name} done</button>
      </div>
    );
  }

  let fields, ready, summary;
  if (it === "rsi") {
    fields = <Big label="Average RSI" value={w} onChange={setW} steps={[0.05]} decimal placeholder={lastSame ? String(lastSame.weight) : "2.00"} />;
    ready = !!w; summary = w ? "RSI " + w : "";
  } else if (isVert(lift.name)) {
    fields = <Big label="Jump height" value={w} onChange={setW} steps={[0.5]} decimal unit="in" placeholder={lastSame ? String(lastSame.weight) : "0"} />;
    ready = !!w; summary = w ? w + " in" : "";
  } else if (it === "vert_lr") {
    fields = (<div className="rk-two">
      <Big label="Left leg" value={w} onChange={setW} steps={[0.5]} decimal unit="in" placeholder={lastSame ? String(lastSame.weight) : "0"} />
      <Big label="Right leg" value={r} onChange={setR} steps={[0.5]} decimal unit="in" placeholder={lastSame ? String(lastSame.reps || "") : "0"} />
    </div>);
    ready = !!w && !!r; summary = w && r ? `L ${w}″ · R ${r}″` : "";
  } else if (it === "kb2_yards") {
    const k1 = KB_COLORS.find((k) => k.id === kb), k2 = KB_COLORS.find((k) => k.id === kb2);
    const total = (k1 ? k1.weight : 0) + (k2 ? k2.weight : 0);
    fields = (<>
      <KbGrid label="Farmer hand" value={kb} onPick={(k) => { hTap(); setKb(k.id); }} />
      <KbGrid label="Waiter hand" value={kb2} onPick={(k) => { hTap(); setKb2(k.id); }} />
      <Big label="Yards" value={r} onChange={setR} steps={[5]} unit="yds" placeholder={st.target != null ? String(st.target) : "20"} />
    </>);
    ready = !!(k1 && k2 && (r || st.target)); summary = ready ? `${Math.round(total * 10) / 10} lbs × ${r || st.target} yds` : "";
  } else if (it === "mb") {
    fields = (<>
      <div className="ir-pick">
        <div className="ir-flabel"><span>Med ball</span></div>
        <div className="ir-chips">{MB_WEIGHTS.map((m) => <button key={m} type="button" className={"tfx-chipbtn tfx-press rk-chip" + (w === String(m) ? " is-on" : "")} onClick={() => { hTap(); setW(String(m)); }}>{m} lbs</button>)}</div>
      </div>
      <Big label="Reps" value={r} onChange={setR} steps={[1]} placeholder={st.target != null ? String(st.target) : "0"} />
    </>);
    ready = !!w && !!(r || st.target); summary = ready ? `${w} × ${r || st.target}` : "";
  } else {
    const showKbToggle = it === "weight_kb";
    fields = (<>
      {showKbToggle && (
        <div className="ir-seg rk-mode" role="radiogroup" aria-label="Load type">
          <button type="button" role="radio" aria-checked={!kbMode} className={"tfx-press" + (!kbMode ? " is-on" : "")} onClick={() => setKbMode(false)}>Weight</button>
          <button type="button" role="radio" aria-checked={kbMode} className={"tfx-press" + (kbMode ? " is-on" : "")} onClick={() => setKbMode(true)}>Kettlebell</button>
        </div>
      )}
      {kbMode
        ? <KbGrid label="Kettlebell" value={kb} onPick={(k) => { hTap(); setKb(k.id); setW(String(k.weight)); }} />
        : <Big label={it === "band_pallof" ? "Cable weight" : "Weight"} value={w} onChange={setW} steps={[5, 2.5, 10]} decimal unit="lbs" placeholder={startW || "0"} />}
      {!kbMode && (
        <div className="ir-presets" role="group" aria-label="Quick pick weight" ref={centerPreset}>
          {weightPresets(lift).map((pw) => (
            <button key={pw} type="button" className={"ir-preset tfx-press" + (String(w) === String(pw) ? " is-on" : "") + (startW === String(pw) ? " is-last" : "")} onClick={() => { hTap(); setW(String(pw)); }}>{pw}</button>
          ))}
        </div>
      )}
      {!st.timed && !vt && <Big label={yards ? "Yards" : "Reps"} value={r} onChange={setR} steps={[yards ? 5 : 1]} unit={yards ? "yds" : ""} placeholder={st.target != null ? String(st.target) : "0"} />}
    </>);
    if (vt) {
      // Compound lift: weight display + quick picks, reps as one tap, speed typed from Vitruve.
      const prevSame = last.find((x) => x.set_num === nextIdx + 1);
      const rg = /^(\d+)\s*[–-]\s*(\d+)$/.exec(st.label || "");
      const tLo = rg ? +rg[1] : st.target, tHi = rg ? +rg[2] : st.target;
      // Reps: a range → its buttons; a fixed number → none (unless "Got fewer?" is opened:
      // 1 … target); nothing readable in the program → 1–12.
      const repChoices = rg ? Array.from({ length: Math.min(20, tHi - tLo + 1) }, (_, i) => tLo + i)
        : st.target == null ? Array.from({ length: 12 }, (_, i) => i + 1)
        : fewer ? Array.from({ length: st.target }, (_, i) => i + 1) : [];
      const bump = (d) => { hTap(); setW(String(Math.max(0, (parseFloat(w || startW || 0) || 0) + d))); };
      fields = (<>
        <div className="rk-c-block">
          <div className="rk-c-label"><span>Weight{!rg && st.target && !fewer ? ` · ${st.target} reps` : ""}</span>{startW && <em>last time {startW} lb</em>}</div>
          <div className="rk-wt">
            <button type="button" className="rk-wt-btn tfx-press" onClick={() => bump(-5)} aria-label="Minus 5 pounds">−5</button>
            <label className="rk-wt-val"><input type="number" inputMode="decimal" value={w} placeholder={startW || "0"} onChange={(e) => setW(e.target.value)} aria-label="Weight in pounds" /><small>lb</small></label>
            <button type="button" className="rk-wt-btn tfx-press" onClick={() => bump(5)} aria-label="Plus 5 pounds">+5</button>
          </div>
          <div className="ir-presets" role="group" aria-label="Quick pick weight" ref={centerPreset}>
            {weightPresets(lift).map((pw) => (
              <button key={pw} type="button" className={"ir-preset tfx-press" + (String(w) === String(pw) ? " is-on" : "") + (startW === String(pw) ? " is-last" : "")} onClick={() => { hTap(); setW(String(pw)); }}>{pw}</button>
            ))}
          </div>
        </div>
        {repChoices.length > 0 && (
          <div className="rk-c-block">
            <div className="rk-c-label"><span>Reps</span><em>{rg ? "pick " + st.label : fewer ? `program says ${st.target}` : "pick reps"}</em></div>
            <div className="rk-reps" role="radiogroup" aria-label="Reps" style={{ gridTemplateColumns: `repeat(${Math.min(repChoices.length, 10)}, minmax(0, 1fr))` }}>
              {repChoices.map((n) => (
                <button key={n} type="button" role="radio" aria-checked={String(r) === String(n)} className={"rk-rep tfx-press" + (String(r) === String(n) ? " is-on" : "")} onClick={() => { hTap(); setR(String(n)); }}>{n}</button>
              ))}
            </div>
          </div>
        )}
        {!rg && st.target != null && st.target > 1 && !fewer && (
          <button type="button" className="rk-fewer" onClick={() => { hTap(); setFewer(true); setR(String(st.target)); }}>Got fewer than {st.target}?</button>
        )}
        <div className="rk-c-block rk-speedsec">
          <div className="rk-speedsec-title"><Icon name="zap" size={15} color="currentColor" /> Bar speed · from Vitruve</div>
          <div className="rk-c-label"><span>Fastest rep · Mean Propulsive Velocity (MPV)</span><em>{vt.target ? (/^above /.test(vt.target) ? "stop the set under " + vt.target.slice(6) : "target " + vt.target) : "tallest bar on Vitruve"}</em></div>
          <div className="rk-vel">
            <label className="rk-vel-val" onClick={(e) => { const i = e.currentTarget.querySelector("input"); if (i && e.target !== i) i.focus(); }}><input type="number" inputMode="decimal" step="0.01" value={vel} placeholder="0.00" onChange={(e) => setVel(e.target.value)} aria-label="Mean propulsive velocity of the fastest rep, meters per second" /><small>m/s</small></label>
            <SpeedMeter lift={lift} value={vel} prev={prevSame ? parseFloat(prevSame.mean_velocity || prevSame.peak_velocity) || 0 : 0} />
          </div>
          <small style={{display:"block",marginTop:6,fontSize:12,opacity:.85,lineHeight:1.35}}>Type the number on your tallest bar. Not the big number (that is your last rep) and not the set average.</small>
        </div>
      </>);
    }
    const rangeTarget = /[–-]/.test(String(st.label || ""));
    ready = !!(w || (vt && startW)) && !!(r || (!rangeTarget && st.target) || st.timed);
    if (vt && st.target == null && !st.timed && !r) ready = false; // no prescribed reps: pick them
    const wEff = w || (vt ? startW : "");
    summary = ready ? (st.timed ? `${wEff} lbs · ${st.label}` : `${wEff} × ${r || st.target}${yards ? " yds" : ""}`) : "";
    if (vt && !ready) summary = "";
  }

  const submit = () => {
    if (!ready || busy) return;
    if (it === "kb2_yards") {
      const k1 = KB_COLORS.find((k) => k.id === kb), k2 = KB_COLORS.find((k) => k.id === kb2);
      onLog({ weight: Math.round((k1.weight + k2.weight) * 10) / 10, reps: parseInt(r || st.target, 10) || 1, setNum });
    } else if (it === "rsi" || isVert(lift.name)) onLog({ weight: parseFloat(w), reps: 1, setNum });
    else if (it === "vert_lr") onLog({ weight: parseFloat(w), reps: parseFloat(r), setNum });
    else onLog({ weight: parseFloat(w || (vt ? startW : "")), reps: st.timed ? 1 : parseInt(r || st.target, 10) || 1, setNum, ...(vt && normVel(vel) ? { [vt.field]: normVel(vel) } : {}) });
  };

  return (
    <div className="rk-entry">
      {(lastSame || prevToday) && !isTopSetLift(lift) && (
        <div className="rk-hints">
          {prevToday && <span>Set {nextIdx}: <b className="tfx-num">{rowText(lift, prevToday)}</b></span>}
          {lastSame && <span>Last time{lastSame.set_num ? " set " + lastSame.set_num : ""}: <b className="tfx-num">{rowText(lift, lastSame)}</b></span>}
        </div>
      )}
      <div className="rk-fields">{fields}</div>
      <button className={"tfx-btn tfx-press rk-log" + (vt ? " is-compound" : "")} disabled={!ready || busy} onClick={submit}>
        {busy ? "Saving…" : vt && !ready ? (!(w || startW) ? "Pick a weight" : "Pick the reps") : `Log ${isTopSetLift(lift) && !extra ? "working set " + setNum : extra ? "extra " + noun : noun + " " + setNum}${summary ? " · " + summary : ""}`}
      </button>
    </div>
  );
}

// The working sets as big tiles: what was lifted, how fast, and the change
// from the same set last session (the progress athletes and coaches look for).
function SetTiles({ lift, sets, today, last, onPick }) {
  const num = (x) => parseFloat(x) || 0;
  return (
    <div className="rk-tiles">
      {sets.map((st, si) => {
        const r = today[si], prev = last.find((x) => x.set_num === si + 1) || null;
        const dW = r && prev ? num(r.weight) - num(prev.weight) : null;
        const v = r ? num(r.mean_velocity || r.peak_velocity) : 0, pv = prev ? num(prev.mean_velocity || prev.peak_velocity) : 0;
        const dV = v && pv ? Math.round((v - pv) * 100) / 100 : null;
        return (
          <div key={si} className={"rk-tile" + (r ? " is-done is-tap" : si === today.length ? " is-next" : "")}
            {...(r && onPick ? { role: "button", tabIndex: 0, "aria-label": "Fix this set", onClick: () => { hTap(); onPick(r, si); } } : {})}>
            <div className="rk-tile-top"><span>{st.work ? "Working set " + (si + 1) : "Set " + (si + 1)}</span><em>{st.label} reps</em></div>
            {r ? (<>
              <b className="tfx-num">{r.weight}<small> × {r.reps}</small></b>
              <div className="rk-tile-sub tfx-num">
                {v ? <span>{v.toFixed(2)} m/s</span> : <span className="is-dim">no speed</span>}
                {dW != null && dW !== 0 && <span className={dW > 0 ? "is-up" : "is-down"}>{dW > 0 ? "+" : ""}{dW} lb</span>}
                {dV != null && dV !== 0 && <span className={dV > 0 ? "is-up" : "is-down"}>{dV > 0 ? "+" : ""}{dV.toFixed(2)} m/s</span>}
              </div>
              {onPick && <span className="rk-tile-fix"><Icon name="tool" size={13} color="currentColor" /> Edit, move or delete</span>}
            </>) : (<>
              <b className={"tfx-num" + (prev ? " is-empty" : " is-target")}>{prev ? prev.weight : st.label}<small>{prev ? " × " + prev.reps : " reps"}</small></b>
              <div className="rk-tile-sub">{prev ? "last time" + (num(prev.mean_velocity) ? " · " + num(prev.mean_velocity).toFixed(2) + " m/s" : "") : si === today.length ? "Up next · target" : "Target"}</div>
            </>)}
          </div>
        );
      })}
    </div>
  );
}

// Accessories happen at the rack but get logged on the athlete's own phone.
function PhoneCard({ accessories, day }) {
  const [qr, setQr] = useState("");
  useEffect(() => {
    import("qrcode").then((Q) => Q.default.toDataURL("https://www.tfcollegegroup.com/athlete", { width: 220, margin: 1, color: { dark: "#111111", light: "#ffffff" } }).then(setQr)).catch(() => {});
  }, []);
  return (
    <section className="tfx-card rk-phone" aria-label="Log on your phone">
      <div className="rk-phone-head">
        <span className="rk-phone-ic" aria-hidden="true"><Icon name="smartphone" size={22} color="currentColor" /></span>
        <div><div className="tfx-eyebrow">After the workout</div><b>Log these on your phone</b></div>
      </div>
      <ul className="rk-acc">
        {accessories.map((l) => {
          const t = TIERS[l.tier] || TIERS[3];
          return <li key={l.name} style={{ "--t": t.c }}><span>{l.name}</span><small className="tfx-num">{l.sets}</small></li>;
        })}
      </ul>
      <div className="rk-phone-foot">
        {qr && <img src={qr} alt="QR code to open the TF College athlete app" width="92" height="92" />}
        <p>Iron Room → {DAY_LABELS[day]}. Your coach sees who finished. Own your work.</p>
      </div>
    </section>
  );
}

// Readable ink on a bracelet color (light bracelets get dark text).
function inkOn(hex) {
  const h = String(hex || "#444").replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.35 ? "#14110c" : "#ffffff";
}

// The group's bracelet across the top: who's lifting, the bracelet's verse, the band itself.
function BraceletHero({ team, athlete, verse, day, setDay }) {
  const ink = inkOn(team.color);
  return (
    <header className="rk-hero" style={{ "--ink": ink }}>
      <div className="rk-hero-main">
        <div className="rk-hero-eyebrow">{DAY_LABELS[day] || day} · {team.label}{team.bracelet ? " · " + team.bracelet.color + " bracelet" : ""}</div>
        <h1>{athlete.name}</h1>
        {verse && <blockquote>“{verse.text}” <cite>{verse.ref}</cite></blockquote>}
      </div>
      <div className="rk-hero-side">
        <svg className="rk-band" viewBox="0 0 120 44" aria-hidden="true">
          <rect x="4" y="6" width="112" height="32" rx="16" fill="none" stroke={ink} strokeOpacity=".8" strokeWidth="7" />
          <rect x="4" y="6" width="112" height="32" rx="16" fill="none" stroke="#000" strokeOpacity=".18" strokeWidth="2" />
          {team.bracelet && <text x="60" y="26.5" textAnchor="middle" fill={ink} fillOpacity=".85" fontSize="9" fontWeight="700" fontFamily="system-ui">{team.bracelet.ref}</text>}
        </svg>
      </div>
    </header>
  );
}

// Live bar-speed gauge (Vitruve average velocity). The program's target is the
// shaded zone; the needle follows what's being typed, then the logged set.
function SpeedGauge({ lift, value, prev, label }) {
  const t = String(lift?.sets || "");
  const n = "(\\d*\\.\\d+|\\d+(?:\\.\\d+)?)";
  const range = !/peak/i.test(t) && new RegExp(n + "\\s*(?:to|-|–)\\s*" + n + "\\s*m\\/s", "i").exec(t);
  const min = !/peak/i.test(t) && new RegExp(">\\s*" + n + "\\s*m\\/s", "i").exec(t);
  const lo = range ? parseFloat(range[1]) : min ? parseFloat(min[1]) : null, hi = range ? parseFloat(range[2]) : null;
  const v = parseFloat(value) || 0;
  const max = Math.max(1, Math.ceil(Math.max(v * 1.15, (hi || lo || 0.6) * 1.35) * 10) / 10);
  const cx = 100, cy = 100, R = 78;
  const pt = (x) => { const a = Math.PI * (1 - Math.min(Math.max(x, 0), max) / max); return [cx + R * Math.cos(a), cy - R * Math.sin(a)]; };
  const arc = (a, b) => { const [x1, y1] = pt(a), [x2, y2] = pt(b); return `M${x1.toFixed(1)} ${y1.toFixed(1)} A${R} ${R} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`; };
  const state = !v || lo == null ? null : v < lo ? "low" : hi != null && v > hi ? "high" : "in";
  const [nx, ny] = pt(v);
  const delta = v && prev ? Math.round((v - prev) * 100) / 100 : null;
  return (
    <section className={"tfx-card rk-gauge" + (state ? " is-" + state : "")} aria-label="Bar speed">
      <div className="rk-gauge-head"><span className="tfx-eyebrow">Bar speed · fastest rep (MPV)</span><small>{label}</small></div>
      <svg viewBox="0 0 200 124" role="img" aria-label={v ? `${v.toFixed(2)} meters per second` : "No speed entered yet"}>
        <path d={arc(0, max)} className="rk-g-track" />
        {lo != null && <path d={arc(lo, hi != null ? hi : max)} className="rk-g-zone" />}
        {v > 0 && <path d={arc(0, v)} className="rk-g-fill" />}
        {v > 0 && <line x1={cx} y1={cy} x2={nx} y2={ny} className="rk-g-needle" />}
        <circle cx={cx} cy={cy} r="5" className="rk-g-hub" />
        <text x={22} y={121} className="rk-g-tick" textAnchor="middle">0</text>
        <text x={178} y={121} className="rk-g-tick" textAnchor="middle">{max.toFixed(1)}</text>
      </svg>
      <div className="rk-gauge-read">
        <b className="tfx-num">{v ? v.toFixed(2) : "–"}<small> m/s</small></b>
        <span>{state === "in" ? "In the zone" : state === "low" ? "Below target" : state === "high" ? "Above range" : lo != null ? `Target ${hi != null ? lo + "–" + hi : "above " + lo} m/s` : "Enter the Vitruve number"}
          {delta != null && delta !== 0 ? <em className={delta > 0 ? "is-up" : "is-down"}>{delta > 0 ? " +" : " "}{delta.toFixed(2)} vs last time</em> : null}</span>
      </div>
    </section>
  );
}

// Whose turn: the group in rack order, sets done as dots, and a countdown ring
// around the next lifter while the 10-second handoff runs.
function Rotation({ team, who, progress, autoNext, autoMs, onPick, onEdit }) {
  const C = 2 * Math.PI * 21;
  return (
    <section className="tfx-card rk-rot" aria-label="Rotation">
      <div className="rk-rot-head"><span className="tfx-eyebrow">Rotation</span>{onEdit && <button className="ir-mini tfx-press" onClick={onEdit}>Who's here</button>}</div>
      {team.members.map((a) => {
        const pg = progress(a.id), next = autoNext && autoNext.id === a.id;
        const left = next ? Math.max(0, (autoNext.until - Date.now()) / autoMs) : 0;
        return (
          <button key={a.id} className={"rk-rot-row tfx-press" + (a.id === who ? " is-now" : "") + (next ? " is-next" : "") + (pg.total && pg.done >= pg.total ? " is-fin" : "")} onClick={() => onPick(a.id)} aria-pressed={a.id === who}>
            <span className="rk-rot-av">
              <Avatar a={a} />
              {next && <svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" className="rk-rot-ring" strokeDasharray={C} strokeDashoffset={C * (1 - left)} transform="rotate(-90 24 24)" /></svg>}
            </span>
            <span className="rk-rot-name"><b>{a.name}</b><small>{a.id === who ? "Lifting now" : next ? `Up in ${Math.ceil(left * autoMs / 1000)}s` : pg.total && pg.done >= pg.total ? "Done at the rack" : pg.done ? `${pg.done} of ${pg.total} sets` : "Not started"}</small></span>
            <span className="rk-rot-dots" aria-hidden="true">{Array.from({ length: pg.total }).map((_, k) => <i key={k} className={k < pg.done ? "is-on" : ""} />)}</span>
          </button>
        );
      })}
    </section>
  );
}

export default function Rack() {
  const [mounted, setMounted] = useState(false);
  const [athletes, setAthletes] = useState([]);
  const [program, setProgram] = useState(null);
  const [phase, setPhase] = useState("");
  const [teamKey, setTeamKey] = useState(null);
  const [who, setWho] = useState(null);
  const [day, setDay] = useState("Mon");
  const [rows, setRows] = useState([]);
  const [liftSel, setLiftSel] = useState({});
  const [bwDone, setBwDone] = useState({});
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);
  const [celebrate, setCelebrate] = useState(null);
  const [err, setErr] = useState("");
  const [loadErr, setLoadErr] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [draftBracelets, setDraftBracelets] = useState([]); // per group, from the draft
  const [draftGroups, setDraftGroups] = useState(null);       // the coach Teams tab: [[names], ...]
  const [draftLeaders, setDraftLeaders] = useState([]);
  const [autoNext, setAutoNext] = useState(null); // { id, until } → switch to the next lifter
  const [tick, setTick] = useState(0);
  const [liveVel, setLiveVel] = useState("");
  const [todayAll, setTodayAll] = useState([]);
  const [pulse, setPulse] = useState(null);
  // Who's on this rack today, per group, kept on this iPad and cleared each new day:
  // { day: "YYYY-MM-DD", teams: { g0: [athleteId, ...] } }
  const [lineup, setLineup] = useState({ day: "", teams: {} });
  const [editWho, setEditWho] = useState(false);
  const [rowsReady, setRowsReady] = useState(false); // this group's lift history has loaded
  const [fixSet, setFixSet] = useState(null); // { row, si, lift, from } — delete or move a logged set
  const [fixBusy, setFixBusy] = useState(false);
  const [fixVals, setFixVals] = useState({ weight: "", reps: "", vel: "" });
  useEffect(() => { if (fixSet) setFixVals({ weight: String(fixSet.row.weight ?? ""), reps: String(fixSet.row.reps ?? ""), vel: fixSet.row.mean_velocity != null ? String(fixSet.row.mean_velocity) : "" }); }, [fixSet && fixSet.row.id]);
  const [helpStep, setHelpStep] = useState(null); // rack walkthrough
  const [confirmUp, setConfirmUp] = useState(null); // athlete id the rack just handed off to
  const [upLeaving, setUpLeaving] = useState(false);
  const closeUp = () => { setUpLeaving(true); setTimeout(() => { setConfirmUp(null); setUpLeaving(false); }, 420); }; // team readiness + weather (group averages only)
  const [inBrowser, setInBrowser] = useState(false); // opened in Safari, not as the Home Screen app
  useEffect(() => {
    try {
      const standalone = window.navigator.standalone === true || (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
      const apple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
      setInBrowser(apple && !standalone && localStorage.getItem("tf_rack_install_hide") !== "1");
    } catch (e) {}
  }, []); // today's logged sets, all athletes (team picker progress)
  const lastTouch = useRef(Date.now());
  const toastTimer = useRef(null);

  const loadRoster = async (quiet) => {
    try {
      const { data, error } = await supabase.from("athletes").select("id,name,gender,role,photo_url,group_idx,status,bracelet").neq("status", "archived");
      if (error) throw error;
      const rows = data || [];
      // Only replace the roster when something changed (keeps the screen from re-rendering for nothing).
      setAthletes((prev) => (JSON.stringify(prev) === JSON.stringify(rows) ? prev : rows));
      if (loadErr) setLoadErr("");
    } catch (e) { if (!quiet) setLoadErr("Couldn't load the roster. Check the Wi-Fi and refresh."); }
    try {
      const { data: d } = await supabase.from("draft").select("groups,leaders,bracelets").order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (d && Array.isArray(d.bracelets)) setDraftBracelets((prev) => (JSON.stringify(prev) === JSON.stringify(d.bracelets) ? prev : d.bracelets));
      if (d && Array.isArray(d.groups)) setDraftGroups((prev) => (JSON.stringify(prev) === JSON.stringify(d.groups) ? prev : d.groups));
      if (d && Array.isArray(d.leaders)) setDraftLeaders((prev) => (JSON.stringify(prev) === JSON.stringify(d.leaders) ? prev : d.leaders));
    } catch (e) {}
  };
  useEffect(() => {
    setMounted(true);
    setMood("iron");
    const html = document.documentElement, prevTheme = html.getAttribute("data-theme");
    html.setAttribute("data-theme", "light");
    const hadLite = html.classList.contains("tf-lite");
    html.classList.add("tf-lite"); // still background, no frosted glass: smooth on older iPads
    try {
      const saved = JSON.parse(localStorage.getItem("tf_rack_lineup") || "null");
      if (saved && saved.day === todayET() && saved.teams) setLineup(saved);
    } catch (e) {}
    const wd = weekdayET();
    setDay(DAYS.includes(wd) ? wd : ({ Sun: "Mon", Wed: "Thu", Sat: "Mon" }[wd] || "Mon"));
    (async () => {
      const p = await loadProgram();
      setProgram(p.program); setPhase(p.phase);
      await loadRoster(false);
    })();
    // The roster (who is on which team) changes during the day: athletes sign up,
    // wake up, or get moved by a coach or another iPad. Keep it fresh.
    const rosterTimer = setInterval(() => loadRoster(true), 30000);
    const onShow = () => { if (document.visibilityState === "visible") loadRoster(true); };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", onShow);
    window.addEventListener("online", onShow);
    const t = setInterval(() => {
      setNow(Date.now());
      if (Date.now() - lastTouch.current > IDLE_MS) { setTeamKey(null); setWho(null); lastTouch.current = Date.now(); }
    }, 15000);
    return () => { clearInterval(t); clearInterval(rosterTimer); document.removeEventListener("visibilitychange", onShow); window.removeEventListener("focus", onShow); window.removeEventListener("online", onShow); if (prevTheme) html.setAttribute("data-theme", prevTheme); else html.removeAttribute("data-theme"); if (!hadLite) html.classList.remove("tf-lite"); };
  }, []);

  const teams = useMemo(() => {
    // The coach Teams tab is the source of truth: groups are its lists of names.
    // Without one, fall back to each athlete's saved group.
    const by = {};
    const assigned = new Set();
    if (draftGroups && draftGroups.some((g) => g && g.length)) {
      const byName2 = {}; athletes.forEach((a) => { (byName2[a.name] = byName2[a.name] || []).push(a); });
      draftGroups.forEach((g, i) => (g || []).forEach((n) => {
        const a = (byName2[n] || [])[0]; if (!a) return;
        (by[i] = by[i] || []).push(a); assigned.add(a.id);
      }));
    } else {
      athletes.forEach((a) => { if (a.group_idx == null) return; (by[a.group_idx] = by[a.group_idx] || []).push(a); assigned.add(a.id); });
    }
    const braceletOf = (i, members) => {
      const ref = (draftBracelets[i] && (draftBracelets[i].ref || draftBracelets[i])) || (members.find((a) => a.bracelet) || {}).bracelet;
      return BRACELETS.find((b) => b.ref === ref) || null;
    };
    const list = Object.keys(by).map(Number).sort((a, b) => a - b).map((i) => {
      const bracelet = braceletOf(i, by[i]);
      return {
        key: "g" + i, label: "Group " + (i + 1), color: bracelet ? bracelet.hex : GROUP_COLORS[i % GROUP_COLORS.length], bracelet,
        members: by[i].slice().sort(byName), leader: (draftLeaders[i] && by[i].find((a) => a.name === draftLeaders[i])) || by[i].find((a) => a.role === "forge") || null,
      };
    });
    const loose = athletes.filter((a) => !assigned.has(a.id) && a.status === "active").sort(byName);
    if (loose.length) list.push({ key: "none", label: list.length ? "Not on a team yet" : "Everyone", color: "#708090", members: loose, leader: null });
    const today0 = todayET();
    return list.map((t) => {
      const ids = lineup.day === today0 && lineup.teams[t.key];
      if (!ids) return { ...t, base: t.members, out: [], guests: [] };
      const pick = new Set(ids);
      const stay = t.members.filter((a) => pick.has(a.id));
      const home = new Set(t.members.map((a) => a.id));
      const guests = athletes.filter((a) => pick.has(a.id) && !home.has(a.id)).sort(byName);
      return { ...t, base: t.members, members: [...stay, ...guests], out: t.members.filter((a) => !pick.has(a.id)), guests, custom: true };
    });
  }, [athletes, draftBracelets, draftGroups, draftLeaders, lineup]);
  const assignedIds = useMemo(() => { const set = new Set(); teams.forEach((t) => { if (/^g\d+$/.test(t.key)) (t.base || t.members).forEach((a) => set.add(a.id)); }); return set; }, [teams]);
  // Permanent: change the coach Teams list (the draft) and the athlete's saved group together,
  // so the Teams tab, every rack iPad and the athlete's own app all agree.
  const makePermanent = async (ids) => {
    const idx = parseInt(team.key.slice(1), 10);
    const groupCount = Math.max(teams.filter((t) => /^g\d+$/.test(t.key)).length, (draftGroups || []).length, idx + 1);
    const moving = athletes.filter((a) => ids.includes(a.id));
    const names = moving.map((a) => a.name);
    try {
      const { data: d } = await supabase.from("draft").select("id,groups,leaders,bracelets").order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (d && d.id) {
        const groups = Array.from({ length: Math.max((d.groups || []).length, idx + 1) }, (_, i) => ((d.groups || [])[i] || []).filter((n) => !names.includes(n)));
        groups[idx] = [...groups[idx], ...names];
        const leaders = Array.from({ length: groups.length }, (_, i) => { const n = (d.leaders || [])[i] || null; return n && names.includes(n) && i !== idx ? null : n; });
        const { error: de } = await supabase.from("draft").update({ groups, leaders }).eq("id", d.id);
        if (de) throw de;
        setDraftGroups(groups); setDraftLeaders(leaders);
      }
      for (const a of moving) {
        const patch = { group_idx: idx, status: "active", tier: getTier(idx, groupCount), ...(a.role === "forge" && !(draftLeaders[idx] === a.name) ? { role: "iron" } : {}), ...(team.bracelet ? { bracelet: team.bracelet.ref } : {}) };
        const { error } = await supabase.from("athletes").update(patch).eq("id", a.id);
        if (error) throw error;
        setAthletes((as) => as.map((x) => (x.id === a.id ? { ...x, ...patch } : x)));
      }
      // They are real members now: drop this group's guest list, and take them out of any other group's saved list.
      const day0 = todayET();
      const kept = {};
      Object.entries(lineup.day === day0 ? lineup.teams : {}).forEach(([k, v]) => { if (k !== team.key) kept[k] = v.filter((x) => !ids.includes(x)); });
      const nextLineup = { day: day0, teams: kept };
      setLineup(nextLineup);
      try { localStorage.setItem("tf_rack_lineup", JSON.stringify(nextLineup)); } catch (e) {}
      setEditWho(false); hSuccess();
      showToast({ text: `${ids.length === 1 ? "Moved" : ids.length + " athletes moved"} to ${team.label}`, sub: "Saved to Teams. It shows on every iPad and in the coach Teams tab.", undoId: null, from: null });
    } catch (e) { setErr("Couldn't move them. Check the Wi-Fi and try again."); }
  };
  const saveLineup = (key, ids) => {
    const day0 = todayET();
    const next = { day: day0, teams: { ...(lineup.day === day0 ? lineup.teams : {}) } };
    if (ids) next.teams[key] = ids; else delete next.teams[key];
    setLineup(next);
    try { localStorage.setItem("tf_rack_lineup", JSON.stringify(next)); } catch (e) {}
    if (who && ids && !ids.includes(who)) setWho(null);
  };
  const team = teams.find((t) => t.key === teamKey) || null;
  const dayVerse = BRACELETS[Math.floor(Date.now() / 86400000) % BRACELETS.length];
  const verse = (team && team.bracelet) || dayVerse;
  const memberIds = team ? team.members.map((m) => m.id) : [];

  // Team's lift history (for "last time", PRs and today's progress); refresh while open
  // Team's lift history (for "last time" and PRs) loads once per group; after that only
  // today's sets are refreshed (sets logged on phones), which keeps older iPads quick.
  const loadRows = async (ids) => {
    setRowsReady(false);
    if (!ids.length) { setRows([]); setRowsReady(true); return; }
    try {
      const data = await fetchAll(() => supabase.from("pr_log").select("*").in("athlete_id", ids).order("date", { ascending: false }).order("id", { ascending: false }));
      setRows(data || []);
      setRowsReady(true);
    } catch (e) { setErr("Couldn't load sets. Check the Wi-Fi."); }
  };
  const refreshToday = async (ids) => {
    if (!ids.length) return;
    try {
      const day0 = todayET();
      const { data, error } = await supabase.from("pr_log").select("*").in("athlete_id", ids).eq("date", day0);
      if (error) throw error;
      setRows((rs) => [...(data || []), ...rs.filter((r) => String(r.date).slice(0, 10) !== day0)]);
    } catch (e) {}
  };
  useEffect(() => {
    if (!team) return;
    loadRows(memberIds);
    const t = setInterval(() => refreshToday(memberIds), POLL_MS);
    return () => clearInterval(t);
  }, [teamKey, athletes.length, memberIds.join(",")]);

  const today = todayET();
  useEffect(() => {
    if (team) return;
    const load = () => supabase.from("pr_log").select("athlete_id,lift,weight,reps,mean_velocity").eq("date", today).then(({ data }) => setTodayAll(data || []), () => {});
    const loadPulse = () => fetch("/api/rack-pulse").then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) setPulse(d); }, () => {});
    load(); loadPulse();
    const t = setInterval(load, POLL_MS);
    const t2 = setInterval(loadPulse, 5 * 60 * 1000);
    return () => { clearInterval(t); clearInterval(t2); };
  }, [teamKey]);
  // The rack only takes the compound barbell lifts; accessories are logged on
  // each athlete's own phone after the workout.
  const dayLifts = (program && program[day]) || [];
  const lifts = dayLifts.filter(isTopSetLift);
  const accessories = dayLifts.filter((l) => !isTopSetLift(l));
  const rowsFor = (aid, lift) => rows.filter((r) => r.athlete_id === aid && r.lift === lift);
  const todayFor = (aid, lift) => rowsFor(aid, lift).filter((r) => String(r.date).slice(0, 10) === today).sort(bySet);
  const lastFor = (aid, lift) => {
    const prior = rowsFor(aid, lift).filter((r) => String(r.date).slice(0, 10) < today);
    if (!prior.length) return [];
    const d = String(prior[0].date).slice(0, 10);
    return prior.filter((r) => String(r.date).slice(0, 10) === d).sort(bySet);
  };
  const liftDone = (aid, lift) => (isLocalOnly(lift) ? !!bwDone[aid + "|" + lift.name] : todayFor(aid, lift.name).length >= setsOf(lift).length);
  const progress = (aid) => {
    let done = 0, total = 0;
    lifts.forEach((l) => { const n = setsOf(l).length; total += n; done += liftDone(aid, l) ? n : Math.min(n, todayFor(aid, l.name).length); });
    return { done, total };
  };
  const currentLift = (aid) => {
    const chosen = lifts.find((l) => l.name === liftSel[aid]);
    return chosen || lifts.find((l) => !liftDone(aid, l)) || lifts[0] || null;
  };

  const touch = () => { lastTouch.current = Date.now(); };
  const showToast = (t) => { if (toastTimer.current) clearTimeout(toastTimer.current); setToast(t); toastTimer.current = setTimeout(() => setToast(null), 7000); };
  const nextLifter = (fromId) => {
    if (!team) return null;
    const m = team.members, i = m.findIndex((a) => a.id === fromId);
    for (let k = 1; k <= m.length; k++) {
      const c = m[(i + k) % m.length];
      if (c.id === fromId) continue;
      const pg = progress(c.id);
      if (pg.done < pg.total) return c;
    }
    return null;
  };

  const logSet = async (athlete, lift, { weight, reps, setNum, mean_velocity, peak_velocity }) => {
    setBusy(true); setErr("");
    const prior = rowsFor(athlete.id, lift.name);
    const prMet = (l, w, r) => { const rr = parseFloat(r) || 1; if (!higherIsBetter(lift) && lift.inputType !== "rsi" && rr > 10) return null; const v = metricOf(lift, parseFloat(w) || 0, rr); return v > 0 ? v : null; };
    const entry = { athlete_id: athlete.id, lift: lift.name, weight, reps, date: today, day, tier: typeof lift.tier === "number" ? lift.tier : 3, set_num: setNum };
    if (mean_velocity) entry.mean_velocity = mean_velocity;
    if (peak_velocity) entry.peak_velocity = peak_velocity;
    try {
      const { data, error } = await supabase.from("pr_log").insert(entry).select().single();
      if (error) throw error;
      setRows((rs) => [data, ...rs]);
      hSuccess();
      try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) {}
      const hit = isNewPR(prior, lift.name, weight, reps, today, prMet);
      const m = hit ? hit.value : 0;
      if (hit) {
        setCelebrate({ name: firstName(athlete.name), lift: lift.name, value: m, unit: lift.inputType === "rsi" ? "RSI" : higherIsBetter(lift) ? "in" : "lbs", detail: higherIsBetter(lift) ? null : `Est. 1RM from ${weight} × ${reps}` });
        pulseMood("celebrate", 3000);
        setTimeout(() => setCelebrate(null), 3000);
      }
      const finishedLift = setNum >= setsOf(lift).length;
      const after = lifts.every((l) => (l.name === lift.name ? finishedLift : liftDone(athlete.id, l)));
      if (finishedLift) setLiftSel((s) => ({ ...s, [athlete.id]: undefined }));
      showToast({ text: after ? `${firstName(athlete.name)}'s rack work is done` : `${firstName(athlete.name)} · working set ${setNum} logged`, sub: after ? "Accessories next: log them in the Iron Room on your phone" : rowText(lift, entry), undoId: data.id, from: athlete.id });
      // Hand the rack to the next lifter after 10 seconds (Stay cancels).
      const nx = nextLifter(athlete.id);
      setAutoNext(nx && nx.id !== athlete.id ? { id: nx.id, until: Date.now() + AUTO_MS } : null);
    } catch (e) {
      hError();
      setErr("Didn't save. Check the Wi-Fi and tap Log again.");
    }
    setBusy(false);
  };
  useEffect(() => {
    if (!autoNext) return;
    const t = setInterval(() => {
      setTick((x) => x + 1);
      if (Date.now() >= autoNext.until) { setWho(autoNext.id); setConfirmUp(autoNext.id); setAutoNext(null); setToast(null); setErr(""); hTap(); }
    }, 500);
    return () => clearInterval(t);
  }, [autoNext]);
  const AUTO_MS = 10000;
  const deleteSet = async (row) => {
    setFixBusy(true);
    try { const { error } = await supabase.from("pr_log").delete().eq("id", row.id); if (error) throw error; setRows((rs) => rs.filter((r) => r.id !== row.id)); setFixSet(null); hSuccess(); }
    catch (e) { setErr("Couldn't delete that set. Check the Wi-Fi and try again."); }
    setFixBusy(false);
  };
  const editSet = async (row) => {
    const weight = parseFloat(fixVals.weight), reps = parseInt(fixVals.reps, 10);
    if (!(weight >= 0) || !(reps > 0)) { setErr("Enter a weight and reps."); return; }
    const v = fixVals.vel === "" ? null : normVel(fixVals.vel);
    setFixBusy(true);
    try {
      const patch = { weight, reps, mean_velocity: v || null };
      const { data, error } = await supabase.from("pr_log").update(patch).eq("id", row.id).select().single();
      if (error) throw error;
      setRows((rs) => rs.map((r) => (r.id === row.id ? (data || { ...r, ...patch }) : r)));
      setFixSet(null); hSuccess();
      showToast({ text: "Set updated", sub: `${row.lift} · ${weight} × ${reps}${v ? " · " + Number(v).toFixed(2) + " m/s" : ""}`, undoId: null, from: null });
    } catch (e) { setErr("Couldn't save that change. Check the Wi-Fi and try again."); }
    setFixBusy(false);
  };
  const moveSet = async (row, to) => {
    setFixBusy(true);
    try {
      const setNum = rowsFor(to.id, row.lift).filter((r) => String(r.date).slice(0, 10) === today).length + 1;
      const { data, error } = await supabase.from("pr_log").update({ athlete_id: to.id, set_num: setNum }).eq("id", row.id).select().single();
      if (error) throw error;
      setRows((rs) => rs.map((r) => (r.id === row.id ? (data || { ...r, athlete_id: to.id, set_num: setNum }) : r)));
      setFixSet(null); hSuccess();
      showToast({ text: `Moved to ${firstName(to.name)}`, sub: `${row.lift} · ${row.weight} × ${row.reps}`, undoId: null, from: null });
    } catch (e) { setErr("Couldn't move that set. Check the Wi-Fi and try again."); }
    setFixBusy(false);
  };
  const undo = async (id) => {
    setAutoNext(null);
    try { await supabase.from("pr_log").delete().eq("id", id); setRows((rs) => rs.filter((r) => r.id !== id)); setToast(null); } catch (e) { setErr("Couldn't undo. Try again."); }
  };

  const clock = mounted ? new Date(now).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "";
  const athlete = team && who ? team.members.find((a) => a.id === who) : null;

  return (
    <div className="tfx rk" onPointerDown={touch}>
      <Head>
        <title>Rack · TF College Group</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
              <link rel="manifest" href="/manifest-rack.json" key="manifest" />
        <meta name="apple-mobile-web-app-title" content="TF Rack" key="apptitle" />
        <meta name="theme-color" content="#eef0f4" key="themecolor" />
      </Head>

      {helpStep != null && (() => {
        const H = [
          { t: "Find your rack", d: "Tap your group's card (your bracelet color). Then tap your name. Someone out, or joining from another group? Tap Who's here and check off who is on this rack today." },
          { t: "Pick the lift", d: "The tabs at the top switch between today's barbell lifts. The set tiles show your working sets: the glowing one is next, green ones are done." },
          { t: "Set the weight and reps", d: "Tap a quick-pick weight or use -5 / +5. Reps come from the program. You only pick reps when the program gives a range. Got fewer reps? Tap Got fewer." },
          { t: "Bar speed (separate step)", d: "In the green Bar speed box, type your fastest rep's Mean Propulsive Velocity (MPV) from Vitruve: the number on the tallest bar, usually rep 1 or 2. Not the big number (that is your last rep) and not the set average. Every rep at full speed. If the set says >.30, stop when a rep drops under .30." },
          { t: "Log it", d: "Tap Log. Then the rack counts down 10 seconds and switches to the next lifter, who taps I'm ___, let's go. Wrong person at the rack? Tap the right name." },
          { t: "Fix a mistake", d: "Tap Edit, move or delete on any logged set: change the weight, reps or speed, move it to the right person, or delete it. Right after logging you can also tap Undo." },
          { t: "After the rack", d: "The rack only takes barbell lifts. Log your accessories in the Iron Room on your phone. Your coach sees who finished." },
        ];
        const h = H[helpStep];
        return (
          <div className="rk-up" role="dialog" aria-modal="true" aria-label="How the rack works" onClick={() => setHelpStep(null)}>
            <div className="rk-help-card" onClick={(e) => e.stopPropagation()}>
              <div className="tour-dots">{H.map((_, k) => <i key={k} className={k === helpStep ? "is-on" : k < helpStep ? "is-done" : ""} />)}</div>
              <small>Step {helpStep + 1} of {H.length}</small>
              <h2>{h.t}</h2>
              <p>{h.d}</p>
              <div className="rk-help-nav">
                <button className="ir-mini tfx-press" onClick={() => setHelpStep(null)}>Close</button>
                <button className="ir-mini tfx-press" disabled={helpStep === 0} onClick={() => setHelpStep(helpStep - 1)}>Back</button>
                <button className="tfx-btn tfx-press" onClick={() => setHelpStep(helpStep >= H.length - 1 ? null : helpStep + 1)}>{helpStep >= H.length - 1 ? "Got it" : "Next"}</button>
              </div>
            </div>
          </div>
        );
      })()}

      {fixSet && team && (
        <div className="rk-wh" role="dialog" aria-modal="true" aria-label="Fix this set" onClick={() => !fixBusy && setFixSet(null)}>
          <div className="rk-wh-card rk-fix" style={{ "--c": team.color, "--ink": inkOn(team.color) }} onClick={(e) => e.stopPropagation()}>
            <header className="rk-wh-head">
              <div>
                <div className="rk-hero-eyebrow">{firstName(fixSet.from.name)} · {fixSet.lift.name} · set {fixSet.si + 1}</div>
                <h2 className="tfx-num">{fixSet.row.weight} × {fixSet.row.reps}{fixSet.row.mean_velocity ? ` · ${Number(fixSet.row.mean_velocity).toFixed(2)} m/s` : ""}</h2>
              </div>
              <button className="rk-wh-x tfx-press" onClick={() => setFixSet(null)} aria-label="Close"><Icon name="xCircle" size={26} color="currentColor" /></button>
            </header>
            <div className="rk-wh-body">
              <div className="rk-wh-sec">
                <div className="rk-wh-sec-head"><span className="tfx-eyebrow">Fix the numbers</span></div>
                <div className="rk-fix-edit">
                  <label>Weight<span><input type="number" inputMode="decimal" value={fixVals.weight} onChange={(e) => setFixVals((f) => ({ ...f, weight: e.target.value }))} /><small>lb</small></span></label>
                  <label>Reps<span><input type="number" inputMode="numeric" value={fixVals.reps} onChange={(e) => setFixVals((f) => ({ ...f, reps: e.target.value }))} /></span></label>
                  <label>Fastest rep (MPV)<span><input type="number" inputMode="decimal" step="0.01" placeholder="0.00" value={fixVals.vel} onChange={(e) => setFixVals((f) => ({ ...f, vel: e.target.value }))} /><small>m/s</small></span></label>
                  <button className="tfx-btn tfx-press rk-fix-save" disabled={fixBusy} onClick={() => editSet(fixSet.row)}>Save changes</button>
                </div>
              </div>
              <div className="rk-wh-sec">
                <div className="rk-wh-sec-head"><span className="tfx-eyebrow">Wrong person? Move it to</span></div>
                <div className="rk-wh-grid">
                  {team.members.filter((a) => a.id !== fixSet.from.id).map((a) => (
                    <button key={a.id} type="button" className="rk-wh-chip tfx-press" disabled={fixBusy} onClick={() => moveSet(fixSet.row, a)}><Avatar a={a} /><span>{a.name}</span><i aria-hidden="true"><Icon name="chevronRight" size={18} color="currentColor" /></i></button>
                  ))}
                </div>
              </div>
            </div>
            <footer className="rk-wh-foot">
              <button className="ir-mini is-danger tfx-press" disabled={fixBusy} onClick={() => deleteSet(fixSet.row)}>Delete this set</button>
              <button className="tfx-btn tfx-press rk-wh-save" onClick={() => setFixSet(null)}>Keep it</button>
            </footer>
          </div>
        </div>
      )}

      {confirmUp && team && (() => {
        const a = team.members.find((m) => m.id === confirmUp);
        if (!a) return null;
        return (
          <div className={"rk-up" + (upLeaving ? " is-leaving" : "")} role="dialog" aria-modal="true" aria-label="Who is up next" style={{ "--c": team.color, "--ink": inkOn(team.color) }}>
            <div className="rk-up-card">
              <div className="rk-hero-eyebrow">Next on the rack</div>
              <span className="rk-up-av"><Avatar a={a} big /></span>
              <h2>{firstName(a.name)}, you're up</h2>
              <p>Confirm it's you before you log.</p>
              <button className="tfx-btn tfx-press rk-up-go" disabled={upLeaving} onClick={() => { hSuccess(); closeUp(); }}>I'm {firstName(a.name)}, let's go</button>
              <div className="rk-up-others">
                <small>Someone else is at the rack?</small>
                <div>{team.members.filter((m) => m.id !== a.id).map((m) => (
                  <button key={m.id} className="rk-mate tfx-press" onClick={() => { hTap(); setWho(m.id); closeUp(); }}><Avatar a={m} /><span>{firstName(m.name)}</span></button>
                ))}</div>
              </div>
            </div>
          </div>
        );
      })()}

      {editWho && team && (
        <WhoHere team={team} teams={teams} sleepers={athletes.filter((a) => a.status === "sleeping" && !assignedIds.has(a.id)).sort(byName)} onClose={() => setEditWho(false)} onPermanent={makePermanent}
          onSave={(ids) => { saveLineup(team.key, ids); setEditWho(false); hSuccess(); }} />
      )}

      {celebrate && (
        <div className="ir-pr" onClick={() => setCelebrate(null)} role="dialog" aria-label="New personal record">
          <div className="ir-pr-card">
            <div className="ir-pr-trophy" aria-hidden="true"><Icon name="trophy" size={76} color="#D4AF37"/></div>
            <div className="ir-pr-eyebrow">{celebrate.name} · new PR</div>
            <div className="ir-pr-val tfx-num">{celebrate.value}<small>{celebrate.unit}</small></div>
            <div className="ir-pr-lift">{celebrate.lift}</div>
            {celebrate.detail && <div className="ir-pr-detail">{celebrate.detail}</div>}
          </div>
        </div>
      )}

      <header className="rk-bar tfx-glassbar">
        <div className="rk-brand"><b>TF</b> Rack</div>
        {team && (
          <button className="rk-teamchip tfx-press" style={{ "--c": team.color }} onClick={() => { setAutoNext(null); setToast(null); setTeamKey(null); setWho(null); }}>
            <i />{team.label}{team.bracelet ? " · " + team.bracelet.color : ""}<span>Change</span>
          </button>
        )}
        <button className="rk-helpbtn tfx-press" onClick={() => { hTap(); setHelpStep(0); }}><Icon name="book" size={16} color="currentColor" /><span className="rk-helpbtn-t">How it works</span></button>
        <div className="rk-clock tfx-num" suppressHydrationWarning>{clock}</div>
      </header>

      {inBrowser && (
        <div className="rk-install" role="note">
          <b>Make this a full-screen app:</b>
          <span>make sure the address is <em>www.tfcollegegroup.com/rack</em> (with www), then tap <em>Share</em> (the square with the arrow, top right) → <em>Add to Home Screen</em> → turn on <em>Open as Web App</em> if you see it → <em>Add</em>. Open <em>TF Rack</em> from the Home Screen.</span>
          <button className="ir-mini tfx-press" onClick={() => { try { localStorage.setItem("tf_rack_install_hide", "1"); } catch (e) {} setInBrowser(false); }}>Hide</button>
        </div>
      )}
      {!mounted ? null : !team ? (
        <main className="rk-main rk-fill">
          <div className="rk-intro">
            <div className="tfx-eyebrow">{DAY_LABELS[day] || "Today"}{phase ? " · " + phase : ""}</div>
            <h1>Who are you lifting with?</h1>
          </div>
          {loadErr && <div className="ir-err">{loadErr}</div>}
          <PulseStrip pulse={pulse} lifts={lifts} todayAll={todayAll} athletes={athletes} setsOf={setsOf} assignedIds={assignedIds} />
          <div className="rk-teams" style={gridFit(teams.length, "team")}>
            {teams.map((t) => {
              const ink = inkOn(t.color);
              const per = (aid) => lifts.reduce((n, l) => n + Math.min(setsOf(l).length, todayAll.filter((x) => x.athlete_id === aid && x.lift === l.name).length), 0);
              const each = lifts.reduce((n, l) => n + setsOf(l).length, 0);
              return (
                <button key={t.key} className="rk-team2 tfx-press" style={{ "--c": t.color, "--ink": ink }} onClick={() => { hTap(); setTeamKey(t.key); setWho(null); }}>
                  <span className="rk-team2-head">
                    <span className="rk-team2-title">
                      <span className="rk-hero-eyebrow">{t.bracelet ? `${t.bracelet.color} bracelet` : `${t.members.length} athletes`}{t.leader ? ` · Led by ${firstName(t.leader.name)}` : ""}{t.custom ? ` · ${t.members.length} here${t.out.length ? ", " + t.out.length + " out" : ""}` : ""}</span>
                      <b>{t.label}</b>
                      {t.bracelet && t.bracelet.text && <span className="rk-team2-verse">“{t.bracelet.text}” <cite>{t.bracelet.ref}</cite></span>}
                    </span>
                    <span className="rk-team2-side">
                      {t.bracelet && <svg className="rk-team2-band" viewBox="0 0 120 44" aria-hidden="true">
                        <rect x="4" y="6" width="112" height="32" rx="16" fill="none" stroke={ink} strokeOpacity=".8" strokeWidth="7" />
                        <rect x="4" y="6" width="112" height="32" rx="16" fill="none" stroke="#000" strokeOpacity=".18" strokeWidth="2" />
                        <text x="60" y="26.5" textAnchor="middle" fill={ink} fillOpacity=".85" fontSize="9" fontWeight="700" fontFamily="system-ui">{t.bracelet.ref}</text>
                      </svg>}
                      {(() => { const g = pulse && pulse.groups && pulse.groups[t.key.slice(1)]; return g && g.score != null ? <span className={"rk-team2-ready is-" + g.band}>Readiness <b className="tfx-num">{g.score}</b></span> : null; })()}
                    </span>
                  </span>
                  <span className="rk-team2-list">
                    {t.members.map((a) => {
                      const d = per(a.id);
                      return (
                        <span key={a.id} className={"rk-rot-row rk-team2-row" + (each && d >= each ? " is-fin" : "")}>
                          <span className="rk-rot-av"><Avatar a={a} /></span>
                          <span className="rk-rot-name"><b>{a.name}{t.leader && t.leader.id === a.id && <em> · leader</em>}</b><small>{!each ? " " : d >= each ? "Done at the rack" : d ? `${d} of ${each} sets` : "Not started"}</small></span>
                          {each > 0 && <span className="rk-rot-dots" aria-label={`${d} of ${each} sets`}>{Array.from({ length: each }).map((_, k) => <i key={k} className={k < d ? "is-on" : ""} />)}</span>}
                        </span>
                      );
                    })}
                  </span>
                </button>
              );
            })}
            {!teams.length && !loadErr && <p className="rk-note">Loading the roster…</p>}
          </div>
        </main>
      ) : !athlete ? (
        <main className="rk-main rk-fill">
          <header className="rk-hero rk-pick-hero" style={{ "--c": team.color, "--ink": inkOn(team.color) }}>
            <div className="rk-hero-main">
              <div className="rk-hero-eyebrow">{team.label}{team.bracelet ? " · " + team.bracelet.color + " bracelet" : ""} · {DAY_LABELS[day]}</div>
              <h1>Tap your name</h1>
              {verse && <blockquote>“{verse.text}” <cite>{verse.ref}</cite></blockquote>}
            </div>
            <div className="rk-hero-side">
              <button className="rk-who-btn tfx-press" onClick={() => { hTap(); loadRoster(true); setEditWho(true); }}>
                <Icon name="users" size={18} color="currentColor" />
                <span>Who's here<small className="tfx-num">{team.members.length} on this rack{team.out && team.out.length ? ` · ${team.out.length} out` : ""}</small></span>
              </button>
            </div>
          </header>
          <div className="rk-names" style={gridFit(team.members.length, "name")}>
            {team.members.map((a) => {
              const pg = progress(a.id);
              return (
                <button key={a.id} className={"tfx-card rk-name tfx-press" + (pg.total && pg.done >= pg.total ? " is-fin" : pg.done ? " is-mid" : "")} style={{ "--c": team.color }} onClick={() => { hTap(); setWho(a.id); }}>
                  <Avatar a={a} big />
                  <b>{a.name}</b>
                  <small className="tfx-num">{pg.total && pg.done >= pg.total ? "Done at the rack" : pg.done ? `${pg.done} of ${pg.total} sets` : "Not started"}</small>
                  {pg.total > 0 && <span className="rk-name-bar" aria-hidden="true"><i style={{ width: Math.min(100, (pg.done / pg.total) * 100) + "%" }} /></span>}
                </button>
              );
            })}
          </div>
        </main>
      ) : (
        <main className="rk-main rk-station" style={{ "--c": team.color, "--ink": inkOn(team.color) }}>
          <nav className="rk-strip" aria-label="Teammates on this rack">
            {team.members.map((a) => {
              const pg = progress(a.id);
              return (
                <button key={a.id} className={"rk-mate tfx-press" + (a.id === who ? " is-on" : "") + (autoNext && autoNext.id === a.id ? " is-next" : "")} onClick={() => { hTap(); setAutoNext(null); setWho(a.id); setErr(""); }} aria-pressed={a.id === who}>
                  <Avatar a={a} />
                  <span>{firstName(a.name)}{autoNext && autoNext.id === a.id ? ` · ${Math.max(0, Math.ceil((autoNext.until - Date.now()) / 1000))}s` : ""}</span>
                  <MiniRing done={pg.done} total={pg.total} />
                </button>
              );
            })}
          </nav>

          {rowsReady && lifts.length > 0 && !lifts.some((l) => lastFor(athlete.id, l.name).length || todayFor(athlete.id, l.name).length) && (
            <div className="rk-first" role="note">
              <Icon name="book" size={20} color="currentColor" />
              <span><b>First time on the rack, {firstName(athlete.name)}?</b><small>Takes 30 seconds: weight, reps, your fastest rep from Vitruve (tallest bar), then Log.</small></span>
              <button className="tfx-btn tfx-press" onClick={() => { hTap(); setHelpStep(1); }}>Show me how</button>
            </div>
          )}
          <BraceletHero key={athlete.id} team={team} athlete={athlete} verse={verse} day={day} setDay={setDay} />

          {toast && (
            <div className="tfx-card rk-toast" role="status">
              <span className="rk-toast-check" aria-hidden="true">✓</span>
              <div className="rk-toast-txt"><b>{toast.text}</b><small className="tfx-num">{toast.sub}</small></div>
              {toast.undoId && <button className="ir-mini tfx-press" onClick={() => undo(toast.undoId)}>Undo</button>}
              {(() => {
                const n = autoNext ? team.members.find((a) => a.id === autoNext.id) : nextLifter(toast.from);
                if (!n || n.id === who) return null;
                const left = autoNext ? Math.max(0, Math.ceil((autoNext.until - Date.now()) / 1000)) : null;
                return (<>
                  {autoNext && <button className="ir-mini tfx-press" onClick={() => setAutoNext(null)}>Stay</button>}
                  <button className="tfx-btn tfx-press rk-next" onClick={() => { setAutoNext(null); setWho(n.id); setToast(null); }}>
                    Next: {firstName(n.name)}{left != null ? ` in ${left}s` : ""} →
                  </button>
                  {autoNext && <span className="rk-countbar" aria-hidden="true"><i style={{ width: Math.max(0, (autoNext.until - Date.now()) / AUTO_MS) * 100 + "%" }} /></span>}
                </>);
              })()}
            </div>
          )}
          {err && <div className="ir-err" role="alert">{err}</div>}

          {!lifts.length ? (
            <div className="rk-work">
              <div className="tfx-card ir-empty"><b>{dayLifts.length ? `No barbell lift on ${DAY_LABELS[day]}` : `No lifts programmed for ${DAY_LABELS[day]}`}</b><p>{dayLifts.length ? "Everything today gets logged in the Iron Room on your phone." : "Coach Ant posts the program in Coach → Program."}</p></div>
              
            </div>
          ) : (() => {
            const lift = currentLift(athlete.id);
            const tier = TIERS[lift.tier] || TIERS[1];
            const sets = setsOf(lift);
            const tdy = todayFor(athlete.id, lift.name);
            const done = liftDone(athlete.id, lift);
            return (
              <div className="rk-work">
                <section className={"tfx-card rk-lift" + (done ? " is-done" : "")} style={{ "--t": tier.c }}>
                  {lifts.length > 1 && (
                    <nav className="rk-ltabs" aria-label="Barbell lifts today">
                      {lifts.map((l) => {
                        const n = setsOf(l).length, d = Math.min(n, todayFor(athlete.id, l.name).length), fin = liftDone(athlete.id, l);
                        return (
                          <button key={l.name} className={"rk-ltab tfx-press" + (l.name === lift.name ? " is-on" : "") + (fin ? " is-fin" : "")} aria-pressed={l.name === lift.name}
                            onClick={() => { hTap(); setLiftSel((s) => ({ ...s, [athlete.id]: l.name })); }}>
                            <span>{l.name.replace(/^Barbell /i, "")}</span>
                            <small className="tfx-num">{fin ? "Done" : `${d}/${n}`}</small>
                          </button>
                        );
                      })}
                    </nav>
                  )}
                  <header className="rk-lift-head">
                    <div>
                      <span className="ir-tier"><i />{tier.chip}</span>
                      <h2>{lift.name}</h2>
                      {lift.sets && <div className="ir-rx">{lift.sets}</div>}
                    </div>
                    {done && <span className="rk-donebadge">✓ Done</span>}
                  </header>
                  <SetTiles lift={lift} sets={sets} today={tdy} last={lastFor(athlete.id, lift.name)} onPick={(r, si) => setFixSet({ row: r, si, lift, from: athlete })} />
                  {done && <p className="rk-after"><Icon name="smartphone" size={16} color="currentColor" /> Rack work done. Log your accessories in the Iron Room on your phone.</p>}
                  <Entry key={athlete.id + "|" + lift.name + "|" + tdy.length} lift={lift} sets={sets} today={tdy} last={lastFor(athlete.id, lift.name)} busy={busy} onVel={setLiveVel}
                    onLog={(p) => logSet(athlete, lift, p)}
                    onMarkDone={() => { hSuccess(); setBwDone((b) => ({ ...b, [athlete.id + "|" + lift.name]: true })); setLiftSel((s) => ({ ...s, [athlete.id]: undefined })); showToast({ text: `${firstName(athlete.name)} · ${lift.name} done`, sub: "Bodyweight", undoId: null, from: athlete.id }); }} />
                </section>

                <div className="rk-side">
                  <Rotation team={team} who={who} progress={progress} autoNext={autoNext} autoMs={AUTO_MS} onPick={(id) => { hTap(); setAutoNext(null); setWho(id); setErr(""); }} onEdit={() => { hTap(); loadRoster(true); setAutoNext(null); setEditWho(true); }} />
                  {(() => {
                    const lastLogged = tdy[tdy.length - 1];
                    const typing = parseFloat(liveVel) > 0;
                    const shown = typing ? liveVel : lastLogged ? (lastLogged.mean_velocity || lastLogged.peak_velocity || "") : "";
                    const idx = typing ? tdy.length : tdy.length - 1;
                    const prevRow = lastFor(athlete.id, lift.name).find((x) => x.set_num === idx + 1);
                    const prevV = prevRow ? parseFloat(prevRow.mean_velocity || prevRow.peak_velocity) || 0 : 0;
                    return <SpeedGauge lift={lift} value={shown} prev={prevV} label={typing ? "Set " + (tdy.length + 1) + " · typing" : lastLogged ? "Set " + tdy.length + " logged" : "Waiting for set 1"} />;
                  })()}
                  
                </div>
              </div>
            );
          })()}
        </main>
      )}
    </div>
  );
}
