import { describe, it } from "vitest";
import { useBenchmark } from "./environment";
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
