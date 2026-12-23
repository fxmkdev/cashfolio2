import { failResourceRequest } from "../../resource-context.server";
import { ResourceLimitError } from "../../resource-error";

export function historyRevisionChanged(): never {
  return failResourceRequest(
    new ResourceLimitError(
      "This account book changed. Reload History and try again.",
      409,
      0,
      "history_revision_changed",
    ),
  );
}
