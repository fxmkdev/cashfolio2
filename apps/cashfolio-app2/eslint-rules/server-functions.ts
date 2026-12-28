import { findVariable } from "@typescript-eslint/utils/ast-utils";
import type { TSESLint, TSESTree } from "@typescript-eslint/utils";

function keyName(key: TSESTree.Node, computed: boolean) {
  if (!computed && key.type === "Identifier") return key.name;
  if (key.type === "Literal" && typeof key.value === "string") return key.value;
  return "";
}

export function memberName(node: TSESTree.MemberExpression) {
  return keyName(node.property, node.computed);
}

function definition(source: TSESLint.SourceCode, id: TSESTree.Identifier) {
  return findVariable(source.getScope(id), id)?.defs[0]?.node;
}

export function serverFactory(
  source: TSESLint.SourceCode,
  callee: TSESTree.Node,
) {
  const id = callee.type === "MemberExpression" ? callee.object : callee;
  if (id.type !== "Identifier") return;
  const binding = definition(source, id);
  let name: string;
  if (binding?.type === "ImportSpecifier" && callee === id)
    name = keyName(binding.imported, false);
  else if (
    binding?.type === "ImportNamespaceSpecifier" &&
    callee.type === "MemberExpression"
  )
    name = memberName(callee);
  else return;
  if (
    binding.parent.source?.value === "@tanstack/react-start" &&
    (name === "createServerFn" || name === "createServerOnlyFn")
  )
    return name;
}

export function unwrap(node: TSESTree.Node | undefined) {
  while (
    node?.type === "TSAsExpression" ||
    node?.type === "TSNonNullExpression" ||
    node?.type === "TSTypeAssertion" ||
    node?.type === "TSSatisfiesExpression"
  )
    node = node.expression;
  return node;
}

function localFunction(
  source: TSESLint.SourceCode,
  node: TSESTree.Node | undefined,
) {
  node = unwrap(node);
  if (node?.type === "Identifier") {
    const binding = definition(source, node);
    node =
      binding?.type === "VariableDeclarator"
        ? unwrap(binding.init ?? undefined)
        : binding;
  }
  if (
    node?.type === "CallExpression" &&
    serverFactory(source, node.callee) === "createServerOnlyFn"
  )
    node = node.arguments[0];
  if (
    node?.type === "ArrowFunctionExpression" ||
    node?.type === "FunctionExpression" ||
    node?.type === "FunctionDeclaration"
  )
    return node;
}

function missingOrIdentity(
  source: TSESLint.SourceCode,
  node: TSESTree.Node | undefined,
) {
  node = unwrap(node);
  if (
    !node ||
    node.type === "Literal" ||
    (node.type === "Identifier" && node.name === "undefined")
  )
    return true;
  const fn = localFunction(source, node);
  if (!fn) return false;
  const first = fn.params[0];
  const input = first?.type === "AssignmentPattern" ? first.left : first;
  if (input?.type !== "Identifier") return false;
  let result: TSESTree.Node = fn.body;
  if (result.type === "BlockStatement") {
    const [statement] = result.body;
    if (
      result.body.length !== 1 ||
      statement.type !== "ReturnStatement" ||
      !statement.argument
    )
      return false;
    result = statement.argument;
  }
  let value = unwrap(result);
  if (
    value?.type === "ObjectExpression" &&
    value.properties.length === 1 &&
    value.properties[0].type === "SpreadElement"
  )
    value = unwrap(value.properties[0].argument);
  return value?.type === "Identifier" && value.name === input.name;
}

function isPost(options: TSESTree.Node | undefined) {
  options = unwrap(options);
  return (
    options?.type === "ObjectExpression" &&
    options.properties.some((prop) => {
      if (
        prop.type !== "Property" ||
        keyName(prop.key, prop.computed) !== "method"
      )
        return false;
      const value = unwrap(prop.value);
      return value?.type === "Literal" && value.value === "POST";
    })
  );
}

function selectsData(pattern: TSESTree.ObjectPattern) {
  return pattern.properties.some(
    (prop) =>
      prop.type === "RestElement" ||
      keyName(prop.key, prop.computed) === "data",
  );
}

function takesData(
  source: TSESLint.SourceCode,
  handler: TSESTree.Node | undefined,
) {
  const fn = localFunction(source, handler);
  if (!fn) return true;
  const param = fn.params[0];
  if (!param) return false;
  if (param.type === "ObjectPattern") return selectsData(param);
  if (param.type !== "Identifier") return true;
  return source.getDeclaredVariables(fn).some(
    (variable) =>
      variable.name === param.name &&
      variable.references.some(({ identifier }) => {
        const parent = identifier.parent;
        if (
          parent.type === "VariableDeclarator" &&
          parent.id.type === "ObjectPattern"
        )
          return selectsData(parent.id);
        return (
          parent.type !== "MemberExpression" || memberName(parent) === "data"
        );
      }),
  );
}

export function isUnvalidatedRead(
  source: TSESLint.SourceCode,
  factory: TSESTree.CallExpression,
) {
  if (isPost(factory.arguments[0])) return false;
  let call = factory;
  let validated = false;
  while (
    call.parent.type === "MemberExpression" &&
    call.parent.parent.type === "CallExpression"
  ) {
    const method = memberName(call.parent);
    call = call.parent.parent;
    const arg = call.arguments[0];
    if (method === "validator" || method === "inputValidator")
      validated = !missingOrIdentity(source, arg);
    if (method === "handler") return !validated && takesData(source, arg);
  }
  return false;
}
