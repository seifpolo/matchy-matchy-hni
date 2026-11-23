# How MATCHY MATCHY deals shapes

This is the part that makes the physical game work: everyone should always have someone in the room
holding their match, even though people match at different speeds, join late, and drop off Wi-Fi.

Code: `server/engine/assign.ts` (pure planner) and `server/engine/game.ts` (database + transactions).
Tests: `tests/simulation.test.ts`, `tests/engine.test.ts`. Metrics: `npm run simulate`.

## Two separate ideas: shape types vs. assignments

* A **shape type** (Lock) has exactly one partner **type** (Key). This is fixed by the library and enforced
  three times: the validator, an admin-side check, and the database (`shape_pair_members.shape_id` is a
  primary key, so a shape physically cannot belong to two pairs).
* An **assignment** is "Sarah holds a Lock right now". It has its own id and a per-player version number.
  Several players *may* hold Lock at once, but each assignment can be consumed by **one** match only
  (`assignment_usage.assignment_id` is a primary key; `match_records.assignment_a_id/b_id` are unique).
  Lock still only ever matches Key.

A match is valid when both assignments are **active** and are **opposite sides of the same pair**.

## The balance invariant

For every pair type P, the number of players holding side A should equal the number holding side B.
If it holds, every player has at least one complementary player in the room. The difference |A − B| for a
pair type is its **demand**: the surplus players are waiting for someone to be dealt the other side.

## Dealing a shape to a freed player

A player is "freed" when they just matched, joined late, came back online, or the game started.

1. **Fill demand.** If some pair type has a waiting player, deal the freed player the missing side.
   Candidates are ranked by:
   1. *familiarity* – prefer completing a waiting player you have matched **least** (meet new people);
   2. *freshness* – avoid shapes you held in your last 4 assignments;
   3. *wait time* – the longest-waiting player is rescued first.
   Recent partners (last 2) are excluded, unless nobody else is in the game (2–3 player games).
2. **Open a new pair type.** If there is no suitable demand – or every waiting player is someone you
   already met and fewer than `players / 8` people are waiting – pick an unused pair type (least used this
   session, not recently held, random among ties) and deal one side. The next freed player completes it.
3. **Stack.** Only if every pair type in the library is in use (more than 2 × pairs players), add to a
   balanced type. With 171 pairs this needs more than 342 players.

After a match, **both** players are dealt sequentially in the same transaction, each excluding the other,
so they are never handed each other's complement again (except in a 2-player game, where that is the
only option).

The initial deal at START uses the same function on a shuffled player list, which naturally produces
`Lock/Key, Burger/Fries, Bee/Flower …` – one player per side, all different pair types.

## Odd numbers of players

With an odd count, total demand is always odd (parity argument), so exactly one player is waiting at any
moment. That is never the *same* player for long: the next match anywhere frees two people, and the first
one fills the oldest demand. In simulations the longest wait with 3 or 5 players was 16–25 s.

## Fallback for difficult cases: rescue

Every 3 s, for each running game, the maintenance loop:

* **Releases** the shape of anyone offline longer than `OFFLINE_RELEASE_MS` (default 2 min). Locked phones
  in pockets are fine for shorter periods – they stay matchable and update when the screen wakes.
* **Deals** a shape to any connected player without one (e.g. they came back after a release).
* **Rescues** stranded players: if two players have been waiting longer than `RESCUE_AFTER_MS`
  (default 20 s), the longest-waiting keeps their shape and the other is switched to its complement
  ("🔀 Fresh shape! We made sure your match is in the room."). Recent partners are only re-paired after
  twice the delay.

## Concurrency and scoring

`POST /api/play/match` runs as **one transaction** while holding the game's row lock
(`SELECT … FROM game_sessions … FOR UPDATE`), plus an in-process per-game mutex. Inside it the server
checks: game running and not past `ends_at` (server clock), code exists in this game, not yourself,
your submitted `assignmentId` is still your current one, both assignments active, opposite sides of
the same pair. Then it writes the match record, marks both assignments used/completed, adds +1 to both
scores, deals two new shapes, and logs the activity – or nothing at all.

* **Idempotency** – every submission carries a client `requestId`; the result is stored in
  `match_attempts (participant_id, request_id)` and replayed for retries.
* **Simultaneous mutual entry** – the second submission finds its assignment already consumed in a match
  with that same person and answers `already_matched` (no extra point).
* **Several people racing for one target** – serialised; the target's original assignment can only be used
  once. Losers who were complementary a moment ago get "So close! They just matched with someone else".
* **Pause / time-up during a request** – the request either completes before the pause/end or sees the new
  state. Requests processed after `ends_at` are rejected even if the auto-finish tick hasn't run yet.

## Limitations (MVP)

* Real-time fan-out and the in-process mutex assume **one app instance**. The database locks keep scoring
  correct even with several instances, but sockets connected to instance B would not see pushes from
  instance A. To scale out, add the Socket.IO Redis adapter. One instance comfortably handles several
  hundred players.
* The planner sees the whole room as one space. It can't know two people are on opposite sides of a large
  venue.
* Hints reveal the partner *type* (never the person or their code), and only if the facilitator enables them.
* Rate limits are in memory per instance and reset on restart.

## Simulation results (`npm run simulate`, 300 virtual seconds, players need 5–45 s to find a match)

| Players | Matches | Min–max score | Longest wait without a counterpart | Partner variety* | Violations |
|---|---|---|---|---|---|
| 2 | 17 | 17–17 | 0 s | 1.00 | 0 |
| 3 | 33 | 16–25 | 16 s | 1.00 | 0 |
| 5 | 51 | 17–25 | 25 s | 1.00 | 0 |
| 10 | 128 | 16–48 | 8 s | 0.93 | 0 |
| 25 | 301 | 15–50 | 18 s | 0.74 | 0 |
| 50 | 655 | 16–58 | 18 s | 0.97 | 0 |
| 100 | 1065 | 11–50 | 1 s | 1.00 | 0 |

\* distinct partner pairs ÷ the most distinct pairs possible for that many matches. With 25 players there
are only 300 possible pairs and 301 matches were made, so some repeats are unavoidable.
"Violations" checks: points always equal 2 × matches, no assignment used twice, no player with two active
shapes, every recorded match is complementary.
