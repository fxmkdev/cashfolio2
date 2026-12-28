import { startReadBudget } from "../../resource-context.server";
import { toNumericMoney } from "../../money-boundary";
import { createServerFn } from "@tanstack/react-start";
import { readPeriodInput } from "../period-input-validation";
import type { PeriodReadRequest } from "../../read-input-validation";
import { type OpeningBalanceNetWorthResult } from "./period-opening-balance-net-worth.types";

export const getOpeningBalanceNetWorthForPeriod = createServerFn({
  method: "GET",
})
  .validator((data: PeriodReadRequest) => readPeriodInput(data))
  .handler(async ({ data }): Promise<OpeningBalanceNetWorthResult> => {
    const [
      { ensureAuthorizedForAccountBookId },
      { loadOpeningBalanceNetWorthForPeriod },
    ] = await Promise.all([
      import("../../../account-books/functions.server"),
      import("./period-opening-balance-net-worth.server"),
    ]);

    await ensureAuthorizedForAccountBookId(data.accountBookId);
    startReadBudget();

    return toNumericMoney(await loadOpeningBalanceNetWorthForPeriod(data));
  });
