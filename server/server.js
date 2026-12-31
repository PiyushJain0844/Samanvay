import app from './app.js';
import { env } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';

async function startServer() {
  if (env.MONGODB_URI) {
    await connectDB(env.MONGODB_URI);
  } else {
    console.warn('MONGODB_URI not configured. Server starting without database connection.');
  }

  const server = app.listen(env.PORT, () => {
    console.log(`Samanvay server listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  });

  const shutdown = async (signal) => {
    console.log(`${signal} received. Shutting down gracefully...`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err) => {
  console.error('Failed to start Samanvay server:', err);
  process.exit(1);
});
