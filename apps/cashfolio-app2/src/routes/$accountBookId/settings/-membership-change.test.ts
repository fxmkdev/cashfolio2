import { expect, it, vi } from "vitest";
import { createAppI18n } from "@/i18n";
import { membershipMessage, runMembershipChange } from "./-membership-change";

const en = createAppI18n("en").getFixedT(null, "mutation");
const de = createAppI18n("de").getFixedT(null, "mutation");

it.each([
  new TypeError("Failed to fetch"),
  new Error("private diagnostics"),
  { code: "unknown", message: "private diagnostics" },
])(
  "asks the user to check access after an unconfirmed change %#",
  async (error) => {
    const refresh = vi.fn();
    const failure = await runMembershipChange(
      () => Promise.reject(error),
      refresh,
    );
    expect(refresh).not.toHaveBeenCalled();
    expect(membershipMessage(failure, en)).toBe(en("accessUncertain"));
    expect(membershipMessage(failure, de)).toBe(de("accessUncertain"));
    expect(membershipMessage(failure, en)).toContain(
      "check members and pending invitations",
    );
  },
);

it("distinguishes a failed refresh from a failed write without repeating the change", async () => {
  const change = vi.fn(async () => undefined);
  const failure = await runMembershipChange(change, async () => {
    throw new Error("private diagnostics");
  });
  expect(change).toHaveBeenCalledOnce();
  expect(membershipMessage(failure, en)).toBe(en("accessRefreshFailed"));
  expect(membershipMessage(failure, de)).toBe(de("accessRefreshFailed"));
});

it.each([
  ["invalid_invitation_email", "valid email", "gültige E-Mail"],
  ["invitations_unavailable", "unavailable", "nicht verfügbar"],
  ["viewer_already_linked", "already has access", "bereits Zugriff"],
  ["viewer_not_found", "no longer has access", "keinen Lesezugriff"],
  ["account_book_busy", "busy", "gerade bearbeitet"],
])(
  "translates %s without displaying diagnostics",
  async (code, english, german) => {
    const failure = await runMembershipChange(() =>
      Promise.reject({ code, message: "private diagnostics" }),
    );
    expect(membershipMessage(failure, en)).toContain(english);
    expect(membershipMessage(failure, de)).toContain(german);
  },
);

it("refreshes once after a confirmed change", async () => {
  const refresh = vi.fn(async () => undefined);
  expect(
    await runMembershipChange(async () => undefined, refresh),
  ).toBeUndefined();
  expect(refresh).toHaveBeenCalledOnce();
});
