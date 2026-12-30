export type ReadCursor = { continuation?: string };
export type PendingRead = { continuation: string };
export const MAX_STEPS = 128;

export function stepInput<T>(input: ReadCursor, validated: T) {
  const continuation = input.continuation;
  if (
    continuation !== undefined &&
    (typeof continuation !== "string" ||
      !/^[a-z][a-z0-9]{23}$/.test(continuation))
  )
    throw new Error("Invalid price continuation.");
  return { query: validated, continuation };
}

export function isPending(value: unknown): value is PendingRead {
  return !!value && typeof value === "object" && "continuation" in value;
}

// Each invocation must cross the server-function transport. Multi-year route
// loaders therefore run in the browser, including on direct navigation.
export function completeRead<Input, Result>(
  step: (args: {
    data: Input & ReadCursor;
    signal?: AbortSignal;
    fetch?: typeof fetch;
  }) => Promise<Result>,
) {
  return async (args: {
    data: Input;
    signal?: AbortSignal;
    fetch?: typeof fetch;
  }): Promise<Exclude<Result, PendingRead>> => {
    let continuation: string | undefined;
    for (let i = 0; i < MAX_STEPS; i++) {
      args.signal?.throwIfAborted();
      const result = await step({
        ...args,
        data: continuation
          ? { ...args.data, continuation }
          : (args.data as Input & ReadCursor),
      });
      if (!isPending(result)) return result as Exclude<Result, PendingRead>;
      continuation = result.continuation;
    }
    throw new Error("Price loading did not complete. Please try again.");
  };
}
