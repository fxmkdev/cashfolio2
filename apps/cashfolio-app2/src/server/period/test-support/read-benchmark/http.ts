import { vi } from "vitest";
import { Temporal } from "../../../../shared/temporal";

export const mode =
  process.env.PERIOD_READ_PROVIDER === "restricted" ? "restricted" : "range";
export const calls = { ranges: 0, pages: 0, restrictions: 0, singles: 0 };
const seen = new Set<string>();
let serial = 0;
export function resetProviders() {
  serial++;
  seen.clear();
  // A new fingerprint also resets the in-process capability cache.
  for (const provider of ["CURRENCYLAYER", "COINLAYER", "MARKETSTACK"])
    vi.stubEnv(`${provider}_API_KEY`, `fixture-${serial}`);
}

// Never delegate to the network, even for unexpected URLs.
export function fixtureResponse(input: string) {
  const { hostname, pathname, searchParams: params } = new URL(input);
  if (
    ![
      "api.marketstack.com",
      "api.currencylayer.com",
      "api.coinlayer.com",
    ].includes(hostname) ||
    params.get("access_key") !== `fixture-${serial}`
  )
    throw new Error("Unexpected benchmark request.");
  const stock = hostname === "api.marketstack.com";
  const fiat = hostname === "api.currencylayer.com";
  const range = pathname === "/timeframe" || pathname === "/v2/eod";
  const offset = Number(params.get("offset") ?? 0);
  if (seen.has(input)) throw new Error("Repeated provider call.");
  seen.add(input);
  if (range && mode === "restricted") {
    calls.restrictions++;
    return Response.json({ success: false, error: { code: 105 } });
  }
  if (range && offset) calls.pages++;
  else if (range) calls.ranges++;
  else calls.singles++;
  const day = fiat ? params.get("date") : pathname.split("/").at(-1);
  const from = range ? params.get(stock ? "date_from" : "start_date") : day;
  const to = range ? params.get(stock ? "date_to" : "end_date") : day;
  const code = params.get(fiat ? "currencies" : "symbols");
  if (!from || !to || !code) throw new Error("Invalid benchmark request.");
  const dates: string[] = [];
  for (
    let d = Temporal.PlainDate.from(from);
    d.toString() <= to;
    d = d.add({ days: 1 })
  )
    dates.push(d.toString());
  if (!dates.length || dates.length > 365) throw new Error("Invalid window.");
  if (stock) {
    // Exercise pagination even when the requested limit is larger.
    const data = dates
      .slice(offset, offset + 200)
      .map((date) => ({ symbol: code, date, close: 1, price_currency: "USD" }));
    return Response.json({
      data,
      pagination: { offset, count: data.length, total: dates.length },
    });
  }
  const row = { [fiat ? "USD" + code : code]: 1 };
  return Response.json({
    success: true,
    [fiat ? "source" : "target"]: "USD",
    ...(range && { timeframe: true, start_date: from, end_date: to }),
    [fiat ? "quotes" : "rates"]: range
      ? Object.fromEntries(dates.map((date) => [date, row]))
      : row,
  });
}
