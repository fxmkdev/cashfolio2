import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { TSESLint, TSESTree } from "@typescript-eslint/utils";
import { isTestSupport, isWithin, localImportTarget } from "./import-paths.ts";
import {
  isUnvalidatedRead,
  serverFactory,
  memberName,
} from "./server-functions.ts";

type Options = [{ sourceRoot: string }];
type MessageIds = "databaseOperation" | "unvalidatedRead";

// Match delegate names independently of the client binding or its type.
// Read the checked-in schema so lint works before Prisma generation.
const schema = readFileSync(
  new URL("../prisma/schema.prisma", import.meta.url),
  "utf8",
);
const delegates = new Set(
  Array.from(
    schema.matchAll(/^\s*model\s+(\w+)\s*\{/gm),
    ([, model]) => model[0].toLowerCase() + model.slice(1),
  ),
);
const operations =
  /^(?:find(?:Unique|First)(?:OrThrow)?|findMany|(?:create|update)(?:Many(?:AndReturn)?)?|delete(?:Many)?|upsert|count|aggregate|groupBy)$/;

function databaseOperation(callee: TSESTree.Node) {
  if (callee.type !== "MemberExpression") return false;
  const method = memberName(callee);
  if (/^\$(?:transaction|(?:query|execute)Raw(?:Unsafe|Typed)?)$/.test(method))
    return true;
  return (
    operations.test(method) &&
    callee.object.type === "MemberExpression" &&
    delegates.has(memberName(callee.object))
  );
}

function importsPrisma(
  node: TSESTree.ImportDeclaration,
  sourceRoot: string,
  filename: string,
) {
  if (
    node.importKind === "type" ||
    !node.specifiers.some(
      (part) => part.type !== "ImportSpecifier" || part.importKind !== "type",
    )
  )
    return false;
  const target = localImportTarget(sourceRoot, filename, node.source.value);
  return (
    target?.replace(/\.[jt]s$/, "") === resolve(sourceRoot, "prisma.server")
  );
}

const serverBoundaries: TSESLint.RuleModule<MessageIds, Options> = {
  meta: {
    type: "problem",
    schema: [
      {
        type: "object",
        properties: { sourceRoot: { type: "string" } },
        required: ["sourceRoot"],
        additionalProperties: false,
      },
    ],
    messages: {
      databaseOperation:
        "Move Prisma operations to a .server.ts module, including operations on injected clients.",
      unvalidatedRead:
        "Validate GET request data with a runtime reader before passing it to the handler.",
    },
  },
  create(context) {
    const { sourceRoot } = context.options[0];
    const filename = resolve(context.filename);
    if (isTestSupport(filename, sourceRoot)) return {};
    const checkFilename =
      !filename.endsWith(".server.ts") &&
      !["provider-usage-cleanup", "staging-seed"].some((owner) =>
        isWithin(filename, resolve(sourceRoot, owner)),
      );
    let definesRpc = false;
    let operation: TSESTree.Node | undefined;
    return {
      ImportDeclaration(node) {
        if (checkFilename && importsPrisma(node, sourceRoot, filename))
          operation ??= node;
      },
      CallExpression(node) {
        if (!operation && checkFilename && databaseOperation(node.callee))
          operation = node;
        const factory = serverFactory(context.sourceCode, node.callee);
        if (!factory) return;
        definesRpc = true;
        if (
          factory === "createServerFn" &&
          isUnvalidatedRead(context.sourceCode, node)
        )
          context.report({ node, messageId: "unvalidatedRead" });
      },
      TaggedTemplateExpression(node) {
        if (!operation && checkFilename && databaseOperation(node.tag))
          operation = node;
      },
      "Program:exit"() {
        if (operation && !definesRpc)
          context.report({ node: operation, messageId: "databaseOperation" });
      },
    };
  },
};

export default serverBoundaries;
