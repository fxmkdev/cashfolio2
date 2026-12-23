import { expect } from "vitest";
import type { PrismaClient } from "../../../.prisma-client/client";
import {
  AccountType,
  EquityAccountSubtype,
  Unit,
} from "../../../.prisma-client/enums";
import type { PeriodBaseDataSnapshot } from "./period-base-data-loader.server";

async function historyMetrics({ data: baseData }: PeriodBaseDataSnapshot) {
  const { loadHistoryPointValuations } =
    await import("../history/period-history-point-metrics-valuation.server");
  const { assembleHistoryPointMetrics } =
    await import("../history/period-history-point-metrics-assembly.server");
  const valuations = await loadHistoryPointValuations({ baseData });
  const total = assembleHistoryPointMetrics({ baseData, valuations });
  const scopes = [];
  for (const metric of [
    "cashFlow",
    "income",
    "expenses",
    "gainsLosses",
    "netWorth",
  ] as const) {
    const options = total.metrics.scopeOptions[metric];
    const scope =
      metric === "netWorth"
        ? (`account:${baseData.baseAssetLiabilityAccounts[0].id}` as const)
        : options[0]?.value;
    if (scope)
      scopes.push(
        assembleHistoryPointMetrics({
          baseData,
          valuations,
          metricScopeFilter: { metric, scope },
        }).metrics.scopedMetricValue,
      );
  }
  return { total, scopes };
}

// SQL GROUP BY leaves balance row order unspecified.
function normalized({ data, revision }: PeriodBaseDataSnapshot) {
  const sort = (rows: typeof data.initialHoldingBalances) =>
    rows.toSorted((a, b) => a.accountId.localeCompare(b.accountId));
  return {
    revision,
    ...data,
    initialHoldingBalances: sort(data.initialHoldingBalances),
    endOfPeriodRawBalances: sort(data.endOfPeriodRawBalances),
  };
}

export async function expectPeriodParity(
  batched: PeriodBaseDataSnapshot,
  single: PeriodBaseDataSnapshot,
) {
  expect(normalized(batched)).toEqual(normalized(single));
  expect(await historyMetrics(batched)).toEqual(await historyMetrics(single));
}

export async function seedMonthlyHistory(writer: PrismaClient, bookId: string) {
  await writer.account.update({
    where: { id_accountBookId: { id: "cash", accountBookId: bookId } },
    data: { currency: "USD" },
  });
  await writer.account.create({
    data: {
      id: "opening",
      name: "Opening",
      accountBookId: bookId,
      type: AccountType.EQUITY,
      equityAccountSubtype: EquityAccountSubtype.OPENING_BALANCES,
    },
  });
  const gain = await writer.account.findFirstOrThrow({
    where: {
      accountBookId: bookId,
      equityAccountSubtype: EquityAccountSubtype.GAIN_LOSS,
    },
    select: { id: true },
  });
  const large = "123456789012345678901234567890.123456789012345678901234567890";
  const rows = [
    ["start", "opening", "2025-12-31", "2025-12-31", large],
    [
      "early",
      "income",
      "2026-01-31",
      "2026-02-01",
      "0.000000000000000000000000000001",
    ],
    ["late", "income", "2026-02-01", "2026-01-01", "-" + large],
    ["gain", gain.id, "2026-04-30", "2026-04-30", "2"],
    ["span", "income", "2026-05-01", "2025-12-31", "7"],
    ["pending", "income", "2026-04-30", "2026-05-01", "5"],
  ];
  for (const [id, accountId, cashDate, otherDate, value] of rows) {
    await writer.transaction.create({
      data: {
        id,
        accountBookId: bookId,
        description: id,
        bookings: {
          create: [
            { accountId: "cash", date: new Date(cashDate), value },
            {
              accountId,
              date: new Date(otherDate),
              value: value.startsWith("-") ? value.slice(1) : "-" + value,
            },
          ].map((leg, index) => ({
            ...leg,
            id: id + index,
            description: "",
            unit: Unit.CURRENCY,
            currency: "USD",
          })),
        },
      },
    });
  }
}
