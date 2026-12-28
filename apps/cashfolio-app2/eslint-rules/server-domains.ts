import { relative, sep } from "node:path";

function domain(server: string, file: string) {
  const root = relative(server, file)
    .split(sep)[0]
    .replace(/\.[cm]?[jt]sx?$/, "")
    .replace(/\.server$/, "");
  if (root === "book-cache") return root;
  if (root.startsWith("account-")) return "accounts";
  return root.split("-")[0];
}

// Period composes the other domains. Reusable engines and cache infrastructure
// must not depend on the features that consume them, even through RPC facades.
export function violatesDomainOwnership(
  server: string,
  file: string,
  target: string,
) {
  const owner = domain(server, file);
  const dependency = domain(server, target);
  const features = ["accounts", "transactions", "ledger"];
  if (["holdings", "valuation", "book-cache"].includes(owner))
    return dependency === "period" || features.includes(dependency);
  return features.includes(owner) && dependency === "period";
}
