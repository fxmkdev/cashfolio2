import { startReadBudget } from "../../resource-context.server";
import { toNumericMoney } from "../../money-boundary";
import { createServerFn } from "@tanstack/react-start";
import { readPeriodInput } from "../period-input-validation";
import type { PeriodReadRequest } from "../../read-input-validation";
import { type PeriodEndNetWorthResult } from "./period-end-net-worth.types";

export const getPeriodEndNetWorth = createServerFn({
  method: "GET",
})
  .validator((data: PeriodReadRequest) => readPeriodInput(data))
  .handler(async ({ data }): Promise<PeriodEndNetWorthResult> => {
    const [{ ensureAuthorizedForAccountBookId }, { loadPeriodEndNetWorth }] =
      await Promise.all([
        import("../../../account-books/functions.server"),
        import("./period-end-net-worth.server"),
      ]);

    await ensureAuthorizedForAccountBookId(data.accountBookId);
    startReadBudget();

    return toNumericMoney(await loadPeriodEndNetWorth(data));
  });
