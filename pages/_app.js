import '../styles/globals.css'
import '../styles/forge.css'
import '../styles/coach-a.css'
import '../styles/coach-b.css'
import '../styles/coach-c.css'
import '../styles/coach-d.css'
import '../styles/athlete-e.css'
import '../styles/athlete-f.css'
import '../styles/athlete-g.css'
import '../styles/wellness.css'
import '../styles/coach-shell.css'
import Head from 'next/head'
import { useEffect } from 'react'
import Ambient from '../components/Ambient'
import { installFetchAuth } from '../lib/session'
import { installTapHaptics } from '../lib/haptics'

export default function App({ Component, pageProps }) {
  // Attach the signed-in session to the app's own /api calls
  if (typeof window !== 'undefined') { installFetchAuth(); installTapHaptics() }
  useEffect(()=>{
    // Catch unhandled promise rejections from Supabase calls
    const handler=(event)=>{
      console.warn("Unhandled error caught:",event.reason);
      event.preventDefault();
    };
    window.addEventListener("unhandledrejection", handler);

    // Silently register service worker so push notifications are ready to activate
    if("serviceWorker" in navigator){
      navigator.serviceWorker.register("/sw.js").catch(()=>{});
    }

    // Apply saved light/dark preference (default dark)
    try{
      const savedTheme=localStorage.getItem("tf_theme");
      if(savedTheme==="light")document.documentElement.setAttribute("data-theme","light");
    }catch(e){}

    // Stay on the newest version: when the app comes back to the screen and a
    // newer deploy is live, reload (Home Screen apps otherwise keep old code
    // until they're fully closed). Checked at most every 2 minutes.
    let lastCheck=0;
    const current=window.__NEXT_DATA__&&window.__NEXT_DATA__.buildId;
    const checkVersion=async()=>{
      if(!current||document.visibilityState!=="visible"||Date.now()-lastCheck<120000)return;
      lastCheck=Date.now();
      try{
        const r=await fetch(window.location.pathname+"?v="+Date.now(),{cache:"no-store"});
        const m=/"buildId":"([^"]+)"/.exec(await r.text());
        if(m&&m[1]&&m[1]!==current){
          // Don't interrupt someone typing.
          const a=document.activeElement;
          if(a&&(a.tagName==="INPUT"||a.tagName==="TEXTAREA")&&a.type!=="checkbox"){lastCheck=0;setTimeout(checkVersion,30000);return;}
          window.location.reload();
        }
      }catch(e){}
    };
    document.addEventListener("visibilitychange",checkVersion);
    const t=setInterval(checkVersion,10*60*1000);

    return()=>{window.removeEventListener("unhandledrejection", handler);document.removeEventListener("visibilitychange",checkVersion);clearInterval(t);};
  },[]);

  return (
    <>
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, viewport-fit=cover" />
        <meta name="theme-color" content="#080808" key="themecolor" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <style>{`html,body{background:#080808 !important;margin:0}`}</style>
        <link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon-v3.png" />
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="shortcut icon" href="/favicon.ico" />
        <link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32.png" />
        <link rel="icon" type="image/png" sizes="48x48" href="/icons/favicon-48.png" />
        <link rel="icon" type="image/png" sizes="192x192" href="/icons/icon-192.png" />
        <link rel="manifest" href="/manifest.json" key="manifest" />
        <meta name="apple-mobile-web-app-title" content="TF College" key="apptitle" />
        <meta property="og:image" content="https://tfcollegegroup.com/og-image.jpg" />
        <meta property="og:title" content="TF College Group" />
        <meta property="og:description" content="Faith · Family · Fitness — Triple F, Knoxville TN" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:image" content="https://tfcollegegroup.com/og-image.jpg" />
      </Head>
      <div style={{position:"fixed",top:0,left:0,right:0,height:"env(safe-area-inset-top)",background:"#080808",zIndex:9999,pointerEvents:"none"}}/>
      <Ambient />{/* hidden by html.tf-lite on the rack and older devices */}
      <div className="tf-app">
        <Component {...pageProps} />
      </div>
    </>
  )
}
