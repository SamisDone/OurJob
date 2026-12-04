import { describe, expect, it } from "vitest";
import { isAllowedEmail, maxUsers, mayUseApp, openSignIn, parseAllowedEmails, signInDecision } from "@/lib/auth/allowlist";

describe("allowlist", () => {
  it("parses comma, space and semicolon separated emails, case-insensitively", () => {
    expect([...parseAllowedEmails(" A@example.com, b@example.com;c@example.com  d@example.com ")]).toEqual([
      "a@example.com",
      "b@example.com",
      "c@example.com",
      "d@example.com",
    ]);
  });

  it("allows listed emails regardless of case", () => {
    expect(isAllowedEmail("Allowed@Example.com", "allowed@example.com")).toBe(true);
  });

  it("refuses everything when the list is empty or missing", () => {
    expect(isAllowedEmail("a@example.com", "")).toBe(false);
    expect(isAllowedEmail("a@example.com", undefined)).toBe(false);
  });

  it("refuses unlisted, empty and look-alike emails", () => {
    expect(isAllowedEmail("other@example.com", "allowed@example.com")).toBe(false);
    expect(isAllowedEmail("", "allowed@example.com")).toBe(false);
    expect(isAllowedEmail(null, "allowed@example.com")).toBe(false);
    expect(isAllowedEmail("allowed@example.com.evil.test", "allowed@example.com")).toBe(false);
  });
});

describe("open sign-in", () => {
  const owner = "owner@example.com";
  const closed = { ALLOWED_EMAILS: owner };
  const open = { ALLOWED_EMAILS: owner, OPEN_SIGN_IN: "1", MAX_USERS: "3" };

  it("is off unless OPEN_SIGN_IN is set", () => {
    expect(openSignIn(undefined)).toBe(false);
    expect(openSignIn("0")).toBe(false);
    expect(openSignIn("true")).toBe(true);
  });

  it("lets only owners in when closed", () => {
    expect(signInDecision(owner, { exists: true, count: 1 }, closed)).toBe("allow");
    expect(signInDecision("someone@example.com", { exists: false, count: 1 }, closed)).toBe("not_allowed");
    expect(mayUseApp("someone@example.com", closed)).toBe(false);
  });

  it("lets anyone in when open, up to MAX_USERS accounts", () => {
    expect(signInDecision("new@example.com", { exists: false, count: 2 }, open)).toBe("allow");
    expect(signInDecision("new@example.com", { exists: false, count: 3 }, open)).toBe("full");
    // Existing accounts and owners still get in when full.
    expect(signInDecision("old@example.com", { exists: true, count: 3 }, open)).toBe("allow");
    expect(signInDecision(owner, { exists: false, count: 9 }, open)).toBe("allow");
    expect(mayUseApp("someone@example.com", open)).toBe(true);
  });

  it("defaults MAX_USERS to 50", () => {
    expect(maxUsers(undefined)).toBe(50);
    expect(maxUsers("abc")).toBe(50);
    expect(maxUsers("10")).toBe(10);
  });
});
