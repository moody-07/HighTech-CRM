import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import { eq } from "drizzle-orm";
import { crmWorkspaceState } from "../../drizzle/schema";
import type { WorkspaceState } from "../../shared/quotes";
import { getDb } from "../db";
import { workspaceAccessFor, type WorkspaceAccess } from "../workspaceAccess";
import { authenticateCrmRequest, type CrmAuthenticatedUser } from "../auth";
import { sdk } from "./sdk";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: CrmAuthenticatedUser | null;
  workspaceAccess?: WorkspaceAccess;
};

export async function createContext(
  opts: CreateExpressContextOptions
): Promise<TrpcContext> {
  let user: CrmAuthenticatedUser | null = null;

  try {
    user = await authenticateCrmRequest(opts.req);
  } catch (error) {
    // Authentication is optional for public procedures.
    user = null;
  }

  if (!user) {
    try {
      user = await sdk.authenticateRequest(opts.req);
    } catch {
      user = null;
    }
  }

  let workspaceAccess = workspaceAccessFor(null);
  if (user && !user.mustChangePassword) {
    try {
      const db = await getDb();
      let state: Pick<WorkspaceState, "members"> | null = null;
      if (db) {
        const rows = await db
          .select({ state: crmWorkspaceState.state })
          .from(crmWorkspaceState)
          .where(eq(crmWorkspaceState.id, 1))
          .limit(1);
        state = (rows[0]?.state as unknown as Pick<WorkspaceState, "members"> | undefined) ?? null;
      }
      workspaceAccess = workspaceAccessFor(user, state);
    } catch {
      // Fail closed for ordinary accounts when membership cannot be verified.
      workspaceAccess = workspaceAccessFor(user, null);
    }
  }

  return {
    req: opts.req,
    res: opts.res,
    user,
    workspaceAccess,
  };
}
