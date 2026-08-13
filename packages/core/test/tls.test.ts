import { afterEach, describe, expect, it } from "vitest";
import selfsigned from "selfsigned";
import { MinecraftManagementClient } from "../src/client.js";
import { startFakeServer, type FakeServer } from "./fake-server.js";

const SECRET = "0123456789abcdefghij0123456789abcdefghij";
const pems = selfsigned.generate([{ name: "commonName", value: "localhost" }], {
  days: 1,
  keySize: 2048,
});

let server: FakeServer;
let client: MinecraftManagementClient;

afterEach(async () => {
  client?.close();
  await server?.close();
});

describe("TLS transport", () => {
  it("connects over wss to a self-signed server with rejectUnauthorized:false", async () => {
    server = await startFakeServer({
      secret: SECRET,
      tls: { cert: pems.cert, key: pems.private },
    });
    client = new MinecraftManagementClient({
      host: "127.0.0.1",
      port: server.port,
      secret: SECRET,
      tls: true,
      tlsOptions: { rejectUnauthorized: false },
      reconnect: false,
      seedOnConnect: false,
    });
    await expect(client.connect()).resolves.toBeUndefined();
    expect(client.transport.url.startsWith("wss://")).toBe(true);
    expect(client.connected).toBe(true);
  });
});
