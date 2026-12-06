# Matchy Matchy — Version 2 update

This ZIP contains **only the files that changed or are new**, in the same folders as your project.
Copy them into your existing `matchy-matchy` folder and they replace the old versions.
Your `.env`, your database data and your `Dockerfile.backup` are not touched.

**What was verified before delivery** (on a copy of *your* project files, not a fresh rebuild):

- 68 automated tests pass: the original 53, plus 15 new ones for photos, hints and multi-instance mode.
- Type checking and the production build succeed.
- A clean install (`npm ci`) → build → `npm start` succeeds, the same steps Railway runs.
- A real-browser run of the whole game passes: facilitator plus 4 phones, 2 of them with photos, the hint, a match, pause, end, the winner screen and the projector.
- **Upgrade test:** a database created by your *current* code, with a finished game, a game left running mid-play and a facilitator-made pair, was upgraded:
  - every session, player, score, match and activity record was kept;
  - the running game kept working;
  - a **rollback** to the old code still starts and plays on the upgraded database.
- **Two server instances sharing Redis** (Vercel mode) were tested together. Starts, matches, celebrations and online status crossed between the instances correctly.

**What was not tested here:** a real Vercel deployment (no Vercel account was available), and physical phones. Please do the 2-phone check in step 4 before an event.

---

## 1. What changed

### Brand (HNI Brand Guidelines v2.0, January 2025)

**Colours**
- Magenta Purple `#91195A` is the dominant colour (phone backgrounds, headers, main buttons).
- White cards carry magenta or black text.
- Emerald Green with white text is used for success (the "IT'S A MATCH!" screen and the CHECK MATCH button).
- Violet Blue marks the "Waiting" status.
- Summit Gold is used only as an accent on white (circles, the champion card), never behind text.

**Typography**
- Myriad Pro for everything: titles regular or bold, body text never bold.
- Fallbacks: Century Gothic, then the system font.
- Nothing is smaller than 14 px. Italics are removed.

**Logo and the HNI circle**
- The official HNI logo sits in the top corner, with the white version on magenta.
- The favicon is the HNI emblem.
- The HNI circle (guide p.30–35) is the signature element: every shape is shown inside the magenta ring with a bold outlined icon, and the backgrounds carry the corner circles.

**How the guide's two conflicting colour rules were handled**
- Page 17 approves white text on green and blue, while page 18 forbids writing on green, blue and yellow. The page 18 examples show *dark* text, so white text on Emerald or Violet is used and dark text on them is not.
- Page 18 also forbids "mixing the hot colors", so gold and green elements never sit on a magenta background. On magenta, the decorative circles are white.

**Logo source:** the logo files in `client/public/brand/` are the official vector artwork cut directly from the guideline PDF ("Logo Uses" page), not redrawn. If HNI's brand team gives you master logo files, replace these six SVGs and keep the same file names.

### 45-second partner hint
- When a player has held a shape for 45 seconds without matching, their phone shows: *"Still looking for your match? 🔍 Your matching partner is Sarah!"*, with Sarah's photo (or her initials) and a **Got it!** button.
- **The server decides everything.** Each shape's start time is saved in the database, so the 45 seconds don't restart on refresh, reconnect or a different server.
- The partner is looked up at the moment the hint appears, so it is always the person who holds the matching shape **now**.
- While the hint is open it re-checks every 5 seconds. If the partner matched someone else or left, it updates.
- The hint is cancelled immediately on a match, a new shape, removal, pause or game end. It appears **once per shape**: after "Got it!", a small "Show my matching partner again" link remains.
- If nobody currently holds the matching shape, the phone says your match is being dealt right now, and never shows a wrong person.
- The facilitator can still turn hints off when creating a game.

### Profile photo (optional)
- On the join screen, players can **take a photo** (opens the front camera on phones) or **choose one**, preview it, and replace or remove it before joining.
- Players can also add or change it in the waiting room.
- Without a photo, players get a default avatar with their initials in the HNI circle.
- Photos appear in the hint, the "IT'S A MATCH!" screen, leaderboards, the podium, the projector and the facilitator's participant list.
- Joining **never** depends on the photo. If the upload fails, the player is still in the game.
- Security and privacy details are in section 6.

### Easier icons
- The library is now **61 clear pairs** in 9 categories. Every shape has its own distinct icon, no icon repeats, and there are no half-shapes or text-only cards.
- Examples: Lock–Key, Pen–Paper, Dog–Bone, Rain–Umbrella, Cat–Fish, Plug–Electricity, Doctor–Medicine, Airplane–Suitcase.
- That is enough for **122 players** at one player per side; bigger games still work, with several holders per pair.
- **Retired:** the Abstract, Visual-halves and Conversation-starter categories and unclear pairs such as Ping–Pong, Elevator–Pitch, and Bee drawn as a bug. They are **switched off, not deleted**, so old results still work.
- Your examples **Cup+Saucer**, **Needle+Thread** and **Toothbrush+Toothpaste** were not added: the icon set has no clear picture for a saucer, a needle or toothpaste, and a wrong-looking icon would make the game harder. Plug+Socket became **Plug+Electricity**.
- The matching rules, scoring and anti-cheating are unchanged.

### Vercel preparation (Railway keeps working exactly as before)
- `vercel.json` and `api/server.js` are used **only** by Vercel. Railway ignores them.
- New optional settings make the game safe on several server instances:
  - `REDIS_URL` shares live messages between instances;
  - timers and "2 minutes left" warnings are coordinated through the database;
  - online status is checked across instances.
- On Railway these settings stay empty and nothing changes.
- **My recommendation is still to stay on Railway.** See section 8.

---

## 2. Before you start: make a safety copy

Open **Command Prompt** (press Windows key, type `cmd`, press Enter) and run:

```cmd
cd /d "%USERPROFILE%\Downloads\matchy-matchy\matchy-matchy"
git status
```

If `git status` lists changed files, save them first:

```cmd
git add -A
git commit -m "Before Matchy Matchy v2 update"
```

Then create a separate branch for the update. Railway keeps deploying your current `main` branch until you choose to update it:

```cmd
git checkout -b v2-update
```

## 3. Install the update on your computer

1. Put `matchy-matchy-updates.zip` in your **Downloads** folder.
2. Extract it **into the project folder** and replace files. In the same Command Prompt window:

   ```cmd
   tar -xf "%USERPROFILE%\Downloads\matchy-matchy-updates.zip" -C .
   ```

   (Or right-click the ZIP → **Extract All…** → choose `Downloads\matchy-matchy\matchy-matchy` → allow it to replace files.)
3. Install the new packages. The new image-processing library, `sharp`, downloads a ready-made Windows version:

   ```cmd
   npm install
   ```

4. Start the game:

   ```cmd
   npm run dev
   ```

   The database update (migration `002`) runs **automatically** the first time the server starts. You will see `Applied: 002_v2_photos_hints_icons.sql` once. To run it by hand instead: `npm run migrate`.
5. Open **http://localhost:5173** for players and **http://localhost:5173/admin** for the facilitator.

To build the production version:

```cmd
npm run build
npm start
```

Optional automated tests. These need a separate, empty test database, because the tests **erase** it. Replace `YOURPASSWORD`:

```cmd
createdb -U postgres matchy_test
set TEST_DATABASE_URL=postgres://postgres:YOURPASSWORD@localhost:5432/matchy_test
npm test
```

## 4. What to test (about 10 minutes)

- **Hint, quickly:** add `HINT_DELAY_MS=10000` to your `.env` while testing, so the hint appears after 10 seconds instead of 45. **Remove that line afterwards.**
- **Several players on one computer:** open the join link in a normal window, an Incognito window and another browser. Each is a different player.
- **Real phones:** connect them to the same Wi-Fi as your PC and open `http://YOUR-PC-IP:5173/join/CODE`. The QR code on the dashboard does this for you. Run `ipconfig` to find your PC's IPv4 address.

**Checklist:**

1. Join with a photo using "Choose photo", and once using "Take photo" on a phone. Check the preview, then try Replace and Remove.
2. Join one player with **no** photo. They should see initials, not a broken image.
3. Start the game. Every phone shows a shape inside the magenta HNI ring.
4. Wait for the hint. It should name the player who holds the matching shape, with their photo, and **Got it!** closes it. Refresh that phone: the hint must not restart from zero.
5. Match two players. Both phones celebrate with the partner's photo, both get new shapes, and the hint timer starts again.
6. Facilitator dashboard: avatars and the "with photo" count appear. Try **Delete all photos**, and also remove a player.
7. Open **Shape library**: you should see the 61 clear pairs. Tick "Show retired pairs" to see the old ones, which are switched off.
8. Projector mode and End game: the podium and winner show photos.

## 5. Database changes (safe and add-only)

**File:** `server/db/migrations/002_v2_photos_hints_icons.sql`. It runs once, automatically, and is safe to run again.

1. Adds a table `participant_photos` for the small photo files, stored **in PostgreSQL** (nothing is saved to the server's disk).
2. Adds the column `participants.photo_version` (so phones never show an old cached photo) and `game_sessions.last_warning_ms` (so time warnings appear once even with several servers).
3. **Switches off** (does not delete) the 144 built-in pairs that are not in the new library. Facilitator-made pairs are never touched.
4. For 30 of those old pairs whose shape names the new library reuses (for example Cat, Fish, Camera), it releases those names so the new pairs can use them.

It **never deletes** sessions, players, scores, matches or activity, and it drops no tables.

- **During a running game:** players holding an old shape can still complete their match.
- **Rollback:** if you ever need to go back to the old code, it still starts and works with the updated database (tested).

## 6. Photos: storage, security, privacy, cost

**Where photos are stored:** in your existing PostgreSQL database.
- Each photo is about 10–30 KB, so 100 players come to about 2 MB.
- No extra service, no new account, no cost, and photos survive redeploys.
- This works on Railway and on any other host, including Vercel with an external database.
- If you ever need very large volumes, Cloudflare R2 or Vercel Blob are the usual choice, but they are not needed for this game.

**Security:**
- The phone first shrinks the photo to 512×512.
- The server then checks the **real file content**, not the file name: only JPG, PNG and WebP are accepted, up to 4 MB.
- It opens the image with a size limit and saves a **new** 256×256 WebP. This removes location (GPS) data and anything hidden inside the file.
- SVG, GIF, HEIC and other files are refused.

**Privacy:**
- Photos are served only through signed links that expire after about 12 hours, and those links are only given to people in the **same game** and to signed-in facilitators.
- The link itself contains no name or code.
- The join screen tells players who sees the photo and when it is deleted.

**Retention (deletion policy):**
- Photos are deleted automatically **7 days after their game ends**. Change this with `PHOTO_RETENTION_DAYS`; `0` means right after the game.
- Photos from abandoned games are deleted after 30 days.
- A removed player's photo is deleted immediately.
- The facilitator can delete all photos of a game with one button.
- Players can remove their own photo in the waiting room.

## 7. New environment variables

All of these are optional. **No new variable is required on Railway.** Never put real secrets in `.env.example`.

| Variable | Where | Purpose |
|---|---|---|
| `PHOTO_RETENTION_DAYS` | Railway / local | Days after a game ends before photos are deleted (default 7). |
| `HINT_DELAY_MS` | Railway / local | Hint delay in ms (default 45000 = 45 s). Use a shorter value only for testing. |
| `VITE_ADOBE_FONTS_ID` | Railway / Vercel / local | Adobe Fonts web-project ID containing **Myriad Pro**. Read at **build** time, so redeploy after setting it. Without it, the game uses Century Gothic or the system font. |
| `REDIS_URL` | **Vercel only** | Redis connection (for example Upstash). Required on Vercel; leave empty on Railway. |
| `VITE_WEBSOCKET_ONLY` | **Vercel only** | Set to `true` on Vercel. |
| `CRON_SECRET` | Vercel only (optional) | Protects the optional scheduled safety check `/api/cron/tick`. |

**Getting the brand font (Myriad Pro):**
1. Sign in to fonts.adobe.com with HNI's Creative Cloud account.
2. Open **Myriad Pro** and choose **Add to Web Project**.
3. Add the Regular and Bold weights and name the project "Matchy Matchy".
4. Copy the **project ID** (the short code in `use.typekit.net/XXXXXXX.css`).
5. Set `VITE_ADOBE_FONTS_ID=XXXXXXX` in Railway (and in your local `.env`), then redeploy.

Adobe licenses Myriad Pro for websites only this way, so the font files cannot be bundled with the game.

## 8. Update GitHub and Railway safely

1. **Back up the live database first.** In Railway, open your Postgres service → **Connect**, and copy the *public* connection URL. Then, in Command Prompt (this needs PostgreSQL's tools, which you already have for local development):

   ```cmd
   pg_dump "PASTE-THE-PUBLIC-URL-HERE" -Fc -f "%USERPROFILE%\Documents\matchy-before-v2.dump"
   ```

2. Save the update on its own branch and upload it to GitHub. **This does not change the live game:**

   ```cmd
   git add -A
   git commit -m "Matchy Matchy v2: HNI branding, profile photos, 45-second partner hint, easier icons, Vercel preparation"
   git push -u origin v2-update
   ```

3. *(Optional but recommended)* In Railway, create a test copy of the project using its environments feature, with its own database, deploying the `v2-update` branch. Run the checklist from step 4 there.
4. **Go live**, ideally not during an event:

   ```cmd
   git checkout main
   git merge v2-update
   git push
   ```

   Railway rebuilds automatically (`npm ci` → `npm run build` → `npm start`). On the first start the database update runs once. Then open `https://YOUR-RAILWAY-URL/api/health` (it should say `"ok":true`) and do a quick 2-phone game.
5. **If something looks wrong:** in Railway → your service → **Deployments**, redeploy the previous deployment. Your data stays as it is, and the old code works with the updated database (tested).

## 9. Vercel: assessment and steps

**Short answer: Vercel can run this version, but it costs more and is less smooth than Railway, so I recommend staying on Railway.**

- **Plan restriction:** Vercel's free Hobby plan is for non-commercial personal use only, and a company team-building tool counts as commercial. You would need **Pro** (US$20 per user per month, plus usage). Railway Hobby is about US$5 per month including usage.
- **Connection limits:** each phone's live connection is cut when a Vercel function reaches its time limit (5 minutes on Hobby, up to about 13 minutes on Pro). The game reconnects automatically and nobody loses points, but during a 10-minute game most phones will reconnect once or twice.
- **Extra services:** Redis is **required** (for example Upstash from the Vercel Marketplace, which has a free tier). You also need a PostgreSQL that Vercel can reach: keep Railway's Postgres, which means you keep paying Railway, or move to Neon or Supabase. Vercel does **not** move your database for you.
- **Background timers:** these keep running while phones are connected. For extra safety on Pro, you can add a once-per-minute Vercel Cron Job calling `/api/cron/tick` with `CRON_SECRET`. Hobby cron runs only once a day, so it is not useful there.

**If you still want to try it** (a separate project; Railway is untouched):

1. In Vercel: **Add New → Project** → import the same GitHub repository and pick the `v2-update` branch. Framework preset: **Other**. Vercel reads the build settings from `vercel.json`.
2. Add environment variables:
   - `NODE_ENV=production`
   - `DATABASE_URL` (a Postgres URL Vercel can reach)
   - `APP_SECRET` (a new long random value)
   - `ADMIN_EMAIL` and `ADMIN_PASSWORD`
   - `PUBLIC_URL` (your Vercel URL)
   - `TRUST_PROXY=true`
   - `REDIS_URL`
   - `VITE_WEBSOCKET_ONLY=true`
   - optionally `VITE_ADOBE_FONTS_ID`
3. Deploy, open `/api/health`, then run the checklist with at least 3 phones.

**Use a separate database for the Vercel test.** Both copies would otherwise run the same games and timers.

## 10. File manifest

| File | New / Modified | Why | Database / deploy impact |
|---|---|---|---|
| `server/db/migrations/002_v2_photos_hints_icons.sql` | NEW | Photo table, warning column, retire old pairs | **Database** (add-only, automatic) |
| `server/db/migrate.ts` | MODIFIED | Adds new pairs and updates icons without touching facilitator pairs; fast start | Database (startup) |
| `server/shapes/library.ts` | MODIFIED | 61 clear pairs, 9 categories | Database (seed) |
| `server/photos.ts` | NEW | Photo checks, re-encoding, signed links | — |
| `server/engine/game.ts` | MODIFIED | Photos, partner hint, retention, multi-instance timers, retired-pair guard | — |
| `server/engine/types.ts` | MODIFIED | Photo and hint types | — |
| `server/http/routes.ts` | MODIFIED | Photo upload/delete/view, hint, "delete all photos", cron endpoint | — |
| `server/realtime/hub.ts` | MODIFIED | Optional Redis adapter, cross-instance presence | Deploy (Vercel only) |
| `server/app.ts` | MODIFIED | Turns on Redis when `REDIS_URL` is set | Deploy (Vercel only) |
| `server/config.ts` | MODIFIED | New optional settings | — |
| `api/server.js` | NEW | Vercel entry point (ignored by Railway) | Deploy (Vercel only) |
| `vercel.json` | NEW | Vercel build and routing (ignored by Railway) | Deploy (Vercel only) |
| `package.json` | MODIFIED | Adds `sharp`, `redis`, `@socket.io/redis-adapter`; removes the old non-brand fonts | Deploy (`npm install`) |
| `package-lock.json` | MODIFIED | Exact versions for the above, needed by Railway's `npm ci` | Deploy |
| `.env.example` | MODIFIED | Documents the new optional variables (no secrets) | — |
| `.gitignore` | MODIFIED | Ignores Vercel's local `.vercel` folder | — |
| `tailwind.config.js` | MODIFIED | HNI colours and fonts | — |
| `client/index.html` | MODIFIED | Brand colour, title, Adobe Fonts preconnect | — |
| `client/public/favicon.svg` | MODIFIED | HNI emblem | — |
| `client/public/brand/*.svg` (6 files) | NEW | Official HNI logo, colour and white | — |
| `client/src/styles.css` | MODIFIED | Brand type rules, buttons, cards, HNI circle | — |
| `client/src/main.tsx` | MODIFIED | Loads Myriad Pro from Adobe Fonts if configured | — |
| `client/src/App.tsx` | MODIFIED | Brand colours on the "page not found" screen | — |
| `client/src/components/ui.tsx` | MODIFIED | HNI logo, brand circles, avatars in leaderboards | — |
| `client/src/components/Avatar.tsx` | NEW | Photo or default initials avatar | — |
| `client/src/components/PhotoPicker.tsx` | NEW | Take/choose/preview/replace/remove photo | — |
| `client/src/lib/photo.ts` | NEW | Shrinks photos on the phone, uploads | — |
| `client/src/lib/types.ts` | MODIFIED | Photo and hint types | — |
| `client/src/lib/socket.ts` | MODIFIED | WebSocket first, long-polling fallback (Vercel: WebSocket only) | — |
| `client/src/lib/fx.ts` | MODIFIED | Confetti in brand colours | — |
| `client/src/shapes/ShapeArt.tsx` | MODIFIED | Icon inside the HNI circle, categories | — |
| `client/src/shapes/iconMap.ts` | MODIFIED | Icons for the new library (auto-generated by `npm run gen:icons`; included so `npm run dev` works immediately) | — |
| `client/src/pages/Landing.tsx`, `Join.tsx`, `Play.tsx`, `Results.tsx` | MODIFIED | Branding; photo on join; partner hint; photos in results | — |
| `client/src/pages/admin/*.tsx` (9 files) | MODIFIED | Branding; avatars; photo deletion; hint setting; retired pairs view | — |
| `scripts/gen-icons.ts` | MODIFIED | Includes retired category icons | — |
| `scripts/ui-journey.ts` | MODIFIED | Browser test now covers photos and the hint | — |
| `tests/library.test.ts` | MODIFIED | Updated for the new library | — |
| `tests/v2.test.ts` | NEW | Tests for photos, hint, multi-instance, upgrade guards | — |
| `README-UPDATE.md` | NEW | This guide | — |

**Not included** (unchanged or private): `.env`, `Dockerfile.backup`, `pg_hba.conf`, `node_modules`, `dist`, `dist-server`, and every other file in your project.
