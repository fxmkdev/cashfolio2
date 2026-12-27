import { I18nextProvider } from "react-i18next";
import { createAppI18n } from "@/i18n";
import { MantineProvider } from "@mantine/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { AccountBookRole } from "@/.prisma-client/enums";
import { BookRoleContext, useBookColumns } from "../book-role";
import { AccountsPageHeader } from "./header";

function AccountColumns() {
  const columns = useBookColumns([{ field: "balance" }, { colId: "actions" }]);
  return (
    <output>
      {columns.map((column) => column.field ?? column.colId).join(",")}
    </output>
  );
}

function render(
  role: AccountBookRole,
  categories = false,
  language: "en" | "de" = "en",
) {
  return renderToStaticMarkup(
    <I18nextProvider i18n={createAppI18n(language)}>
      <MantineProvider>
        <BookRoleContext.Provider value={role}>
          <AccountsPageHeader
            accountBookId="home"
            tab={categories ? "EQUITY-INCOME" : "BALANCE"}
            managementContext={categories ? "categories" : "accounts"}
            tabs={[]}
            onOpenCreateGroup={() => {}}
            onOpenCreateAccount={() => {}}
            onOrganize={() => {}}
          />
          <AccountColumns />
        </BookRoleContext.Provider>
      </MantineProvider>
    </I18nextProvider>,
  );
}

it("keeps grouping and data columns while hiding Viewer edit controls", () => {
  const viewer = render("VIEWER");
  const owner = render("OWNER");
  for (const html of [owner, viewer]) expect(html).toContain("Group By");
  for (const action of ["Add Account", "Organize", "balance,actions"]) {
    expect(owner).toContain(action);
    expect(viewer).not.toContain(action);
  }
  expect(viewer).toContain("<output>balance</output>");
});

it("keeps Show Archived available to Viewers in Categories", () => {
  const viewer = render("VIEWER", true);
  expect(viewer).toContain("Show Archived");
  expect(viewer).not.toContain("Add Income Category");
  expect(render("OWNER", true)).toContain("Add Income Category");
});

it("retains read-only access when the language changes", () => {
  const viewer = render("VIEWER", false, "de");
  expect(viewer).toContain("Gruppieren nach");
  expect(viewer).not.toContain("Konto hinzufügen");
  expect(render("OWNER", false, "de")).toContain("Konto hinzufügen");
});
