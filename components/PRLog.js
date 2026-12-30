import { isClassDate } from "../lib/classSchedule";
import { useState, useEffect, useMemo } from "react";
import { GREEN, GOLD, STEEL, ORANGE } from "../lib/constants";
import { supabase } from "../lib/supabase";
import { isFemale as computeFemale } from "../lib/teams";
import { nowEST } from "../lib/dates";
import Icon from "./Icon";
import SpeedChart from "./SpeedChart";
import SpeedMeter from "./SpeedMeter";
import { Skeleton, SkeletonList } from "./Skeleton";
import { hSuccess } from "../lib/haptics";
import { pulseMood } from "../lib/ambient";
import { smoothPath } from "../lib/chart";
import { fetchAll } from "../lib/fetchAll";
import { isNewPR, prMetric, DAYS, DAY_LABELS, TIERS, pd, fmtD, BAND_COLORS, MB_WEIGHTS, KB_COLORS, epley, VERT_LIFTS, isVert, loadProgram, parseSets, todayET, setsFor, isTopSetLift, heaviest, weightPresets, centerPreset, velocityTarget, normVel } from "../lib/lifting";

// Gender-specific T&F reference standards
const CATS_M=[
  {id:"lower", label:"Lower Body", ref:315, w:0.30},
  {id:"push",  label:"Push",       ref:225, w:0.20},
  {id:"pull",  label:"Pull",       ref:185, w:0.15},
  {id:"hinge", label:"Hinge",      ref:365, w:0.35},
];
const CATS_F=[
  {id:"lower", label:"Lower Body", ref:185, w:0.30},
  {id:"push",  label:"Push",       ref:115, w:0.20},
  {id:"pull",  label:"Pull",       ref:100, w:0.15},
  {id:"hinge", label:"Hinge",      ref:225, w:0.35},
];

const EXCLUDED_CATS=new Set(["weighted box dips","ab rollout","mb slam to shotput","mb oh sit up throw"]);

const getCat=(name)=>{
  const n=(name||"").toLowerCase();
  if(EXCLUDED_CATS.has(n)||VERT_LIFTS.has(n))return null;
  if(n.includes("deadlift")||n.includes(" clean")||n.includes("snatch")||n.includes("swing")||n.includes("rdl")||n.includes("hinge"))return "hinge";
  if(n.includes("squat")||n.includes("lunge")||n.includes("step up"))return "lower";
  if(n.includes("bench")||n.includes("press")||n.includes("push")||n.includes("dip")||n.includes("jerk"))return "push";
  if(n.includes("pull")||n.includes("row")||n.includes("curl"))return "pull";
  return null;
};

const rankSuffix=(n)=>n===1?"st":n===2?"nd":n===3?"rd":"th";
const rankMedal=(n)=>n===1?"#D4AF37":n===2?"#A8B0B8":n===3?"#B87333":null;

const strTier=(pct)=>{
  if(pct>=120)return{label:"Elite",color:GOLD,bg:GOLD+"28"};
  if(pct>=100)return{label:"Strong",color:GREEN,bg:GREEN+"28"};
  if(pct>=80) return{label:"Building",color:ORANGE,bg:ORANGE+"28"};
  return{label:"Starting",color:STEEL,bg:STEEL+"28"};
};

const piColor=(score)=>{
  if(score>=80)return GOLD;
  if(score>=60)return GREEN;
  if(score>=40)return ORANGE;
  return STEEL;
};

export default function PRLog({athleteId,gender,onNavigate}){
  const _estNow=nowEST();
  const today=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][_estNow.getDay()];
  const defaultDay=DAYS.includes(today)?today:"Mon";
  const isClassDay=DAYS.includes(today)||isClassDate(_estNow);
  const[view,setView]=useState("log");
  const[activeDay,setActiveDay]=useState(defaultDay);
  const[program,setProgram]=useState(null);
  const[phase,setPhase]=useState("");
  const[logs,setLogs]=useState({});
  const[inputs,setInputs]=useState({});
  const[saving,setSaving]=useState(null);
  const[saved,setSaved]=useState(null);
  const[loadError,setLoadError]=useState("");
  const[expanded,setExpanded]=useState(null);
  const[deleting,setDeleting]=useState(null);
  const[confirmDelete,setConfirmDelete]=useState(null);
  const[selLift,setSelLift]=useState(null);
  const[teamPrLogs,setTeamPrLogs]=useState([]);
  const[teamAthletes,setTeamAthletes]=useState([]);
  const[latestBW,setLatestBW]=useState(null);
  const[teamLoaded,setTeamLoaded]=useState(false);
  const[bwDone,setBwDone]=useState({});
  const[showPriorPhase,setShowPriorPhase]=useState(false);
  const[sessionDone,setSessionDone]=useState(()=>new Set()); // lifts finished early ("Finish lift") this session
  const[reopened,setReopened]=useState(()=>new Set()); // completed lifts opened again to add/fix a set
  const[celebrate,setCelebrate]=useState(null); // {lift,value,unit} → PR confetti overlay
  const[showSessionEnd,setShowSessionEnd]=useState(false); // end-of-workout → log weight/habits
  const[sessionEndAcked,setSessionEndAcked]=useState(false); // only prompt once per session

  useEffect(()=>{
    (async()=>{const r=await loadProgram();setProgram(r.program);setPhase(r.phase);})();
  },[]);
  // Bodyweight/band lifts finished with "Mark done" are saved, so coaches can see them.
  useEffect(()=>{
    if(!athleteId)return;
    supabase.from("announcements").select("message").eq("type","lift_done").eq("day",String(athleteId)).eq("week_label",todayET())
      .then(({data})=>{if(data&&data.length)setBwDone(p=>{const n={...p};data.forEach(d=>{n[d.message]=true;});return n;});},()=>{});
  },[athleteId]);
  const toggleBwDone=(name,on)=>{
    setBwDone(p=>({...p,[name]:on}));
    const q=supabase.from("announcements");
    (on?q.insert({type:"lift_done",day:String(athleteId),week_label:todayET(),message:name,active:false})
       :q.delete().eq("type","lift_done").eq("day",String(athleteId)).eq("week_label",todayET()).eq("message",name)).then(()=>{},()=>{});
  };

  // Sets come from this phone and from the rack iPad, so the log reloads when the app
  // comes back on screen and every 20 seconds while the Iron Room is open.
  const loadLogs=async(quiet)=>{
    if(!athleteId)return;
    try{
      let data;
      try{data=await fetchAll(()=>supabase.from("pr_log").select("*").eq("athlete_id",athleteId).order("date",{ascending:false}).order("id",{ascending:false}));}
      catch(error){if(!quiet)setLoadError(error.message||String(error));return;}
      const grouped={};
      (data||[]).forEach(r=>{
        if(!grouped[r.lift])grouped[r.lift]=[];
        grouped[r.lift].push(r);
      });
      setLogs(grouped);
    }catch(e){if(!quiet)setLoadError(e.message);}
  };
  useEffect(()=>{
    if(!athleteId)return;
    loadLogs(false);
    const onVis=()=>{if(document.visibilityState==="visible")loadLogs(true);};
    document.addEventListener("visibilitychange",onVis);
    const t=setInterval(()=>{if(document.visibilityState==="visible")loadLogs(true);},20000);
    return()=>{document.removeEventListener("visibilitychange",onVis);clearInterval(t);};
  },[athleteId]);

  // Load team data lazily when dashboard opens
  useEffect(()=>{
    if(view!=="dashboard"||teamLoaded||!athleteId)return;
    (async()=>{
      try{
        const data=await fetchAll(()=>supabase.from("pr_log").select("athlete_id,lift,weight,reps").order("id"));
        setTeamPrLogs(data||[]);
      }catch(e){}
      try{
        const{data}=await supabase.from("athletes").select("id,gender").eq("status","active");
        setTeamAthletes(data||[]);
      }catch(e){}
      setTeamLoaded(true);
    })();
  },[view,athleteId]);

  // Load latest bodyweight eagerly so BW toggle works in the log view
  useEffect(()=>{
    if(!athleteId)return;
    (async()=>{
      try{
        const{data}=await supabase.from("weight_log").select("weight").eq("athlete_id",athleteId)
          .order("date",{ascending:false}).limit(1).maybeSingle();
        if(data?.weight)setLatestBW(parseFloat(data.weight));
      }catch(e){}
    })();
  },[athleteId]);

  const todayLifts=(program&&program[activeDay])||[];
  const todayStr=todayET();

  // ── Sets ─────────────────────────────────────────────────────────
  // Every set is its own pr_log row (set_num 1..n). Progress is counted from
  // today's saved rows, so a set logged at the rack shows up here too.
  const setsOf=setsFor; // compound lifts: one "Top set"; accessories: every set
  const todayRows=(name)=>(logs[name]||[]).filter(h=>String(h.date).slice(0,10)===todayStr)
    .slice().sort((a,b)=>(a.set_num||0)-(b.set_num||0)||String(a.created_at||"").localeCompare(String(b.created_at||"")));
  // Previous session (before today) — "last time" numbers, set by set
  const lastSession=(name)=>{
    const prior=(logs[name]||[]).filter(h=>String(h.date).slice(0,10)<todayStr);
    if(!prior.length)return[];
    const d=String(prior[0].date).slice(0,10);
    return prior.filter(h=>String(h.date).slice(0,10)===d).slice().sort((a,b)=>(a.set_num||0)-(b.set_num||0));
  };
  const keyOf=(name)=>activeDay+"|"+name;
  const isLiftDone=(lift)=>{
    if(bwDone[lift.name])return true;
    if(reopened.has(keyOf(lift.name)))return false;
    if(sessionDone.has(keyOf(lift.name)))return true;
    return todayRows(lift.name).length>=setsOf(lift).length;
  };
  const totalSets=todayLifts.reduce((n,l)=>n+setsOf(l).length,0);
  const setsDone=todayLifts.reduce((n,l)=>n+(isLiftDone(l)?setsOf(l).length:Math.min(todayRows(l.name).length,setsOf(l).length)),0);
  const doneCount=todayLifts.filter(isLiftDone).length;

  const setInput=(liftName,field,val)=>{
    setInputs(prev=>({...prev,[liftName]:{...prev[liftName],[field]:val}}));
  };
  // Step a numeric input up/down (weight in 5s, reps in 1s), floored at 0.
  const bump=(liftName,field,dir,step,base=0)=>{
    const raw=(inputs[liftName]||{})[field];
    const cur=raw===""||raw==null?(parseFloat(base)||0):(parseFloat(raw)||0);
    const next=Math.max(0,Math.round((cur+dir*step)*100)/100);
    setInput(liftName,field,String(next));
  };

  const toggleBW=(liftName)=>{
    setInputs(prev=>{
      const cur=prev[liftName]||{};
      const on=!cur.bw;
      return{...prev,[liftName]:{...cur,bw:on,weight:on&&latestBW?String(latestBW):on?"":cur.weight||""}};
    });
  };

  const saveLog=async(liftName,tier,targetReps)=>{
    const inp=inputs[liftName]||{};
    if(!inp.weight)return;
    const repsVal=inp.reps||(targetReps!=null?String(targetReps):"");
    // Snapshot the current best BEFORE inserting, so we can tell if this set is a PR.
    const priorRows=(logs[liftName]||[]).slice();
    const liftObj=todayLifts.find(l=>l.name===liftName);
    const it=liftObj?.inputType||"weight";
    const vertLift=isVert(liftName);
    // RSI and single-leg vertical track a raw value (higher = better), not an est-1RM.
    const higherIsBetter=vertLift||it==="rsi"||it==="vert_lr";
    const metricUnit=it==="rsi"?"RSI":(it==="vert_lr"||vertLift)?"in":"lbs";
    const newWeight=parseFloat(inp.weight)||0;
    const newReps=parseInt(repsVal)||1;
    const newOrm=epley(newWeight,newReps);
    setSaving(liftName);
    const tierNum=typeof tier==="number"?tier:3; // "circuit"/"guns_and_glory" → 3
    const setNum=todayRows(liftName).length+1;
    const entry={
      athlete_id:athleteId,lift:liftName,weight:parseFloat(inp.weight),
      reps:parseInt(repsVal)||1,date:todayStr,day:activeDay,tier:tierNum,set_num:setNum,
    };
    // Vitruve bar speed on compound lifts (optional)
    if(liftObj&&isTopSetLift(liftObj)&&normVel(inp.vel))entry[velocityTarget(liftObj).field]=normVel(inp.vel);
    try{
      const{data,error}=await supabase.from("pr_log").insert(entry).select().single();
      if(error){setLoadError(error.message);setSaving(null);return;}
      setLogs(prev=>{const existing=prev[liftName]||[];return{...prev,[liftName]:[data,...existing]};});
      // Keep the weight (and kettlebell/band pick) for the next set; reps reset to the next target
      setInputs(prev=>({...prev,[liftName]:{...(prev[liftName]||{}),reps:"",vel:"",fewer:false}}));
      if(liftObj&&setNum>=setsOf(liftObj).length)setReopened(s=>{const n=new Set(s);n.delete(keyOf(liftName));return n;});
      setSaving(null);setSaved(liftName);setTimeout(()=>setSaved(null),2000);hSuccess();
      // New PR? Only celebrate when beating an existing best (avoids confetti on every first-ever log).
      // Compared with the best from before today, once per lift per day (sets that
      // build up during a session don't each pop a new PR).
      const hb=(l,w)=>{const v=parseFloat(w)||0;return v>0?v:null;};
      const hit=isNewPR(priorRows,liftName,higherIsBetter?newWeight:inp.weight,higherIsBetter?1:repsVal,todayStr,higherIsBetter?((l,w)=>hb(l,w)):prMetric);
      const prHit=hit?{value:hit.value,unit:higherIsBetter?metricUnit:"lbs"}:null;
      if(prHit){
        try{if(navigator.vibrate)navigator.vibrate([0,45,55,45,55,90]);}catch(e){}
        setCelebrate({lift:liftName,value:prHit.value,unit:prHit.unit,detail:higherIsBetter?null:("Est. 1RM from "+newWeight+" × "+newReps)});
        pulseMood("celebrate",3400); // the whole room flashes gold
        setTimeout(()=>setCelebrate(c=>(c&&c.lift===liftName?null:c)),3400);
      }
      // End of workout? If this set finished the last programmed lift, prompt weight + habits.
      const allDone=todayLifts.length>0&&todayLifts.every(l=>l.name===liftName?(setNum>=setsOf(l).length||bwDone[l.name]):isLiftDone(l));
      if(allDone&&!sessionEndAcked){
        setSessionEndAcked(true);
        setTimeout(()=>setShowSessionEnd(true),prHit?2800:1000);
        // One nudge per session (not per set) if they haven't weighed in today
        try{
          const{data:wLog}=await supabase.from("weight_log").select("id").eq("athlete_id",athleteId).eq("date",todayStr).maybeSingle();
          if(!wLog){
            fetch("/api/send-notification",{method:"POST",headers:{"Content-Type":"application/json","x-app-secret":process.env.NEXT_PUBLIC_APP_ACTION_SECRET||""},body:JSON.stringify({athleteId,title:"Great session!",body:"Don't forget to log your weight today",url:"/athlete"})}).catch(()=>{});
          }
        }catch(e){}
      }
    }catch(e){setLoadError(e.message);setSaving(null);}
  };

  const deleteLog=async(logId,liftName)=>{
    setDeleting(logId);
    try{await supabase.from("pr_log").delete().eq("id",logId);}catch(e){}
    setLogs(prev=>({...prev,[liftName]:(prev[liftName]||[]).filter(l=>l.id!==logId)}));
    setDeleting(null);setConfirmDelete(null);
  };

  const getPR=(liftName)=>{
    const ll=logs[liftName]||[];
    if(!ll.length)return null;
    return Math.max(...ll.map(l=>parseFloat(l.weight)||0));
  };
  // Best estimated 1RM to date — used for the "NEW PR!" badge so it matches the
  // dashboard's e1RM-based PR definition (not the max raw weight).
  const getOrmPR=(liftName)=>{
    const ll=(logs[liftName]||[]).filter(l=>String(l.date||"").slice(0,10)<todayStr&&(parseInt(l.reps)||1)<=10);
    if(!ll.length)return null;
    return Math.max(...ll.map(l=>epley(parseFloat(l.weight)||0,parseInt(l.reps)||1)));
  };
  const getLast=(liftName)=>(logs[liftName]||[])[0]?.weight||null;

  // What a lift actually measures. RSI, jumps and carries aren't barbell lifts,
  // so they never get an estimated 1RM or a ×bodyweight ratio.
  const inputTypeByName={};
  Object.values(program||{}).flat().forEach(l=>{if(l&&l.name&&!inputTypeByName[l.name])inputTypeByName[l.name]=l.inputType||"weight";});
  const metricOf=(name)=>{
    const it=inputTypeByName[name];const n=(name||"").toLowerCase();
    if(it==="rsi"||(!it&&n.includes("rsi")))return"rsi";
    if(isVert(name))return"vert";
    if(it==="vert_lr"||(!it&&n.includes("vert")))return"vert_lr";
    if(it==="kb2_yards"||it==="weight_yards"||(!it&&/carry|sled|prowler|yard/.test(n)))return"yards";
    return"orm";
  };
  const valOf=(e,m)=>{const w=parseFloat(e.weight)||0,r=parseInt(e.reps)||1;
    if(m==="orm")return epley(w,r);
    if(m==="vert_lr")return Math.max(w,parseFloat(e.reps)||0);
    return w;};
  const fmtVal=(v,m)=>m==="rsi"?(Math.round(v*100)/100).toFixed(2):m==="orm"?String(Math.round(v)):String(Math.round(v*10)/10);
  const unitOf=(m)=>m==="rsi"?"RSI":(m==="vert"||m==="vert_lr")?"in":"lbs";

  // ── Dashboard computed ─────────────────────────────────────
  const isFemale=computeFemale(gender);
  const CATS=isFemale?CATS_F:CATS_M;
  const genderLabel=isFemale?"Women's":"Men's";

  const allLiftNames=Object.keys(logs).filter(k=>logs[k].length>0);

  // Split lifts into current phase vs prior phases
  const currentPhaseLiftSet=new Set(
    Object.values(program||{}).flat().map(l=>l.name)
  );
  const currentLiftNames=allLiftNames.filter(n=>currentPhaseLiftSet.has(n));
  const priorLiftNames=allLiftNames.filter(n=>!currentPhaseLiftSet.has(n));

  const liftPRs={};
  allLiftNames.forEach(name=>{
    const m=metricOf(name);
    const best=(logs[name]||[]).reduce((b,e)=>{
      const v=valOf(e,m);
      return v>b.val?{...e,val:v,orm:m==="orm"?v:0,metric:m}:b;
    },{val:0,orm:0,metric:m});
    liftPRs[name]=best;
  });

  const catPRs={};
  CATS.forEach(cat=>{
    const catLifts=allLiftNames.filter(l=>getCat(l)===cat.id);
    if(!catLifts.length)return;
    const best=Math.max(...catLifts.map(l=>liftPRs[l]?.orm||0));
    if(best>0)catPRs[cat.id]=best;
  });
  const activeCats=CATS.filter(c=>catPRs[c.id]);

  // Team average refs — actual group averages used as benchmark (computed before Power Index)
  const teamAvgRefs={};
  if(teamLoaded&&teamPrLogs.length>0){
    const gm={};
    teamAthletes.forEach(a=>{gm[String(a.id)]=a.gender;});
    CATS.forEach(cat=>{
      const athBests={};
      teamPrLogs.forEach(r=>{
        if(getCat(r.lift)!==cat.id)return;
        const g=gm[String(r.athlete_id)]||"";
        const oF=g==="female"||g==="Female"||g==="F"||g==="f"||g==="woman"||g==="Woman";
        if(isFemale!==oF)return;
        const orm=epley(parseFloat(r.weight)||0,parseInt(r.reps)||1);
        if(!athBests[r.athlete_id]||orm>athBests[r.athlete_id])athBests[r.athlete_id]=orm;
      });
      const bests=Object.values(athBests).filter(v=>v>0);
      if(bests.length>=2)teamAvgRefs[cat.id]=Math.round(bests.reduce((s,v)=>s+v,0)/bests.length);
    });
  }
  const getRef=(catId)=>teamAvgRefs[catId]||CATS.find(c=>c.id===catId)?.ref||1;

  // Power Index (0–100): weighted composite vs team averages
  const powerIndex=(()=>{
    let score=0,totalW=0;
    CATS.forEach(c=>{
      if(catPRs[c.id]!=null){score+=Math.min(1,catPRs[c.id]/getRef(c.id))*c.w;totalW+=c.w;}
    });
    if(!totalW)return 0;
    return Math.round((score/totalW)*100);
  })();
  const piCol=piColor(powerIndex);

  // Team ranks — same gender only, with percentile
  const catRanks={};
  if(teamLoaded&&teamPrLogs.length>0){
    const genderMap={};
    teamAthletes.forEach(a=>{genderMap[String(a.id)]=a.gender;});
    const myGender=gender||"";
    const sameGender=(aid)=>{
      const g=genderMap[String(aid)]||"";
      if(!myGender)return true;
      const mF=isFemale;
      const oF=g==="female"||g==="Female"||g==="F"||g==="f"||g==="woman"||g==="Woman";
      return mF===oF;
    };
    const teamByAth={};
    teamPrLogs.forEach(r=>{
      if(!sameGender(r.athlete_id))return;
      const orm=epley(parseFloat(r.weight)||0,parseInt(r.reps)||1);
      if(!teamByAth[r.athlete_id])teamByAth[r.athlete_id]={};
      if(!teamByAth[r.athlete_id][r.lift]||orm>teamByAth[r.athlete_id][r.lift])
        teamByAth[r.athlete_id][r.lift]=orm;
    });
    CATS.forEach(cat=>{
      if(!catPRs[cat.id])return;
      const scores=[];
      Object.entries(teamByAth).forEach(([,lifts])=>{
        const best=Math.max(0,...Object.entries(lifts).filter(([n])=>getCat(n)===cat.id).map(([,o])=>o));
        if(best>0)scores.push(best);
      });
      scores.sort((a,b)=>b-a);
      const rank=scores.findIndex(s=>s===catPRs[cat.id])+1;
      const total=scores.length;
      const pct=total>0?Math.round(((rank-1)/total)*100):null;
      catRanks[cat.id]={rank:rank||total,total,pct};
    });
  }

  // Relative strength (est. 1RM / bodyweight)
  const relStrength={};
  if(latestBW&&latestBW>0){
    allLiftNames.forEach(name=>{
      if(liftPRs[name]?.metric==="orm"&&liftPRs[name].orm&&getCat(name))
        relStrength[name]=parseFloat((liftPRs[name].orm/latestBW).toFixed(2));
    });
  }

  // Trend for the selected lift (oldest → newest)
  const selMetric=selLift?metricOf(selLift):"orm";
  // One point per session: that day's best set (every set is its own row now)
  const selEntries=(()=>{
    if(!selLift)return[];
    const best={};
    (logs[selLift]||[]).forEach(e=>{const d=String(e.date).slice(0,10);if(!best[d]||valOf(e,selMetric)>valOf(best[d],selMetric))best[d]=e;});
    return Object.keys(best).sort().map(d=>best[d]);
  })();
  const selVals=selEntries.map(e=>valOf(e,selMetric));

  // Radar — outer ring = ELITE (1.4× team avg), team avg ring shown at 71% of RR
  const RADAR_SCALE=1.4;
  const N=activeCats.length;
  const RCX=100,RCY=100,RR=70;
  const rAngle=(i)=>(2*Math.PI*i/Math.max(N,1))-Math.PI/2;
  const rPt=(i,r)=>[RCX+r*Math.cos(rAngle(i)),RCY+r*Math.sin(rAngle(i))];
  const rScores=activeCats.map(c=>Math.min(1,catPRs[c.id]/(getRef(c.id)*RADAR_SCALE)));
  const rFillPts=activeCats.map((_,i)=>{const[x,y]=rPt(i,rScores[i]*RR);return`${x},${y}`;}).join(" ");
  const rAvgPts=activeCats.map((_,i)=>{const[x,y]=rPt(i,(1/RADAR_SCALE)*RR);return`${x},${y}`;}).join(" ");

  // Confetti is generated once per PR, not on every re-render
  const confetti=useMemo(()=>{
    if(!celebrate)return[];
    const cols=["#d4af37","#e8720c","#3fa577","#ffffff","#f0d477"];
    return Array.from({length:56}).map((_,i)=>({x:Math.random()*100,d:Math.random()*0.55,t:1.7+Math.random()*1.5,s:6+Math.random()*8,r:Math.random()>0.5,c:cols[i%cols.length]}));
  },[celebrate&&celebrate.lift,celebrate&&celebrate.value]);

  if(!program)return(
    <div style={{paddingTop:8}}>
      <Skeleton height={70} radius={14} style={{marginBottom:12}}/>
      <SkeletonList rows={5} avatar={false}/>
    </div>
  );

  // ── Small building blocks (plain functions, not components, so inputs keep focus) ──
  const field=(liftName,key,{label,step,decimal,placeholder,readOnly,extra}={})=>{
    const v=(inputs[liftName]||{})[key]||"";
    return(
      <div className={"ir-field"+(readOnly?" is-ro":"")}>
        <div className="ir-flabel"><span>{label}</span>{extra}</div>
        <div className="ir-stepper">
          {step&&!readOnly&&<button type="button" className="ir-step tfx-press" onClick={()=>bump(liftName,key,-1,step,placeholder)} aria-label={"Decrease "+label}>−</button>}
          <input type="number" inputMode={decimal?"decimal":"numeric"} step={decimal?"any":"1"} value={v} readOnly={readOnly}
            onChange={e=>!readOnly&&setInput(liftName,key,e.target.value)} placeholder={placeholder||"0"} aria-label={label}/>
          {step&&!readOnly&&<button type="button" className="ir-step tfx-press" onClick={()=>bump(liftName,key,1,step,placeholder)} aria-label={"Increase "+label}>+</button>}
        </div>
      </div>
    );
  };
  const swatches=(items,selId,onPick,{label,kind})=>{
    const sel=items.find(x=>x.id===selId);
    return(
      <div className="ir-pick">
        <div className="ir-flabel"><span>{label}</span>{sel&&<em>{sel.label} · {kind==="kb"?sel.weight+" lbs":sel.resistance}</em>}</div>
        <div className={"ir-sw-grid is-"+kind}>
          {items.map(it=>{
            const on=selId===it.id;
            return(
              <button key={it.id} type="button" className={"ir-sw tfx-press"+(on?" is-on":"")+(it.id==="white"?" is-white":"")} style={{"--sw":it.hex}} aria-pressed={on} onClick={()=>onPick(it)}>
                <i/><b>{it.label}</b><small>{kind==="kb"?it.weight:it.resistance}</small>
              </button>
            );
          })}
        </div>
      </div>
    );
  };
  const bwChip=(liftName)=>{
    const on=!!(inputs[liftName]||{}).bw;
    return <button type="button" className={"ir-bw tfx-press"+(on?" is-on":"")} onClick={()=>toggleBW(liftName)} aria-pressed={on}>{on&&latestBW?"BW "+latestBW:"Use BW"}</button>;
  };
  const prChip=(isPR,word="New PR")=>isPR?<span className="ir-newpr">{word}</span>:null;

  const tierOf=(lift)=>TIERS[lift.tier]||TIERS[1];

  // ── Views ───────────────────────────────────────────────────────────
  const views=[{id:"log",label:"Log"},{id:"dashboard",label:"Dashboard"},{id:"week",label:"Week"}];

  return(
    <div className="tfx ir">
      {/* PR CELEBRATION */}
      {celebrate&&(
        <div className="ir-pr" onClick={()=>setCelebrate(null)} role="dialog" aria-label="New personal record">
          {confetti.map((p,ci)=><i key={ci} className="ir-confetti" style={{left:p.x+"%",width:p.s,height:p.r?p.s:p.s*0.5,borderRadius:p.r?"50%":2,"--c":p.c,animation:"tfConfettiFall "+p.t+"s linear "+p.d+"s forwards"}}/>)}
          <div className="ir-pr-card">
            <div className="ir-pr-trophy" aria-hidden="true"><Icon name="trophy" size={76} color="#D4AF37"/></div>
            <div className="ir-pr-eyebrow">New personal record</div>
            <div className="ir-pr-val tfx-num">{celebrate.value}<small>{celebrate.unit}</small></div>
            <div className="ir-pr-lift">{celebrate.lift}</div>
            {celebrate.detail&&<div className="ir-pr-detail">{celebrate.detail}</div>}
            <div className="ir-pr-tap">Tap to continue</div>
          </div>
        </div>
      )}

      {/* END OF WORKOUT */}
      {showSessionEnd&&(
        <div className="ir-scrim" onClick={()=>setShowSessionEnd(false)}>
          <div className="ir-sheet" onClick={e=>e.stopPropagation()} role="dialog" aria-label="Session complete">
            <div className="ir-grab"/>
            <div className="ir-sheet-head">
              <div className="ir-sheet-icon" aria-hidden="true"><Icon name="anvil" size={40} color="currentColor"/></div>
              <div className="tfx-eyebrow">Session complete</div>
              <h3>Finish strong</h3>
              <p>{todayLifts.length} lift{todayLifts.length!==1?"s":""} done. Two quick things before you rack up.</p>
            </div>
            {[{t:"weight",c:"#3fa577",i:"scale",l:"Log your weight",s:"Takes 5 seconds"},
              {t:"habits",c:"#8e7cf0",i:"droplet",l:"Log today's habits",s:"Water, food, sleep"},
              {t:"stretching",c:"#12a594",i:"activity",l:"Cool-down stretch",s:"Loosen up before you leave"}].map(x=>(
              <button key={x.t} className="ir-next tfx-press" style={{"--c":x.c}} onClick={()=>{setShowSessionEnd(false);if(onNavigate)onNavigate(x.t);}}>
                <span className="ir-next-ico" aria-hidden="true"><Icon name={x.i} size={20} color="currentColor"/></span>
                <span className="ir-next-txt"><b>{x.l}</b><small>{x.s}</small></span>
                <span className="ir-next-go" aria-hidden="true">›</span>
              </button>
            ))}
            <button className="ir-notnow" onClick={()=>setShowSessionEnd(false)}>Not now</button>
          </div>
        </div>
      )}

      <div className="ir-seg ir-views" role="tablist" aria-label="Iron Room views">
        {views.map(v=>(
          <button key={v.id} role="tab" aria-selected={view===v.id} className={"ir-view tfx-press"+(view===v.id?" is-on":"")} onClick={()=>setView(v.id)}>{v.label}</button>
        ))}
      </div>

      {/* ── LOG ─────────────────────────────────────────────── */}
      {view==="log"&&(
        <div className="ir-stack">
          {(()=>{
            const pct=totalSets?Math.min(1,setsDone/totalSets):0;
            const R=30,C=2*Math.PI*R;
            const isToday=isClassDay&&activeDay===today;
            return(
              <section className="tfx-card ir-hero">
                <div className="ir-hero-top">
                  <div className="ir-hero-txt">
                    <div className="tfx-eyebrow">{isToday?"Today's session":"Session"}</div>
                    <h2>{DAY_LABELS[activeDay]}</h2>
                    {phase&&<div className="ir-phase">{phase}</div>}
                  </div>
                  <div className={"ir-ring"+(pct>=1?" is-full":"")}>
                    <svg viewBox="0 0 70 70" aria-hidden="true">
                      <defs><linearGradient id="irGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" className="ir-g1"/><stop offset="1" className="ir-g2"/></linearGradient></defs>
                      <circle cx="35" cy="35" r={R} className="track"/>
                      <circle cx="35" cy="35" r={R} className="arc" strokeDasharray={C} strokeDashoffset={C*(1-pct)} transform="rotate(-90 35 35)"/>
                    </svg>
                    <div className="ir-ring-num"><b className="tfx-num">{setsDone}<i>/{totalSets}</i></b><small>sets</small></div>
                  </div>
                </div>
                <div className="ir-seg ir-days" role="tablist" aria-label="Training day">
                  {DAYS.map(d=>(
                    <button key={d} role="tab" aria-selected={activeDay===d} className={"ir-day tfx-press"+(activeDay===d?" is-on":"")} onClick={()=>setActiveDay(d)}>
                      {d}{isClassDay&&d===today&&<i className="ir-todaydot" aria-label="today"/>}
                    </button>
                  ))}
                </div>
              </section>
            );
          })()}

          {loadError&&<div className="ir-err" role="alert">Couldn't reach the server. Check your connection and try again.</div>}

          {todayLifts.map((lift,i)=>{
            const tier=tierOf(lift);
            const pr=getPR(lift.name);
            const ormPR=getOrmPR(lift.name);
            const inp=inputs[lift.name]||{weight:"",reps:""};
            const isSaving=saving===lift.name;
            const isSaved=saved===lift.name;
            const liftHistory=logs[lift.name]||[];
            const isExpanded=expanded===lift.name;
            const itype=lift.inputType||"weight";
            const done=isLiftDone(lift);
            const sets=setsOf(lift);
            const rowsToday=todayRows(lift.name);
            const nextIdx=rowsToday.length;
            const nextSet=sets[Math.min(nextIdx,sets.length-1)];
            const target=nextSet&&!nextSet.timed?nextSet.target:null;
            const prevSess=lastSession(lift.name);
            const topOnly=isTopSetLift(lift);
            const lastSet=prevSess.find(r=>r.set_num===nextIdx+1)||prevSess[Math.min(nextIdx,prevSess.length-1)]||null;
            const lastW=lastSet?String(lastSet.weight):getLast(lift.name)?String(getLast(lift.name)):"";
            const tgtPh=target!=null?String(target):"0";
            const repsEff=inp.reps||(target!=null?String(target):"");
            const ormNow=inp.weight&&repsEff?epley(parseFloat(inp.weight)||0,parseInt(repsEff)||1):0;
            const setNoun=itype==="rsi"?"trial":"set";
            const setLabel=topOnly&&nextIdx<sets.length?`Log working set ${nextIdx+1} of ${sets.length}`:nextIdx<sets.length?`Log ${setNoun} ${nextIdx+1} of ${sets.length}`:`Log extra ${setNoun}`;
            const hot=!done&&itype!=="bodyweight"&&itype!=="vert_lr"&&((pr&&parseFloat(inp.weight||0)>pr)||(ormPR&&ormNow>ormPR));
            const prUnit=itype==="rsi"?"RSI":(itype==="vert_lr"||isVert(lift.name))?"in":"lbs";
            const yardsType=itype==="kb2_yards"||itype==="weight_yards";
            const entryText=(h)=>itype==="rsi"?("RSI "+h.weight):itype==="vert_lr"?("L "+h.weight+"″ · R "+(h.reps||0)+"″"):isVert(lift.name)?(h.weight+" in"):(h.weight+" × "+(h.reps||1)+(yardsType?" yds":"")+spd(h));
            const spd=(h)=>h.peak_velocity?" · "+h.peak_velocity+" m/s":h.mean_velocity?" · "+h.mean_velocity+" m/s":"";
            const chipText=(h)=>itype==="rsi"?String(h.weight):itype==="vert_lr"?(h.weight+"/"+(h.reps||0)):isVert(lift.name)?(h.weight+"″"):(h.weight+"×"+(h.reps||1));
            const setStrip=(
              <div className="ir-sets" aria-label={`${rowsToday.length} of ${sets.length} sets logged`}>
                {sets.map((st,si)=>{const r=rowsToday[si];const state=r?" is-done":si===nextIdx&&itype!=="bodyweight"&&itype!=="band"?" is-next":"";
                  return <span key={si} className={"ir-set"+state}><em>{st.work?"Working "+(si+1):"Set "+(si+1)}</em><b className="tfx-num">{r?chipText(r):st.label}</b></span>;})}
                {rowsToday.slice(sets.length).map((r,xi)=><span key={"x"+xi} className="ir-set is-done"><em>Extra</em><b className="tfx-num">{chipText(r)}</b></span>)}
              </div>
            );

            // ── Done: collapse to a slim row ──
            if(done){
              const isBw=!!bwDone[lift.name];
              const top=rowsToday.reduce((b,h)=>!b||epley(parseFloat(h.weight)||0,parseInt(h.reps)||1)>epley(parseFloat(b.weight)||0,parseInt(b.reps)||1)?h:b,null);
              return(
                <div key={lift.name+i} className="tfx-card ir-done tfx-rise" style={{"--t":tier.c}}>
                  <span className="ir-done-check" aria-hidden="true">✓</span>
                  <div className="ir-done-txt">
                    <b>{lift.name}</b>
                    <small>{isBw?"Sets complete":!top?"Finished":`${rowsToday.length} set${rowsToday.length!==1?"s":""} · top ${entryText(top)}`}</small>
                  </div>
                  <button className="ir-mini tfx-press" onClick={()=>{if(isBw){toggleBwDone(lift.name,false);}else{setSessionDone(s=>{const n=new Set(s);n.delete(keyOf(lift.name));return n;});setReopened(s=>new Set(s).add(keyOf(lift.name)));}}}>Edit</button>
                </div>
              );
            }

            const usesTarget=!(itype==="rsi"||itype==="vert_lr"||isVert(lift.name));
            // Reps come from the program. Only a range ("2-4", "1-10") asks the athlete to pick.
            const rgM=/^(\d+)\s*[–-]\s*(\d+)$/.exec(String(nextSet?.label||""));
            const noTarget=!rgM&&!nextSet?.timed&&target==null;
            const needReps=(!!rgM||(topOnly&&noTarget))&&!inp.reps;
            const fixedReps=!rgM&&!nextSet?.timed&&target!=null&&!inp.fewer?target:null;
            const repsInline=()=>(!rgM&&!nextSet?.timed&&target==null)?field(lift.name,"reps",{label:"Reps",step:1,placeholder:tgtPh}):null;
            // "Got fewer?" — only for a fixed number of reps, opens 1 … target.
            const fewerLink=()=>(!rgM&&!nextSet?.timed&&target!=null&&target>1&&usesTarget&&!yardsType&&!inp.fewer)?(
              <button type="button" className="rk-fewer" onClick={()=>setInputs(prev=>({...prev,[lift.name]:{...(prev[lift.name]||{}),fewer:true,reps:String(target)}}))}>Got fewer than {target}?</button>
            ):null;
            const repsChips=()=>{
              if(!rgM&&!(inp.fewer&&target!=null)&&!(topOnly&&noTarget))return fewerLink();
              const lo=rgM?+rgM[1]:1,hi=rgM?+rgM[2]:(inp.fewer&&target!=null?target:12),n=Math.min(20,hi-lo+1);
              return(
                <div className="rk-c-block" style={{"--c":tier.c,"--ink":"#fff"}}>
                  <div className="rk-c-label"><span>Reps</span><em>{rgM?"pick "+nextSet.label:inp.fewer?`program says ${target}`:"pick reps"}</em></div>
                  <div className="rk-reps" role="radiogroup" aria-label="Reps" style={{gridTemplateColumns:`repeat(${Math.min(n,10)}, minmax(0, 1fr))`}}>
                    {Array.from({length:n},(_,k)=>lo+k).map(v=>(
                      <button key={v} type="button" role="radio" aria-checked={String(inp.reps)===String(v)} className={"rk-rep tfx-press"+(String(inp.reps)===String(v)?" is-on":"")} onClick={()=>setInput(lift.name,"reps",String(v))}>{v}</button>
                    ))}
                  </div>
                </div>
              );
            };
            const logBtn=(disabled,label=setLabel)=>(<>
              <button className={"tfx-btn tfx-press ir-log"+(isSaved?" is-saved":"")} disabled={disabled||needReps||isSaving} onClick={()=>saveLog(lift.name,lift.tier,usesTarget?target:null)}>
                {isSaved?"✓ Logged":isSaving?"Saving…":needReps&&!disabled?"Pick the reps":label+(!disabled&&fixedReps!=null&&usesTarget&&!yardsType?` · ${fixedReps} reps`:"")}
              </button>
              {rowsToday.length>0&&nextIdx<sets.length&&(
                <button className="ir-finish" onClick={()=>{setSessionDone(s=>new Set(s).add(keyOf(lift.name)));setReopened(s=>{const n=new Set(s);n.delete(keyOf(lift.name));return n;});}}>Done with this lift · skip {sets.length-nextIdx} set{sets.length-nextIdx!==1?"s":""}</button>
              )}
            </>);
            const ormReadout=()=>inp.weight&&repsEff?(
              <div className="ir-readout">Est. 1RM <b className="tfx-num">{ormNow} lbs</b>{prChip(ormPR&&ormNow>ormPR)}</div>
            ):null;
            const markDone=(extra)=>(
              <button className="tfx-btn-ghost tfx-press ir-markdone" onClick={()=>toggleBwDone(lift.name,!bwDone[lift.name])}>✓ Mark done{extra?" · "+extra:""}</button>
            );
            const pickKB=(it)=>{setInput(lift.name,"kbColor",it.id);setInput(lift.name,"weight",String(it.weight));};
            const pickBand=(it)=>setInput(lift.name,"bandColor",it.id);
            const selBand=inp.bandColor?BAND_COLORS.find(b=>b.id===inp.bandColor):null;

            let body;
            if(itype==="bodyweight"){
              body=(<>{markDone()}<p className="ir-hint">Bodyweight · nothing to load</p></>);
            }else if(itype==="rsi"){
              body=(<>
                <div className="ir-fields is-1">{field(lift.name,"weight",{label:"Average RSI",decimal:true,placeholder:pr?String(pr):"2.35"})}</div>
                {logBtn(!inp.weight)}
                {inp.weight&&<div className="ir-readout">RSI <b className="tfx-num">{inp.weight}</b>{pr&&<span className="ir-dim">best {pr}</span>}{prChip(pr&&parseFloat(inp.weight)>pr,"New best")}</div>}
              </>);
            }else if(itype==="vert_lr"){
              body=(<>
                <div className="ir-fields">{field(lift.name,"weight",{label:"Left leg (in)",decimal:true})}{field(lift.name,"reps",{label:"Right leg (in)",decimal:true})}</div>
                {logBtn(!inp.weight||!inp.reps)}
              </>);
            }else if(itype==="band"){
              body=(<>{swatches(BAND_COLORS,inp.bandColor,pickBand,{label:"Band",kind:"band"})}{markDone(selBand?selBand.label+" band":"")}</>);
            }else if(itype==="mb"){
              body=(<>
                <div className="ir-pick">
                  <div className="ir-flabel"><span>Med ball</span></div>
                  <div className="ir-chips">{MB_WEIGHTS.map(w=><button key={w} type="button" className={"tfx-chipbtn tfx-press"+(inp.weight===String(w)?" is-on":"")} style={{"--c":tier.c}} onClick={()=>setInput(lift.name,"weight",String(w))}>{w} lbs</button>)}</div>
                </div>
                {repsInline()&&<div className="ir-fields is-1">{repsInline()}</div>}{repsChips()}
                {logBtn(!inp.weight)}
              </>);
            }else if(itype==="band_weight"||itype==="band_pallof"){
              body=(<>
                {swatches(BAND_COLORS,inp.bandColor,pickBand,{label:"Band",kind:"band"})}
                <div className={"ir-fields"+(repsInline()?"":" is-1")}>{field(lift.name,"weight",{label:itype==="band_pallof"?"Cable lbs":"Weight (lbs)",step:5,decimal:true,placeholder:lastW||"0"})}{repsInline()}</div>{repsChips()}
                {logBtn(!inp.weight)}
              </>);
            }else if(itype==="band_kb"){
              body=(<>
                {swatches(BAND_COLORS,inp.bandColor,pickBand,{label:"Band",kind:"band"})}
                {swatches(KB_COLORS,inp.kbColor,pickKB,{label:"Kettlebell",kind:"kb"})}
                {repsInline()&&<div className="ir-fields is-1">{repsInline()}</div>}{repsChips()}
                {logBtn(!inp.weight)}
                {ormReadout()}
              </>);
            }else if(itype==="kb2_yards"){
              const k1=inp.kbColor?KB_COLORS.find(k=>k.id===inp.kbColor):null;
              const k2=inp.kbColor2?KB_COLORS.find(k=>k.id===inp.kbColor2):null;
              const pickHand=(colorKey)=>(k)=>setInputs(prev=>{
                const cur=prev[lift.name]||{};
                const newW=colorKey==="kbColor"
                  ?{weight1:String(k.weight),weight:String(Math.round((k.weight+(parseFloat(cur.weight2)||0))*10)/10)}
                  :{weight2:String(k.weight),weight:String(Math.round(((parseFloat(cur.weight1)||0)+k.weight)*10)/10)};
                return{...prev,[lift.name]:{...cur,[colorKey]:k.id,...newW}};
              });
              body=(<>
                {swatches(KB_COLORS,inp.kbColor,pickHand("kbColor"),{label:"Farmer hand",kind:"kb"})}
                {swatches(KB_COLORS,inp.kbColor2,pickHand("kbColor2"),{label:"Waiter hand",kind:"kb"})}
                <div className="ir-fields is-1">{field(lift.name,"reps",{label:"Yards",step:5,placeholder:tgtPh})}</div>
                {logBtn(!inp.weight||!repsEff)}
                {k1&&k2&&inp.reps&&<div className="ir-readout">{k1.label} + {k2.label} <b className="tfx-num">{inp.weight} lbs</b><span className="ir-dim">× {inp.reps} yds</span></div>}
              </>);
            }else if(itype==="kb"){
              body=(<>
                {swatches(KB_COLORS,inp.kbColor,pickKB,{label:"Kettlebell",kind:"kb"})}
                {repsInline()&&<div className="ir-fields is-1">{repsInline()}</div>}{repsChips()}
                {logBtn(!inp.weight)}
                {ormReadout()}
              </>);
            }else if(isVert(lift.name)){
              const rsi=inp.weight&&inp.ctTime&&parseFloat(inp.ctTime)>0?parseFloat(((parseFloat(inp.weight)*0.0254)/(parseFloat(inp.ctTime)/1000)).toFixed(2)):null;
              body=(<>
                <div className="ir-fields">{field(lift.name,"weight",{label:"Height (in)",decimal:true,placeholder:getLast(lift.name)||"28"})}{field(lift.name,"ctTime",{label:"Contact ms (optional)",placeholder:"250"})}</div>
                {logBtn(!inp.weight)}
                {inp.weight&&<div className="ir-readout">Jump <b className="tfx-num">{inp.weight} in</b>{rsi&&<span className="ir-dim">RSI {rsi}</span>}{prChip(pr&&parseFloat(inp.weight)>pr)}</div>}
              </>);
            }else if(itype==="weight_kb"){
              const useKB=!!inp.useKB;
              body=(<>
                <div className="ir-seg ir-mode" role="radiogroup" aria-label="Load type">
                  <button type="button" role="radio" aria-checked={!useKB} className={"tfx-press"+(!useKB?" is-on":"")} onClick={()=>{setInput(lift.name,"useKB",false);setInput(lift.name,"kbColor","");}}>Weight</button>
                  <button type="button" role="radio" aria-checked={useKB} className={"tfx-press"+(useKB?" is-on":"")} onClick={()=>{setInput(lift.name,"useKB",true);setInput(lift.name,"weight","");setInput(lift.name,"bw",false);}}>Kettlebell</button>
                </div>
                {useKB?swatches(KB_COLORS,inp.kbColor,pickKB,{label:"Kettlebell",kind:"kb"}):null}
                {(!useKB||repsInline())&&<div className={"ir-fields"+((useKB||!repsInline())?" is-1":"")}>
                  {!useKB&&field(lift.name,"weight",{label:"Weight",step:inp.bw?null:5,decimal:true,readOnly:!!inp.bw,placeholder:inp.bw&&!latestBW?"Log weight first":lastW||"0",extra:bwChip(lift.name)})}
                  {repsInline()}
                </div>}
                {repsChips()}
                {logBtn(!inp.weight)}
                {ormReadout()}
              </>);
            }else if(itype==="weight_yards"){
              body=(<>
                <div className="ir-fields">{field(lift.name,"weight",{label:"Weight (lbs)",step:10,decimal:true,placeholder:lastW||"0"})}{field(lift.name,"reps",{label:"Yards",step:5,placeholder:tgtPh})}</div>
                {logBtn(!inp.weight||!repsEff)}
              </>);
            }else if(topOnly){
              // Compound lift: same entry as the rack — weight display + quick picks, reps from
              // the program (pick only for a range), Vitruve avg. velocity with the live meter.
              const vt=velocityTarget(lift);
              const prevSame=prevSess.find(r=>r.set_num===nextIdx+1);
              const bump=(d)=>setInput(lift.name,"weight",String(Math.max(0,(parseFloat(inp.weight||lastW||0)||0)+d)));
              body=(<div className="ir-compound" style={{"--c":tier.c,"--ink":"#fff"}}>
                <div className="rk-c-block">
                  <div className="rk-c-label"><span>Weight{fixedReps!=null?` · ${fixedReps} reps`:""}</span>{lastW&&<em>last time {lastW} lb</em>}</div>
                  <div className="rk-wt">
                    <button type="button" className="rk-wt-btn tfx-press" onClick={()=>bump(-5)} aria-label="Minus 5 pounds">−5</button>
                    <label className="rk-wt-val"><input type="number" inputMode="decimal" value={inp.weight||""} placeholder={lastW||"0"} onChange={e=>setInput(lift.name,"weight",e.target.value)} aria-label="Weight in pounds"/><small>lb</small></label>
                    <button type="button" className="rk-wt-btn tfx-press" onClick={()=>bump(5)} aria-label="Plus 5 pounds">+5</button>
                  </div>
                  <div className="ir-presets" role="group" aria-label="Quick pick weight" ref={centerPreset}>
                    {weightPresets(lift).map(pw=>(
                      <button key={pw} type="button" className={"ir-preset tfx-press"+(String(inp.weight)===String(pw)?" is-on":"")+(String(lastW)===String(pw)?" is-last":"")} onClick={()=>setInput(lift.name,"weight",String(pw))}>{pw}</button>
                    ))}
                  </div>
                </div>
                {repsChips()}
                <div className="rk-c-block rk-speedsec">
                  <div className="rk-speedsec-title"><Icon name="zap" size={15} color="currentColor"/> Bar speed · from Vitruve</div>
                  <div className="rk-c-label"><span>Fastest rep · Mean Propulsive Velocity (MPV)</span><em>{vt.target?(/^above /.test(vt.target)?"stop the set under "+vt.target.slice(6):"target "+vt.target):"tallest bar on Vitruve"}</em></div>
                  <div className="rk-vel">
                    <label className="rk-vel-val" onClick={e=>{const i=e.currentTarget.querySelector("input");if(i&&e.target!==i)i.focus();}}><input type="number" inputMode="decimal" step="0.01" value={inp.vel||""} placeholder="0.00" onChange={e=>setInput(lift.name,"vel",e.target.value)} aria-label="Mean propulsive velocity of the fastest rep, meters per second"/><small>m/s</small></label>
                    <SpeedMeter lift={lift} value={inp.vel} prev={prevSame?parseFloat(prevSame.mean_velocity||prevSame.peak_velocity)||0:0}/>
                  </div>
                  <small style={{display:"block",marginTop:6,fontSize:12,opacity:.85,lineHeight:1.35}}>Type the number on your tallest bar. Not the big number (that is your last rep) and not the set average.</small>
                </div>
                {logBtn(!inp.weight,!inp.weight?"Pick a weight":setLabel)}
                {ormReadout()}
              </div>);
            }else{
              body=(<>
                <div className={"ir-fields"+(repsInline()?"":" is-1")}>
                  {field(lift.name,"weight",{label:"Weight",step:inp.bw?null:5,decimal:true,readOnly:!!inp.bw,placeholder:inp.bw&&!latestBW?"Log weight first":lastW||"0",extra:bwChip(lift.name)})}
                  {repsInline()}
                </div>
                {repsChips()}
                {!inp.bw&&(
                  <div className="ir-presets" role="group" aria-label="Quick pick weight" ref={centerPreset}>
                    {weightPresets(lift).map(pw=>(
                      <button key={pw} type="button" className={"ir-preset tfx-press"+(String(inp.weight)===String(pw)?" is-on":"")+(String(lastW)===String(pw)?" is-last":"")} onClick={()=>setInput(lift.name,"weight",String(pw))}>{pw}</button>
                    ))}
                  </div>
                )}
                {!inp.weight&&!inp.bw&&lastW&&<button type="button" className="ir-uselast tfx-press" onClick={()=>setInput(lift.name,"weight",lastW)}>Same as last time · {lastW} lbs</button>}
                {topOnly&&(()=>{const vt=velocityTarget(lift);return(
                  <div className="ir-fields is-1">{field(lift.name,"vel",{label:vt.label+" m/s",decimal:true,placeholder:"0.00",extra:<em className="ir-vt">{vt.target?"target "+vt.target:"Vitruve"}</em>})}</div>
                );})()}
                {logBtn(!inp.weight)}
                {ormReadout()}
              </>);
            }

            const showBest=itype!=="bodyweight"&&itype!=="band"&&pr!=null;
            const vlr=itype==="vert_lr"?{l:Math.max(...liftHistory.map(h=>parseFloat(h.weight)||0)),r:Math.max(...liftHistory.map(h=>parseFloat(h.reps)||0))}:null;
            return(
              <section key={lift.name+i} className={"tfx-card ir-lift tfx-rise"+(hot?" is-hot":"")} style={{"--t":tier.c,animationDelay:(i*0.04)+"s"}}>
                {hot&&<span className="ir-hot"><Icon name="flame" size={12} color="currentColor"/> PR pace</span>}
                <header className="ir-lift-head">
                  <div className="ir-lift-id">
                    <h3>{lift.name}</h3>
                    <div className="ir-meta"><span className="ir-tier"><i/>{tier.chip}</span>{lift.sets&&<span className="ir-rx">{lift.sets}</span>}</div>
                    {lift.note&&<div className="ir-note">{lift.note}</div>}
                  </div>
                  {showBest&&(
                    <div className="ir-best">
                      <div className="tfx-eyebrow">{itype==="vert_lr"?"Best L / R":"PR"}</div>
                      <b className="tfx-num">{vlr?vlr.l+"/"+vlr.r:pr}<small>{prUnit}</small></b>
                      {lastSet&&<span>last time {entryText(lastSet)}</span>}
                    </div>
                  )}
                </header>
                {setStrip}
                <div className="ir-body">{body}</div>
                {liftHistory.length>0&&itype!=="bodyweight"&&(()=>{
                  // Group sets by day (newest first)
                  const days=[];
                  liftHistory.forEach(h=>{const d=String(h.date).slice(0,10);let g=days.find(x=>x.d===d);if(!g){g={d,rows:[]};days.push(g);}g.rows.push(h);});
                  days.forEach(g=>g.rows.sort((a,b)=>(a.set_num||0)-(b.set_num||0)));
                  return(
                    <div className="ir-hist">
                      <button className="ir-hist-toggle" onClick={()=>setExpanded(isExpanded?null:lift.name)} aria-expanded={isExpanded}>
                        <span>History <em>{days.length} session{days.length!==1?"s":""}</em></span><i>{isExpanded?"Hide":"Show"}</i>
                      </button>
                      {isExpanded&&(
                        <div className="ir-hist-list">
                          {days.slice(0,4).map(g=>(
                            <div key={g.d} className="ir-hday">
                              <div className="ir-hday-head">{g.d===todayStr?"Today":fmtD(g.d,{weekday:"short",month:"short",day:"numeric"})}<span>{g.rows.length} set{g.rows.length!==1?"s":""}</span></div>
                              {g.rows.map((h,hi)=>(
                                <div key={h.id||hi} className="ir-hrow">
                                  <span className="ir-hdate">{h.set_num?"Set "+h.set_num:"Logged"}</span>
                                  <b className="tfx-num">{entryText(h)}</b>
                                  {parseFloat(h.weight)===pr&&<span className="ir-hpr">PR</span>}
                                  <span className="ir-hacts">
                                    {confirmDelete===h.id?(
                                      <>
                                        <button className="ir-mini is-danger tfx-press" onClick={()=>deleteLog(h.id,lift.name)} disabled={deleting===h.id}>{deleting===h.id?"…":"Delete"}</button>
                                        <button className="ir-mini tfx-press" onClick={()=>setConfirmDelete(null)}>Keep</button>
                                      </>
                                    ):(
                                      <button className="ir-mini ir-x tfx-press" onClick={()=>setConfirmDelete(h.id)} aria-label={"Delete "+fmtD(h.date)+" set "+(h.set_num||"")}>✕</button>
                                    )}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </section>
            );
          })}

          {todayLifts.length===0&&(
            <div className="tfx-card ir-empty">
              <Icon name="barbell" size={34}/>
              <b>No lifts programmed for {DAY_LABELS[activeDay]} yet</b>
              <p>Coach Ant will post the program soon.</p>
            </div>
          )}
        </div>
      )}

      {/* ── WEEK ────────────────────────────────────────────── */}
      {view==="week"&&(
        <div className="ir-stack">
          <section className="tfx-card ir-hero">
            <div className="tfx-eyebrow">The full week</div>
            <h2>Training split</h2>
            {phase&&<div className="ir-phase">{phase}</div>}
            <div className="ir-stats">
              <div><b className="tfx-num">{DAYS.length}</b><span>days</span></div>
              <div><b className="tfx-num">{DAYS.reduce((s,d)=>s+((program&&program[d])||[]).length,0)}</b><span>lifts</span></div>
            </div>
          </section>
          {DAYS.map(day=>{
            const dayLifts=(program&&program[day])||[];
            const isToday=isClassDay&&day===today;
            return(
              <section key={day} className={"tfx-card ir-wday"+(isToday?" is-today":"")}>
                <header className="ir-wday-head">
                  <h3>{DAY_LABELS[day]}</h3>
                  {isToday&&<span className="ir-pill">Today</span>}
                  <span className="ir-count">{dayLifts.length} lifts</span>
                  <button className={(isToday?"tfx-btn":"tfx-btn-ghost")+" tfx-press ir-wgo"} onClick={()=>{setActiveDay(day);setView("log");}}>Log →</button>
                </header>
                {dayLifts.length===0?<p className="ir-hint">No lifts programmed yet.</p>:(
                  <ul className="ir-wlist">
                    {dayLifts.map((lift,li)=>{
                      const t=tierOf(lift);
                      return(
                        <li key={li} style={{"--t":t.c}}>
                          <div><b>{lift.name}</b>{lift.sets&&<small>{lift.sets}</small>}</div>
                          <span className="ir-wtier">{t.short}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* ── DASHBOARD ───────────────────────────────────────── */}
      {view==="dashboard"&&(
        <div className="ir-stack">
          <SpeedChart athleteId={athleteId}/>
          {allLiftNames.length===0?(
            <div className="tfx-card ir-empty">
              <Icon name="barChart" size={34}/>
              <b>No lift data yet</b>
              <p>Log a few sessions and your strength dashboard builds itself.</p>
            </div>
          ):(<>
            {/* Power Index */}
            <section className="tfx-card ir-pi" style={{"--c":piCol}}>
              <div className="ir-pi-top">
                <div className="ir-pi-dial">
                  <svg viewBox="0 0 88 88" aria-hidden="true">
                    <circle cx="44" cy="44" r="36" className="track"/>
                    <circle cx="44" cy="44" r="36" className="arc" strokeDasharray={`${(powerIndex/100)*226.2} 226.2`} transform="rotate(-90 44 44)"/>
                  </svg>
                  <div className="ir-pi-num"><b className="tfx-num">{powerIndex}</b><small>/ 100</small></div>
                </div>
                <div className="ir-pi-txt">
                  <div className="tfx-eyebrow">TF Power Index</div>
                  <h3>{powerIndex>=90?"Elite level":powerIndex>=70?"Above average":powerIndex>=50?"Building strength":"Getting started"}</h3>
                  <p>Your best lifts vs. the {genderLabel.toLowerCase()} team average</p>
                </div>
              </div>
              <div className="ir-pi-cats">
                {CATS.map(c=>{
                  const has=catPRs[c.id]!=null;
                  const pct=has?Math.round(Math.min(1,catPRs[c.id]/getRef(c.id))*100):0;
                  return(
                    <div key={c.id} className={"ir-pi-cat"+(has?" is-on":"")} style={{"--p":pct/100}}>
                      <span><Icon name={c.id} size={13}/>{c.label}</span>
                      <b className="tfx-num">{has?pct+"%":"—"}</b>
                      <i/>
                    </div>
                  );
                })}
              </div>
              {!latestBW&&<p className="ir-hint">Log your weight in the Weight tab to see strength vs. bodyweight.</p>}
            </section>

            {/* PR board */}
            <div className="ir-sec-head"><div className="tfx-eyebrow">Personal records</div><span className="ir-dim">Tap a lift for its trend</span></div>
            <div className="ir-prgrid">
              {(currentLiftNames.length>0?currentLiftNames:allLiftNames).map(name=>{
                const best=liftPRs[name];
                const m=best.metric;
                const catId=getCat(name);
                const isSel=selLift===name;
                const rel=relStrength[name];
                const rank=catId&&catRanks[catId];
                const dayBest={};
                (logs[name]||[]).forEach(e=>{const d=String(e.date).slice(0,10);const v=valOf(e,m);if(dayBest[d]==null||v>dayBest[d])dayBest[d]=v;});
                const dayVals=Object.keys(dayBest).sort().reverse().map(d=>dayBest[d]);
                const deltaRaw=dayVals.length>1?dayVals[0]-dayVals[1]:null;
                const delta=deltaRaw==null?null:(m==="rsi"?Math.round(deltaRaw*100)/100:Math.round(deltaRaw*10)/10);
                const excl=EXCLUDED_CATS.has(name.toLowerCase());
                const sub=m==="orm"?`${best.weight}×${best.reps||1} · est. 1RM`:m==="rsi"?"Best RSI":m==="vert"?"Best jump":m==="vert_lr"?`L ${best.weight}″ · R ${best.reps||0}″`:`${best.weight} lbs × ${best.reps||0} yds`;
                const t=m==="orm"&&catId&&catPRs[catId]?strTier(Math.round(catPRs[catId]/getRef(catId)*100)):null;
                return(
                  <button key={name} className={"tfx-card ir-prcard tfx-press"+(isSel?" is-sel":"")} onClick={()=>setSelLift(isSel?null:name)} aria-pressed={isSel}>
                    <span className="ir-prname">{name}</span>
                    {delta!==null&&delta!==0&&<span className={"ir-delta "+(delta>0?"is-up":"is-down")}>{delta>0?"▲":"▼"} {Math.abs(delta)}</span>}
                    <span className="ir-prval"><b className="tfx-num">{fmtVal(best.val,m)}</b><small>{unitOf(m)}</small>{rel&&<em>{rel}×BW</em>}</span>
                    <span className="ir-prsub">{sub}</span>
                    {t&&<span className="ir-badge" style={{"--c":t.color}}>{t.label}</span>}
                    {excl&&<span className="ir-badge is-flat">Core / power</span>}
                    {rank&&teamLoaded&&<span className="ir-rank">{rankMedal(rank.rank)?<><Icon name="medal" size={13} color={rankMedal(rank.rank)}/> </>:""}{rank.rank}{rankSuffix(rank.rank)} of {rank.total} on your team</span>}
                  </button>
                );
              })}
            </div>

            {/* Trend for the selected lift */}
            {selLift&&(()=>{
              const W=320,H=130,PT=18,PB=10,PL=8,PR=10;
              const vals=selVals;
              const lo=vals.length?Math.min(...vals):0, hi=vals.length?Math.max(...vals):1;
              const pad=Math.max(selMetric==="rsi"?0.05:2,(hi-lo)*0.15);
              const y0=lo-pad,y1=hi+pad;
              const X=(i)=>PL+(i/Math.max(1,vals.length-1))*(W-PL-PR);
              const Y=(v)=>PT+(1-(v-y0)/Math.max(1e-6,y1-y0))*(H-PT-PB);
              const pts=vals.map((v,i)=>({x:X(i),y:Y(v)}));
              const line=smoothPath(pts);
              const best=Math.max(...vals);
              return(
                <section className="tfx-card ir-trend">
                  <div className="ir-trend-head">
                    <div><div className="tfx-eyebrow">{selMetric==="orm"?"Est. 1RM over time":"Progress over time"}</div><h3>{selLift}</h3></div>
                    {vals.length>0&&<div className="ir-trend-now"><b className="tfx-num">{fmtVal(vals[vals.length-1],selMetric)}</b><small>{unitOf(selMetric)} · latest</small></div>}
                  </div>
                  {vals.length>1?(
                    <svg viewBox={`0 0 ${W} ${H}`} className="ir-trend-svg" aria-label={`${selLift} trend`}>
                      <defs><linearGradient id="irTrend" x1="0" y1="0" x2="0" y2="1"><stop offset="0" className="ir-ta"/><stop offset="1" className="ir-tb"/></linearGradient></defs>
                      <path d={line+`L${pts[pts.length-1].x},${H}L${pts[0].x},${H}Z`} fill="url(#irTrend)"/>
                      <path d={line} className="ir-tline"/>
                      {pts.map((p,i)=>{
                        const isLast=i===pts.length-1,isPR=vals[i]===best;
                        return(<g key={i}>
                          <circle cx={p.x} cy={p.y} r={isLast?4.5:isPR?3.5:2.4} className={isLast?"ir-tlast":isPR?"ir-tpr":"ir-tdot"}/>
                          {isPR&&!isLast&&<text x={p.x} y={p.y-8} textAnchor="middle" className="ir-tlabel">PR</text>}
                        </g>);
                      })}
                    </svg>
                  ):<p className="ir-hint">Log at least 2 sessions to see the trend.</p>}
                  {selEntries.length>0&&(
                    <div className="ir-trend-chips">
                      {selEntries.slice(-6).reverse().map((e,i)=>(
                        <div key={i}><b className="tfx-num">{fmtVal(valOf(e,selMetric),selMetric)}</b><small>{selMetric==="orm"?e.weight+"×"+(e.reps||1):selMetric==="vert_lr"?"L "+e.weight+" · R "+(e.reps||0):""}</small><small>{fmtD(e.date)}</small></div>
                      ))}
                    </div>
                  )}
                </section>
              );
            })()}

            {/* Prior phases */}
            {priorLiftNames.length>0&&(
              <section className="tfx-card ir-prior">
                <button className="ir-hist-toggle" onClick={()=>setShowPriorPhase(p=>!p)} aria-expanded={showPriorPhase}>
                  <span>Earlier phases <em>{priorLiftNames.length} lift{priorLiftNames.length!==1?"s":""}</em></span><i>{showPriorPhase?"Hide":"Show"}</i>
                </button>
                {showPriorPhase&&(
                  <div className="ir-prgrid is-prior">
                    {priorLiftNames.map(name=>{
                      const best=liftPRs[name];const m=best.metric;
                      return(
                        <div key={name} className="ir-prcard is-prior">
                          <span className="ir-prname">{name}</span>
                          <span className="ir-prval"><b className="tfx-num">{fmtVal(best.val,m)}</b><small>{unitOf(m)}</small></span>
                          <span className="ir-prsub">{m==="orm"?"est. 1RM":"best"} · earlier phase</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* Strength profile */}
            {activeCats.length>=3&&(
              <section className="tfx-card ir-radar" style={{"--c":piCol}}>
                <div className="tfx-eyebrow">Strength profile</div>
                <p className="ir-hint">Outer ring = elite (40% above team avg) · dashed = team avg</p>
                <svg viewBox="0 0 200 200" className="ir-radar-svg" aria-hidden="true">
                  {[0.25,0.5,0.75,1.0].map((r,ri)=>(
                    <polygon key={ri} points={activeCats.map((_,i)=>{const[x,y]=rPt(i,r*RR);return`${x},${y}`;}).join(" ")} className="ir-rgrid"/>
                  ))}
                  {activeCats.map((_,i)=>{const[x,y]=rPt(i,RR);return<line key={i} x1={RCX} y1={RCY} x2={x} y2={y} className="ir-rgrid"/>;})}
                  <polygon points={rAvgPts} className="ir-ravg"/>
                  <polygon points={rFillPts} className="ir-rfill"/>
                  {activeCats.map((_,i)=>{const[x,y]=rPt(i,rScores[i]*RR);return<circle key={i} cx={x} cy={y} r="4.5" className="ir-rdot"/>;})}
                  {activeCats.map((c,i)=>{const[x,y]=rPt(i,RR+18);return<text key={i} x={x} y={y} textAnchor="middle" dominantBaseline="middle" className="ir-rlabel">{c.label}</text>;})}
                </svg>
                <div className="ir-cats">
                  {activeCats.map((c,i)=>{
                    const pct=Math.round(catPRs[c.id]/getRef(c.id)*100);
                    const rank=catRanks[c.id];
                    const rel=latestBW?parseFloat((catPRs[c.id]/latestBW).toFixed(2)):null;
                    const t=strTier(pct);
                    return(
                      <div key={i} className="ir-cat" style={{"--c":t.color,"--p":Math.min(1,pct/100)}}>
                        <div className="ir-cat-top"><span><Icon name={c.id} size={12}/>{c.label}</span><span className="ir-badge">{t.label}</span></div>
                        <b className="tfx-num">{catPRs[c.id]}<small>lbs</small></b>
                        {rel&&<span className="ir-cat-rel">{rel}× bodyweight</span>}
                        <i className="ir-cat-bar"/>
                        <span className="ir-cat-sub">{pct}% of {teamAvgRefs[c.id]?`team avg (${teamAvgRefs[c.id]})`:`baseline (${getRef(c.id)})`}</span>
                        {rank&&teamLoaded&&<span className="ir-rank">{rankMedal(rank.rank)?<><Icon name="medal" size={13} color={rankMedal(rank.rank)}/> </>:""}{rank.rank}{rankSuffix(rank.rank)} of {rank.total}</span>}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
            {activeCats.length<3&&activeCats.length>0&&(
              <p className="ir-hint ir-center">Log lifts in 3 of the 4 movement groups (lower body, push, pull, hinge) to unlock your strength profile.</p>
            )}
          </>)}
        </div>
      )}
    </div>
  );
}
