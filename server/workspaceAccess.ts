import type { AuthenticatedUser } from "./_core/sdk";
import type { WorkspaceState } from "../shared/quotes";

export type WorkspaceIdentity = Pick<AuthenticatedUser, "openId" | "name" | "email" | "role" | "teamRole">;

export type WorkspaceAccess = {
  isAdmin: boolean;
  canWrite: boolean;
  isViewer: boolean;
  canRead: boolean;
};

export function workspaceAccessFor(
  user: WorkspaceIdentity | null,
  state?: Pick<WorkspaceState, "members"> | null,
): WorkspaceAccess {
  const teamRole = user?.teamRole?.toLowerCase() ?? "";
  const email = user?.email?.trim().toLowerCase() ?? "";
  const trustedAdmin = user?.role === "admin" || teamRole === "owner" || teamRole === "admin";
  const members = Array.isArray(state?.members) ? state.members : [];
  const member = email && !email.endsWith(".example")
    ? members.find(item => typeof item?.email === "string" && item.email.trim().toLowerCase() === email && item.status === "Active")
    : undefined;
  const memberRole = member?.role?.toLowerCase() ?? "";
  const isAdmin = trustedAdmin || memberRole === "admin";
  const canWrite = isAdmin || memberRole === "editor";
  const isViewer = memberRole === "viewer";

  return {
    isAdmin,
    canWrite,
    isViewer,
    canRead: isAdmin || canWrite || isViewer,
  };
}
