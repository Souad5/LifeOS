import path from "node:path";
import { config } from "dotenv";

// Load order: .env (local defaults), then .env.local (e.g. values pulled from Neon) which wins.
// Tries the repo root whether the process starts from the root or from apps/api.
for (const dir of [process.cwd(), path.resolve(process.cwd(), "../.."), path.resolve(process.cwd(), "..")]) {
  config({ path: path.join(dir, ".env"), quiet: true });
}
for (const dir of [process.cwd(), path.resolve(process.cwd(), "../.."), path.resolve(process.cwd(), "..")]) {
  config({ path: path.join(dir, ".env.local"), override: true, quiet: true });
}
