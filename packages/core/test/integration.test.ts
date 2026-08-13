/**
 * Live integration tests against a real MSMP server. Skipped unless
 * `MSMP_SECRET` is set, so CI without a server stays green.
 *
 *   MSMP_HOST=localhost MSMP_PORT=25566 MSMP_SECRET=... yarn workspace @libmsmp/core test
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MinecraftManagementClient } from "../src/client.js";

const SECRET = process.env.MSMP_SECRET;
const HOST = process.env.MSMP_HOST ?? "localhost";
const PORT = Number(process.env.MSMP_PORT ?? "25566");
const TLS = process.env.MSMP_TLS === "true";

const run = SECRET ? describe : describe.skip;

run("live MSMP server", () => {
  let client: MinecraftManagementClient;

  beforeAll(async () => {
    client = new MinecraftManagementClient({
      host: HOST,
      port: PORT,
      secret: SECRET!,
      tls: TLS,
      tlsOptions: { rejectUnauthorized: false },
      reconnect: false,
      seedOnConnect: false,
    });
    await client.connect();
  });

  afterAll(() => client?.close());

  it("connects", () => {
    expect(client.connected).toBe(true);
  });

  it("discovers a semver spec version and method set", async () => {
    const doc = await client.discover();
    expect(doc.info?.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect((doc.methods ?? []).length).toBeGreaterThan(50);
  });

  it("reads server status", async () => {
    const status = await client.server.status();
    expect(status.started).toBe(true);
    expect(typeof status.version.name).toBe("string");
  });

  it("reads list endpoints as arrays", async () => {
    for (const p of [
      client.players.list(),
      client.allowlist.get(),
      client.bans.get(),
      client.ipBans.get(),
      client.operators.get(),
    ]) {
      expect(Array.isArray(await p)).toBe(true);
    }
  });

  it("reads typed gamerules", async () => {
    const rules = await client.gamerules.get();
    expect(rules.length).toBeGreaterThan(0);
    for (const r of rules) {
      expect(typeof r.key).toBe("string");
      expect(["boolean", "integer"]).toContain(r.type);
    }
  });

  it("round-trips a server setting (motd)", async () => {
    const before = await client.serverSettings.get("motd");
    try {
      await client.serverSettings.set("motd", "libmsmp integration");
      expect(await client.serverSettings.get("motd")).toBe(
        "libmsmp integration",
      );
    } finally {
      await client.serverSettings.set("motd", before);
    }
  });

  it("round-trips a gamerule (keep_inventory)", async () => {
    const key = "minecraft:keep_inventory";
    const current = (await client.gamerules.get()).find((r) => r.key === key);
    expect(current).toBeDefined();
    const original = current!.value as boolean;
    try {
      const updated = await client.gamerules.update({ key, value: !original });
      expect(updated.value).toBe(!original);
    } finally {
      await client.gamerules.update({ key, value: original });
    }
  });

  it("saves the world", async () => {
    await client.server.save(false); // resolves without throwing
  });

  it("broadcasts a system message", async () => {
    await client.server.systemMessage({ literal: "libmsmp integration test" });
  });
});
