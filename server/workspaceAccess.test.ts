import { describe, expect, it } from "vitest";
import { workspaceAccessFor } from "./workspaceAccess";

const user = (email: string, role: "admin" | "user" = "user", teamRole: string | null = null) => ({
  id: 1,
  openId: `test-${email}`,
  name: "Test User",
  email,
  loginMethod: "manus",
  teamRole,
  role,
  createdAt: new Date(),
  updatedAt: new Date(),
  lastSignedIn: new Date(),
});

const state = (members: Array<{ email: string; role: "Admin" | "Editor" | "Viewer"; status: "Active" | "Invited" }>) => ({
  members: members.map((member, index) => ({ id: String(index + 1), name: member.email.split("@")[0], ...member })),
});

describe("workspace API access", () => {
  it("denies anonymous, unlisted, and invited-only accounts", () => {
    expect(workspaceAccessFor(null).canRead).toBe(false);
    expect(workspaceAccessFor(user("outside@company.test"), state([])).canRead).toBe(false);
    expect(workspaceAccessFor(user("pending@company.test"), state([
      { email: "pending@company.test", role: "Editor", status: "Invited" },
    ])).canRead).toBe(false);
  });

  it("lets active editors read and write but not administer", () => {
    expect(workspaceAccessFor(user("editor@company.test"), state([
      { email: "editor@company.test", role: "Editor", status: "Active" },
    ]))).toEqual({ isAdmin: false, canWrite: true, isViewer: false, canRead: true });
  });

  it("lets active viewers read but not write", () => {
    expect(workspaceAccessFor(user("viewer@company.test"), state([
      { email: "viewer@company.test", role: "Viewer", status: "Active" },
    ]))).toEqual({ isAdmin: false, canWrite: false, isViewer: true, canRead: true });
  });

  it("lets active workspace admins and trusted platform admins administer", () => {
    expect(workspaceAccessFor(user("member-admin@company.test"), state([
      { email: "member-admin@company.test", role: "Admin", status: "Active" },
    ])).isAdmin).toBe(true);
    expect(workspaceAccessFor(user("platform-admin@company.test", "admin"), null).canRead).toBe(true);
    expect(workspaceAccessFor(user("platform-owner@company.test", "user", "owner")).isAdmin).toBe(true);
  });

  it("does not treat illustrative .example emails as real invitations", () => {
    expect(workspaceAccessFor(user("alex@northstar.example"), state([
      { email: "alex@northstar.example", role: "Admin", status: "Active" },
    ])).canRead).toBe(false);
  });
});
