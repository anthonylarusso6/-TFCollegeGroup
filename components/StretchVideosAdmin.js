import { useState, useEffect } from "react";
import { supabase } from "../lib/supabase";
import { STRETCH_NAMES, ytId } from "./StretchingTab";

// Coach: paste a YouTube link for each stretch. It plays inside the athlete app.
export default function StretchVideosAdmin() {
  const [links, setLinks] = useState({});
  const [draft, setDraft] = useState({});
  const [msg, setMsg] = useState("");
  const [q, setQ] = useState("");
  const load = () => supabase.from("announcements").select("id,day,message").eq("type", "stretch_video").then(({ data }) => {
    const m = {}; (data || []).forEach((r) => { m[r.day] = r.message; }); setLinks(m);
  }, () => {});
  useEffect(() => { load(); }, []);
  const save = async (name) => {
    const url = (draft[name] ?? links[name] ?? "").trim();
    setMsg("");
    if (url && !ytId(url)) { setMsg(`"${name}": paste a YouTube link (youtube.com or youtu.be).`); return; }
    await supabase.from("announcements").delete().eq("type", "stretch_video").eq("day", name);
    if (url) await supabase.from("announcements").insert({ type: "stretch_video", day: name, message: url, active: true });
    setDraft((d) => { const n = { ...d }; delete n[name]; return n; });
    setMsg(url ? `Saved ${name}.` : `Removed the video for ${name}.`);
    load();
  };
  const have = STRETCH_NAMES.filter((n) => links[n]).length;
  const list = STRETCH_NAMES.filter((n) => !q || n.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="tfx cd">
      <section className="tfx-card cd-head">
        <div className="cd-head-txt">
          <div className="tfx-eyebrow">Stretch</div>
          <h2>Stretch videos</h2>
          <p>{have} of {STRETCH_NAMES.length} stretches have a video. Paste a YouTube link and tap Save. It plays inside the athlete app.</p>
        </div>
      </section>
      <input className="af-co-search" placeholder="Search a stretch" value={q} onChange={(e) => setQ(e.target.value)} />
      {msg && <p className="cd-sub" role="status">{msg}</p>}
      <section className="tfx-card sv-list">
        {list.map((n) => {
          const v = draft[n] ?? links[n] ?? "";
          const changed = draft[n] !== undefined && draft[n] !== (links[n] || "");
          return (
            <div key={n} className={"sv-row" + (links[n] ? " is-set" : "")}>
              <b>{n}</b>
              <div className="sv-in">
                <input placeholder="https://youtu.be/..." value={v} onChange={(e) => setDraft((d) => ({ ...d, [n]: e.target.value }))} />
                <button className={(changed ? "tfx-btn" : "tfx-btn-ghost") + " tfx-press"} disabled={!changed} onClick={() => save(n)}>Save</button>
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}
