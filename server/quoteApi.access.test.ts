import express from "express";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("./db", () => ({ getDb: vi.fn(async () => null) }));
vi.mock("./auth", async () => {
  const actual = await vi.importActual<typeof import("./auth")>("./auth");
  return {
    ...actual,
    authenticateCrmRequest: vi.fn(async (req: { headers: Record<string, string | undefined> }) => {
      const testIdentity = req.headers["x-test-user"];
      if (testIdentity === "admin") {
        return {
          id: 0,
          openId: "ba_admin",
          authUserId: "ba_admin",
          name: "Zhilan Mohammed",
          email: "z.mohammed@hightech.iq",
          loginMethod: "password",
          teamRole: null,
          role: "admin",
          mustChangePassword: false,
          createdAt: new Date(),
          updatedAt: new Date(),
          lastSignedIn: new Date(),
        };
      }
      if (testIdentity === "first-login") {
        return {
          id: 0,
          openId: "ba_first",
          authUserId: "ba_first",
          name: "S. Saad",
          email: "s.saad@hightech.iq",
          loginMethod: "password",
          teamRole: null,
          role: "user",
          mustChangePassword: true,
          createdAt: new Date(),
          updatedAt: new Date(),
          lastSignedIn: new Date(),
        };
      }
      if (testIdentity === "uninvited") {
        return {
          id: 0,
          openId: "ba_uninvited",
          authUserId: "ba_uninvited",
          name: "Uninvited User",
          email: "unlisted@company.test",
          loginMethod: "password",
          teamRole: null,
          role: "user",
          mustChangePassword: false,
          createdAt: new Date(),
          updatedAt: new Date(),
          lastSignedIn: new Date(),
        };
      }
      return null;
    }),
  };
});

import { registerQuoteApi } from "./quoteApi";

let server: ReturnType<ReturnType<typeof express>['listen']>;
let baseUrl = "";

beforeAll(async () => {
  const app = express();
  registerQuoteApi(app);
  server = app.listen(0);
  await new Promise<void>(resolve => server.once("listening", resolve));
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});

describe("CRM state read authorization", () => {
  it("does not return the workspace state to anonymous visitors", async () => {
    const response = await fetch(`${baseUrl}/api/crm/state`);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Sign in with your High Tech Group email and password to view CRM data." });
  });

  it("blocks CRM data until first-login temporary password is changed", async () => {
    const response = await fetch(`${baseUrl}/api/crm/state`, { headers: { "x-test-user": "first-login" } });
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ mustChangePassword: true });
  });

  it("does not return workspace state to a signed-in account that is not an active member", async () => {
    const response = await fetch(`${baseUrl}/api/crm/state`, { headers: { "x-test-user": "uninvited" } });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "An active workspace membership is required to view CRM data." });
  });

  it("permits an active admin member to read workspace state", async () => {
    const response = await fetch(`${baseUrl}/api/crm/state`, { headers: { "x-test-user": "admin" } });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ state: { settings: { workspaceName: "High Tech Group" } }, isAdmin: true, canRead: true });
  });
});
