import * as dotenv from 'dotenv';
dotenv.config();

import { join } from 'path';
import { AppDataSource } from './server/infrastructure/database';
import { createApp } from './server/infrastructure/app';
import { buildRuntimeConfig, renderConfigScript } from './server/infrastructure/app-config';
import 'reflect-metadata';

const distFolder = join(process.cwd(), 'dist/ahb-tabellen/browser');

// Built once, at startup, so a malformed APP_* variable fails the process immediately rather
// than the first request that happens to need it.
const configScript = renderConfigScript(buildRuntimeConfig());

// Initialize database connection.
//
// Fatal on failure, deliberately. The database is no longer decrypted from inside the image by a
// `set -e` shell script that took the container down with it — it is a volume seeded by a separate
// job, so a wrong AHB_DB_PATH, an unmounted volume or an unseeded one are all now reachable. Every
// one of them used to be impossible; logging and carrying on would turn each into a container that
// reports healthy while failing 100% of API requests.
let databaseReady = false;
AppDataSource.initialize()
  .then(() => {
    databaseReady = true;
    console.log('Database connection initialized');
  })
  .catch(error => {
    console.error('Error initializing database connection:', error);
    process.exit(1);
  });

// Routes and middleware live in createApp (infrastructure/app.ts), so tests can exercise the same
// wiring without the side effects in this file.
const server = createApp({ configScript, distFolder, isDatabaseReady: () => databaseReady });

const port = process.env['PORT'] || 3000;
const httpServer = server.listen(port, () => {
  console.log(`Node Express server listening on http://localhost:${port}`);
});

// Node as PID 1 gets no default signal handlers, so without this `docker stop` waits out its
// full grace period and then SIGKILLs the container on every deploy. Stop accepting connections,
// drop idle keep-alives, close the database, then exit.
const shutdown = (signal: NodeJS.Signals): void => {
  console.log(`Received ${signal}, shutting down`);
  // Stop reporting ready first: this instance is about to stop serving, and the probe should say
  // so for the whole of the drain rather than only once the process is gone.
  databaseReady = false;
  httpServer.close(() => {
    const closed = AppDataSource.isInitialized ? AppDataSource.destroy() : Promise.resolve();
    void closed.finally(() => process.exit(0));
  });
  httpServer.closeIdleConnections();
  // Safety net: one long-lived request must not keep the container alive indefinitely.
  setTimeout(() => process.exit(0), 10_000).unref();
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
