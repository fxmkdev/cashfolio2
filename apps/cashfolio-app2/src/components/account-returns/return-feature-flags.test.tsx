import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ReturnFeatureFlagsProvider } from "./return-feature-flags-context";
import type { ReturnFeatureFlags } from "@/shared/accounts/return-feature-flags";
import { AccountGainLossSection } from "../gain-loss/account-gain-loss-section";
import { useAccountsControllerModel } from "../account-management/use-controller-model";

const mocks = vi.hoisted(() => ({
  summaries: vi.fn(),
  details: vi.fn(),
  gainLoss: vi.fn(),
  isEquityTab: false,
}));
vi.mock("@/server/account-returns", () => ({
  getAccountReturnSummaries: mocks.summaries,
  getAccountReturnDetails: mocks.details,
}));
vi.mock("@/server/account-gain-loss", () => ({
  getAccountGainLoss: mocks.gainLoss,
}));
vi.mock("@/hooks/use-gain-loss-request", () => ({
  // Exercise the real callers and load callbacks; the request hook's disabled
  // and cancellation behavior is covered in use-gain-loss-request.test.ts.
  useGainLossRequest: (args: {
    enabled: boolean;
    load: (signal: AbortSignal) => Promise<unknown>;
  }) => {
    if (args.enabled) void args.load(new AbortController().signal);
    return { loading: args.enabled, retry: vi.fn() };
  },
}));
vi.mock("@/hooks/use-account-return-basis", () => ({
  useAccountReturnBasis: () => ({ basis: "annualized", setBasis: vi.fn() }),
}));
vi.mock("../account-management/loading/use-page-data", () => ({
  useAccountsPageData: () => ({
    isEquityTab: mocks.isEquityTab,
    loaderData: {},
    rowsWithAccountReferenceBalances: [],
    gainLoss: {},
  }),
}));
vi.mock("../account-management/dialogs/state", () => ({
  useAccountsPageModalState: () => ({}),
}));
vi.mock("../account-management/grid/use-presentation", () => ({
  useAccountsPresentation: () => ({}),
}));
vi.mock("@mantine/core", () => ({
  Drawer: () => null,
  Alert: () => null,
  Button: () => null,
  Loader: () => null,
}));
vi.mock("../gain-loss/account-gain-loss-summary", () => ({
  AccountGainLossSummaryView: () => <span>Gain/Loss</span>,
}));
vi.mock("../gain-loss/account-gain-loss-calculation", () => ({
  AccountGainLossCalculation: () => null,
}));
vi.mock("./return-summary", () => ({
  AccountReturnSummaryView: () => <span>Return Since Start</span>,
}));
vi.mock("./return-drawer", () => ({ AccountReturnDrawer: () => null }));

function ListRequests() {
  const model = useAccountsControllerModel({
    accountBookId: "book",
    loaderData: {} as Parameters<
      typeof useAccountsControllerModel
    >[0]["loaderData"],
    tab: "BALANCE",
    mode: "active",
    grouping: "accountStructure",
    showArchived: false,
    invalidate: vi.fn(),
    onOpenLedger: vi.fn(),
  });
  return <span>{String(model.accountsListReturnEnabled)}</span>;
}

function Views() {
  return (
    <>
      <ListRequests />
      <AccountGainLossSection
        accountBookId="book"
        accountId="account"
        refreshKey={1}
        onOpenTransaction={vi.fn()}
      />
    </>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.isEquityTab = false;
  mocks.summaries.mockResolvedValue({ status: "complete", data: {} });
  mocks.details.mockResolvedValue({ status: "complete", data: {} });
  mocks.gainLoss.mockResolvedValue({});
});

it.each([
  [false, false],
  [true, false],
  [false, true],
  [true, true],
])(
  "independently gates list=%s and detail=%s requests and keeps Gain/Loss",
  (list, detail) => {
    const flags: ReturnFeatureFlags = {
      accountsListReturnEnabled: list,
      accountDetailReturnEnabled: detail,
    };
    const markup = renderToStaticMarkup(
      <ReturnFeatureFlagsProvider flags={flags}>
        <Views />
      </ReturnFeatureFlagsProvider>,
    );
    expect(mocks.summaries).toHaveBeenCalledTimes(list ? 1 : 0);
    expect(mocks.details).toHaveBeenCalledTimes(detail ? 1 : 0);
    expect(markup.includes("Return Since Start")).toBe(detail);
    expect(markup).toContain("Gain/Loss");
    expect(mocks.gainLoss).toHaveBeenCalledTimes(1);
  },
);

it("defaults both features to disabled without a provider", () => {
  const markup = renderToStaticMarkup(<Views />);
  expect(markup).not.toContain("Return Since Start");
  expect(mocks.summaries).not.toHaveBeenCalled();
  expect(mocks.details).not.toHaveBeenCalled();
  expect(mocks.gainLoss).toHaveBeenCalledTimes(1);
});

it("does not load list returns for categories even when enabled", () => {
  mocks.isEquityTab = true;
  renderToStaticMarkup(
    <ReturnFeatureFlagsProvider
      flags={{
        accountsListReturnEnabled: true,
        accountDetailReturnEnabled: false,
      }}
    >
      <ListRequests />
    </ReturnFeatureFlagsProvider>,
  );
  expect(mocks.summaries).not.toHaveBeenCalled();
});
