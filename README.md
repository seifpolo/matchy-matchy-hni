# MATCHY MATCHY

A real-time icebreaker for team-building events. Everyone joins on their phone, gets a shape, and walks
around the room looking for the one person whose shape completes theirs (Lock ↔ Key, Burger ↔ Fries…).
One of them types the other's 5-character code, both score a point, both get new shapes. The most matches
when the timer runs out wins.

* **Participants** – `/join/ABC123` (via QR). Name only, no account. Mobile-first.
* **Facilitator** – `/admin`. Create games, show the QR, start/pause/resume/end/reset, watch scores live,
  projector mode, remove players, export CSV, manage the shape library.

## Stack and why

| Layer | Choice | Reason |
|---|---|---|
| Server | Node 22, Express, **Socket.IO** | One long-running process serves the API, WebSockets and the built app. Socket.IO falls back to long-polling on venue Wi-Fi that blocks WebSockets, and reconnects automatically. |
| Database | **PostgreSQL** with plain SQL migrations (`pg`) | Real transactions, row locks and unique constraints are what make scoring safe. No ORM engine binaries to download at deploy time. |
| Client | React + TypeScript + Vite + Tailwind, Framer Motion, Lucide icons | Static SPA served by the same server, so there is no CORS and only one deployable. |

I used Vite instead of Next.js because the game needs a persistent WebSocket server. A single Node process
serving a static SPA is simpler and more reliable to host than Next.js plus a separate socket server.
All game logic is server-side either way.

## Run it locally

Requirements: Node 20+ and PostgreSQL 14+ (or Docker).

```bash
# Option A — everything in Docker
docker compose up --build
# → http://localhost:3000 (facilitator: facilitator@example.com / matchy-matchy — change these!)

# Option B — Node + your own Postgres
cp .env.example .env            # set DATABASE_URL, APP_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
npm install
npm run dev                     # API on :3000, app on http://localhost:5173 (hot reload)
```

Migrations and the shape library seed run automatically on boot (`npm run migrate` runs them by hand).
The first facilitator is created from `ADMIN_EMAIL`/`ADMIN_PASSWORD` when no admin exists yet. Add more,
or reset a password, with `npm run admin:create -- someone@example.com "password"`.

**Testing with real phones:** `npm run dev` listens on your network (Vite `host: true`). Open
`http://<your-laptop-ip>:5173/admin`, and the QR code will point phones at the same address. Phones must
be on the same Wi-Fi.

Production build: `npm run build && npm start` (serves the app and API on `PORT`, default 3000).

## Tests

```bash
createdb matchy_test             # tests WIPE this database
npm test                         # 53 tests: library, engine, concurrency, timer, simulations, end-to-end
npm run simulate                 # algorithm metrics table for 2…100 players (uses matchy_sim, wiped)
npm run test:ui                  # real-browser journey against a running server (needs Chrome; saves screenshots/)
```

`TEST_DATABASE_URL` overrides the test database. What's covered: one-to-one pair validation and the DB
constraint, +1 for both players on a valid match, 0 on a wrong one, self-match rejection, duplicate/retried
requests, simultaneous mutual entry, many players racing for one target, stale assignments after rotation,
pause and finish blocking scoring, a pause racing a submission, timer persistence across restarts, session
restore with the same nonce, identical names, late join, independent sessions, deterministic ranking,
reset, CSV escaping, offline release and rejoin, stranded-player rescue, rate limiting, simulations at
2/3/5/10/25/50/100 players, and an end-to-end journey (admin → 20 phones over real sockets → start →
match → both phones update → refresh → timer ends → winner → CSV).

## Deploying

You need **one always-on Node process with WebSocket support** plus **PostgreSQL**. Don't use
serverless/edge functions for the app: they can't hold the WebSocket connections or run the game timer.

Good options:

* **Render / Railway / Fly.io** – deploy this repo with the included `Dockerfile` as a web service, add a
  managed Postgres, and set the env vars from `.env.example`. Set `TRUST_PROXY=true` and
  `PUBLIC_URL=https://your-domain`. Run **exactly one instance** (see below).
* **Any VM** (Lightsail, DigitalOcean, EC2) – `docker compose up -d --build` behind Caddy or Nginx for HTTPS.
  WebSocket upgrade headers must be passed through (Caddy does this by default).

Checklist before the event:

1. `NODE_ENV=production`, a long random `APP_SECRET`, a strong `ADMIN_PASSWORD`.
2. Serve over HTTPS (admin cookies are `Secure` in production).
3. Single instance. Scores stay correct with more instances (DB locks), but live pushes would only reach
   phones connected to the same instance. Scaling out needs the Socket.IO Redis adapter.
4. Do a 2-phone dry run: create game → scan → start → match → end.

`GET /api/health` is the health check.

## Security model

* **Participants** get a random per-browser join nonce. The server derives an HMAC session token from it
  (stored in `localStorage`, sent as a Bearer header and the socket handshake). The DB only stores its
  SHA-256 hash. The public 5-character code is **not** a credential: knowing it lets you match with
  someone, never act as them.
* **Facilitators** sign in with email and password (scrypt). They get an httpOnly, SameSite=Lax session
  cookie (12 h). Admin mutations also require an `X-Matchy` header, which blocks cross-site form posts.
* **All validation and scoring is server-side.** Clients never send scores or choose shapes.
* **Rate limits:** match submissions (6 burst, then 1 per 1.5 s per player); unknown codes (8 burst, then
  1 per 8 s); joins per IP (generous, since a whole venue may share one public IP); admin login per IP.
  Codes use a 31-symbol alphabet without 0/O/1/I/L, giving 28.6 M combinations per game.
* CSV export guards against spreadsheet formula injection. Names are stripped of control and invisible
  characters.

## Shape library

171 one-to-one pairs across the 12 categories: Objects, Food & Drinks, Animals & Nature, Nature &
Weather, People & Roles, Fun & Entertainment, Travel & Transport, Workplace & Team Building,
Abstract/Fun, Home Items, Visual Shape Matches (two halves of one icon), and Funny Conversation Starters.
They are defined in `server/shapes/library.ts`; the header comments list the conflicts removed during
curation (e.g. Mouse can't match both Cat and Keyboard). Every shape is a Lucide SVG icon with a text
label. Abstract ones render as text-and-icon cards, so nothing depends on how a phone draws emoji.
Facilitators can add, disable or delete pairs at `/admin/shapes`. Pairs that have been played can only be
disabled, so past results stay intact.

## Project layout

```
server/
  engine/assign.ts      pure shape-assignment planner (see docs/ALGORITHM.md)
  engine/game.ts        game service: sessions, joining, atomic matching, timer, rescue, views
  db/migrations/        SQL schema (constraints enforce the game rules)
  http/routes.ts        REST API        realtime/hub.ts   Socket.IO push
  security/             auth, tokens, rate limits, cookies
  shapes/               library + validator
client/src/
  pages/                Landing, Join, Play (lobby/game/finish), Results
  pages/admin/          Login, Games, NewGame, GameDashboard, Leaderboard, Projector, Shapes
  shapes/ShapeArt.tsx   shape card + icon rendering (iconMap.ts is generated: npm run gen:icons)
tests/                  vitest suites + simulation core
scripts/                gen-icons, simulate, ui-journey
```

## Notes and decisions

* The facilitator can turn on **hints** ("You're looking for: Lock"), available immediately or after
  45 s. They reveal the partner type, never a person.
* **Ties** are ranked by who reached the score first, then by a fixed player id. Every screen shows the
  same order, and final ranks are frozen when the game ends.
* **Reset** keeps players in the lobby and clears scores. **Create new game** starts a separate session.
* There is no demo mode. Every score comes from a real match between real joined players.
