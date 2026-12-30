// Shared lifting definitions — the athlete Iron Room, the rack station and the
// coach views all read from here so they can't drift apart.
import { supabase } from "./supabase";

export const DAYS=["Mon","Tue","Thu","Fri"];
export const DAY_LABELS={Mon:"Monday",Tue:"Tuesday",Thu:"Thursday",Fri:"Friday"};
// Tier = how the coach ranks the lift. Shown as a colored stripe + chip.
export const TIERS={
  1:{c:"#8e7cf0",chip:"T1 · Primary",short:"T1"},
  2:{c:"#3fa577",chip:"T2 · Secondary",short:"T2"},
  3:{c:"#d9822b",chip:"T3 · Accessory",short:"T3"},
  circuit:{c:"#d9534f",chip:"Circuit · 3 rounds · 30s on / 15s off",short:"Circuit"},
  guns_and_glory:{c:"#c9a640",chip:"Guns & Glory",short:"G&G"},
};

// "2026-11-16" → local date. new Date("2026-11-16") is UTC midnight, which
// shows as the previous day on phones in Eastern time.
export const pd=(s)=>{const[y,m,d]=String(s).slice(0,10).split("-").map(Number);return new Date(y,m-1,d);};
export const fmtD=(s,o={month:"short",day:"numeric"})=>pd(s).toLocaleDateString("en-US",o);

// Band resistance colors — orange (lightest) → red → black → green → blue (max)
export const BAND_COLORS=[
  {id:"orange",label:"Orange",hex:"#E8720C",resistance:"Lightest"},
  {id:"red",   label:"Red",   hex:"#C0392B",resistance:"Light"},
  {id:"black", label:"Black", hex:"#222",   resistance:"Medium"},
  {id:"green", label:"Green", hex:"#1E6B3A",resistance:"Heavy"},
  {id:"blue",  label:"Blue",  hex:"#1A4F8A",resistance:"Max"},
];

// Medicine ball preset weights (lbs)
export const MB_WEIGHTS=[6,8,10,12,14,16,20];

// Kettlebell color → weight (lbs)
export const KB_COLORS=[
  {id:"white",  label:"White",  hex:"#e8e8e8", textColor:"#222", weight:8.8},
  {id:"pink",   label:"Pink",   hex:"#e91e8c", textColor:"#fff", weight:17.6},
  {id:"blue",   label:"Blue",   hex:"#1A4F8A", textColor:"#fff", weight:26.4},
  {id:"yellow", label:"Yellow", hex:"#f5c518", textColor:"#222", weight:35.2},
  {id:"purple", label:"Purple", hex:"#7B2D8B", textColor:"#fff", weight:44.1},
  {id:"green",  label:"Green",  hex:"#1E6B3A", textColor:"#fff", weight:52.9},
  {id:"orange", label:"Orange", hex:"#E8720C", textColor:"#fff", weight:61.7},
  {id:"red",    label:"Red",    hex:"#C0392B", textColor:"#fff", weight:70.5},
  {id:"gray",   label:"Gray",   hex:"#708090", textColor:"#fff", weight:79.4},
];

export const DEFAULT_PROGRAM={
  Mon:[
    {name:"BB Front Squat / Pitshark",    tier:1,sets:"8 (4x5)",                inputType:"weight"},
    {name:"Seated Cable Rows",             tier:1,sets:"12, 8, 8 (2:2:0)",       inputType:"weight"},
    {name:"DB Curl to Press",              tier:1,sets:"3x8",                    inputType:"weight"},
    {name:"DB Incline Bench Press",        tier:2,sets:"12, 10, 10, 8",          inputType:"weight"},
    {name:"ISOphit Copenhagen Holds",      tier:2,sets:"3x20s ea",               inputType:"bodyweight"},
    {name:"KB Swing Switches",             tier:2,sets:"3x7e",                   inputType:"kb"},
    {name:"KB SA Situp",                   tier:3,sets:"3x6e",                   inputType:"kb"},
    {name:"KB Banded Deadbug",             tier:3,sets:"3x9e",                   inputType:"band_kb"},
    {name:"DB Birddog Row on Bench",       tier:3,sets:"3x10e",                  inputType:"weight"},
  ],
  Tue:[
    {name:"BB Hang Cleans",                tier:1,sets:"4x6",                    inputType:"weight"},
    {name:"LM Banded Push Press",          tier:1,sets:"4x10",                   inputType:"band_weight"},
    {name:"TRX T,Y,I",                     tier:1,sets:"3x6e",                   inputType:"bodyweight"},
    {name:"SL/Pistol Squat",               tier:2,sets:"3x7e",                   inputType:"weight_kb"},
    {name:"DB/KB Kickstand Hinge",         tier:2,sets:"3x8e",                   inputType:"kb"},
    {name:"DB Chest Supported Row",        tier:2,sets:"3x10e",                  inputType:"weight"},
    {name:"Cable Rope Trunk Rotation",     tier:3,sets:"3x10e",                  inputType:"weight"},
    {name:"Dragon Flag",                   tier:3,sets:"3x9",                    inputType:"bodyweight"},
    {name:"KB Farmer & Waiter Carry",      tier:3,sets:"3x20 yards",               inputType:"kb2_yards"},
  ],
  Thu:[
    {name:"SA Banded Rot. Jammer Press",   tier:1,sets:"4x5e",                   inputType:"band_weight"},
    {name:"SA Lat Pull Down",              tier:1,sets:"4x14e",                  inputType:"weight"},
    {name:"DB Pronated Trap Raise",        tier:1,sets:"3x15",                   inputType:"weight"},
    {name:"Heavy Prowler Sprint",          tier:2,sets:"4x20 yards",               inputType:"weight_yards"},
    {name:"Weighted Plank Holds",          tier:2,sets:"3x30s",                  inputType:"weight"},
    {name:"KB Shrugs",                     tier:2,sets:"3x15",                   inputType:"kb"},
    {name:"Battle Rope Waves",             tier:"circuit",sets:"30s",            inputType:"bodyweight"},
    {name:"Wall Sit w/ Band Pull Apart",   tier:"circuit",sets:"30s",            inputType:"bodyweight"},
    {name:"Dead Hangs",                    tier:"circuit",sets:"30s",            inputType:"bodyweight"},
    {name:"TRX Bicep Curl",                tier:"circuit",sets:"30s",            inputType:"bodyweight"},
    {name:"SL Box Jumps",                  tier:"circuit",sets:"30s",            inputType:"bodyweight"},
    {name:"DB Lat Box Step Ups",           tier:"circuit",sets:"30s",            inputType:"weight"},
  ],
  Fri:[
    {name:"BB Deadlifts",                  tier:1,sets:"8,4,4,3",               inputType:"weight"},
    {name:"DB RFESS (3:0:0)",              tier:1,sets:"4x6e",                   inputType:"weight"},
    {name:"MB Rot Wall Toss",              tier:1,sets:"3x8e",                   inputType:"mb"},
    {name:"BB Push Press",                 tier:2,sets:"4x7e",                   inputType:"weight"},
    {name:"SA DB Bent Over Row",           tier:2,sets:"15e,13e,11e,9e",         inputType:"weight"},
    {name:"Banded Cable Pallof Press",     tier:2,sets:"3x12e",                  inputType:"band_pallof"},
    {name:"DB ISO Hammer Curl",            tier:"guns_and_glory",sets:"3x12e",   inputType:"weight"},
    {name:"DB Bench Skull Crusher",        tier:"guns_and_glory",sets:"15,13,12",inputType:"weight"},
    {name:"DB Crazy 8's",                  tier:"guns_and_glory",sets:"3x8e",    inputType:"weight",note:"Front · Upright · Lat · Rear Delt"},
  ],
};

export const epley=(w,r)=>r===1?w:Math.round(w*(1+r/30));
// Est. 1RM gets unreliable past 10 reps, so those sets never count as a PR.
export const PR_MAX_REPS=10;
export const prMetric=(lift,w,r)=>{w=parseFloat(w)||0;r=parseInt(r)||1;if(!w)return null;if(isVert(lift))return w;if(r>PR_MAX_REPS)return null;return epley(w,r);};
// Is this new set a PR worth celebrating? Only when it beats the best from
// before today, and only for the first set today that does (one popup per lift per day).
export function isNewPR(rows,lift,w,r,today,metric=prMetric){
  const m=metric(lift,w,r); if(m==null)return null;
  let before=null,todayBest=null;
  for(const x of rows||[]){const v=metric(lift,x.weight,x.reps);if(v==null)continue;const d=String(x.date||"").slice(0,10);
    if(d<today){if(before==null||v>before)before=v;}else if(d===today){if(todayBest==null||v>todayBest)todayBest=v;}}
  if(before==null||m<=before)return null;
  if(todayBest!=null&&todayBest>before)return null; // already celebrated today
  return {value:m,prev:before};
}

export const VERT_LIFTS=new Set(["pvc max vert"]);
export const isVert=(name)=>VERT_LIFTS.has((name||"").toLowerCase());

// Eastern-time "today" — class runs on ET, so a late-night phone elsewhere still
// logs to the right day.
export const nowET=()=>new Date(new Date().toLocaleString("en-US",{timeZone:"America/New_York"}));
export const ymd=(d)=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
export const todayET=()=>ymd(nowET());
export const weekdayET=()=>["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][nowET().getDay()];

// Active program from the coach's Program tab, with each lift's input type
// filled in from DEFAULT_PROGRAM by name when the upload didn't set one.
export async function loadProgram(){
  try{
    const{data}=await supabase.from("announcements").select("message").eq("type","program").eq("active",true)
      .order("created_at",{ascending:false}).limit(1);
    if(data&&data[0]){
      const p=JSON.parse(data[0].message||"{}");
      if(p.days){
        const merged={};
        Object.keys(p.days).forEach(day=>{
          merged[day]=(p.days[day]||[]).map(lift=>{
            const def=(DEFAULT_PROGRAM[day]||[]).find(d=>d.name===lift.name);
            return{...lift,inputType:lift.inputType||def?.inputType||"weight"};
          });
        });
        return{program:merged,phase:p.phase||""};
      }
      if(p.lifts){
        const mk=()=>p.lifts.map((l,i)=>({name:l,tier:i<2?1:i<4?2:3,inputType:"weight"}));
        return{program:{Mon:mk(),Tue:mk(),Thu:mk(),Fri:mk()},phase:p.phase||""};
      }
    }
  }catch(e){}
  return{program:DEFAULT_PROGRAM,phase:"Current Program"};
}

// Turn the coach's prescription into a list of sets.
//   "8, 6, 5, 4" → 8 6 5 4        "4 x 8 (3:0:0)" → 8 8 8 8 (tempo ignored)
//   "3 x 5e" → 5 5 5               "9, 7, (5, 4 (0:2:0))" → 9 7 5 4
//   "3 x 30s" → 30s ×3 (timed)     "3 x 20yds" → 20 yds ×3     "8 (4x5)" → 8 5 5 5 5
export function parseSets(raw){
  let s=String(raw||"").toLowerCase();
  s=s.replace(/\(\s*\d+\s*:\s*\d+\s*:\s*\d+\s*\)/g," ");          // tempo like (3:0:0)
  // "3 Rounds: 30s on / 15s off" → 3 x 30s (the rest interval isn't a set)
  s=s.replace(/(\d+)\s*rounds?\s*:?\s*(\d+\s*(?:s|sec|secs))\s*on\b[^,;]*/g,"$1 x $2");
  s=s.replace(/\/\s*\d+\s*(?:s|sec|secs)\s*off/g," ");
  s=s.replace(/[\[\]]/g," ");                                         // [4, 4, 3, 2] groups
  s=s.replace(/\((?![\s\d,x×:e]*\))[^)]*\)/g," ");                     // notes like (QUALITY REPS)
  s=s.replace(/[()]/g," ");
  const unit="(s|sec|secs|yds|yards|yd|ea|each|e)?";
  // A rep range ("2-4") is one set, not two.
  const num="(\\d+(?::\\d+|\\s*[-–]\\s*\\d+)?)";
  const re=new RegExp("(\\d+)\\s*[x×]\\s*"+num+"\\s*"+unit+"|"+num+"\\s*"+unit,"g");
  const out=[];
  const mk=(v,u)=>{
    const rg=/^(\d+)\s*[-–]\s*(\d+)$/.exec(v);
    if(rg)return{target:parseInt(rg[2],10),label:rg[1]+"–"+rg[2]};
    if(v.includes(":")||u==="s"||u==="sec"||u==="secs")return{target:null,label:v.includes(":")?v:v+"s",timed:true};
    if(u==="yds"||u==="yards"||u==="yd")return{target:parseInt(v,10),label:v+" yds",yards:true};
    return{target:parseInt(v,10),label:String(parseInt(v,10))};
  };
  let m;
  while((m=re.exec(s))&&out.length<12){
    if(m[1]){const n=Math.min(10,parseInt(m[1],10));for(let i=0;i<n&&out.length<12;i++)out.push(mk(m[2],m[3]));}
    else if(m[4])out.push(mk(m[4],m[5]));
  }
  return out;
}

// Compound barbell lifts: athletes log only their last 3 prescribed sets (the
// working sets), so progress shows without logging warm-ups. The coach's full
// prescription still shows as the plan. A program lift can force it either way
// with topSet: true / false.
const COMPOUND=/\b(barbell|bb|ssb|trap bar|hex bar|safety bar)\b|clean|snatch|jerk|deadlift/i;
export const isTopSetLift=(lift)=>!!lift&&(lift.topSet===true||(lift.topSet!==false&&lift.tier===1&&(lift.inputType||"weight")==="weight"&&COMPOUND.test(lift.name||"")));
export function setsFor(lift){
  const p=parseSets(lift?.sets);
  if(isTopSetLift(lift)){
    const work=(p.length?p:[{target:null,label:"Set"},{target:null,label:"Set"},{target:null,label:"Set"}]).slice(-3);
    return work.map((x)=>({...x,work:true}));
  }
  return p.length?p:[{target:null,label:"Set"}];
}
// The heaviest set of a session (by estimated 1RM) — "last time" for a top-set lift.
export const heaviest=(rows)=>(rows||[]).reduce((b,h)=>!b||epley(parseFloat(h.weight)||0,parseInt(h.reps)||1)>epley(parseFloat(b.weight)||0,parseInt(b.reps)||1)?h:b,null);

// Quick-pick weights for a lift: plate loads for a barbell, dumbbell sizes for
// dumbbells, even steps for cables and machines. The row scrolls sideways and
// opens centered on last time's weight.
const PLATES=Array.from({length:46},(_,i)=>45+i*10); // 45, 55, … 495 in 10 lb steps
const DUMBBELLS=[5,10,15,20,25,30,35,40,45,50,55,60,65,70,75,80,90,100];
const STEPS=[10,20,30,40,50,60,70,80,90,100,110,120,130,140,150,160,180,200];
export function weightPresets(lift){
  const n=(lift?.name||"");
  return /\b(barbell|bb|ssb|trap bar|hex bar|safety bar)\b|clean|snatch|jerk|deadlift|squat/i.test(n)&&!/\b(db|dumbbell|kb|kettlebell)\b/i.test(n)?PLATES
    :/\b(db|dumbbell)\b/i.test(n)?DUMBBELLS:STEPS;
}
// Scroll a quick-pick row so the picked or last-time weight is in the middle (once).
export function centerPreset(el){
  if(!el||el.dataset.centered)return;
  const t=el.querySelector(".is-on")||el.querySelector(".is-last");
  if(t)el.scrollLeft=t.offsetLeft-el.clientWidth/2+t.clientWidth/2;
  el.dataset.centered="1";
}

// Bar speed typed without its decimal point ("51", "87") — nobody moves a barbell at
// over 3 m/s, so read it as hundredths (0.51, 0.87).
export const normVel=(v)=>{const n=parseFloat(v);if(!(n>0))return null;const x=n>3&&n<=300?n/100:n;return Math.round(x*100)/100;};

// Vitruve bar speed for a compound lift: average velocity (MPV) on every
// working set. The program's target shows when it's an average/MPV target
// (">.30 m/s MPV", ".67 to .95 m/s"); peak targets aren't comparable, so none.
export function velocityTarget(lift){
  const t=String(lift?.sets||"");
  let target=null;
  if(!/peak/i.test(t)){
    const range=/(\d*\.\d+|\d+(?:\.\d+)?)\s*(?:to|-|–)\s*(\d*\.\d+|\d+(?:\.\d+)?)\s*m\/s/i.exec(t);
    const min=/>\s*(\d*\.\d+|\d+(?:\.\d+)?)\s*m\/s/i.exec(t);
    const f=(x)=>String(parseFloat(x));
    target=range?f(range[1])+"–"+f(range[2])+" m/s":min?"above "+f(min[1])+" m/s":null;
  }
  return{kind:"mean",field:"mean_velocity",label:"Fastest rep MPV",target};
}

// One PR per athlete + lift + day: the day's best that beat everything before it.
// (With every set logged, a single session can produce several "beats" — count once.)
export function prEvents(rows,{skip=new Set(["10/5 rsi","standing sl vert"])}={}){
  const byKeyDay={};
  for(const r of rows||[]){
    const lift=(r.lift||"").toLowerCase();
    if(skip.has(lift))continue;
    const metric=prMetric(r.lift,r.weight,r.reps); if(metric==null)continue;
    const k=r.athlete_id+"|"+lift+"|"+String(r.date||"").slice(0,10);
    if(!byKeyDay[k]||metric>byKeyDay[k].metric)byKeyDay[k]={...r,metric};
  }
  const days=Object.values(byKeyDay).sort((a,b)=>String(a.date)<String(b.date)?-1:String(a.date)>String(b.date)?1:String(a.created_at||"")<String(b.created_at||"")?-1:1);
  const best={},ev=[];
  for(const d of days){
    const k=d.athlete_id+"|"+(d.lift||"").toLowerCase();
    const prev=best[k];
    if(prev!=null&&d.metric>prev)ev.push({id:d.id,athlete_id:d.athlete_id,lift:d.lift,metric:d.metric,unit:isVert(d.lift)?"in":"lbs",delta:Math.round(d.metric-prev),date:d.date,created_at:d.created_at});
    if(prev==null||d.metric>prev)best[k]=d.metric;
  }
  return ev;
}
