import { Emitter } from "./emitter.js";
import { RpcError, TransportError } from "./errors.js";
import type { JsonRpcErrorObject } from "./errors.js";
import { NOTIFICATION_PREFIX } from "./types/notifications.js";
import type { WsTransport } from "./transport.js";

interface JsonRpcRequestFrame {
  jsonrpc: "2.0";
  id: number;
  method: string;
  params: unknown[];
}

interface JsonRpcResponseFrame {
  jsonrpc?: "2.0";
  id: number;
  result?: unknown;
  error?: JsonRpcErrorObject;
}

/** A decoded server->client notification. */
export interface NotificationEvent {
  /** Full method, e.g. `minecraft:notification/players/joined`. */
  method: string;
  /** Event name with the `minecraft:notification/` prefix stripped, or null. */
  name: string | null;
  /** First positional param (the conventional payload), if any. */
  payload: unknown;
  /** Raw positional params. */
  params: unknown[];
}

interface JsonRpcEvents {
  notification: NotificationEvent;
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
  timer: ReturnType<typeof setTimeout> | null;
}

export interface JsonRpcOptions {
  /** Per-request timeout. Default: 15000ms. `0` disables. */
  requestTimeoutMs?: number;
}

/**
 * JSON-RPC 2.0 peer over a {@link WsTransport}: correlates request ids with
 * responses, maps error responses to {@link RpcError}, and demultiplexes
 * server notifications.
 */
export class JsonRpcPeer extends Emitter<JsonRpcEvents> {
  #transport: WsTransport;
  #timeoutMs: number;
  #nextId = 1;
  #pending = new Map<number, Pending>();
  #offMessage: () => void;
  #offClose: () => void;

  constructor(transport: WsTransport, options: JsonRpcOptions = {}) {
    super();
    this.#transport = transport;
    this.#timeoutMs = options.requestTimeoutMs ?? 15_000;
    this.#offMessage = transport.on("message", (raw) => this.#onMessage(raw));
    this.#offClose = transport.on("close", () =>
      this.#failAll(new TransportError("connection closed")),
    );
  }

  /** Issue a request and await its result. */
  request<T = unknown>(method: string, params: unknown[] = []): Promise<T> {
    const id = this.#nextId++;
    const frame: JsonRpcRequestFrame = { jsonrpc: "2.0", id, method, params };
    return new Promise<T>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | null = null;
      if (this.#timeoutMs > 0) {
        timer = setTimeout(() => {
          this.#pending.delete(id);
          reject(
            new TransportError(
              `request timed out after ${this.#timeoutMs}ms: ${method}`,
            ),
          );
        }, this.#timeoutMs);
      }
      this.#pending.set(id, {
        resolve: resolve as (v: unknown) => void,
        reject,
        timer,
      });
      try {
        this.#transport.send(JSON.stringify(frame));
      } catch (err) {
        this.#settle(id, () => reject(err));
      }
    });
  }

  #onMessage(raw: string): void {
    let msg: unknown;
    try {
      msg = JSON.parse(raw);
    } catch {
      return; // ignore non-JSON frames
    }
    if (Array.isArray(msg)) {
      for (const item of msg) this.#dispatch(item);
      return;
    }
    this.#dispatch(msg);
  }

  #dispatch(msg: unknown): void {
    if (typeof msg !== "object" || msg === null) return;
    const frame = msg as JsonRpcResponseFrame & {
      method?: string;
      params?: unknown;
    };

    // Response: has a numeric id we are waiting on.
    if (typeof frame.id === "number" && this.#pending.has(frame.id)) {
      const { id } = frame;
      if (frame.error) {
        const error = new RpcError(frame.error);
        this.#settle(id, (p) => p.reject(error));
      } else {
        this.#settle(id, (p) => p.resolve(frame.result));
      }
      return;
    }

    // Notification: no id (or an id we don't track) with a method.
    if (typeof frame.method === "string") {
      const params = Array.isArray(frame.params)
        ? frame.params
        : frame.params === undefined
          ? []
          : [frame.params];
      const name = frame.method.startsWith(NOTIFICATION_PREFIX)
        ? frame.method.slice(NOTIFICATION_PREFIX.length)
        : null;
      this.emit("notification", {
        method: frame.method,
        name,
        payload: params[0],
        params,
      });
    }
  }

  #settle(id: number, run: (p: Pending) => void): void {
    const pending = this.#pending.get(id);
    if (!pending) return;
    this.#pending.delete(id);
    if (pending.timer) clearTimeout(pending.timer);
    run(pending);
  }

  #failAll(reason: unknown): void {
    for (const [id] of this.#pending) this.#settle(id, (p) => p.reject(reason));
  }

  /** Reject all pending requests and detach from the transport. */
  dispose(): void {
    this.#failAll(new TransportError("peer disposed"));
    this.#offMessage();
    this.#offClose();
    this.removeAllListeners();
  }
}
