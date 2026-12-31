import app from './app.js';
import { env } from './config/env.js';
import { connectDB, disconnectDB, checkTransactionSupport } from './config/db.js';

async function startServer() {
  if (!env.MONGODB_URI) {
    throw new Error(
      'MONGODB_URI is not configured. Please copy server/.env.example to server/.env and set a valid MongoDB connection string.'
    );
  }

  await connectDB(env.MONGODB_URI);

  const txSupport = await checkTransactionSupport();
  if (!txSupport.supported) {
    console.warn(
      `Warning: Connected MongoDB topology (${txSupport.topology}) does not support multi-document transactions. Use a Replica Set (rs0) or MongoDB Atlas for inventory postings.`
    );
  }

  const server = app.listen(env.PORT, () => {
    console.log(`Samanvay server listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  });

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} received. Shutting down gracefully...`);

    const forceExitTimer = setTimeout(() => {
      console.error('Forced shutdown after timeout.');
      process.exit(1);
    }, 10000);
    forceExitTimer.unref();

    server.close(async () => {
      try {
        await disconnectDB();
        clearTimeout(forceExitTimer);
        process.exit(0);
      } catch (err) {
        console.error('Error during graceful shutdown:', err?.message || err);
        process.exit(1);
      }
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => {
    console.error('Unhandled Promise Rejection:', reason?.message || reason);
    shutdown('unhandledRejection');
  });
}

startServer().catch((err) => {
  console.error('Failed to start Samanvay server:', err?.message || err);
  process.exit(1);
});
