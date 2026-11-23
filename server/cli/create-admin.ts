// Usage: npm run admin:create -- facilitator@example.com "a-strong-password"
// Creates a facilitator account, or resets the password if the email already exists.
import { createPool } from '../db/pool.js';
import { migrate } from '../db/migrate.js';
import { AdminAuth } from '../security/auth.js';

const [email, password] = process.argv.slice(2);
if (!email || !password) { console.error('Usage: npm run admin:create -- <email> <password>'); process.exit(1); }
const db = createPool(process.env.DATABASE_URL ?? 'postgres://postgres@localhost:5432/matchy');
try {
  await migrate(db);
  await new AdminAuth(db).createAdmin(email, password);
  console.log(`Facilitator ${email.toLowerCase()} is ready.`);
} catch (e) { console.error((e as Error).message); process.exitCode = 1; }
finally { await db.end(); }
