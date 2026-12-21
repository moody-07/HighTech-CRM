import "dotenv/config";
import express from "express";
import { createServer } from "http";
import next from "next";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { publicPlatformScript } from "./publicConfig";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { registerQuoteApi } from "../quoteApi";
import { registerBetterAuthRoutes } from "../auth";

async function startServer() {
  const dev = process.env.NODE_ENV !== "production";
  const nextApp = next({ dev, dir: process.cwd() });
  await nextApp.prepare();
  const nextHandler = nextApp.getRequestHandler();

  const app = express();
  const server = createServer(app);
  // Better Auth requires raw request streams before express.json() parses the body.
  registerBetterAuthRoutes(app);
  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ limit: "2mb", extended: true }));
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app.get("/api/platform/config.js", (_req, res) => {
    res.set("Cache-Control", "no-store").type("application/javascript").send(publicPlatformScript());
  });
  registerQuoteApi(app);
  app.use(
    "/api/trpc",
    createExpressMiddleware({ router: appRouter, createContext })
  );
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
