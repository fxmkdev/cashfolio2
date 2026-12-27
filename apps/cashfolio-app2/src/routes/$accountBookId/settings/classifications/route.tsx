import { classIssue } from "@/shared/classification/classification-errors";
import { useMemo } from "react";
import type { OrganizerApi } from "@/components/hierarchy-organize/use-organizer";
import {
  addDefaultAssetClasses,
  getAssetClassOrganizeData,
  moveAssetClassTreeItems,
} from "@/server/asset-class-organize";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import {
  getAssetClasses,
  saveAssetClass,
  deleteAssetClass,
} from "@/server/classifications";
import { ClassificationsPageView } from "./-page-view";
import { createDocumentTitleHead } from "@/shared/navigation/document-title";
export const Route = createFileRoute(
  "/$accountBookId/settings/classifications",
)({
  validateSearch: () => ({}),
  beforeLoad: ({ location, params }) => {
    if (new URLSearchParams(location.searchStr).has("organize"))
      throw redirect({
        to: "/$accountBookId/settings/classifications",
        params,
        search: {},
        replace: true,
      });
  },
  loader: ({ params: { accountBookId } }) =>
    getAssetClasses({ data: { accountBookId } }),
  head: ({ match }) =>
    createDocumentTitleHead(match.context.i18n.t("organize:classesLabel")),
  component: ClassificationsPage,
});
function ClassificationsPage() {
  const nodes = Route.useLoaderData(),
    { accountBookId } = Route.useParams(),
    router = useRouter();
  const organizerApi = useMemo<OrganizerApi>(
    () => ({
      kind: "assetClasses",
      load: () => getAssetClassOrganizeData({ data: { accountBookId } }),
      move: (move, version) =>
        moveAssetClassTreeItems({
          data: {
            accountBookId,
            ...move,
            version,
            items: move.items.map((item) => {
              if (item.nodeType !== "assetClass")
                throw new Error("Choose an asset class.");
              return { id: item.id, nodeType: item.nodeType };
            }),
          },
        }),
      delete: (target, replacementId) => {
        if (replacementId === undefined)
          throw classIssue("assetClassReplacement");
        return deleteAssetClass({
          data: { accountBookId, id: target.id, replacementId },
        });
      },
    }),
    [accountBookId],
  );
  const refresh = async () => {
    await router.invalidate();
  };
  return (
    <ClassificationsPageView
      accountBookId={accountBookId}
      organizerApi={organizerApi}
      nodes={nodes}
      onAddDefaults={(ids, version) =>
        addDefaultAssetClasses({ data: { accountBookId, ids, version } })
      }
      onRefresh={refresh}
      onSave={async (value) => {
        await saveAssetClass({ data: { ...value, accountBookId } });
      }}
      onDelete={async (id, replacementId) => {
        await deleteAssetClass({ data: { accountBookId, id, replacementId } });
      }}
    />
  );
}
