import { useState } from "react";
import Icon from "./Icon";
import { hTap } from "../lib/haptics";

// The full "how everything works" guide for new and returning athletes.
const SECTIONS = [
  { id: "start", icon: "home", title: "Getting started", items: [
    ["Sign in", "Pick your name, then use Face ID or your 4-digit PIN. Turn on Face ID once and you won't need the PIN again."],
    ["Add it to your Home Screen", "In Safari tap Share (square with the arrow), then Add to Home Screen. Open TF College from there. It runs full screen and notifications only work this way on iPhone."],
    ["Turn on notifications", "Tap Turn on notifications on your home screen. You get reminders Mon/Fri 8:50 (weigh in), Tue/Thu 9:20 (session soon) and 11:15 after class."],
    ["Your home screen", "Top card shows your next class and the week. Below that: your readiness, habits, group PRs and anything your coach posted."],
  ]},
  { id: "class", icon: "calendar", title: "Class days and check-in", items: [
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
  { id: "iron", icon: "barbell", title: "Iron Room (your phone)", items: [
    ["Accessories", "The rack only takes the barbell lifts. Log your accessories in the Iron Room on your phone after the workout. Your coach sees who finished."],
    ["Your progress", "Every set is saved. The dashboard shows your best estimated max per lift, your speed chart and how you've grown over time."],
    ["PRs", "A PR is when you beat your best from before today (estimated max from sets of 10 reps or fewer). You get one PR per lift per day. Your group sees it in the PR feed."],
  ]},
  { id: "insights", icon: "activity", title: "Insights, readiness and habits", items: [
    ["Readiness (0-100)", "Built from last night's sleep, HRV and resting heart rate compared with your own normal, plus how you feel and your recent training. It starts after 7 days of data."],
    ["Connect a device", "Apple Watch works through the TF shortcut. Ultrahuman, Oura or WHOOP rings can share into Apple Health. No device? Do the 20-second morning check-in."],
    ["Habits", "Water and nutrition are required every class day. Sleep fills in from your watch or ring automatically; if it doesn't, enter your hours."],
  ]},
  { id: "weight", icon: "scale", title: "Weight", items: [
    ["Weigh in", "Monday and Friday, morning, before you eat, same scale. That's the number that tracks real change."],
    ["Calculator", "The Weight tab has a calculator for how many calories and how much protein you need to gain muscle or lose fat."],
  ]},
  { id: "culture", icon: "pray", title: "Faith, culture and accountability", items: [
    ["Mindset Monday", "Led by Kevin before Monday's class."],
    ["Fellowship Friday", "Devotional and discussion before Friday's class."],
    ["Your bracelet", "Your group's bracelet color and verse. Wear it."],
    ["Callouts", "Hold the standard. In Callouts you can call out yourself (25 crunches each) or a teammate (30 each). Owning it yourself costs less."],
    ["Notes and prayer", "Take notes during studies in Notes (private to you). Share requests on the Prayer wall."],
  ]},
  { id: "help", icon: "chat", title: "Something not working?", items: [
    ["Not seeing an update", "Close the app fully (swipe it away) and open it again."],
    ["No notifications", "iPhone Settings, Notifications, TF College, Allow Notifications. Then turn them on in the app."],
    ["Still stuck", "Tell Coach Ant. Screenshots help."],
  ]},
];

export default function GuideTab() {
  const [open, setOpen] = useState("start");
  return (
    <div className="tfx af gd">
      <header className="tfx-hb-head">
        <div>
          <div className="tfx-eyebrow">New or coming back?</div>
          <h2>How everything works</h2>
          <p className="af-sub">Tap a section. Everything you need to know about the app, the rack and class.</p>
        </div>
      </header>
      {SECTIONS.map((s) => {
        const on = open === s.id;
        return (
          <section key={s.id} className={"tfx-card gd-sec" + (on ? " is-open" : "")}>
            <button className="gd-head tfx-press" aria-expanded={on} onClick={() => { hTap(); setOpen(on ? null : s.id); }}>
              <span className="gd-ic"><Icon name={s.icon} size={20} /></span>
              <b>{s.title}</b>
              <span className="gd-chev" aria-hidden="true"><Icon name="chevronRight" size={18} /></span>
            </button>
            {on && (
              <ol className="gd-list">
                {s.items.map(([t, d]) => <li key={t}><b>{t}</b><p>{d}</p></li>)}
              </ol>
            )}
          </section>
        );
      })}
    </div>
  );
}
