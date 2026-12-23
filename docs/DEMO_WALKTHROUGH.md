# Demonstration walkthrough (about 20 minutes)

Start with `docker compose up --build` and open <http://localhost:3000>. For a clean slate first, run `scripts/reset-demo.sh --yes`. Use Chrome or Edge. Two browser windows help (one normal, one private) for the professional and admin parts.

The patient parts use the web app at <http://localhost:3000>, which is the same Flutter app as the [Android app](../README.md#android-app), so they can be shown on a phone too. The professional and admin parts use <http://localhost:3000/staff/>.

Point out throughout: the grey **DEMO** banner, the red **Help** button on every screen, the **AI** indicator and the **sync** indicator in the header.

## 1. Safety floor first (2 min)

1. Before signing in, click **Help**. Tele-MANAS (14416, 1-800-891-4416) and 112 are listed with call buttons. This page is part of the offline app shell.
2. Sign in as `asha@demo.local` / `DemoUser#2026`.

## 2. Daily check-in (2 min)

1. **Today**: tap five numbers (mood, energy, stress, anxiety, motivation) and **Save check-in**. Try saving with one missing: the form says which are needed; everything else is optional.
2. Open **Add more (optional)**: sleep, social contact, one line, and up to five personalised questions chosen from Asha's goals (stress, sleep, study). Each has **Don't ask me this again**.
3. Note the quote at the top. On a hard check-in (low mood or high stress) a gentle line replaces cheerful quotes.
4. **Today's exercise**: a rules-based task; **Mark as done** can also tick a habit. Add a habit (up to three).

## 3. Honest dashboard (2 min)

1. **Dashboard** tab. Asha's synthetic last week was worse than the week before, with two missing days. The report says so plainly ("This week looked harder than last… 2 days have no check-in"), points to Help, and never says "Great job!".
2. The 28-day chart shows missing days as gaps (never filled in); **Show as a table** gives the same data accessibly.
3. **What helps me** compares next-day mood after activities and says it is an observation, not proof. Activity days are counted without streaks.

## 4. Journal, reflection, About me (3 min)

1. **Journal → New entry**: write "Worried about my exams and could not sleep. Feeling anxious." and **Save**.
2. **Reflect on this**: a summary, a *possible* emotion, and links to activities. With AI off it says fixed rules were used and nothing was sent anywhere.
3. **Correct it** → type "overwhelmed" → Save. Open **More → About me**: "Sometimes feels overwhelmed (confirmed)" and "Exams or studies weigh on you (possible)", each with its source entry. **Remove** one: it will not be inferred again.
4. Back in the entry, **Delete**: the dialog explains that the reflection and About me items built only from it are deleted too, and that backups keep copies until rotated.

## 5. Offline (3 min)

1. Open Chrome DevTools → Network → **Offline** (or stop the server). The app must have been opened online once, so its service worker has cached it.
2. Reload the page: the app still opens, says you're offline, and the header shows **Offline**.
3. Write a journal entry and update today's check-in. The header shows "Offline · 2 to sync"; entries show **Not synced yet**. **Help** still works.
4. Go back online: the header changes to **Synced**. Each entry reaches the server exactly once.
5. Optional, conflicts: sign in as Asha in a second browser profile, open the same entry in both, go offline in both, edit differently, then reconnect both. The second shows "changed on two devices"; **Choose which to keep** shows both versions side by side.

## 6. Chat and the safety pre-filter (2 min)

1. **Chat**: the label says "AI, not a person. Not monitored." Type "I feel lonely tonight": a rules reply suggests activities.
2. Type "I can't do this anymore": a fixed help card replaces the reply. No AI is asked to write it. This works offline too.

## 7. Consent centre (1 min)

1. **More → Consent centre**: four purposes, all off by default except the demo's sharing consent for Asha.
2. Switch on **Chat with AI**: the AI disclosure appears first ("sent to Google's free Gemini service… Don't enter real personal information"). With AI_MODE=off it explains AI is switched off for this demo.
3. The append-only history shows every change.

## 8. Professional session and share pack (4 min)

1. **More → Professional sessions**: Asha has a completed session with Dr. Meera Iyer (DEMO), a shared remark from her, and a share pack that expires seven days after the session.
2. Under **Available professionals**, open a slot list and **Request** a session. Then **Create share pack** for it: choose check-ins and the weekly report (and specific journal entries if you like). The professional gets a frozen snapshot.
3. In a private window open <http://localhost:3000/staff/> and sign in as `dr.meera@demo.local` / `DemoPro#2026`. **Sessions**: confirm Asha's request; add a shared remark and a private note. **Share packs**: open the pack read-only (countdown, no download).
4. Back as Asha, reload Sessions: the pack shows "Viewed 1 time" with the time. **Revoke** it. In the professional window, reopening it is refused.
5. Also show: **Availability** (add a slot) and **Profile** (credential changes send the profile back to verification).

## 9. Admin (2 min)

1. At <http://localhost:3000/staff/>, sign in as `admin@demo.local` / `DemoAdmin#2026`.
2. **Verification**: Kiran Das (DEMO) is pending. **Record decision** requires the evidence checked.
3. **Content**: quotes, daily exercises, the question bank (sensitive questions asked at most weekly) and sounds with licence records (all generated on the device, CC0).
4. **Events**: each listing has a source, last-verified date and expiry; **Expire now** hides it from users.
5. **Metrics**: counts only. **Data requests**: resolve one with a note. **Audit log**: content-free actions.
6. Point out: there is no screen or API where the admin can read journals, check-ins, chats, remarks or share packs.

## 10. Events, app lock, export and delete (2 min)

1. As Asha: **More → Events near you**, choose Chennai; then Delhi to see the empty state with national resources. Location never leaves the device.
2. **More → Settings and your data**: set a PIN under **App lock**, reload: the app is locked (Help still reachable). Reminders always say only "Time for your check-in".
3. **Export as JSON** and **Export as PDF** download everything. **Delete my account** needs the password and typing DELETE; it explains backup retention.

## Honest limits to state during the demo

- Privacy rests on application rules, not encryption: an operator with database access could read content.
- The safety pre-filter is deterministic and misses indirect phrasing (measured in `tests/eval/n08-results.json`).
- Gemini has not been exercised live in this build (no key was available); its adapter and every failure path are tested against a fake provider.
- Synthetic data only. No real professional, no payments, no messaging between sessions.
