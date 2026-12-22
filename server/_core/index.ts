import "dotenv/config";
import { createServer } from "http";
import next from "next";
import { createApiApp } from "./apiApp";

async function startServer() {
  const dev = process.env.NODE_ENV !== "production";
  const nextApp = next({ dev, dir: process.cwd() });
  await nextApp.prepare();
  const nextHandler = nextApp.getRequestHandler();

  const app = createApiApp();
  const server = createServer(app);
  app.use((req, res) => {
    void nextHandler(req, res).catch(error => {
      console.error("[Next.js] Request failed:", error instanceof Error ? error.message : "unknown error");
      if (!res.headersSent) res.status(500).send("Application request failed");
    });
  });

  const port = Number(process.env.PORT || "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT");
  server.on("error", error => { console.error("Server failed:", error.message); process.exit(1); });
  server.listen(port, "0.0.0.0", () => console.log(`Server listening on port ${port}`));
}

startServer().catch(error => { console.error("Server startup failed:", error); process.exit(1); });
