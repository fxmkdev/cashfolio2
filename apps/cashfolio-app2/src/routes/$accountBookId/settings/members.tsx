import { createFileRoute, redirect } from "@tanstack/react-router";
export const Route = createFileRoute("/$accountBookId/settings/members")({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/$accountBookId/settings",
      hash: "members",
      params,
      replace: true,
    });
  },
});
