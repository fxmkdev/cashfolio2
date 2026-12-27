import type { PerformanceCode } from "../../../shared/reporting/performance-diagnostic";
export class ReturnCalculationError extends Error {
  constructor(
    readonly code: PerformanceCode,
    message: string,
  ) {
    super(message);
  }
}
