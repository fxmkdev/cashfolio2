import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint({
  cwd: fileURLToPath(new URL("../", import.meta.url)),
});
async function messages(code: string, filePath = "src/server/example.ts") {
  const [result] = await eslint.lintText(code, { filePath });
  expect(result.fatalErrorCount).toBe(0);
  return result.messages
    .filter((message) => message.ruleId === "cashfolio/server-boundaries")
    .map((message) => message.messageId);
}

const named =
  'import { createServerFn as rpc, createServerOnlyFn } from "@tanstack/react-start";';
const namespace = 'import * as start from "@tanstack/react-start";';

describe("database operation filenames", () => {
  it.each([
    'import { prisma as db } from "@/prisma.server"; db.account.findUnique({});',
    'import * as db from "../prisma.server.ts"; load(db.prisma);',
    'const { prisma } = await import("@/prisma.server"); readBookRevision(prisma, id);',
    'export { prisma } from "@/prisma.server";',
    'export * from "../prisma.server";',
    'import "../prisma.server";',
    'const db = require("@/prisma.server");',
    'import db = require("@/prisma.server");',
    "tx.booking!.findMany();",
    '(db.booking as BookReadClient["booking"]).findMany();',
    "tx.account.delete({where: {id}});",
    "function bulk(injected: Prisma.TransactionClient) { return injected.booking.updateMany({}); }",
    "function read(client: BookReadClient) { return client.accountGroup.groupBy({}); }",
    'ctx.db["transaction"].deleteMany({});',
    "tx.accountBook.findUniqueOrThrow({});",
    "client.$transaction(work);",
    "await tx.$executeRaw`UPDATE example`;",
    "db.$queryRawUnsafe(query);",
  ])("requires .server.ts for %s", async (code) => {
    expect(await messages(code)).toEqual(["databaseOperation"]);
    expect(await messages(code, "src/server/operations.server.ts")).toEqual([]);
  });
  it.each([
    [
      'type Queries = Pick<Prisma.TransactionClient["booking"], "findMany">;',
      "src/server/client.ts",
    ],
    ["const update = () => state.rows.updateMany({});", "src/server/pure.ts"],
    [
      'const seen = {account: new Set(ids)}; seen.account.delete("");',
      "src/shared/accounts/unique.ts",
    ],
    ['export {type prisma} from "@/prisma.server";', "src/server/types.ts"],
    ['export type * from "@/prisma.server";', "src/server/types.ts"],
    [
      'type Client = typeof import("@/prisma.server").prisma;',
      "src/server/types.ts",
    ],
    ['import type db = require("@/prisma.server");', "src/server/types.ts"],
    ['import "../prisma.server";', "src/server/example.test-support.ts"],
    [
      named + 'rpc().handler(() => import("@/prisma.server"));',
      "src/server/accounts.ts",
    ],
    [
      'import { type prisma } from "@/prisma.server"; type Db = typeof prisma;',
      "src/server/client.ts",
    ],
    ["tx.account.findMany();", "src/server/example.test-support.ts"],
    ["tx.account.findMany();", "src/staging-seed/writer.ts"],
    [
      named + "rpc().handler(() => prisma.account.findMany());",
      "src/server/accounts.ts",
    ],
    [
      namespace + "start.createServerOnlyFn(() => db.account.count());",
      "src/server/helper.ts",
    ],
  ])("permits %s in %s", async (code, file) => {
    expect(await messages(code, file)).toEqual([]);
  });
  it("does not exempt unrelated factories", async () => {
    expect(
      await messages(
        'import {createServerFn} from "other"; createServerFn(); tx.booking.findMany();',
      ),
    ).toEqual(["databaseOperation"]);
  });
});

describe("read request validation", () => {
  it.each([
    named + 'rpc({ method: "GET" }).handler(({ data: input }) => input);',
    named + "rpc().handler(ctx => ctx.data);",
    named +
      "rpc().validator((data: {period?: string} = {}) => data).handler(({data}) => data.period);",
    namespace +
      "start.createServerFn().validator((data = {}) => ({...data})).handler(load);",
    named +
      "rpc().handler(ctx => { const {data: value} = ctx; return value; });",
    named + 'rpc({method: "GET" as const} as const).handler(({data}) => data);',
    named + "rpc().validator(undefined).handler(({data}) => data);",
    named +
      "rpc().validator(((data: Input) => data) satisfies Validator).handler(load);",
    named + "rpc().validator((data: Input) => ({ ...data })).handler(load);",
    namespace +
      "start.createServerFn({}).middleware([m]).handler(({data}) => data);",
    named +
      "rpc().validator((data: Request) => data).handler(({data}) => data);",
    named +
      "rpc().validator(function(x) { return x as Request; }).handler(read);",
    named +
      "const pass = (x: unknown) => x!; rpc().validator(pass).handler(read);",
    named +
      "function pass(x) { return x; } rpc().inputValidator(pass).handler(read);",
    named + "const load = ({data}) => data; rpc().handler(load);",
  ])("rejects %s", async (code) => {
    expect(await messages(code)).toEqual(["unvalidatedRead"]);
  });
  it.each([
    named + "rpc().handler(() => getUser());",
    named + "rpc().handler(({context}) => context);",
    named + "rpc().handler(ctx => ctx.context);",
    named + "rpc().handler(ctx => { const {context} = ctx; return context; });",
    named +
      'rpc({method: "POST" as const} as const).handler(({data}) => data);',
    named + "rpc().validator((data: Input = {}) => parse(data)).handler(load);",
    named +
      "const read = createServerOnlyFn(async () => getUser()); rpc().handler(read);",
    named + "rpc().validator(readAccountInput).handler(({data}) => data);",
    namespace +
      "start.createServerFn().validator((data: Input) => parse(data)).handler(load);",
    named +
      "rpc().validator(data => { assertValid(data); return data; }).handler(load);",
    named + 'rpc({method: "POST"}).handler(({data}) => data);',
    "other.createServerFn().handler(({data}) => data);",
  ])("permits %s", async (code) => {
    expect(await messages(code)).toEqual([]);
  });
  it("permits mocks in test support", async () => {
    expect(
      await messages(
        named + "rpc().handler(({data}) => data);",
        "src/server/rpc.test-support.ts",
      ),
    ).toEqual([]);
  });
});
