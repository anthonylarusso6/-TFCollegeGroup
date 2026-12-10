import { useState, useEffect } from "react";
import { hTap } from "../lib/haptics";

// Calories and macros for gaining muscle or losing fat.
// Mifflin-St Jeor BMR x activity, then a goal adjustment. Protein 1 g per lb.
const ACT = [
  { id: "light", label: "Class days only", f: 1.5 },
  { id: "mod", label: "Class + practice", f: 1.65 },
  { id: "high", label: "Two-a-days / in season", f: 1.8 },
];
const GOALS = [
  { id: "lose", label: "Lose fat", adj: -450, rate: "0.5-1 lb a week" },
  { id: "keep", label: "Maintain", adj: 0, rate: "hold steady" },
  { id: "gain", label: "Gain muscle", adj: 300, rate: "0.25-0.5 lb a week" },
];
const load = () => { try { return JSON.parse(localStorage.getItem("tf_bodycomp") || "{}"); } catch (e) { return {}; } };

export default function BodyCompCalc({ weight, female }) {
  const saved = typeof window !== "undefined" ? load() : {};
  const [w, setW] = useState(weight ? String(weight) : saved.w || "");
  const [ft, setFt] = useState(saved.ft || "");
  const [inch, setIn] = useState(saved.in || "");
  const [age, setAge] = useState(saved.age || "");
  const [sex, setSex] = useState(saved.sex || (female ? "f" : "m"));
  const [act, setAct] = useState(saved.act || "mod");
  const [goal, setGoal] = useState(saved.goal || "gain");
  useEffect(() => { if (weight && !w) setW(String(weight)); }, [weight]);
  useEffect(() => { try { localStorage.setItem("tf_bodycomp", JSON.stringify({ w, ft, in: inch, age, sex, act, goal })); } catch (e) {} }, [w, ft, inch, age, sex, act, goal]);

  const lb = parseFloat(w), hIn = (parseFloat(ft) || 0) * 12 + (parseFloat(inch) || 0), yrs = parseFloat(age);
  const ok = lb > 70 && hIn > 48 && yrs > 12;
  let out = null;
  if (ok) {
    const kg = lb * 0.4536, cm = hIn * 2.54;
    const bmr = 10 * kg + 6.25 * cm - 5 * yrs + (sex === "f" ? -161 : 5);
    const tdee = bmr * ACT.find((a) => a.id === act).f;
    const g = GOALS.find((x) => x.id === goal);
    const cals = Math.round((tdee + g.adj) / 10) * 10;
    const protein = Math.round(lb * 1.0);
    const fat = Math.round((cals * 0.27) / 9);
    const carbs = Math.max(0, Math.round((cals - protein * 4 - fat * 9) / 4));
    out = { tdee: Math.round(tdee / 10) * 10, cals, protein, fat, carbs, rate: g.rate, water: Math.round(lb * 0.6) };
  }
  const Chips = ({ list, val, set }) => (
    <div className="bc-chips">{list.map((x) => <button key={x.id} className={"tfx-chipbtn tfx-press" + (val === x.id ? " is-on" : "")} onClick={() => { hTap(); set(x.id); }}>{x.label}</button>)}</div>
  );
  return (
    <section className="tfx-card bc">
      <div className="tfx-eyebrow">Calculator</div>
      <h3>How much should you eat?</h3>
      <Chips list={GOALS} val={goal} set={setGoal} />
      <div className="bc-grid">
        <label>Weight (lb)<input type="number" inputMode="decimal" value={w} onChange={(e) => setW(e.target.value)} placeholder="185" /></label>
        <label>Height<span className="bc-h"><input type="number" inputMode="numeric" value={ft} onChange={(e) => setFt(e.target.value)} placeholder="5" /><em>ft</em><input type="number" inputMode="numeric" value={inch} onChange={(e) => setIn(e.target.value)} placeholder="11" /><em>in</em></span></label>
        <label>Age<input type="number" inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value)} placeholder="20" /></label>
        <label>Sex<span className="bc-sex">{[["m", "Male"], ["f", "Female"]].map(([k, l]) => <button key={k} className={"tfx-chipbtn tfx-press" + (sex === k ? " is-on" : "")} onClick={() => setSex(k)}>{l}</button>)}</span></label>
      </div>
      <div className="bc-lbl">How active are you?</div>
      <Chips list={ACT} val={act} set={setAct} />
      {out ? (
        <div className="bc-out">
          <div className="bc-big"><b className="tfx-num">{out.cals.toLocaleString()}</b><span>calories a day</span><small>Maintenance is about {out.tdee.toLocaleString()} · aim for {out.rate}</small></div>
          <div className="bc-macros">
            <div><b className="tfx-num">{out.protein}g</b><span>Protein</span></div>
            <div><b className="tfx-num">{out.carbs}g</b><span>Carbs</span></div>
            <div><b className="tfx-num">{out.fat}g</b><span>Fat</span></div>
            <div><b className="tfx-num">{out.water}oz</b><span>Water</span></div>
          </div>
          <p className="bc-note">A starting point, not a rule. Weigh in Mon/Fri. If your weight isn't moving the right way after 2 weeks, change by 200 calories. Talk to a coach or doctor before big changes.</p>
        </div>
      ) : <p className="bc-note">Enter your weight, height and age to see your numbers.</p>}
    </section>
  );
}

// Plain advice for gaining muscle and losing fat, shown above the calculator.
export function BodyCompTips() {
  const [tab, setTab] = useState("gain");
  const T = {
    gain: { title: "Gaining muscle", items: [
      ["Eat a little more, not a lot", "About 250-350 calories above maintenance. Gaining faster than 0.5 lb a week is mostly fat."],
      ["Protein every meal", "About 1 g per pound of body weight a day, spread over 3-5 meals (30-50 g each). Meat, eggs, Greek yogurt, milk, fish, shakes."],
      ["Train hard and progress", "Add weight or reps over the weeks on your main lifts. Muscle grows from more work over time."],
      ["Carbs fuel training", "Rice, potatoes, oats, pasta, fruit, especially before and after lifting."],
      ["Sleep 8+ hours", "Most muscle repair happens while you sleep."],
    ]},
    lose: { title: "Losing body fat", items: [
      ["Small daily deficit", "About 400-500 calories under maintenance. Losing 0.5-1 lb a week keeps your strength."],
      ["Keep protein high", "About 1 g per pound. It protects muscle and keeps you full."],
      ["Keep lifting heavy", "Lifting tells your body to keep muscle while fat comes off. Don't stop training to diet."],
      ["Watch liquid calories", "Soda, juice, energy drinks and alcohol add up fast. Drink water."],
      ["Fill half the plate with veggies", "Big volume, few calories. Lean protein and smart carbs on the rest."],
    ]},
  }[tab];
  return (
    <section className="tfx-card bc">
      <div className="tfx-eyebrow">Body composition</div>
      <div className="bc-chips">{[["gain", "Gain muscle"], ["lose", "Lose fat"]].map(([k, l]) => <button key={k} className={"tfx-chipbtn tfx-press" + (tab === k ? " is-on" : "")} onClick={() => { hTap(); setTab(k); }}>{l}</button>)}</div>
      <h3>{T.title}</h3>
      <ol className="gd-list">{T.items.map(([t, d]) => <li key={t}><b>{t}</b><p>{d}</p></li>)}</ol>
      <p className="bc-note">Both: weigh in Monday and Friday mornings, hit your water and protein, and sleep. Change happens over weeks, not days.</p>
    </section>
  );
}
