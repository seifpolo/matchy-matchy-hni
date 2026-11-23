import { createApp } from './app.js';

const app = await createApp();
const port = await app.listen();
console.log(`MATCHY MATCHY running on http://localhost:${port}`);

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, async () => {
    console.log(`\n${sig} received, shutting down…`);
    await app.close().catch(() => {});
    process.exit(0);
  });
}
