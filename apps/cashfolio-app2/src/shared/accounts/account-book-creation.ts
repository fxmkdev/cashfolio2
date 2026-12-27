import { RESOURCE_LIMITS } from "../resources/resource-limits";

export type AccountBookNameError = {
  code: "accountBookNameTooLong";
  max: number;
};

export function checkAccountBookNameLength(
  name: string,
): AccountBookNameError | null {
  return name.trim().length > RESOURCE_LIMITS.name
    ? { code: "accountBookNameTooLong", max: RESOURCE_LIMITS.name }
    : null;
}
