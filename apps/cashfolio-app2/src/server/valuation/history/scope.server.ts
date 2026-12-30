import { AsyncLocalStorage } from "node:async_hooks";
import type { createPriceWork } from "./probe.server";

// Scope the raw provider strategy to an authorized reader. Keep the Decimal
// conversion, missing quotes and FIFO pipelines independent of transport.
export const priceWork = new AsyncLocalStorage<
  ReturnType<typeof createPriceWork>
>();
