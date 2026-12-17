import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createMoneyTrackServer } from './app.mjs';
import { openMoneyTrackServerDb } from './db.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number.parseInt(process.env.MONEYTRACK_API_PORT || process.env.PORT || '4000', 10);
const DB_PATH =
  process.env.MONEYTRACK_DB_PATH || path.join(__dirname, 'data', 'moneytrack.db');

const db = openMoneyTrackServerDb(DB_PATH);
const server = createMoneyTrackServer(db);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`MoneyTrack SQL API listening on http://localhost:${PORT}`);
  console.log(`SQLite SQL database file: ${DB_PATH}`);
});

function shutdown() {
  server.close(() => {
    try {
      db.close();
    } catch {
      // Ignore close errors
    }
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
