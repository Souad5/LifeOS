import "dotenv/config";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./lib/db";
import { logger } from "./lib/logger";

const config = loadConfig();
const db = createDb(config.DATABASE_URL);
const app = createApp({ config, db });

const server = app.listen(config.PORT, () => logger.info({ port: config.PORT }, "LifeOS API listening"));

const shutdown = () => {
  server.close(() => void db.$disconnect().then(() => process.exit(0)));
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
