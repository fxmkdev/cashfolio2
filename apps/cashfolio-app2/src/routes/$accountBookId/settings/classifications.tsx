import { createFileRoute, redirect } from "@tanstack/react-router";
export const Route = createFileRoute(
  "/$accountBookId/settings/classifications",
)({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/$accountBookId/asset-classes",
      params,
      replace: true,
    });
  },
});
