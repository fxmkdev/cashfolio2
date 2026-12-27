import { describe, expect, it } from "vitest";
import { toMoney } from "../../../shared/money";
import { isAccountGainLossCacheData } from "./cache-data";

function createData() {
  return {
    referenceCurrency: "CHF",
    startDate: "2026-01-01T00:00:00.000Z",
    asOfDate: "2026-05-11T00:00:00.000Z",
    accounts: [
      {
        id: "a",
        type: "BALANCE",
        isActive: true,
        groupId: null,
        result: {
          applicable: true,
          summary: {
            realizedGainLoss: toMoney("0.1"),
            unrealizedGainLoss: null,
            totalGainLoss: null,
          },
          diagnostics: [
            { date: "2026-05-11T00:00:00.000Z", code: "unavailable" },
          ],
        },
      },
    ],
    groups: [{ id: "g", type: "EQUITY", parentGroupId: null, isActive: true }],
  };
}

describe("account G/L cache payload validation", () => {
  it("accepts finite Decimal values, null components, diagnostics, and empty books", () => {
    expect(isAccountGainLossCacheData(createData())).toBe(true);
    expect(
      isAccountGainLossCacheData({ ...createData(), accounts: [], groups: [] }),
    ).toBe(true);
  });
  it.each([
    null,
    { referenceCurrency: null },
    { startDate: "invalid" },
    { asOfDate: null },
    { accounts: null },
    { groups: [{ id: "g", type: "BALANCE", parentGroupId: null }] },
    { accounts: [null] },
    { accounts: [{ ...createData().accounts[0], id: null }] },
    { accounts: [{ ...createData().accounts[0], type: "EQUITY" }] },
    { accounts: [{ ...createData().accounts[0], isActive: null }] },
    { accounts: [{ ...createData().accounts[0], groupId: 1 }] },
    { accounts: [{ ...createData().accounts[0], result: null }] },
    {
      accounts: [
        { ...createData().accounts[0], result: { applicable: "yes" } },
      ],
    },
    {
      accounts: [
        {
          ...createData().accounts[0],
          result: { ...createData().accounts[0]!.result, summary: null },
        },
      ],
    },
    ...["realizedGainLoss", "unrealizedGainLoss", "totalGainLoss"].map(
      (field) => ({
        accounts: [
          {
            ...createData().accounts[0],
            result: {
              ...createData().accounts[0]!.result,
              summary: {
                ...createData().accounts[0]!.result.summary,
                [field]: 1,
              },
            },
          },
        ],
      }),
    ),
    {
      accounts: [
        {
          ...createData().accounts[0],
          result: { ...createData().accounts[0]!.result, diagnostics: null },
        },
      ],
    },
    ...[
      null,
      { date: "invalid", code: "unavailable" },
      { date: "2026-01-01", message: "Unavailable" },
      { date: "2026-01-01", code: "bogus" },
      { date: "2026-01-01", message: null },
    ].map((diagnostic) => ({
      accounts: [
        {
          ...createData().accounts[0],
          result: {
            ...createData().accounts[0]!.result,
            diagnostics: [diagnostic],
          },
        },
      ],
    })),
    { groups: null },
    { groups: [null] },
    { groups: [{ ...createData().groups[0], id: null }] },
    { groups: [{ ...createData().groups[0], type: "INVALID" }] },
    { groups: [{ ...createData().groups[0], parentGroupId: 1 }] },
  ])("rejects malformed payload %#", (override) => {
    expect(
      isAccountGainLossCacheData(
        override === null ? null : { ...createData(), ...override },
      ),
    ).toBe(false);
  });
});
