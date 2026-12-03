// Copies the static demo dashboard (/src) into public/ so the Next.js app
// serves it at "/" and "/ad-tracker/". /src stays the source of truth for
// the demo; edit files there, not in public/.
import { cpSync, existsSync, rmSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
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
// Hook the dashboard up to the real app (sidebar links, sign out).
const indexPath = join(publicDir, "index.html");
let html = readFileSync(indexPath, "utf8");
if (!html.includes("/app-bridge.js")) {
  html = html.replace("</body>", '<script src="/app-bridge.js" defer></script></body>');
}
// A4: live numbers on the dashboard home
if (!html.includes("/dashboard-live.js")) {
  html = html.replace("</body>", '<script src="/dashboard-live.js" defer></script></body>');
}
writeFileSync(indexPath, html);
console.log("copy-demo: demo copied into public/ and connected to the app");
