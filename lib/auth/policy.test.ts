import { describe, expect, it } from "vitest";
import { ACCOUNT_ROLES, ROLES, type Role } from "../roles";
import {
  REFUSAL_MESSAGES,
  allowedMethods,
  canCombine,
  canSignIn,
  decideSignIn,
  methodForProvider,
  methodNotAllowedMessage,
  methodsFor,
  normalizeEmail,
  normalizeLogin,
  parseLoginList,
  resolveRoleForNewUser,
  signInWords,
  type AuthMethod,
  type InvitationGrant,
} from "./policy";

const NO_INVITE: InvitationGrant | null = null;

it("says on the dashboard how someone signs in", () => {
  expect(signInWords(["FELLOW"], "maya")).toBe("You sign in with GitHub as maya.");
  expect(signInWords(["MENTOR"], null)).toBe("You sign in with GitHub or a link we email you.");
  expect(signInWords(["MENTOR", "STAFF"], null)).toBe("You sign in with GitHub.");
  expect(signInWords(["EPL_PARTNER"], null)).toBe("You sign in with a link we email you.");
  expect(signInWords(["GUEST"], null)).toBeNull();
});

describe("allowedMethods / canSignIn (PLAN.md table)", () => {
  it.each<[Role, string[]]>([
    ["FELLOW", ["github"]],
    ["STAFF", ["github"]],
    ["MENTOR", ["github", "magic-link"]],
    ["ALUMNI", ["github", "magic-link"]],
    ["EPL_PARTNER", ["magic-link"]],
    ["RECRUITER", []],
    ["GUEST", []],
  ])("%s allows %j", (role, methods) => {
    expect([...allowedMethods(role)]).toEqual(methods);
  });

  it("gives a method to every role that comes with an account, and to no other", () => {
    expect(ROLES.filter((role) => allowedMethods(role).length > 0)).toEqual(ACCOUNT_ROLES);
  });

  it("canSignIn mirrors allowedMethods for every role and method", () => {
    for (const role of ROLES) {
      expect(canSignIn(role, "github")).toBe(allowedMethods(role).includes("github"));
      expect(canSignIn(role, "magic-link")).toBe(allowedMethods(role).includes("magic-link"));
    }
  });
});

describe("several roles", () => {
  it.each<[Role[], AuthMethod[]]>([
    [["ALUMNI", "MENTOR"], ["github", "magic-link"]],
    [["STAFF", "MENTOR"], ["github"]],
    [["STAFF", "FELLOW"], ["github"]],
    [["ALUMNI", "EPL_PARTNER"], ["magic-link"]],
    [["FELLOW", "EPL_PARTNER"], []],
    [["STAFF", "MENTOR", "EPL_PARTNER"], []],
    [[], []],
  ])("%j sign in with %j", (roles, methods) => {
    expect(methodsFor(roles)).toEqual(methods);
    expect(canCombine(roles)).toBe(methods.length > 0);
  });

  it("refuses a method when only one of the roles does, and names that one", () => {
    const existing = { role: "ALUMNI" as const, extraRoles: ["STAFF" as const], status: "ACTIVE" as const };
    expect(decideSignIn({ method: "magic-link", existing, invitation: NO_INVITE, bootstrapStaff: false })).toEqual({ ok: false, reason: "sign_in_method_not_allowed", role: "STAFF" });
    expect(decideSignIn({ method: "github", existing, invitation: NO_INVITE, bootstrapStaff: false })).toMatchObject({ ok: true, changesRole: false });
  });
});

describe("decideSignIn: new people", () => {
  it.each<AuthMethod>(["magic-link", "github"])("refuses an uninvited %s sign-in as not invited", (method) => {
    expect(decideSignIn({ method, existing: null, invitation: NO_INVITE, bootstrapStaff: false })).toEqual({
      ok: false,
      reason: "sign_in_not_invited",
      role: null,
    });
  });

  it.each<Role>(["RECRUITER", "GUEST"])("refuses an old %s invitation with either method, because the role has no account", (role) => {
    for (const method of ["magic-link", "github"] as const) {
      expect(decideSignIn({ method, existing: null, invitation: { id: "inv-0", role }, bootstrapStaff: false })).toEqual({
        ok: false,
        reason: "sign_in_not_invited",
        role: null,
      });
    }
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
    expect(decision).toMatchObject({ ok: false, reason: "sign_in_not_invited" });
  });

  it.each<[Role, AuthMethod]>([
    ["FELLOW", "magic-link"],
    ["STAFF", "magic-link"],
    ["EPL_PARTNER", "github"],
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
        existing: { extraRoles: [], role: "MENTOR", status: "ACTIVE" },
        invitation: NO_INVITE,
        bootstrapStaff: false,
      }),
    ).toEqual({ ok: true, role: "MENTOR", roleSource: "existing", invitationId: null, changesRole: false });
  });

  it("refuses a fellow requesting a magic link, with the role for the message", () => {
    expect(
      decideSignIn({
        method: "magic-link",
        existing: { extraRoles: [], role: "FELLOW", status: "ACTIVE" },
        invitation: NO_INVITE,
        bootstrapStaff: false,
      }),
    ).toEqual({ ok: false, reason: "sign_in_method_not_allowed", role: "FELLOW" });
  });

  it("refuses an EPL partner using GitHub", () => {
    expect(
      decideSignIn({
        method: "github",
        existing: { extraRoles: [], role: "EPL_PARTNER", status: "ACTIVE" },
        invitation: NO_INVITE,
        bootstrapStaff: false,
      }),
    ).toEqual({ ok: false, reason: "sign_in_method_not_allowed", role: "EPL_PARTNER" });
  });

  it.each<Role>(["RECRUITER", "GUEST"])("refuses a stored %s with no invitation, with either method", (role) => {
    for (const method of ["magic-link", "github"] as const) {
      expect(decideSignIn({ method, existing: { extraRoles: [], role, status: "ACTIVE" }, invitation: NO_INVITE, bootstrapStaff: false })).toEqual({
        ok: false,
        reason: "sign_in_not_invited",
        role: null,
      });
    }
  });

  it("refuses a suspended user with every method, before any other check", () => {
    for (const method of ["github", "magic-link"] as const) {
      expect(
        decideSignIn({
          method,
          existing: { extraRoles: [], role: "MENTOR", status: "SUSPENDED" },
          invitation: { id: "inv-4", role: "STAFF" },
          bootstrapStaff: true,
        }),
      ).toEqual({ ok: false, reason: "account_suspended", role: "MENTOR" });
    }
  });

  it.each<Role>(["RECRUITER", "GUEST"])("a stored %s takes the role of a matching invitation", (role) => {
    expect(
      decideSignIn({
        method: "magic-link",
        existing: { extraRoles: [], role, status: "ACTIVE" },
        invitation: { id: "inv-5", role: "EPL_PARTNER" },
        bootstrapStaff: false,
      }),
    ).toEqual({ ok: true, role: "EPL_PARTNER", roleSource: "invitation", invitationId: "inv-5", changesRole: true });
  });

  it("a GUEST on GitHub with the bootstrap login becomes STAFF", () => {
    expect(
      decideSignIn({
        method: "github",
        existing: { extraRoles: [], role: "GUEST", status: "ACTIVE" },
        invitation: NO_INVITE,
        bootstrapStaff: true,
      }),
    ).toEqual({ ok: true, role: "STAFF", roleSource: "bootstrap", invitationId: null, changesRole: true });
  });

  it("an existing non-GUEST role ignores a new invitation (no role change from invitations)", () => {
    expect(
      decideSignIn({
        method: "magic-link",
        existing: { extraRoles: [], role: "ALUMNI", status: "ACTIVE" },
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
    ).toMatchObject({ ok: false, reason: "sign_in_not_invited" });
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
    expect(methodNotAllowedMessage("EPL_PARTNER")).toBe("EPL Partner accounts sign in with an email link. Use the email option instead.");
    expect(methodNotAllowedMessage(null)).toBe(REFUSAL_MESSAGES.sign_in_method_not_allowed);
  });
});
