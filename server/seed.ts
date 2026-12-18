import "dotenv/config";
import { ensureWorkspaceSeeded } from "./crmDb";

async function main() {
  await ensureWorkspaceSeeded();
  console.log("[Seed] Slate workspace initialized.");
  process.exit(0);
}

main().catch(err => {
  console.error("[Seed] Failed:", err);
  process.exit(1);
});
