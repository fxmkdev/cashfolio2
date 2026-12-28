import type { TSESLint, TSESTree } from "@typescript-eslint/utils";

function nameOf(key: TSESTree.Node) {
  if (key.type === "Identifier" || key.type === "JSXIdentifier")
    return key.name;
  if (key.type === "Literal") return String(key.value);
}

function selectsTable(node: TSESTree.Node, table: RegExp): boolean {
  const parent = node.parent;
  switch (parent?.type) {
    case "AwaitExpression":
      return selectsTable(parent, table);
    case "JSXMemberExpression":
    case "MemberExpression":
      return table.test(nameOf(parent.property) ?? "");
    case "VariableDeclarator":
      if (parent.id.type === "ObjectPattern")
        return parent.id.properties.some(
          (prop) =>
            prop.type === "Property" && table.test(nameOf(prop.key) ?? ""),
        );
  }
  return false;
}

function namespaceUsesTable(
  source: TSESLint.SourceCode,
  declaration: TSESTree.Node,
  table: RegExp,
) {
  return source
    .getDeclaredVariables(declaration)
    .some((variable) =>
      variable.references.some((ref) => selectsTable(ref.identifier, table)),
    );
}

export function importsTable(
  source: TSESLint.SourceCode,
  specifier: string,
  node: TSESTree.Node,
  dataGrid: boolean,
): boolean {
  let table: RegExp;
  if (specifier === "@mantine/core")
    table = /^Table(?:Caption|Tbody|Td|Tfoot|Th|Thead|Tr|ScrollContainer)?$/;
  else if (specifier === "ag-grid-react" && !dataGrid) table = /^AgGridReact$/;
  else if (
    ["ag-grid-community", "ag-grid-enterprise"].includes(specifier) &&
    !dataGrid
  )
    table = /^createGrid$/;
  else return false;

  const declaration = node.parent;
  switch (declaration?.type) {
    case "ImportDeclaration":
      if (declaration.importKind === "type") return false;
      return declaration.specifiers.some((part) => {
        if (part.type === "ImportSpecifier")
          return (
            part.importKind !== "type" &&
            table.test(nameOf(part.imported) ?? "")
          );
        return namespaceUsesTable(source, part, table);
      });
    case "ExportNamedDeclaration":
      return (
        declaration.exportKind !== "type" &&
        declaration.specifiers.some(
          (part) =>
            part.exportKind !== "type" && table.test(nameOf(part.local) ?? ""),
        )
      );
    case "ExportAllDeclaration":
      return declaration.exportKind !== "type";
    case "TSExternalModuleReference":
      return (
        declaration.parent.type === "TSImportEqualsDeclaration" &&
        declaration.parent.importKind !== "type" &&
        namespaceUsesTable(source, declaration.parent, table)
      );
    case "CallExpression":
    case "ImportExpression": {
      const parent =
        declaration.parent.type === "AwaitExpression"
          ? declaration.parent.parent
          : declaration.parent;
      if (
        parent.type === "VariableDeclarator" &&
        parent.id.type === "Identifier"
      )
        return namespaceUsesTable(source, parent, table);
      return selectsTable(declaration, table);
    }
    default:
      return false;
  }
}
