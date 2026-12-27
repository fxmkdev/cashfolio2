import { createServerFn } from "@tanstack/react-start";
import { ensureAuthorizedForAccountBookId } from "../account-books/functions.server";
import { ensureUser } from "../users/functions.server";
import { ensureAuthenticated } from "../auth/functions.server";
import { ensureSameOriginRequestFromServerContext } from "../security/same-origin.server";
import { ensureAuthorizedAccountBookMutation } from "./mutation-guard.server";
import { assertRecord, requireStringField } from "./input-validation";
import {
  accept,
  cancel,
  invite,
  members,
  normalizeEmail,
  removeViewer,
} from "./book-sharing.server";

function book(input: unknown) {
  assertRecord(input);
  return { accountBookId: requireStringField(input, "accountBookId") };
}
function target(input: unknown) {
  assertRecord(input);
  return { ...book(input), id: requireStringField(input, "id") };
}

export const getBookRole = createServerFn({ method: "GET" })
  .validator(book)
  .handler(
    async ({ data }) =>
      (await ensureAuthorizedForAccountBookId(data.accountBookId)).role,
  );
export const getMembers = createServerFn({ method: "GET" })
  .validator(book)
  .handler(async ({ data }) =>
    members(await ensureAuthorizedForAccountBookId(data.accountBookId)),
  );
export const inviteViewer = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    assertRecord(input);
    return { ...book(input), email: input.email };
  })
  .handler(async ({ data }) => {
    await ensureAuthorizedAccountBookMutation(data.accountBookId);
    return invite(data.accountBookId, normalizeEmail(data.email));
  });
export const cancelInvitation = createServerFn({ method: "POST" })
  .validator(target)
  .handler(async ({ data }) => {
    await ensureAuthorizedAccountBookMutation(data.accountBookId);
    await cancel(data.accountBookId, data.id);
  });
export const revokeViewer = createServerFn({ method: "POST" })
  .validator(target)
  .handler(async ({ data }) => {
    await ensureAuthorizedAccountBookMutation(data.accountBookId);
    await removeViewer(data.accountBookId, data.id);
  });
export const leaveBook = createServerFn({ method: "POST" })
  .validator(book)
  .handler(async ({ data }) => {
    ensureSameOriginRequestFromServerContext();
    const link = await ensureAuthorizedForAccountBookId(data.accountBookId);
    if (link.role !== "VIEWER")
      throw new Response("Forbidden", { status: 403 });
    await removeViewer(data.accountBookId, link.userId);
  });
export const acceptInvitation = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    assertRecord(input);
    return { token: requireStringField(input, "token") };
  })
  .handler(async ({ data }) => {
    ensureSameOriginRequestFromServerContext();
    const user = await ensureUser();
    const { claims } = await ensureAuthenticated();
    return accept(data.token, user, claims);
  });
