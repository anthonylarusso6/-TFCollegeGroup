# Wellness: connecting wearables

The Wellness tab works on day one with the **morning check-in** and **Apple Watch**
(through the Health app). Oura, WHOOP and Ultrahuman switch on when their keys
are added in **Vercel → tf-college-group → Settings → Environment Variables**
(Production), followed by a redeploy.

Redirect URL to register with Oura and WHOOP:
`https://www.tfcollegegroup.com/api/wellness/callback/<provider>`
(`.../callback/oura`, `.../callback/whoop`).

## Apple Watch (no keys needed)
Apple has no web API for Health data, so each athlete's iPhone sends it.
1. Athlete opens Wellness → Devices → Apple Watch → **Set up** and copies their private link.
2. They install **Health Auto Export – JSON+CSV** (App Store). Automations need its
   Premium tier: $6.99/year or $24.99 lifetime, paid by the athlete.
3. In the app: Automations → New → **REST API**, paste the link, format **JSON**,
   include Health Metrics + Workouts, turn on summarized sleep.
Uploads happen when the phone is unlocked, so data arrives during the morning.

## Oura
1. Create an app at https://cloud.ouraring.com/oauth/applications.
2. Add the redirect URL above.
3. Set `OURA_CLIENT_ID` and `OURA_CLIENT_SECRET`.
Limit: 10 athletes until Oura approves the app. Request approval from the same page.

## WHOOP
1. Create an app at https://developer-dashboard.whoop.com. Scopes: read:recovery,
   read:cycles, read:workout, read:sleep, read:profile, plus offline.
2. Add the redirect URL above.
3. Set `WHOOP_CLIENT_ID` and `WHOOP_CLIENT_SECRET`.
Limit: new apps start in Sandbox (10 members). Request the Build tier (100) from the
dashboard. WHOOP reviews it by hand and wants specific answers, and you must have
tested with at least one member first.

## Ultrahuman
1. Sign in at https://vision.ultrahuman.com/developer-docs. Create an **UltraSignal
   API** token and note your data-sharing **partner code**. Ultrahuman may ask you to
   apply as a partner first.
2. Set `ULTRAHUMAN_API_TOKEN` and `ULTRAHUMAN_PARTNER_CODE`.
3. Each athlete enters that code in the Ultrahuman app (Profile → Settings → Partner ID),
   then types their Ultrahuman email in Wellness → Devices.

## Fitbit
Not available yet. Google shut down the Fitbit Web API on Nov 2, 2026. Its replacement,
the Google Health API, needs a Google Cloud project, is capped at 100 hand-added
test users, and expires sign-ins every 7 days until Google verifies the app
(security assessment, $500–$4,500). Fitbit athletes can use the morning check-in.

## How it works
- Data lives in private tables (`wellness_daily`, `wellness_workouts`, `wellness_links`)
  that only the server can read. Athletes see their own data and coaches see the team.
- A daily sync runs at 5:15 AM ET (`/api/cron/wellness-sync`). Opening Wellness also syncs.
- The readiness score blends the device's own score (Oura readiness, WHOOP recovery,
  Ultrahuman recovery) with HRV and resting HR against the athlete's 4-week normal,
  sleep, training load (Iron Room sets plus wearable workouts) and the morning check-in.
