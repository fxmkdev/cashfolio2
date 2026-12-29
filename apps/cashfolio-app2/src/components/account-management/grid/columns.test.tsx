import { I18nextProvider } from "react-i18next";
import { createAppI18n } from "@/i18n";
import { AssetClassContext } from "@/classification-context";
import { buildAccountFilterContext } from "./filter-context";
import {
  defaultAssetClassIds,
  defaultAssetClassNodes,
} from "@/shared/classification/asset-class";
import { describe, expect, it, vi } from "vitest";
import { type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { toAccountGridTreeRow, type AccountsGridRow } from "./rows";
import type { ReportingGrouping } from "@/shared/reporting/reporting-grouping";
import { useAccountTreeColumnDefs } from "./columns";
import {
  createAccountRow,
  createGroupRow,
  footerRow,
} from "./column-test-fixtures";
describe("account classification columns", () => {
  function readColumns(
    isEquityTab: boolean,
    grouping: ReportingGrouping = "accountStructure",
    showReturn = true,
    language: "en" | "de" = "en",
    nodes = defaultAssetClassNodes,
  ) {
    let columns: ReturnType<typeof useAccountTreeColumnDefs> = [];
    function ReadColumns() {
      columns = useAccountTreeColumnDefs({
        filterContext: buildAccountFilterContext([], [], []),
        grouping,
        showReturn,
        isEquityTab,
        rowsByParentKey: new Map(),
        referenceCurrency: "CHF",
        isReferenceBalancesLoading: false,
        balanceInReferenceCurrencyByGroupId: new Map(),
        onEditRow: vi.fn(),
        onUnarchiveRow: vi.fn(),
        onArchiveRow: vi.fn(),
        onDeleteRow: vi.fn(),
      });
      return null;
    }
    renderToStaticMarkup(
      <I18nextProvider i18n={createAppI18n(language)}>
        <AssetClassContext.Provider value={nodes}>
          <ReadColumns />
        </AssetClassContext.Provider>
      </I18nextProvider>,
    );
    return columns;
  }

  it("keeps a custom class named like the German fallback styled as a real assignment", () => {
    const name = "Nicht klassifiziert";
    const columns = readColumns(false, "accountStructure", true, "de", [
      {
        id: "mine",
        name,
        parentId: null,
        sortOrder: 0,
        usesDefaultName: false,
      },
    ]);
    const column = columns.find(
      (candidate) => "colId" in candidate && candidate.colId === "assetClass",
    );
    if (!column || !("cellRenderer" in column))
      throw new Error("Missing asset class renderer");
    const render = (assetClassId: string | null) =>
      column.cellRenderer({
        data: createAccountRow({ assetClassId }),
        value: name,
      });
    expect(render("mine")).toBe(name);
    expect(render(null).props.c).toBe("dimmed");
    expect(render("removed").props.c).toBe("dimmed");
  });

  it("qualifies a default before filtering and preserves the custom leaf in cells and tooltips", () => {
    const nodes = [
      {
        id: "EQUITIES",
        name: "Equities",
        parentId: null,
        sortOrder: 0,
        usesDefaultName: true,
      },
      {
        id: "other",
        name: "Aktien",
        parentId: null,
        sortOrder: 1,
        usesDefaultName: false,
      },
      {
        id: "mine",
        name: "My Shares",
        parentId: "EQUITIES",
        sortOrder: 0,
        usesDefaultName: false,
      },
    ];
    const data = createAccountRow({ assetClassId: "mine" });
    for (const [language, path] of [
      ["en", "Equities / My Shares"],
      ["de", "Aktien (Equities) / My Shares"],
    ] as const) {
      const col = readColumns(
        false,
        "accountStructure",
        true,
        language,
        nodes,
      )[5];
      if (
        !("valueGetter" in col) ||
        typeof col.valueGetter !== "function" ||
        typeof col.tooltipValueGetter !== "function"
      )
        throw new Error("Missing class column");
      expect(
        col.valueGetter({ data } as Parameters<typeof col.valueGetter>[0]),
      ).toBe(path);
      expect(
        col.tooltipValueGetter({ data } as Parameters<
          typeof col.tooltipValueGetter
        >[0]),
      ).toBe(path);
    }
    expect(nodes[0].name).toBe("Equities");
  });

  it("follows the G/L columns with label filtering, tooltips, and resizing", () => {
    const columns = readColumns(false);
    expect(columns).toMatchObject([
      {
        colId: "unitIdentifier",
        headerName: "Ccy./Symbol",
        initialWidth: 180,
        resizable: true,
        filter: "agSetColumnFilter",
      },
      { field: "balance" },
      { field: "balanceInReferenceCurrency" },
      { groupId: "holding-gain-loss" },
      { colId: "account-return" },
      { colId: "assetClass" },
      { colId: "trackingMethod" },
      { colId: "actions", pinned: "right" },
    ]);
    expect(columns[5]).toMatchObject({
      colId: "assetClass",
      headerName: "Asset Class",
      initialWidth: 220,
      resizable: true,
      sortable: false,
      filter: "agSetColumnFilter",
      valueGetter: expect.any(Function),
      tooltipValueGetter: expect.any(Function),
    });
  });

  it.each(["accountStructure", "assetClass"] as const)(
    "omits Return while preserving balances and Gain/Loss for %s",
    (grouping) => {
      const enabled = readColumns(false, grouping, true);
      const disabled = readColumns(false, grouping, false);
      const ids = (columns: typeof enabled) =>
        columns.map((column) =>
          "groupId" in column
            ? column.groupId
            : "colId" in column
              ? column.colId
              : "field" in column
                ? column.field
                : undefined,
        );
      expect(ids(disabled)).toEqual(
        ids(enabled).filter((id) => id !== "account-return"),
      );
      expect(disabled).toHaveLength(enabled.length - 1);
      expect(
        disabled.some(
          (column) => "colId" in column && column.colId === "account-return",
        ),
      ).toBe(false);
      expect(disabled[3]).toMatchObject({ groupId: "holding-gain-loss" });
    },
  );

  it("does not add classification columns on equity tabs", () => {
    expect(readColumns(true)).toHaveLength(1);
    expect(readColumns(true)[0]).toMatchObject({
      colId: "actions",
      pinned: "right",
    });
  });

  it("replaces Asset Class with Account Group in the same position and keeps neighboring columns", () => {
    const columns = readColumns(false, "assetClass");
    expect(columns[3]).toMatchObject({ groupId: "holding-gain-loss" });
    expect(columns[4]).toMatchObject({ colId: "account-return" });
    expect(columns[5]).toMatchObject({
      colId: "path",
      headerName: "Account Group",
      initialWidth: 220,
      resizable: true,
      sortable: false,
      filter: "agSetColumnFilter",
    });
    expect(columns[6]).toMatchObject({ colId: "trackingMethod" });
    expect(
      columns.some(
        (column) => "colId" in column && column.colId === "assetClass",
      ),
    ).toBe(false);
    expect(readColumns(true, "assetClass")).toHaveLength(1);
  });

  it("uses original group paths for Account Group display, filtering and tooltips on active and archived accounts", () => {
    const column = readColumns(false, "assetClass")[5];
    if (
      !("valueGetter" in column) ||
      typeof column.valueGetter !== "function" ||
      typeof column.tooltipValueGetter !== "function"
    )
      throw new Error("Missing Account Group getters");
    const cases: Array<[AccountsGridRow | undefined, string | undefined]> = [
      [
        createAccountRow({ accountGroupPath: ["Cash", "Swissquote"] }),
        "Cash / Swissquote",
      ],
      [
        createAccountRow({
          isActive: false,
          accountGroupPath: ["Cash", "Swissquote"],
        }),
        "Cash / Swissquote",
      ],
      [createAccountRow({ accountGroupPath: ["Cash"] }), "Cash"],
      [createAccountRow({ accountGroupPath: [] }), undefined],
      [createAccountRow(), undefined],
      ...(["assetClass", "unclassified", "unit", "archived"] as const).map(
        (presentationKind) =>
          [
            toAccountGridTreeRow({
              ...createGroupRow(),
              presentationKind,
              accountGroupPath: ["Ignored"],
            }),
            undefined,
          ] as [AccountsGridRow, undefined],
      ),
      [footerRow, undefined],
      [undefined, undefined],
    ];
    for (const [data, expected] of cases) {
      expect(
        column.valueGetter({ data } as Parameters<
          typeof column.valueGetter
        >[0]),
      ).toBe(expected);
      expect(
        column.tooltipValueGetter({ data } as Parameters<
          typeof column.tooltipValueGetter
        >[0]),
      ).toBe(expected);
    }
  });

  it("places Tracking Method after Asset Class with label filtering and tooltips", () => {
    const column = readColumns(false)[6];
    expect(column).toMatchObject({
      colId: "trackingMethod",
      headerName: "Tracking Method",
      initialWidth: 220,
      resizable: true,
      sortable: false,
      filter: "agSetColumnFilter",
      valueGetter: expect.any(Function),
      tooltipValueGetter: expect.any(Function),
    });
    if (
      !("valueGetter" in column) ||
      typeof column.valueGetter !== "function" ||
      typeof column.tooltipValueGetter !== "function"
    ) {
      throw new Error("Missing tracking method getters");
    }
    for (const data of [
      createAccountRow({ trackingMethod: "TOTAL_PORTFOLIO_VALUE" }),
      {
        ...createGroupRow(),
        groupTrackingMethod: "TOTAL_PORTFOLIO_VALUE" as const,
      },
    ]) {
      expect(
        column.valueGetter({ data } as Parameters<
          typeof column.valueGetter
        >[0]),
      ).toBe("Total Value");
      expect(
        column.tooltipValueGetter({ data } as Parameters<
          typeof column.tooltipValueGetter
        >[0]),
      ).toBe("Total Value");
    }
  });

  it.each([
    [defaultAssetClassIds.EQUITIES, "Equities"],
    [null, "Unclassified"],
    ["Mixed", "Mixed"],
    [undefined, undefined],
  ] as const)(
    "uses the group display label for filtering and tooltips (%s)",
    (groupAssetClass, label) => {
      const column = readColumns(false).find(
        (candidate) => "colId" in candidate && candidate.colId === "assetClass",
      );
      if (
        !column ||
        !("valueGetter" in column) ||
        typeof column.valueGetter !== "function" ||
        typeof column.tooltipValueGetter !== "function"
      ) {
        throw new Error("Missing asset class getters");
      }
      const data = { ...createGroupRow(), groupAssetClass };
      expect(
        column.valueGetter({ data } as Parameters<
          typeof column.valueGetter
        >[0]),
      ).toBe(label);
      expect(
        column.tooltipValueGetter({ data } as Parameters<
          typeof column.tooltipValueGetter
        >[0]),
      ).toBe(label);
      const rendered = column.cellRenderer({ data, value: label });
      if (label === "Unclassified") {
        expect(
          (rendered as ReactElement<{ c: string; children: string }>).props,
        ).toMatchObject({ c: "dimmed", children: "Unclassified" });
      } else {
        expect(rendered).toBe(label ?? null);
      }
    },
  );
});
