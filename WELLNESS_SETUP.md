# Wellness: connecting wearables

The Wellness tab works on day one with the **morning check-in** and **Apple Watch**
(through a free Apple Shortcut). Nothing here costs money. Oura, WHOOP and Ultrahuman (free developer accounts) switch on when their keys
are added in **Vercel → tf-college-group → Settings → Environment Variables**
(Production), followed by a redeploy.

Redirect URL to register with Oura and WHOOP:
`https://www.tfcollegegroup.com/api/wellness/callback/<provider>`
(`.../callback/oura`, `.../callback/whoop`).

## Apple Watch (free, no keys)
Apple has no web API for Health data, so each athlete's iPhone sends it with a free
Apple **Shortcut**. Coach Ant builds the shortcut once and shares its link; athletes
add it and paste their private link.

### Coach: build "TF Health Sync" once (about 10 minutes, on an iPhone)
In the Shortcuts app tap **+**, name it **TF Health Sync**, then add these actions in order:
1. **Text** → leave it empty. Tap the shortcut's ⓘ → **Setup** → **Import Questions** →
   add a question for this Text: "Paste your TF College Wellness link". (Athletes paste
   their link here when they add the shortcut.)
2. **Find Health Samples** → Type: **Sleep Analysis** · Start Date **is in the last 1 days** ·
   Value **is not In Bed** (or **is Asleep**) · Sort by End Date.
   → **Get Details of Health Samples** → **Duration**.
   → **Calculate Statistics** → **Sum** (gives seconds asleep).
   → **Calculate** → divide by **3600** (hours). Rename the result variable **Sleep**.
3. **Find Health Samples** → Type: **Heart Rate Variability** · Start Date **is in the last 1 days**.
   → **Calculate Statistics** → **Average**. Rename it **HRV**.
4. **Find Health Samples** → Type: **Resting Heart Rate** · Start Date **is in the last 1 days** ·
   Sort by Start Date, Latest First · Limit **1**. Rename it **RHR**.
5. **Get Contents of URL** → URL: the **Text** from step 1 · Method **POST** ·
   Request Body **JSON** with fields: `sleep_hours` = Sleep, `hrv` = HRV, `resting_hr` = RHR.
6. Run it once, allow Health access, then tap **Share** → **Copy iCloud Link**.
7. Send the iCloud link to Claude (or set it yourself in Vercel as
   `APPLE_SHORTCUT_URL`) so the app shows a "Get the shortcut" button.

### Athletes (2 minutes)
Wellness → Devices → Apple Watch → **Set up**: copy their private link, add the shortcut,
paste the link, run it once and allow Health, then add a Shortcuts **Automation**:
**Alarm → Is Stopped → Run Immediately → TF Health Sync**. Health data can only be read
while the phone is unlocked, which is why it runs when they turn off their alarm.

The upload link also accepts Health Auto Export's REST API format, for athletes who
already own that app (optional, not needed).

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

## How it works
- Data lives in private tables (`wellness_daily`, `wellness_workouts`, `wellness_links`)
  that only the server can read. Athletes see their own data and coaches see the team.
- A daily sync runs at 5:15 AM ET (`/api/cron/wellness-sync`). Opening Wellness also syncs.
- The readiness score blends the device's own score (Oura readiness, WHOOP recovery,
  Ultrahuman recovery) with HRV and resting HR against the athlete's 4-week normal,
  sleep, training load (Iron Room sets plus wearable workouts) and the morning check-in.
