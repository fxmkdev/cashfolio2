import type { TFunction } from "i18next";
import { getMutationError } from "@/shared/resources/mutation-errors";

export async function runMembershipChange(
  change: () => Promise<void>,
  refresh?: () => Promise<void>,
) {
  try {
    await change();
  } catch (error) {
    if (getMutationError(error).isBusy) return "busy" as const;
    if (typeof error === "object" && error !== null && "code" in error) {
      switch (error.code) {
        case "invalid_invitation_email":
        case "invitations_unavailable":
        case "viewer_already_linked":
        case "viewer_not_found":
          return error.code;
      }
    }
    // The server may have committed the change before the response was lost.
    return "uncertain" as const;
  }
  try {
    await refresh?.();
  } catch {
    return "refresh_failed" as const;
  }
}

export type MembershipFailure = Awaited<ReturnType<typeof runMembershipChange>>;

export function membershipMessage(
  failure: MembershipFailure,
  t: TFunction<"mutation">,
) {
  switch (failure) {
    case "invalid_invitation_email":
      return t("invitationEmail");
    case "invitations_unavailable":
      return t("invitationsUnavailable");
    case "viewer_already_linked":
      return t("viewerAlreadyLinked");
    case "viewer_not_found":
      return t("viewerMissing");
    case "busy":
      return t("busy");
    case "uncertain":
      return t("accessUncertain");
    case "refresh_failed":
      return t("accessRefreshFailed");
  }
}
