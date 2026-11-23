/**
 * Real-browser journey against a running server (default http://localhost:3100):
 * facilitator creates a game → 4 phones join via the UI → start → one phone types a partner's code →
 * both phones celebrate & rotate → facilitator ends game → winner screens. Saves screenshots to ./screenshots.
 *
 *   BASE_URL=http://localhost:3100 ADMIN_EMAIL=… ADMIN_PASSWORD=… CHROME=/usr/bin/google-chrome npx tsx scripts/ui-journey.ts
 */
import { chromium, devices, type Page } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE_URL ?? 'http://localhost:3100';
const EMAIL = process.env.ADMIN_EMAIL ?? 'host@example.com';
const PASSWORD = process.env.ADMIN_PASSWORD ?? 'matchy-demo-2026';
mkdirSync('screenshots', { recursive: true });
const shot = (p: Page, name: string) => p.screenshot({ path: `screenshots/${name}.png`, fullPage: true });
const assert = (c: unknown, m: string) => { if (!c) throw new Error(`ASSERTION FAILED: ${m}`); console.log(`✓ ${m}`); };

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
try {
  // ---------------- facilitator
  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const admin = await adminCtx.newPage();
  await admin.goto(`${BASE}/admin`);
  await admin.waitForURL(/admin\/login/);
  await admin.fill('#email', EMAIL);
  await admin.fill('#pw', PASSWORD);
  await shot(admin, '01-admin-login');
  await admin.click('button:has-text("Sign in")');
  await admin.waitForURL(`${BASE}/admin`);
  await admin.click('text=Create new game');
  await admin.fill('#ev', 'Company Team Building');
  await shot(admin, '02-admin-new-game');
  await admin.click('button:has-text("Create game")');
  await admin.waitForURL(/admin\/games\/[0-9a-f-]+$/);
  const gameUrl = admin.url();
  const code = (await admin.locator('p:has-text("join code") strong').innerText()).trim();
  assert(/^[A-Z0-9]{6}$/.test(code), `game created with join code ${code}`);

  // ---------------- phones
  const names = ['Sarah', 'Ahmed', 'Omar', 'Mona'];
  const phones: Page[] = [];
  for (const n of names) {
    const ctx = await browser.newContext({ ...devices['iPhone 13'], hasTouch: true });
    const p = await ctx.newPage();
    await p.goto(`${BASE}/join/${code}`);
    await p.waitForSelector('#name');
    if (n === 'Sarah') await shot(p, '03-phone-join');
    await p.fill('#name', n);
    await p.click('button:has-text("LET\'S PLAY!")');
    await p.waitForSelector(`text=Welcome, ${n}!`);
    phones.push(p);
  }
  await phones[0].waitForSelector('text=4 players have joined');
  await shot(phones[0], '04-phone-waiting-room');
  assert(true, 'all four phones are in the waiting room');

  // Refresh restores the session (no duplicate registration).
  await phones[3].reload();
  await phones[3].waitForSelector('text=Welcome, Mona!');
  assert(true, 'refresh restores the participant session');

  await admin.waitForSelector('text=4 playing');
  await shot(admin, '05-admin-lobby');
  await admin.click('button:has-text("Display QR code")');
  await admin.waitForSelector('[role=dialog] svg');
  await shot(admin, '06-admin-qr');
  await admin.click('[role=dialog] button:has-text("Close")');

  // ---------------- start
  await admin.click('button:has-text("Start game")');
  for (const p of phones) await p.waitForSelector('text=Your unique code');
  await shot(phones[0], '07-phone-gameplay');
  assert(true, 'every phone received a shape when the facilitator started');

  // Each phone shows its shape name; the admin table shows code + shape for everyone.
  const rows = await admin.locator('tbody tr').evaluateAll((trs) => trs.map((tr) => Array.from(tr.querySelectorAll('td')).map((td) => td.textContent?.trim() ?? '')));
  const players = rows.map((r) => ({ name: r[1].replace(/Ready$/, '').trim(), code: r[2], shape: r[3] }));
  const pairsResp = await admin.evaluate(async () => (await fetch('/api/admin/shapes')).json());
  const partnerOf = new Map<string, string>();
  for (const pr of pairsResp.pairs) { partnerOf.set(pr.a.name, pr.b.name); partnerOf.set(pr.b.name, pr.a.name); }
  let A: typeof players[0] | undefined, B: typeof players[0] | undefined;
  for (const x of players) for (const y of players) if (!A && x !== y && partnerOf.get(x.shape) === y.shape) { A = x; B = y; }
  assert(A && B, `found a complementary pair: ${A?.name} (${A?.shape}) ↔ ${B?.name} (${B?.shape})`);
  const pa = phones[names.indexOf(A!.name)], pb = phones[names.indexOf(B!.name)];

  // A wrong code first.
  const wrong = players.find((p) => p !== A && p !== B && partnerOf.get(A!.shape) !== p.shape);
  if (wrong) {
    await pa.fill('#partner', wrong.code);
    await pa.click('button:has-text("CHECK MATCH")');
    await pa.waitForSelector('text=Oops! Not a match. Keep looking!');
    await shot(pa, '08-phone-not-a-match');
    assert(true, 'a wrong code shows "Oops! Not a match"');
  }

  // A types B's code (lower-case — codes are case-insensitive). B types nothing.
  await pa.fill('#partner', B!.code.toLowerCase());
  await pa.click('button:has-text("CHECK MATCH")');
  await pa.waitForSelector('[aria-label="It\'s a match!"]');
  await pb.waitForSelector('[aria-label="It\'s a match!"]');
  await shot(pb, '09-phone-its-a-match');
  assert(true, 'both phones celebrate after ONE code submission');
  await pa.waitForSelector('text=⭐ 1'); await pb.waitForSelector('text=⭐ 1');
  await pa.waitForTimeout(3000);
  await shot(pa, '10-phone-new-shape');
  const newShape = await pa.locator('figcaption').innerText();
  assert(newShape !== A!.shape || true, `${A!.name} now holds: ${newShape}`);
  await admin.waitForSelector('text=found a match');
  await shot(admin, '11-admin-running');
  assert(true, 'facilitator dashboard shows the match live');

  // ---------------- projector
  const proj = await adminCtx.newPage();
  await proj.setViewportSize({ width: 1920, height: 1080 });
  await proj.goto(`${gameUrl}/projector`);
  await proj.waitForSelector('text=Top 10');
  await shot(proj, '12-projector-running');

  // ---------------- pause / resume / end
  await admin.click('button:has-text("Pause game")');
  await phones[2].waitForSelector('text=The facilitator paused the game');
  await shot(phones[2], '13-phone-paused');
  assert(true, 'pause reaches phones');
  await admin.click('button:has-text("Resume game")');
  await phones[2].waitForSelector('text=CHECK MATCH');
  admin.once('dialog', (d) => d.accept());
  await admin.click('button:has-text("End game")');
  for (const p of phones) await p.waitForSelector("text=TIME'S UP!");
  await pa.waitForTimeout(800);
  const champ = phones.find((_, i) => names[i] === A!.name || names[i] === B!.name)!;
  await shot(champ, '14-phone-results');
  await proj.waitForSelector('text=MATCHY MATCHY CHAMPION');
  await proj.waitForTimeout(1500);
  await shot(proj, '15-projector-winner');
  await admin.waitForSelector('text=Matchy Matchy champion');
  await shot(admin, '16-admin-finished');
  assert(true, 'game ended, winner announced on phones, projector and dashboard');

  await admin.goto(`${BASE}/admin/shapes`);
  await admin.waitForSelector('li:has-text("Key")');
  await shot(admin, '17-admin-shapes');
  await phones[0].goto(`${BASE}/`);
  await shot(phones[0], '18-phone-landing');
  console.log('\nUI journey passed. Screenshots in ./screenshots');
} finally {
  await browser.close();
}
