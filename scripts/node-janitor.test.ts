import { describe, expect, test } from "bun:test";

// Upstream's createCyclotronPool now attaches pool and client error listeners to
// the Janitor's PostgreSQL pool, so the overlay no longer patches the Janitor.
// The exact-image smoke proves that behavior on both the official base and the
// candidate instead of trusting the upstream change.
describe("Janitor idle PostgreSQL connection proof", () => {
  test("overlay no longer ships a Janitor patch", async () => {
    const overlay = await Bun.file(new URL("../images/node/apply-overlay.cjs", import.meta.url)).text();
    expect(overlay).not.toContain("janitor");
    expect(await Bun.file(new URL("../images/node/janitor-pool-errors.cjs", import.meta.url)).exists()).toBe(false);
  });

  test("exact-image smoke covers real Janitor idle recovery and active query rejection without global interception", async () => {
    const smoke = await Bun.file(new URL("./node-smoke.ts", import.meta.url)).text();
    const probe = await Bun.file(new URL("./node-janitor-probe.cjs", import.meta.url)).text();
    expect(smoke).toContain('"./node-janitor-probe.cjs"');
    expect(smoke).toContain('"POSTGRES_HOST_AUTH_METHOD=trust"');
    expect(probe).toContain('require("/code/nodejs/dist/cdp/services/cyclotron-v2/janitor.js")');
    expect(probe).toContain("pg_terminate_backend(pid)");
    expect(probe).toContain("application_name = $2");
    expect(probe).toContain('await activeFailure');
    expect(probe).not.toContain('process.on("uncaughtException"');
    expect(probe).not.toContain("Unhandled 'error' event");
  });
});
