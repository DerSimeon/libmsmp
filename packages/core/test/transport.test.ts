import { afterEach, describe, expect, it } from "vitest";
import { WsTransport } from "../src/transport.js";
import { AuthError } from "../src/errors.js";
import { startFakeServer, type FakeServer } from "./fake-server.js";

const SECRET = "0123456789abcdefghij0123456789abcdefghij";

let server: FakeServer;
afterEach(async () => {
  await server?.close();
});

function transport(
  port: number,
  overrides: Partial<ConstructorParameters<typeof WsTransport>[0]> = {},
) {
  return new WsTransport({
    host: "127.0.0.1",
    port,
    secret: SECRET,
    tls: false,
    reconnect: false,
    ...overrides,
  });
}

describe("WsTransport auth", () => {
  it("connects with the correct secret (subprotocol)", async () => {
    server = await startFakeServer({ secret: SECRET });
    const t = transport(server.port, { authMode: "subprotocol" });
    await expect(t.connect()).resolves.toBeUndefined();
    expect(t.connected).toBe(true);
    t.close();
  });

  it("connects with bearer auth (default)", async () => {
    server = await startFakeServer({ secret: SECRET });
    const t = transport(server.port);
    await expect(t.connect()).resolves.toBeUndefined();
    t.close();
  });

  it("rejects with AuthError on a bad secret (401)", async () => {
    server = await startFakeServer({ secret: SECRET });
    const t = transport(server.port, { secret: "wrong-secret" });
    await expect(t.connect()).rejects.toBeInstanceOf(AuthError);
  });
});

describe("WsTransport reconnect", () => {
  it("reconnects after the socket is dropped", async () => {
    server = await startFakeServer({ secret: SECRET });
    const t = transport(server.port, {
      reconnect: { baseDelayMs: 20, maxDelayMs: 40 },
    });
    await t.connect();

    const reopened = new Promise<void>((resolve) => {
      let opens = 0;
      t.on("open", () => {
        opens += 1;
        if (opens >= 1) resolve();
      });
    });
    server.dropAll();
    await reopened;
    expect(t.connected).toBe(true);
    t.close();
  });
});
