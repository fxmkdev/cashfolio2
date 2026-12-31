import { subscribe } from "node:diagnostics_channel";
import type { IncomingMessage } from "node:http";
import { getHeapStatistics } from "node:v8";
import { http, HttpResponse } from "msw/http";

// E2E-only. The parent runs one browser navigation at a time. Report the
// OS high-water mark after serialization, without exposing URLs or payloads.
export function monitorPeriodReads() {
  let attempts = 0;
  subscribe("http.server.response.finish", (event) => {
    const { request } = event as { request: IncomingMessage };
    const transport = request.url?.includes("/_serverFn/");
    process.send?.({
      type: "memory",
      peakKiB: process.resourceUsage().maxRSS,
      heapLimit: getHeapStatistics().heap_size_limit,
      attempts: transport ? attempts : 0,
    });
    if (transport) attempts = 0;
  });

  // Exercise single-day fallback for all three providers. Retain realistic
  // decimal lengths in both the parsed responses and saved checkpoints.
  return http.get(
    /^https:\/\/api\.(currencylayer|coinlayer|marketstack)\.com\//,
    ({ request }) => {
      attempts++;
      const url = new URL(request.url);
      const path = url.pathname;
      if (path === "/timeframe" || path === "/v2/eod")
        return HttpResponse.json({ success: false, error: { code: 105 } });
      const fx = url.hostname === "api.currencylayer.com";
      const codes = url.searchParams
        .get(fx ? "currencies" : "symbols")!
        .split(",");
      const date = fx ? url.searchParams.get("date")! : path.split("/").at(-1)!;
      const day = Number(date.slice(-2));
      if (url.hostname === "api.marketstack.com") {
        const data = codes.map((symbol) => ({
          symbol,
          date,
          price_currency: "USD",
          close: ((symbol === "AAPL" ? 1987354 : 4273298) + day) / 10000,
        }));
        return HttpResponse.json({
          data,
          pagination: { count: data.length, total: data.length, offset: 0 },
        });
      }
      const row = Object.fromEntries(
        codes.map((code) => [
          fx ? "USD" + code : code,
          fx ? (894763 + day) / 1000000 : (9374223841562 + day) / 100000000,
        ]),
      );
      return HttpResponse.json({
        success: true,
        [fx ? "source" : "target"]: "USD",
        [fx ? "quotes" : "rates"]: row,
      });
    },
  );
}
