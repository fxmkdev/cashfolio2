/** Request identity survives rerenders; changing scope invalidates every old load. */
export function createLatestTransactionRequest() {
  let scope: string | undefined;
  let current: object | undefined;
  let scopeToken = {};
  return {
    setScope(next: string) {
      if (scope !== next) {
        scope = next;
        current = undefined;
        scopeToken = {};
      }
      return scopeToken;
    },
    hasScope(token: object) {
      return token === scopeToken;
    },
    cancel() {
      current = undefined;
    },
    async load<T>(
      load: () => Promise<T>,
      accept: (value: T) => void,
      reject?: () => void,
    ): Promise<void> {
      const token = {};
      current = token;
      let result: T;
      try {
        result = await load();
      } catch (error) {
        if (current === token) {
          reject?.();
          throw error;
        }
        return;
      }
      if (current === token) accept(result);
    },
  };
}
