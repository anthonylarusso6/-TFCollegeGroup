# Wellness: connecting wearables

The Wellness tab works on day one with the **morning check-in** and **Apple Watch**
(through a free Apple Shortcut). Nothing here costs money. Oura, WHOOP and Ultrahuman (free developer accounts) switch on when their keys
are added in **Vercel → tf-college-group → Settings → Environment Variables**
(Production), followed by a redeploy.

Redirect URL to register with Oura and WHOOP:
`https://www.tfcollegegroup.com/api/wellness/callback/<provider>`
(`.../callback/oura`, `.../callback/whoop`).

## Apple Watch (free, no keys)
Apple has no web API, so each athlete's iPhone sends Health data with free Shortcuts.
Everything is in Wellness → Devices → Apple Watch → Set up:
1. Settings → Apps → Shortcuts → Advanced → Allow Sharing Large Amounts of Data.
2. Health → profile picture → Apps → Shortcuts → Turn On All.
3. "Copy activity shortcut" → Shortcuts → + → paste (calories, miles, steps, exercise
   minutes for yesterday and today). Optional "Copy sleep shortcut" for watch sleepers.
4. Automation → App → (an app opened every morning, e.g. Messages) → Is Opened → Run
   Immediately → TF Sleep Sync (or TF Activity Sync). Health is only readable while the
   phone is unlocked, which is why an alarm trigger is unreliable.
The shortcuts send raw readings; the app adds them up. Shortcuts cannot read finished
workouts, so per-workout detail comes from the Iron Room or a signed-in device.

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
Quickest (free, no approval): a **personal API token**.
1. Log in at https://vision.ultrahuman.com/developer with your Ultrahuman account and
   create a Personal API token.
2. Set `ULTRAHUMAN_API_TOKEN` to it in Vercel, then redeploy.
3. In the app: Wellness → Devices → Ultrahuman → Connect, and type your Ultrahuman email.
Your own ring works right away. Other athletes' rings work once they allow data sharing
with you in the Ultrahuman app; if Ultrahuman gives you a partner code, also set
`ULTRAHUMAN_PARTNER_CODE` and the app shows athletes where to enter it.

Later, for one-tap sign-in: create an OAuth app in the developer portal with redirect URL
`https://www.tfcollegegroup.com/api/wellness/callback/ultrahuman` and set
`ULTRAHUMAN_CLIENT_ID` and `ULTRAHUMAN_CLIENT_SECRET`.

## Garmin
1. Apply for the free **Starter** tier of the Garmin Connect Developer Program:
   https://www.garmin.com/en-US/forms/StarterGarminConnectDeveloperAccess/
   You need a website and privacy policy URL; apply as the organization that runs the app.
2. In the developer portal, set the redirect URL to
   `https://www.tfcollegegroup.com/api/wellness/callback/garmin`.
3. Make up a long random secret and set `GARMIN_PUSH_SECRET`. Then point Garmin's push
   endpoints for Dailies, Sleeps, HRV, Activities, Deregistrations and User Permissions to
   `https://www.tfcollegegroup.com/api/wellness/garmin/<that secret>`.
4. Set `GARMIN_CLIENT_ID` and `GARMIN_CLIENT_SECRET`.
Garmin pushes data as athletes sync their watch; there is no history before they connect.

## Two devices
Athletes who wear two devices pick, in Wellness → Devices, where sleep & recovery and where
activity & workouts come from. If the chosen device has nothing for a day, the other fills in.

## How it works
- Data lives in private tables (`wellness_daily`, `wellness_workouts`, `wellness_links`)
  that only the server can read. Athletes see their own data and coaches see the team.
- A daily sync runs at 5:15 AM ET (`/api/cron/wellness-sync`). Opening Wellness also syncs.
- The readiness score blends the device's own score (Oura readiness, WHOOP recovery,
  Ultrahuman recovery) with HRV and resting HR against the athlete's 4-week normal,
  sleep, training load (Iron Room sets plus wearable workouts) and the morning check-in.
