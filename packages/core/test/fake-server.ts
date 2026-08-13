import http from "node:http";
import https from "node:https";
import type { AddressInfo } from "node:net";
import { WebSocketServer, type WebSocket } from "ws";

export type RpcHandler = (params: unknown[]) => unknown | Promise<unknown>;

export interface FakeServerOptions {
  secret: string;
  tls?: { cert: string; key: string };
  handlers?: Record<string, RpcHandler>;
}

const DEFAULT_STATUS = {
  started: true,
  players: [],
  version: { name: "1.21", protocol: 767 },
};

function defaultHandlers(): Record<string, RpcHandler> {
  return {
    "rpc.discover": () => ({
      openrpc: "1.2.6",
      info: { title: "Minecraft Management Protocol", version: "1.0.0" },
      methods: [
        {
          name: "minecraft:allowlist/add",
          params: [
            { name: "players", required: true, schema: { type: "array" } },
          ],
        },
      ],
    }),
    "minecraft:server/status": () => DEFAULT_STATUS,
    "minecraft:players": () => [],
    "minecraft:allowlist": () => [],
    "minecraft:bans": () => [],
    "minecraft:ip_bans": () => [],
    "minecraft:operators": () => [],
    "minecraft:gamerules": () => [],
  };
}

function authOk(headers: http.IncomingHttpHeaders, secret: string): boolean {
  const proto = headers["sec-websocket-protocol"];
  if (typeof proto === "string") {
    const tokens = proto.split(",").map((t) => t.trim());
    if (tokens.includes("minecraft-v1") && tokens.includes(secret)) return true;
  }
  const auth = headers["authorization"];
  if (typeof auth === "string" && auth === `Bearer ${secret}`) return true;
  return false;
}

export interface FakeServer {
  port: number;
  connections: number;
  setHandler(method: string, fn: RpcHandler): void;
  /** Push a JSON-RPC notification to all connected clients. */
  broadcast(method: string, params: unknown[]): void;
  /** Force-close all sockets (to exercise reconnect). */
  dropAll(): void;
  close(): Promise<void>;
}

export async function startFakeServer(
  opts: FakeServerOptions,
): Promise<FakeServer> {
  const handlers = { ...defaultHandlers(), ...(opts.handlers ?? {}) };
  const httpServer = opts.tls
    ? https.createServer({ cert: opts.tls.cert, key: opts.tls.key })
    : http.createServer();

  const wss = new WebSocketServer({
    server: httpServer,
    verifyClient: (info, cb) => {
      if (authOk(info.req.headers, opts.secret)) cb(true);
      else cb(false, 401, "Unauthorized");
    },
    handleProtocols: (protocols) =>
      protocols.has("minecraft-v1") ? "minecraft-v1" : false,
  });

  const sockets = new Set<WebSocket>();
  wss.on("connection", (ws) => {
    sockets.add(ws);
    ws.on("close", () => sockets.delete(ws));
    ws.on("message", async (data) => {
      let msg: { id?: number; method?: string; params?: unknown[] };
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }
      if (typeof msg.method !== "string" || typeof msg.id !== "number") return;
      const handler = handlers[msg.method];
      if (!handler) {
        ws.send(
          JSON.stringify({
            jsonrpc: "2.0",
            id: msg.id,
            error: {
              code: -32601,
              message: "Method not found",
              data: `Method not found: ${msg.method}`,
            },
          }),
        );
        return;
      }
      try {
        const result = await handler(msg.params ?? []);
        ws.send(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result }));
      } catch (err) {
        ws.send(
          JSON.stringify({
            jsonrpc: "2.0",
            id: msg.id,
            error: { code: -32603, message: (err as Error).message },
          }),
        );
      }
    });
  });

  await new Promise<void>((resolve) =>
    httpServer.listen(0, "127.0.0.1", resolve),
  );
  const port = (httpServer.address() as AddressInfo).port;

  return {
    port,
    get connections() {
      return sockets.size;
    },
    setHandler(method, fn) {
      handlers[method] = fn;
    },
    broadcast(method, params) {
      const frame = JSON.stringify({ jsonrpc: "2.0", method, params });
      for (const ws of sockets) ws.send(frame);
    },
    dropAll() {
      for (const ws of sockets) ws.terminate();
    },
    async close() {
      for (const ws of sockets) ws.terminate();
      await new Promise<void>((resolve, reject) =>
        wss.close((err) => (err ? reject(err) : resolve())),
      );
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    },
  };
}
