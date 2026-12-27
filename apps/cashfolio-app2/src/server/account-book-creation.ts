import { createServerFn } from "@tanstack/react-start";
import {
  checkAccountBookNameLength,
  type AccountBookNameError,
} from "@/shared/accounts/account-book-creation";
import { assertRecord } from "./input-validation";
import { prisma } from "../prisma.server";
import { ensureSameOriginRequestFromServerContext } from "../security/same-origin.server";
import { startOfUtcDay } from "../shared/date";
import { ensureUser } from "../users/functions.server";
import { validateCreateAccountBookInput } from "./account-book-validation";

type CreatedAccountBook = {
  id: string;
  name: string;
  referenceCurrency: string;
  startDate: string;
};

type AccountBookRecord = {
  id: string;
  name: string;
  referenceCurrency: string;
  startDate: Date;
};

function toCreatedAccountBook(record: AccountBookRecord): CreatedAccountBook {
  return {
    id: record.id,
    name: record.name,
    referenceCurrency: record.referenceCurrency.toUpperCase(),
    startDate: startOfUtcDay(record.startDate).toISOString(),
  };
}

export const createAccountBook = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    assertRecord(input);
    if (typeof input.name === "string") {
      const error = checkAccountBookNameLength(input.name);
      if (error) return error;
    }
    return validateCreateAccountBookInput(input);
  })
  .handler(
    async ({ data }): Promise<CreatedAccountBook | AccountBookNameError> => {
      ensureSameOriginRequestFromServerContext();

      const user = await ensureUser();
      if ("code" in data) return data;
      const { name, referenceCurrency, startDate } = data;

      const created = await prisma.$transaction(async (tx) => {
        return tx.accountBook.create({
          data: {
            name,
            referenceCurrency,
            startDate,
            userLinks: {
              create: {
                userId: user.id,
                role: "OWNER",
              },
            },
          },
          select: {
            id: true,
            name: true,
            referenceCurrency: true,
            startDate: true,
          },
        });
      });

      return toCreatedAccountBook(created);
    },
  );
