import { deferred } from "../../../test-support/deferred";
import { describe, expect, it, vi } from "vitest";
import { appRedis, useBenchmark } from "./environment";
import { expected, profiles, seed } from "./fixtures";
import { writer } from "../../base-data/period-database.test-support";

describe.runIf(process.env.PERIOD_READ_BENCHMARK === "1")(
  "Period reads",
  () => {
    useBenchmark();
    if (process.env.PERIOD_READ_PLANS === "1") {
      it("fresh and partial statistics", async () => {
        const { readers } = await import("./readers");
        // Keep auto-analysis from changing plans between the two measurements.
        // These tables exist only inside usePeriodDatabase's disposable database.
        await writer.$executeRaw`ALTER TABLE "Booking" SET (autovacuum_enabled=false)`;
        await writer.$executeRaw`ALTER TABLE "Transaction" SET (autovacuum_enabled=false)`;
        await writer.$executeRaw`ALTER TABLE "Account" SET (autovacuum_enabled=false)`;
        const fixture = await seed("fresh");
        for (const profile of ["fresh", "partial"] as const) {
          if (profile === "partial")
            await writer.$executeRaw`ANALYZE "Booking", "Transaction"`;
          const e = expected({ ...fixture, profile }, 3);
          await readers.fund(e);
          await readers.overview(e);
        }
      }, 240_000);
      return;
    }
    it("retains field expiry when the archive deadline is delayed and fails", async () => {
      const client = appRedis();
      const { getCachedRate, storeCachedRate } =
        await import("../../../valuation/cache.server");
      const { archiveSeriesKey } = await import("../../../valuation/keys");
      const key = archiveSeriesKey("delayed");
      const timestamp = Date.parse("2001-05-11");
      const published = deferred();
      const resume = deferred();
      const expire = vi
        .spyOn(client, "expire")
        .mockImplementationOnce(async () => {
          published.resolve();
          await resume.promise;
          throw new Error("Delayed EXPIRE failed");
        });
      const pending = storeCachedRate(key, timestamp, 62.25);
      try {
        await published.promise;
        expect(await client.pTTL(key)).toBe(-1);
        const ttl = await client.hpTTL(key, String(timestamp / 86_400_000));
        expect(ttl?.[0]).toBeGreaterThan(0);
        expect(ttl?.[0]).toBeLessThanOrEqual(86_400_000);
        expect(await getCachedRate(key, timestamp)).toEqual({
          timestamp,
          rate: 62.25,
        });
        await storeCachedRate(key, Date.parse("1994-11-02"), 29);
      } finally {
        resume.resolve();
        expire.mockRestore();
        await expect(pending).rejects.toThrow("Delayed EXPIRE failed");
      }
      expect(await client.pTTL(key)).toBeGreaterThan(0);
      expect(await getCachedRate(key, Date.parse("2015-01-01"))).toEqual({
        timestamp,
        rate: 62.25,
      });
    });
    it("retains concurrent archive samples and consumes checkpoints under the app ACL", async () => {
      const client = appRedis();
      const { getCachedRate, storeCachedRate } =
        await import("../../../valuation/cache.server");
      const { archiveSeriesKey } = await import("../../../valuation/keys");
      const { clearHistorySeries } =
        await import("../../../valuation/history/cache.server");
      const series = {
        key: "smoke",
        provider: "MARKETSTACK",
        code: "ABC",
        currency: "USD",
      } as const;
      const archive = archiveSeriesKey(series.key);
      const older = Date.parse("1999-11-17");
      const newer = Date.parse("2012-10-10");
      await Promise.all([
        storeCachedRate(archive, older, 71.5),
        storeCachedRate(archive, newer, 84),
      ]);
      const deadline = await client.pExpireTime(archive);
      expect(deadline).toBeGreaterThan(Date.now());
      expect(await client.pTTL(archive)).toBeLessThanOrEqual(86_400_000);
      await storeCachedRate(archive, newer, 79.125);
      expect(await client.pExpireTime(archive)).toBe(deadline);
      expect(await getCachedRate(archive, newer)).toEqual({
        timestamp: newer,
        rate: 79.125,
      });
      expect(await getCachedRate(archive, newer - 86_400_000)).toEqual({
        timestamp: older,
        rate: 71.5,
      });
      await clearHistorySeries(series);
      expect(await getCachedRate(archive, newer)).toBeNull();
      await client.set("checkpoint", "progress", { PX: 900_000 });
      expect(await client.getDel("checkpoint")).toBe("progress");
      expect(await client.getDel("checkpoint")).toBeNull();
    });
    it.each(["2027-01-01", "2027-01-02"])(
      "straddles both lifetime cutoffs on %s",
      async (day) => {
        const fixture = await seed("sparse", true, new Date(day));
        const complete = expected(fixture, "all-complete-years");
        const all = expected(fixture, "all-time");
        expect(complete.points.at(-1)?.end).toBe("2026-12-31");
        expect(all.points.at(-1)?.end).toBe(
          day === "2027-01-01" ? "2026-12-31" : "2027-01-01",
        );
        expect(
          complete.postings.length - complete.transactionIds.size * 2,
        ).toBe(0);
        expect(all.postings.length - all.transactionIds.size * 2).toBe(0);
      },
    );
    it.each(profiles)(
      "lifetime %s",
      async (profile) => {
        const { readers } = await import("./readers");
        const fixture = await seed(profile, true);
        for (const window of ["all-time", "all-complete-years"] as const) {
          const e = expected(fixture, window);
          for (const reader of Object.values(readers)) await reader(e);
        }
      },
      900_000,
    );
    it.each(profiles)(
      "%s",
      async (profile) => {
        // Load readers after the disposable database URL and provider fixtures.
        const { readers } = await import("./readers");
        const fixture = await seed(profile);
        for (const years of [1, 3, 5, 10]) {
          const e = expected(fixture, years);
          for (const reader of Object.values(readers)) await reader(e);
        }
      },
      900_000,
    );
  },
);
