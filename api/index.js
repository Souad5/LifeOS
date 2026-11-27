// Vercel function: all /api/* requests are rewritten here (see vercel.json).
// The Express app is bundled by `pnpm build:api` into apps/api/dist/vercel.cjs during the build.
import mod from "../apps/api/dist/vercel.cjs";

export default mod.default ?? mod;
