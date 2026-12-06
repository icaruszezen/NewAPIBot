import "dotenv/config";
import { createApp } from "./app.js";

const instance = createApp();
const { app, config, close } = instance;

const server = app.listen(config.port, config.host, () => {
  console.log(
    `[NewAPIBot] Admin control plane listening on http://${config.host}:${config.port} (env=${config.nodeEnv})`,
  );
});

const shutdown = (signal: string) => {
  console.log(`[NewAPIBot] Received ${signal}, shutting down cleanly...`);
  server.close(() => {
    close();
    process.exit(0);
  });
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
