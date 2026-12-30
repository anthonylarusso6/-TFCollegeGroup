import { useState, useEffect } from "react";
import Icon from "./Icon";
import { weekTimes, scheduleSentence, pushSentence, fmtMin, ymdOf } from "../lib/classSchedule";
import { hTap } from "../lib/haptics";

// The full "how everything works" guide for new and returning athletes.
const SECTIONS = [
  { id: "start", icon: "home", go: "settings", goLabel: "Open Settings", title: "Getting started", items: [
    ["1. Put the app on your Home Screen", "iPhone: open www.tfcollegegroup.com in Safari, tap Share (square with the arrow), then Add to Home Screen, then Add. Always open TF College from that icon. Notifications only work this way."],
    ["2. Sign in", "Tap your name, then enter your 4-digit PIN. Forgot it? Ask Coach Ant."],
    ["3. Turn on Face ID", "Settings, Face ID, Turn on. Next time you sign in with your face, no PIN."],
    ["4. Turn on notifications", "Settings, Notifications, Turn on, then tap Allow. Use Send me a test to check your lock screen."],
    ["5. Take the walkthrough", "Settings, Walk me through the app. It opens every main tab and explains it."],
  ]},
  { id: "nav", icon: "grid", title: "Getting around", items: [
    ["Bottom bar", "Profile, Iron Room, Habits, Weight and Stretch are always one tap away."],
    ["More", "The More button opens every tab, grouped: Today, Training, Compete, Team & faith, You."],
    ["Rearrange the bar", "Press and hold a tab on the bottom bar until the tabs wiggle, drag it left or right, then tap Done. To change which tabs are on the bar: More, Choose bottom bar tabs, tap tabs to add or remove (4 plus Profile)."],
    ["Dark or light", "Settings, Appearance."],
    ["Not seeing a new feature", "Close the app fully (swipe it away) and open it again. It updates itself."],
  ]},
  { id: "class", icon: "calendar", go: "attendance", goLabel: "Open Attendance", title: "Class days and check-in", items: [
    ["Schedule", "Class starts " + scheduleSentence(ymdOf(new Date())) + ". Doors open 30 minutes before. " + (weekTimes(ymdOf(new Date()))[3] ? "Friday" : "Wednesday") + " is off. On time is late."],
    ["Notifications", "Class days: " + pushSentence(ymdOf(new Date())) + "."],
    ["Check in", "Sign in when you get there. Early keeps your streak going; late adds a consequence."],
    ["After you check in", "The app takes you to log your weight, then your habits. That screen only shows on your first sign-in of the day."],
    ["Attendance tab", "Your check-ins, early streak and history for the season."],
  ]},
  { id: "rack", icon: "barbell", title: "The rack (iPad)", items: [
    ["Pick your rack", "Tap your group's card (your bracelet color), then tap your name. Done sets turn green."],
    ["Who's here", "Someone out, or joining from another group? Tap Who's here, check off who is on this rack today, Save. It resets every morning."],
    ["Log a set", "Tabs at the top switch between today's barbell lifts. Pick the weight (tap a quick pick or use -5 / +5). Reps fill in from the program; you only pick reps when the program gives a range. Got fewer than the program? Tap Got fewer. Then tap Log."],
    ["Bar speed (separate step)", "In the green Bar speed box, type your fastest rep's Mean Propulsive Velocity (MPV) from Vitruve: the number on the tallest bar, usually rep 1 or 2. Not the big number (that is your last rep) and not the set average. Every rep at full speed. If a set says >.30, stop the set when a rep drops under .30."],
    ["Next lifter", "After you log, the rack counts down 10 seconds and switches to the next person. They tap I'm ___, let's go. Wrong person at the rack? Tap the right name."],
    ["Fix a mistake", "Every logged set has Edit, move or delete: fix the weight, reps or speed, move it to the right person, or delete it. Right after logging you can also tap Undo."],
    ["Accessories", "The rack only takes barbell lifts. Accessories get logged on your phone."],
  ]},
  { id: "iron", icon: "barbell", go: "prs", goLabel: "Open Iron Room", title: "Iron Room (your phone)", items: [
    ["Pick the day", "Use Mon, Tue, Thu, Fri at the top to see that day's program."],
    ["Log accessories", "Open a lift, pick the weight (or band, kettlebell, med ball), confirm the reps, tap Log. Do this after every workout; your coach sees who finished."],
    ["Barbell lifts on your phone", "Same as the rack: weight, reps, then bar speed in its own green box."],
    ["Done with a bodyweight lift", "Tap Mark done."],
    ["Dashboard", "Your best estimated max per lift, your speed chart and your progress over time."],
    ["PRs", "A PR means you beat your best from before today (estimated max from sets of 10 reps or fewer). One PR per lift per day, and your group sees it in PR Feed."],
  ]},
  { id: "insights", icon: "activity", go: "habits", goLabel: "Open Habits", title: "Habits and readiness", items: [
    ["Habits (every class day)", "Water and Nutrition are required: tap each when done. Sleep fills in from your watch, ring or morning check-in; if it doesn't, slide to your hours."],
    ["Readiness (0-100)", "Last night's sleep, HRV and resting heart rate compared with your own normal, plus how you feel and your recent training. It needs at least one sleep or recovery number and starts after 7 days of data."],
    ["Apple Watch", "Wellness, Devices, Apple Watch: add the TF shortcut and run it. Wear your watch to bed with Sleep turned on in the Health app."],
    ["Ultrahuman, Oura or WHOOP", "In that ring's app, turn on sharing to Apple Health. The TF shortcut brings it in."],
    ["No device", "Do the 20-second morning check-in in Wellness."],
  ]},
  { id: "weight", icon: "scale", go: "weight", goLabel: "Open Weight", title: "Weight and nutrition", items: [
    ["Weigh in", "Monday and Friday mornings, before you eat, same scale. Type it and save. Your trend shows every weigh-in across seasons."],
    ["Gain muscle or lose fat", "Scroll down on Weight for the tips."],
    ["Calorie calculator", "Pick your goal, enter weight, height, age, sex and how active you are. It shows your daily calories, protein, carbs, fat and water. Adjust by 200 calories if the scale doesn't move after 2 weeks."],
  ]},
  { id: "recover", icon: "heart", go: "stretching", goLabel: "Open Stretch", title: "Stretch and injuries", items: [
    ["Stretch", "Guided stretches with a timer. Follow along after training to bank recovery."],
    ["Injury", "Tap where it hurts on the body map and describe it. Your coaches see it so they can adjust your training."],
  ]},
  { id: "compete", icon: "trophy", go: "leaderboard", goLabel: "Open Leaderboard", title: "Compete", items: [
    ["Leaderboard", "Weekly competition (Mon-Sun), men and women: most calories burned, most weight moved and fastest bar speed. Switch to Last week to see who won. Early arrivals are below."],
    ["PR Feed", "Every new PR from your group."],
    ["The Anvil", "Awarded every two weeks to the athlete who did what nobody else did."],
    ["Badges and My Season", "Badges you've earned, and your season recap."],
    ["Callouts", "Hold the standard. Tap Call out: pick yourself (self report, 25 crunches each) or a teammate (30 each), what for and how many times. Owning it yourself costs less."],
  ]},
  { id: "culture", icon: "pray", go: "notes", goLabel: "Open Study Notes", title: "Team and faith", items: [
    ["Mindset Monday and Fellowship Friday", "Mindset Monday is led by Kevin before Monday's class. Fellowship Friday is a devotional and discussion before Friday's class."],
    ["Study Notes", "Take notes during the studies. Private to you and saved as you type."],
    ["My Group", "Your group, your leader and your bracelet."],
    ["Verse and Bracelets", "Verse of the day, and every group's bracelet and verse."],
    ["Prayer", "Share requests and pray for teammates on the Prayer wall."],
    ["Events, Photos, MCastles", "Team events, team photos and MCastles photo of the week."],
    ["Private", "Message Coach Ant. Nobody else sees it."],
  ]},
  { id: "help", icon: "chat", go: "settings", goLabel: "Open Settings", title: "Something not working?", items: [
    ["App looks old or a button is missing", "Close the app fully (swipe it away) and reopen it from the Home Screen icon."],
    ["No notifications", "Open the app from the Home Screen icon, then Settings, Notifications. If it says blocked: iPhone Settings, Notifications, TF College, Allow Notifications."],
    ["Face ID stopped working", "Sign in with your PIN, then Settings, Face ID, Turn on again."],
    ["A set is wrong on the rack", "Tap Edit, move or delete on that set."],
    ["Still stuck", "Use Private to message Coach Ant. Screenshots help."],
  ]},
];

// Small picture of what each part of the app looks like.
function Preview({ id }) {
  if (id === "class") return (
    <div className="gd-pv gd-pv-week">{(() => { const w = weekTimes(ymdOf(new Date())), f = (d) => fmtMin(w[d].start).replace(/am|pm/, ""); const g = (d) => (w[d] ? f(d) : "Off"); return [["Mon", g(1)], ["Tue", g(2)], ["Wed", g(3)], ["Thu", g(4)], ["Fri", g(5)]]; })().map(([d, t]) => <span key={d} className={t === "Off" ? "is-off" : ""}><small>{d}</small><b>{t}</b></span>)}</div>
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
  if (id === "compete") return (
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
  useEffect(() => {
    try {
      const want = localStorage.getItem("tf_guide_open");
      if (want && SECTIONS.some((x) => x.id === want)) { localStorage.removeItem("tf_guide_open"); setI(SECTIONS.findIndex((x) => x.id === want)); setOpen(want); return; }
      const n = parseInt(localStorage.getItem("tf_guide_step") || "0", 10); if (n > 0 && n < SECTIONS.length) setI(n);
    } catch (e) {}
  }, []);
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
