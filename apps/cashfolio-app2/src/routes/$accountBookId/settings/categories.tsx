import { createFileRoute, redirect } from "@tanstack/react-router";
import {
  getCategoriesRedirect,
  parseCategoriesSearch,
} from "@/shared/accounts/account-management-search";
export const Route = createFileRoute("/$accountBookId/settings/categories")({
  validateSearch: parseCategoriesSearch,
  beforeLoad: ({ params, search }) => {
    throw redirect({ ...getCategoriesRedirect(search), params });
  },
});
