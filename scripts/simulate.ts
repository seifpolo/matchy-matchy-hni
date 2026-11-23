// Prints algorithm metrics for 2…100 simulated players. Uses a THROWAWAY database (it is wiped):
//   SIM_DATABASE_URL=postgres://postgres@localhost:5432/matchy_sim npm run simulate
process.env.DATABASE_URL = process.env.SIM_DATABASE_URL ?? 'postgres://postgres@localhost:5432/matchy_sim';
const { freshDb } = await import('../tests/helpers.js');
const { simulate } = await import('../tests/simulation-core.js');
const db = await freshDb();
const rows = [];
for (const n of [2, 3, 5, 10, 25, 50, 100]) {
  const r = await simulate(db, n, { seconds: 300 });
  rows.push({ players: n, matches: r.matches, 'min score': r.minScore, 'max score': r.maxScore, 'longest wait (s)': r.maxStrandedSec, variety: r.variety, 're-deals': r.shuffles, violations: r.invariantViolations.length });
}
console.table(rows);
await db.end();
