import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { TSESLint, TSESTree } from "@typescript-eslint/utils";
import {
  dependencyVisitors,
  isTestSupport,
  isWithin,
  localImportTarget,
} from "./import-paths.ts";
import {
  isUnvalidatedRead,
  serverFactory,
  memberName,
  unwrap,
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

function databaseOperation(
  node: TSESTree.CallExpression | TSESTree.TaggedTemplateExpression,
) {
  const callee = unwrap(
    node.type === "CallExpression" ? node.callee : node.tag,
  );
  if (callee?.type !== "MemberExpression") return false;
  const method = memberName(callee);
  if (/^\$(?:transaction|(?:query|execute)Raw(?:Unsafe|Typed)?)$/.test(method))
    return true;
  // Set/Map.delete(key) can share the model name, but Prisma needs an options object.
  if (
    method === "delete" &&
    node.type === "CallExpression" &&
    unwrap(node.arguments[0])?.type === "Literal"
  )
    return false;
  const delegate = unwrap(callee.object);
  return (
    operations.test(method) &&
    delegate?.type === "MemberExpression" &&
    delegates.has(memberName(delegate))
  );
}

function runtimeDependency(node: TSESTree.Node) {
  const parent = node.parent;
  switch (parent?.type) {
    case "ImportDeclaration":
      return (
        parent.importKind !== "type" &&
        (!parent.specifiers.length ||
          parent.specifiers.some(
            (part) =>
              part.type !== "ImportSpecifier" || part.importKind !== "type",
          ))
      );
    case "ExportNamedDeclaration":
      return (
        parent.exportKind !== "type" &&
        (!parent.specifiers.length ||
          parent.specifiers.some((part) => part.exportKind !== "type"))
      );
    case "ExportAllDeclaration":
      return parent.exportKind !== "type";
    case "TSExternalModuleReference":
      return (
        parent.parent.type === "TSImportEqualsDeclaration" &&
        parent.parent.importKind !== "type"
      );
    case "ImportExpression":
    case "CallExpression":
      return true;
    default:
      return false;
  }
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
    const prisma = resolve(sourceRoot, "prisma.server");
    const dependencies = dependencyVisitors((specifier, node) => {
      if (!checkFilename || operation || !runtimeDependency(node)) return;
      const target = localImportTarget(sourceRoot, filename, specifier);
      if (target?.replace(/\.[cm]?[jt]s$/, "") === prisma) operation = node;
    });
    return {
      ...dependencies,
      CallExpression(node) {
        dependencies.CallExpression?.(node);
        if (!operation && checkFilename && databaseOperation(node))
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
        if (!operation && checkFilename && databaseOperation(node))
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
