import { afterEach, describe, expect, it } from "vitest";
import { MinecraftManagementClient } from "../src/client.js";
import { RpcError } from "../src/errors.js";
import { startFakeServer, type FakeServer } from "./fake-server.js";

const SECRET = "0123456789abcdefghij0123456789abcdefghij";

let server: FakeServer;
let client: MinecraftManagementClient;

afterEach(async () => {
  client?.close();
  await server?.close();
});

function connect(port: number, overrides = {}) {
  client = new MinecraftManagementClient({
    host: "127.0.0.1",
    port,
    secret: SECRET,
    tls: false,
    reconnect: false,
    ...overrides,
  });
  return client;
}

describe("MinecraftManagementClient", () => {
  it("performs a typed request and correlates the response", async () => {
    server = await startFakeServer({
      secret: SECRET,
      handlers: {
        "minecraft:allowlist/add": (params) => {
          const players = (params[0] as { name: string }[]) ?? [];
          return players.map((p) => ({
            id: "853c80ef-3c37-49fd-aa49-938b674adae6",
            name: p.name,
          }));
        },
      },
    });
    connect(server.port, { seedOnConnect: false });
    await client.connect();
    const result = await client.allowlist.add([{ name: "jeb_" }]);
    expect(result).toEqual([
      { id: "853c80ef-3c37-49fd-aa49-938b674adae6", name: "jeb_" },
    ]);
  });

  it("maps JSON-RPC error responses to RpcError (-32601)", async () => {
    server = await startFakeServer({ secret: SECRET });
    connect(server.port, { seedOnConnect: false });
    await client.connect();
    await expect(client.call("minecraft:foo/bar")).rejects.toMatchObject({
      name: "RpcError",
      code: -32601,
    });
    await expect(client.call("minecraft:foo/bar")).rejects.toBeInstanceOf(
      RpcError,
    );
  });

  it("seeds the store on connect", async () => {
    server = await startFakeServer({
      secret: SECRET,
      handlers: {
        "minecraft:server/status": () => ({
          started: true,
          version: { name: "1.21", protocol: 767 },
        }),
        "minecraft:players": () => [{ id: "u1", name: "alice" }],
        "minecraft:allowlist": () => [{ name: "bob" }],
      },
    });
    connect(server.port);
    await client.connect();
    expect(client.store.state.connection).toBe("connected");
    expect(client.store.state.players).toEqual([{ id: "u1", name: "alice" }]);
    expect(client.store.state.allowlist).toEqual([{ name: "bob" }]);
    expect(client.store.state.status?.started).toBe(true);
  });

  it("applies notifications to the store and fires typed handlers", async () => {
    server = await startFakeServer({ secret: SECRET });
    connect(server.port, { seedOnConnect: false });
    await client.connect();

    const joined = new Promise<{ name?: string }>((resolve) => {
      client.onNotification("players/joined", resolve);
    });
    server.broadcast("minecraft:notification/players/joined", [
      { id: "u2", name: "carol" },
    ]);
    const payload = await joined;
    expect(payload.name).toBe("carol");
    expect(client.store.state.players).toContainEqual({
      id: "u2",
      name: "carol",
    });

    server.broadcast("minecraft:notification/players/left", [
      { id: "u2", name: "carol" },
    ]);
    await new Promise((r) => setTimeout(r, 20));
    expect(client.store.state.players).not.toContainEqual({
      id: "u2",
      name: "carol",
    });
  });

  it("validates params against rpc.discover when enabled", async () => {
    server = await startFakeServer({ secret: SECRET });
    connect(server.port, { seedOnConnect: false, validate: true });
    await client.connect();
    await client.discover();
    // schema requires params[0] to be an array; passing a string must fail.
    await expect(
      client.call("minecraft:allowlist/add", ["not-an-array"]),
    ).rejects.toMatchObject({
      code: -32602,
    });
  });
});
