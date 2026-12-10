import { useState, useEffect } from "react";
import Icon from "./Icon";
import { hTap } from "../lib/haptics";

// The full "how everything works" guide for new and returning athletes.
const SECTIONS = [
  { id: "start", icon: "home", go: "settings", goLabel: "Open Settings", title: "Getting started", items: [
    ["Sign in", "Pick your name, then use Face ID or your 4-digit PIN. Turn on Face ID once and you won't need the PIN again."],
    ["Add it to your Home Screen", "In Safari tap Share (square with the arrow), then Add to Home Screen. Open TF College from there. It runs full screen and notifications only work this way on iPhone."],
    ["Turn on notifications", "Turn them on in Settings (or the card on your home screen). On class days you get reminders at 8:00 (get ready), 8:45 (weight, habits, stretch) and 11:20 (weight room)."],
    ["Your home screen", "Top card shows your next class and the week. Below that: your readiness, habits, group PRs and anything your coach posted."],
  ]},
  { id: "class", icon: "calendar", go: "profile", goLabel: "See my schedule", title: "Class days and check-in", items: [
    ["Schedule", "Monday and Friday start at 9:00 (doors 8:30). Tuesday and Thursday start at 9:30 (doors 9:00). Wednesday is off. On time is late."],
    ["Check in", "Sign in when you arrive. Early builds your streak. Late adds a consequence."],
    ["After check-in", "On Monday and Friday log your weight first, then your habits. On Tuesday and Thursday it's just habits. You only see this once a day."],
  ]},
  { id: "rack", icon: "barbell", title: "The rack (iPad)", items: [
    ["Find your group", "Tap your group's card (your bracelet color), then tap your name."],
    ["Log a set", "Pick the weight (tap a quick pick or use -5 / +5). Reps are filled from the program; only pick reps when the program gives a range. Tap Log."],
    ["Bar speed", "Type your fastest rep's Avg. vel (MPV) from Vitruve, usually rep 1 or 2. Move every rep with full intent. If a set says >.30, stop the set when a rep drops under .30."],
    ["Next lifter", "After you log, the rack counts 10 seconds and hands off. The next lifter taps I'm ___, let's go."],
    ["Fix a mistake", "Tap any logged set (it says Tap to fix) to delete it or move it to the right person."],
    ["Who's here", "If someone is out or joins from another group, tap Who's here and check off who is on the rack today."],
  ]},
  { id: "iron", icon: "barbell", go: "prs", goLabel: "Open Iron Room", title: "Iron Room (your phone)", items: [
    ["Accessories", "The rack only takes the barbell lifts. Log your accessories in the Iron Room on your phone after the workout. Your coach sees who finished."],
    ["Your progress", "Every set is saved. The dashboard shows your best estimated max per lift, your speed chart and how you've grown over time."],
    ["PRs", "A PR is when you beat your best from before today (estimated max from sets of 10 reps or fewer). You get one PR per lift per day. Your group sees it in the PR feed."],
  ]},
  { id: "insights", icon: "activity", go: "habits", goLabel: "Open Insights & habits", title: "Insights, readiness and habits", items: [
    ["Readiness (0-100)", "Built from last night's sleep, HRV and resting heart rate compared with your own normal, plus how you feel and your recent training. It starts after 7 days of data."],
    ["Connect a device", "Apple Watch works through the TF shortcut. Ultrahuman, Oura or WHOOP rings can share into Apple Health. No device? Do the 20-second morning check-in."],
    ["Habits", "Water and nutrition are required every class day. Sleep fills in from your watch or ring automatically; if it doesn't, enter your hours."],
  ]},
  { id: "weight", icon: "scale", go: "weight", goLabel: "Open Weight & calculator", title: "Weight", items: [
    ["Weigh in", "Monday and Friday, morning, before you eat, same scale. That's the number that tracks real change."],
    ["Calculator", "Weight and Settings have a calculator for how many calories and how much protein you need to gain muscle or lose fat."],
  ]},
  { id: "culture", icon: "pray", go: "callouts", goLabel: "Open Callouts", title: "Faith, culture and accountability", items: [
    ["Mindset Monday", "Led by Kevin before Monday's class."],
    ["Fellowship Friday", "Devotional and discussion before Friday's class."],
    ["Your bracelet", "Your group's bracelet color and verse. Wear it."],
    ["Callouts", "Hold the standard. In Callouts you can call out yourself (25 crunches each) or a teammate (30 each). Owning it yourself costs less."],
    ["Notes and prayer", "Take notes during studies in Notes (private to you). Share requests on the Prayer wall."],
  ]},
  { id: "help", icon: "chat", go: "settings", goLabel: "Open Settings", title: "Something not working?", items: [
    ["Not seeing an update", "Close the app fully (swipe it away) and open it again."],
    ["No notifications", "iPhone Settings, Notifications, TF College, Allow Notifications. Then turn them on in the app."],
    ["Still stuck", "Tell Coach Ant. Screenshots help."],
  ]},
];

// Small picture of what each part of the app looks like.
function Preview({ id }) {
  if (id === "class") return (
    <div className="gd-pv gd-pv-week">{[["Mon", "9:00"], ["Tue", "9:30"], ["Wed", "Off"], ["Thu", "9:30"], ["Fri", "9:00"]].map(([d, t]) => <span key={d} className={t === "Off" ? "is-off" : ""}><small>{d}</small><b>{t}</b></span>)}</div>
  );
  if (id === "rack") return (
    <div className="gd-pv gd-pv-rack">
      <div className="gd-pv-tiles"><span className="is-done">185 × 3<i>✓</i></span><span className="is-next">Set 2<small>up next</small></span><span>Set 3</span></div>
      <div className="gd-pv-wt"><span>−5</span><b>195</b><span>+5</span></div>
      <div className="gd-pv-btn">Log working set 2 · 195 × 3</div>
    </div>
  );
  if (id === "insights") return (
    <div className="gd-pv gd-pv-rings"><span style={{ "--c": "#4aa3df" }}>Water</span><span style={{ "--c": "#2fa36b" }}>Nutrition</span><span style={{ "--c": "#9a92c6" }}>Sleep 7.5h</span></div>
  );
  if (id === "weight") return (
    <div className="gd-pv gd-pv-cal"><b>3,390</b><small>calories a day to gain muscle</small><div><span>185g protein</span><span>430g carbs</span><span>100g fat</span></div></div>
  );
  if (id === "culture") return (
    <div className="gd-pv gd-pv-co"><span>Myself · 25 crunches</span><span>Teammate · 30 crunches</span></div>
  );
  return null;
}

// Interactive: a step-by-step tour (one section at a time, with a picture and a
// "show me" button that opens that part of the app), or the full list.
export default function GuideTab({ onGo, onTour }) {
  const [mode, setMode] = useState("tour");
  const [i, setI] = useState(0);
  const [open, setOpen] = useState("start");
  const sec = SECTIONS[i];
  const go = (t) => { if (!t || !onGo) return; hTap(); try { localStorage.setItem("tf_guide_step", String(i)); } catch (e) {} onGo(t); };
  useEffect(() => { try { const n = parseInt(localStorage.getItem("tf_guide_step") || "0", 10); if (n > 0 && n < SECTIONS.length) setI(n); } catch (e) {} }, []);
  return (
    <div className="tfx af gd">
      <header className="tfx-hb-head">
        <div>
          <div className="tfx-eyebrow">New or coming back?</div>
          <h2>How everything works</h2>
        </div>
      </header>
      {onTour && <button className="tfx-btn tfx-press gd-start" onClick={() => { hTap(); onTour(); }}>Walk me through the app</button>}
      <div className="wb-seg gd-mode">{[["tour", "Step by step"], ["all", "Everything"]].map(([k, l]) => <button key={k} className={mode === k ? "is-on" : ""} onClick={() => { hTap(); setMode(k); }}>{l}</button>)}</div>
      {mode === "tour" ? (
        <section className="tfx-card gd-tour" key={sec.id}>
          <div className="gd-dots" aria-label={`Step ${i + 1} of ${SECTIONS.length}`}>{SECTIONS.map((x, k) => <button key={x.id} className={k === i ? "is-on" : k < i ? "is-done" : ""} onClick={() => { hTap(); setI(k); }} aria-label={x.title} />)}</div>
          <div className="gd-tour-head"><span className="gd-ic"><Icon name={sec.icon} size={22} /></span><div><small>Step {i + 1} of {SECTIONS.length}</small><b>{sec.title}</b></div></div>
          <Preview id={sec.id} />
          <ol className="gd-list">{sec.items.map(([t, d]) => <li key={t}><b>{t}</b><p>{d}</p></li>)}</ol>
          {sec.go && onGo && <button className="tfx-btn-ghost tfx-press gd-go" onClick={() => go(sec.go)}>{sec.goLabel} →</button>}
          <div className="gd-nav">
            <button className="tfx-btn-ghost tfx-press" disabled={i === 0} onClick={() => { hTap(); setI(i - 1); }}>Back</button>
            {i < SECTIONS.length - 1
              ? <button className="tfx-btn tfx-press" onClick={() => { hTap(); setI(i + 1); }}>Next</button>
              : <button className="tfx-btn tfx-press" onClick={() => { hTap(); try { localStorage.setItem("tf_guide_step", "0"); } catch (e) {} onGo ? onGo("profile") : setI(0); }}>I'm ready</button>}
          </div>
        </section>
      ) : SECTIONS.map((s) => {
        const on = open === s.id;
        return (
          <section key={s.id} className={"tfx-card gd-sec" + (on ? " is-open" : "")}>
            <button className="gd-head tfx-press" aria-expanded={on} onClick={() => { hTap(); setOpen(on ? null : s.id); }}>
              <span className="gd-ic"><Icon name={s.icon} size={20} /></span>
              <b>{s.title}</b>
              <span className="gd-chev" aria-hidden="true"><Icon name="chevronRight" size={18} /></span>
            </button>
            {on && (<>
              <Preview id={s.id} />
              <ol className="gd-list">{s.items.map(([t, d]) => <li key={t}><b>{t}</b><p>{d}</p></li>)}</ol>
              {s.go && onGo && <button className="tfx-btn-ghost tfx-press gd-go is-inline" onClick={() => onGo(s.go)}>{s.goLabel} →</button>}
            </>)}
          </section>
        );
      })}
    </div>
  );
}
