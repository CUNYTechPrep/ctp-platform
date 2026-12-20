import { describe, expect, it } from "vitest";
import { ROLES, type Role } from "../roles";
import {
  REFUSAL_MESSAGES,
  allowedMethods,
  canSignIn,
  decideSignIn,
  methodForProvider,
  methodNotAllowedMessage,
  normalizeEmail,
  normalizeLogin,
  parseLoginList,
  resolveRoleForNewUser,
  type AuthMethod,
  type InvitationGrant,
} from "./policy";

const NO_INVITE: InvitationGrant | null = null;

describe("allowedMethods / canSignIn (PLAN.md table)", () => {
  it.each<[Role, string[]]>([
    ["FELLOW", ["github"]],
    ["STAFF", ["github"]],
    ["MENTOR", ["github", "magic-link"]],
    ["ALUMNI", ["github", "magic-link"]],
    ["RECRUITER", ["magic-link"]],
    ["EPL_PARTNER", ["magic-link"]],
    ["GUEST", ["magic-link"]],
  ])("%s allows %j", (role, methods) => {
    expect([...allowedMethods(role)]).toEqual(methods);
  });

  it("covers every role", () => {
    expect(ROLES.map((role) => allowedMethods(role).length > 0)).toEqual(ROLES.map(() => true));
  });

  it("canSignIn mirrors allowedMethods for every role and method", () => {
    for (const role of ROLES) {
      expect(canSignIn(role, "github")).toBe(allowedMethods(role).includes("github"));
      expect(canSignIn(role, "magic-link")).toBe(allowedMethods(role).includes("magic-link"));
    }
  });
});

describe("decideSignIn: new people", () => {
  it("uninvited magic-link sign-in becomes GUEST", () => {
    expect(
      decideSignIn({ method: "magic-link", existing: null, invitation: NO_INVITE, bootstrapStaff: false }),
    ).toEqual({ ok: true, role: "GUEST", roleSource: "guest", invitationId: null, changesRole: true });
  });

  it("uninvited GitHub sign-in is refused as not invited", () => {
    expect(decideSignIn({ method: "github", existing: null, invitation: NO_INVITE, bootstrapStaff: false })).toEqual({
      ok: false,
      reason: "sign_in_not_invited",
      role: null,
    });
  });

  it("bootstrap GitHub login becomes STAFF", () => {
    expect(decideSignIn({ method: "github", existing: null, invitation: NO_INVITE, bootstrapStaff: true })).toEqual({
      ok: true,
      role: "STAFF",
      roleSource: "bootstrap",
      invitationId: null,
      changesRole: true,
    });
  });

  it("bootstrap does not apply to magic-link", () => {
    const decision = decideSignIn({ method: "magic-link", existing: null, invitation: NO_INVITE, bootstrapStaff: true });
    expect(decision).toMatchObject({ ok: true, role: "GUEST" });
  });

  it.each<[Role, AuthMethod]>([
    ["FELLOW", "magic-link"],
    ["STAFF", "magic-link"],
    ["RECRUITER", "github"],
    ["EPL_PARTNER", "github"],
    ["GUEST", "github"],
  ])("invitation for %s refused for %s when the method is not allowed", (role, method) => {
    const invitation = { id: "inv-1", role };
    expect(decideSignIn({ method, existing: null, invitation, bootstrapStaff: false })).toEqual({
      ok: false,
      reason: "sign_in_method_not_allowed",
      role,
    });
  });

  it.each<[Role, AuthMethod]>([
    ["FELLOW", "github"],
    ["STAFF", "github"],
    ["MENTOR", "github"],
    ["MENTOR", "magic-link"],
    ["ALUMNI", "github"],
    ["ALUMNI", "magic-link"],
    ["RECRUITER", "magic-link"],
    ["EPL_PARTNER", "magic-link"],
  ])("invitation for %s accepted for %s", (role, method) => {
    const decision = decideSignIn({
      method,
      existing: null,
      invitation: { id: "inv-2", role },
      bootstrapStaff: false,
    });
    expect(decision).toEqual({ ok: true, role, roleSource: "invitation", invitationId: "inv-2", changesRole: true });
  });

  it("an invitation takes precedence over the bootstrap list", () => {
    const decision = decideSignIn({
      method: "github",
      existing: null,
      invitation: { id: "inv-3", role: "FELLOW" },
      bootstrapStaff: true,
    });
    expect(decision).toMatchObject({ ok: true, role: "FELLOW", roleSource: "invitation" });
  });
});

describe("decideSignIn: existing people", () => {
  it("keeps the stored role when it allows the method", () => {
    expect(
      decideSignIn({
        method: "github",
        existing: { role: "MENTOR", status: "ACTIVE" },
        invitation: NO_INVITE,
        bootstrapStaff: false,
      }),
    ).toEqual({ ok: true, role: "MENTOR", roleSource: "existing", invitationId: null, changesRole: false });
  });

  it("refuses a fellow requesting a magic link, with the role for the message", () => {
    expect(
      decideSignIn({
        method: "magic-link",
        existing: { role: "FELLOW", status: "ACTIVE" },
        invitation: NO_INVITE,
        bootstrapStaff: false,
      }),
    ).toEqual({ ok: false, reason: "sign_in_method_not_allowed", role: "FELLOW" });
  });

  it("refuses a recruiter using GitHub", () => {
    expect(
      decideSignIn({
        method: "github",
        existing: { role: "RECRUITER", status: "ACTIVE" },
        invitation: NO_INVITE,
        bootstrapStaff: false,
      }),
    ).toEqual({ ok: false, reason: "sign_in_method_not_allowed", role: "RECRUITER" });
  });

  it("refuses a suspended user with every method, before any other check", () => {
    for (const method of ["github", "magic-link"] as const) {
      expect(
        decideSignIn({
          method,
          existing: { role: "MENTOR", status: "SUSPENDED" },
          invitation: { id: "inv-4", role: "STAFF" },
          bootstrapStaff: true,
        }),
      ).toEqual({ ok: false, reason: "account_suspended", role: "MENTOR" });
    }
  });

  it("a GUEST with a matching invitation is upgraded and the invitation is consumed", () => {
    expect(
      decideSignIn({
        method: "magic-link",
        existing: { role: "GUEST", status: "ACTIVE" },
        invitation: { id: "inv-5", role: "RECRUITER" },
        bootstrapStaff: false,
      }),
    ).toEqual({ ok: true, role: "RECRUITER", roleSource: "invitation", invitationId: "inv-5", changesRole: true });
  });

  it("a GUEST on GitHub with no invitation is refused as not invited", () => {
    expect(
      decideSignIn({
        method: "github",
        existing: { role: "GUEST", status: "ACTIVE" },
        invitation: NO_INVITE,
        bootstrapStaff: false,
      }),
    ).toEqual({ ok: false, reason: "sign_in_not_invited", role: null });
  });

  it("a GUEST on GitHub with the bootstrap login becomes STAFF", () => {
    expect(
      decideSignIn({
        method: "github",
        existing: { role: "GUEST", status: "ACTIVE" },
        invitation: NO_INVITE,
        bootstrapStaff: true,
      }),
    ).toEqual({ ok: true, role: "STAFF", roleSource: "bootstrap", invitationId: null, changesRole: true });
  });

  it("an existing non-GUEST role ignores a new invitation (no role change from invitations)", () => {
    expect(
      decideSignIn({
        method: "magic-link",
        existing: { role: "ALUMNI", status: "ACTIVE" },
        invitation: { id: "inv-6", role: "STAFF" },
        bootstrapStaff: false,
      }),
    ).toEqual({ ok: true, role: "ALUMNI", roleSource: "existing", invitationId: null, changesRole: false });
  });
});

describe("resolveRoleForNewUser", () => {
  it("normalises the GitHub login before the bootstrap check", () => {
    const decision = resolveRoleForNewUser({
      method: "github",
      githubLogin: "  Ryan-Test  ",
      invitation: NO_INVITE,
      bootstrapLogins: ["ryan-test"],
    });
    expect(decision).toMatchObject({ ok: true, role: "STAFF" });
  });

  it("refuses an uninvited GitHub login that is not bootstrapped", () => {
    expect(
      resolveRoleForNewUser({ method: "github", githubLogin: "someone", invitation: NO_INVITE, bootstrapLogins: [] }),
    ).toEqual({ ok: false, reason: "sign_in_not_invited", role: null });
  });

  it("a magic-link sign-in never uses the GitHub bootstrap list", () => {
    expect(
      resolveRoleForNewUser({
        method: "magic-link",
        githubLogin: "ryan-test",
        invitation: NO_INVITE,
        bootstrapLogins: ["ryan-test"],
      }),
    ).toMatchObject({ ok: true, role: "GUEST" });
  });
});

describe("helpers", () => {
  it("maps providers to methods (GitHub only)", () => {
    expect(methodForProvider("github")).toBe("github");
    expect(methodForProvider("google")).toBeNull();
    expect(methodForProvider("")).toBeNull();
  });

  it("normalises emails and logins", () => {
    expect(normalizeEmail("  Ana@Example.COM ")).toBe("ana@example.com");
    expect(normalizeEmail("   ")).toBeNull();
    expect(normalizeEmail(undefined)).toBeNull();
    expect(normalizeLogin(" Octo-Cat ")).toBe("octo-cat");
    expect(normalizeLogin("")).toBeNull();
  });

  it("parses the bootstrap list: comma separated, trimmed, lowercased, deduplicated", () => {
    expect(parseLoginList(" Alpha , beta,,ALPHA ,  ")).toEqual(["alpha", "beta"]);
    expect(parseLoginList("")).toEqual([]);
    expect(parseLoginList(undefined)).toEqual([]);
  });

  it("names the method a role should use", () => {
    expect(methodNotAllowedMessage("FELLOW")).toBe("Fellow accounts sign in with GitHub. Use the GitHub option instead.");
    expect(methodNotAllowedMessage("GUEST")).toBe("Guest accounts sign in with an email link. Use the email option instead.");
    expect(methodNotAllowedMessage(null)).toBe(REFUSAL_MESSAGES.sign_in_method_not_allowed);
  });
});
