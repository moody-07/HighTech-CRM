import { randomBytes, randomUUID } from "node:crypto";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { fromNodeHeaders, toNodeHandler } from "better-auth/node";
import { and, desc, eq } from "drizzle-orm";
import type { Express, Request } from "express";
import { authAccount, authSession, authUser, authVerification } from "../drizzle/schema";
import { getDb } from "./db";
import { ENV } from "./_core/env";
import { sdk, type AuthenticatedUser } from "./_core/sdk";

export type CrmAuthenticatedUser = AuthenticatedUser & {
  authUserId?: string;
  mustChangePassword?: boolean;
};

const deploymentHosts = [
  process.env.VERCEL_URL,
  process.env.VERCEL_PROJECT_PRODUCTION_URL,
].filter((host): host is string => Boolean(host));
const configuredOrigin = process.env.BETTER_AUTH_URL
  ? new URL(process.env.BETTER_AUTH_URL)
  : undefined;

const ALLOWED_HOSTS = [
  ...deploymentHosts,
  ...(configuredOrigin ? [configuredOrigin.host] : []),
  "goodcrm-agzl2bq7.manus.space",
  "*.manus.space",
  "8328-ie03m0keg7s40049nybpm-0aa63605.us5.manus.computer",
  "*.manus.computer",
  "localhost:3000",
  "127.0.0.1:3000",
];

const TRUSTED_ORIGINS = [
  ...deploymentHosts.map(host => `https://${host}`),
  ...(configuredOrigin ? [configuredOrigin.origin] : []),
  "https://goodcrm-agzl2bq7.manus.space",
  "https://*.manus.space",
  "https://*.manus.computer",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
];

const MAX_ACTIVE_DEVICES = 2;
const INACTIVITY_TIMEOUT_SECONDS = 60 * 60 * 5; // 5 hours
const SESSION_REFRESH_SECONDS = 60 * 15; // refresh sliding expiry every 15 minutes

type BetterAuthInstance = ReturnType<typeof createAuthInstance>;

function createAuthInstance(db: NonNullable<Awaited<ReturnType<typeof getDb>>>) {
  const secret = process.env.BETTER_AUTH_SECRET || ENV.cookieSecret;
  if (!secret) {
    throw new Error("BETTER_AUTH_SECRET or MANUS_JWT_SECRET must be configured.");
  }

  return betterAuth({
    secret,
    baseURL: {
      allowedHosts: ALLOWED_HOSTS,
    },
    trustedOrigins: TRUSTED_ORIGINS,
    database: drizzleAdapter(db, {
      provider: "mysql",
      schema: {
        user: authUser,
        session: authSession,
        account: authAccount,
        verification: authVerification,
      },
    }),
    user: {
      additionalFields: {
        mustChangePassword: {
          type: "boolean",
          required: false,
          defaultValue: false,
          input: false,
        },
        role: {
          type: "string",
          required: false,
          defaultValue: "user",
          input: false,
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 10,
      requireEmailVerification: false,
    },
    session: {
      expiresIn: INACTIVITY_TIMEOUT_SECONDS,
      updateAge: SESSION_REFRESH_SECONDS,
    },
    databaseHooks: {
      session: {
        create: {
          after: async session => {
            try {
              const active = await db
                .select({ id: authSession.id })
                .from(authSession)
                .where(eq(authSession.userId, session.userId))
                .orderBy(desc(authSession.createdAt));
              if (active.length > MAX_ACTIVE_DEVICES) {
                for (const expired of active.slice(MAX_ACTIVE_DEVICES)) {
                  await db.delete(authSession).where(eq(authSession.id, expired.id));
                }
              }
            } catch (error) {
              console.warn(
                "[Auth] Device session limit check failed:",
                error instanceof Error ? error.message : "unknown error",
              );
            }
          },
        },
      },
    },
    advanced: {
      trustedProxyHeaders: true,
      defaultCookieAttributes: {
        sameSite: "none",
        secure: true,
        httpOnly: true,
      },
    },
  });
}

let cachedAuth: BetterAuthInstance | null = null;

export async function getAuth(): Promise<BetterAuthInstance | null> {
  if (cachedAuth) return cachedAuth;
  const db = await getDb();
  if (!db) return null;
  cachedAuth = createAuthInstance(db);
  return cachedAuth;
}

export function registerBetterAuthRoutes(app: Express) {
  app.all("/api/auth/*", async (req, res) => {
    try {
      const auth = await getAuth();
      if (!auth) {
        res.status(503).json({ error: "Authentication service is unavailable." });
        return;
      }
      await toNodeHandler(auth)(req, res);
    } catch (error) {
      console.error("[Auth] Request failed:", error instanceof Error ? error.message : "unknown error");
      if (!res.headersSent) {
        res.status(500).json({ error: "Authentication request failed." });
      }
    }
  });
}

export async function authenticateCrmRequest(req: Request): Promise<CrmAuthenticatedUser | null> {
  // Keep platform scheduled-task authentication separate from application accounts.
  if (req.path.startsWith("/api/scheduled/")) {
    try {
      return await sdk.authenticateRequest(req);
    } catch {
      return null;
    }
  }

  const auth = await getAuth();
  if (!auth) return null;

  try {
    const result = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });
    if (!result?.user) return null;

    const record = result.user as typeof result.user & {
      mustChangePassword?: boolean;
      role?: string;
    };
    const createdAt = record.createdAt instanceof Date ? record.createdAt : new Date(record.createdAt);
    const updatedAt = record.updatedAt instanceof Date ? record.updatedAt : new Date(record.updatedAt);

    return {
      id: 0,
      openId: `ba_${record.id}`,
      authUserId: record.id,
      name: record.name || record.email,
      email: record.email,
      loginMethod: "password",
      teamRole: null,
      role: record.role === "admin" ? "admin" : "user",
      mustChangePassword: Boolean(record.mustChangePassword),
      createdAt,
      updatedAt,
      lastSignedIn: new Date(),
    };
  } catch {
    return null;
  }
}

export function generateTemporaryPassword(length = 14): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const symbols = "!@#$%&*?";
  const all = upper + lower + digits + symbols;
  const pick = (charset: string) => charset[randomBytes(1)[0] % charset.length];
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < length) {
    chars.push(pick(all));
  }
  for (let index = chars.length - 1; index > 0; index -= 1) {
    const swap = randomBytes(1)[0] % (index + 1);
    [chars[index], chars[swap]] = [chars[swap], chars[index]];
  }
  return chars.join("");
}

export async function provisionPasswordUser(options: {
  email: string;
  name: string;
  role: "admin" | "user";
  password: string;
  mustChangePassword?: boolean;
}): Promise<{ userId: string; created: boolean }> {
  const db = await getDb();
  const auth = await getAuth();
  if (!db || !auth) throw new Error("Database or authentication service is unavailable.");

  const email = options.email.trim().toLowerCase();
  const name = options.name.trim() || email.split("@")[0];
  const ctx = await auth.$context;
  const passwordHash = await ctx.password.hash(options.password);
  const now = new Date();
  const existing = await db.select().from(authUser).where(eq(authUser.email, email)).limit(1);

  if (existing.length > 0) {
    const userId = existing[0].id;
    await db
      .update(authUser)
      .set({
        name,
        role: options.role,
        mustChangePassword: options.mustChangePassword ?? true,
        updatedAt: now,
      })
      .where(eq(authUser.id, userId));

    const accounts = await db
      .select()
      .from(authAccount)
      .where(and(eq(authAccount.userId, userId), eq(authAccount.providerId, "credential")))
      .limit(1);

    if (accounts.length > 0) {
      await db
        .update(authAccount)
        .set({ password: passwordHash, updatedAt: now })
        .where(eq(authAccount.id, accounts[0].id));
    } else {
      await db.insert(authAccount).values({
        id: randomUUID(),
        accountId: userId,
        providerId: "credential",
        userId,
        password: passwordHash,
        createdAt: now,
        updatedAt: now,
      });
    }
    // Revoke existing sessions on password reset so old devices must re-authenticate.
    await db.delete(authSession).where(eq(authSession.userId, userId));
    return { userId, created: false };
  }

  const userId = randomUUID();
  await db.insert(authUser).values({
    id: userId,
    name,
    email,
    emailVerified: true,
    mustChangePassword: options.mustChangePassword ?? true,
    role: options.role,
    createdAt: now,
    updatedAt: now,
  });
  await db.insert(authAccount).values({
    id: randomUUID(),
    accountId: userId,
    providerId: "credential",
    userId,
    password: passwordHash,
    createdAt: now,
    updatedAt: now,
  });
  return { userId, created: true };
}

export async function clearMustChangePassword(userId: string): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database is not available.");
  await db
    .update(authUser)
    .set({ mustChangePassword: false, updatedAt: new Date() })
    .where(eq(authUser.id, userId));
}
