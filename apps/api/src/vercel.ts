import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./lib/db";

// Vercel serverless entry: one Express app per warm instance, no listen().
const config = loadConfig();
const app = createApp({ config, db: createDb(config.DATABASE_URL) });

export default app;
