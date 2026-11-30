// Copies the static demo dashboard (/src) into public/ so the Next.js app
// serves it at "/" and "/ad-tracker/". /src stays the source of truth for
// the demo; edit files there, not in public/.
import { cpSync, existsSync, rmSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const appDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const demoDir = join(appDir, "..", "src");
const publicDir = join(appDir, "public");

if (!existsSync(demoDir)) {
  console.warn("copy-demo: ../src not found, skipping");
  process.exit(0);
}

for (const entry of readdirSync(demoDir)) {
  if (entry === "vercel.json") continue; // headers live in next.config.ts
  const target = join(publicDir, entry);
  rmSync(target, { recursive: true, force: true });
  cpSync(join(demoDir, entry), target, { recursive: true });
}
console.log("copy-demo: demo copied into public/");
