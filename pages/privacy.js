import Head from "next/head";

// Plain privacy policy for the TF College Group app (needed by WHOOP, Oura,
// Ultrahuman and Garmin when connecting fitness trackers).
export default function Privacy() {
  const s = { maxWidth: 720, margin: "0 auto", padding: "40px 20px 80px", lineHeight: 1.6, fontFamily: "system-ui, -apple-system, sans-serif", color: "#1c2230", background: "#fff" };
  return (
    <div style={{ background: "#fff", minHeight: "100vh" }}>
      <Head><title>Privacy · TF College Group</title></Head>
      <main style={s}>
        <h1 style={{ fontSize: 32, marginBottom: 4 }}>Privacy Policy</h1>
        <p style={{ color: "#6b7280", marginTop: 0 }}>TF College Group, run by Triple F Sports. Last updated December 8, 2026.</p>
        <h2>What we collect</h2>
        <p>Your name, training logs, check-ins and goals you enter in the app. If you choose to connect a fitness tracker (Apple Health, WHOOP, Oura, Ultrahuman or Garmin), we receive the sleep, recovery, heart rate, HRV, activity and workout data that you allow on that service's consent screen.</p>
        <h2>How we use it</h2>
        <p>Only to show you and your coaches your training, readiness and recovery inside TF College Group. Shared team screens only show group averages, never one athlete's health scores.</p>
        <h2>What we never do</h2>
        <p>We do not sell your data, share it with advertisers, or use it for anything outside coaching you.</p>
        <h2>Your control</h2>
        <p>You can disconnect any tracker at any time in Wellness, then Devices. To have your data deleted, ask your coach or email the TF College Group staff, and we will remove it.</p>
        <h2>Security</h2>
        <p>Data is stored with Supabase and served over HTTPS. Tracker access tokens are kept on our server and are never shown in the app.</p>
      </main>
    </div>
  );
}
