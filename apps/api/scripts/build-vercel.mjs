// Bundles the API into one CommonJS file for Vercel. Only native libraries stay external (they ship binaries).
import { build } from "esbuild";

await build({
  entryPoints: ["src/vercel.ts"],
  bundle: true,
  platform: "node",
  target: "node20",
  format: "cjs",
  outfile: "dist/vercel.cjs",
  external: ["@prisma/client", ".prisma/client", "argon2"],
  logLevel: "info",
});
