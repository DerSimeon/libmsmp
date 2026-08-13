import WebSocket from "ws";
import type { ClientOptions } from "ws";
import { Emitter } from "./emitter.js";
import { AuthError, TransportError } from "./errors.js";

/** TLS options forwarded to the underlying socket (Node `tls` options). */
export interface TransportTlsOptions {
  /**
   * Reject servers whose certificate cannot be verified. Defaults to `false`
   * because MSMP servers ship a self-signed keystore by default; set `true`
   * and provide `ca` in production.
   */
  rejectUnauthorized?: boolean;
  /** Trusted CA certificate(s) for a self-signed keystore. */
  ca?: string | Buffer | Array<string | Buffer>;
}

export interface ReconnectOptions {
  enabled?: boolean;
  /** Max reconnect attempts before giving up. Default: Infinity. */
  maxRetries?: number;
  /** Initial backoff delay. Default: 500ms. */
  baseDelayMs?: number;
  /** Backoff ceiling. Default: 30000ms. */
  maxDelayMs?: number;
}

export interface TransportOptions {
  host: string;
  port: number;
  /** 40-character management secret. */
  secret: string;
  /** Use `wss:` (TLS). Default: true. */
  tls?: boolean;
  tlsOptions?: TransportTlsOptions;
  /**
   * How to present the secret. Default: `bearer` (unambiguous over HTTP
   * headers). `subprotocol` puts it in `Sec-WebSocket-Protocol`, which some
   * server builds parse strictly — prefer `bearer` for the Node client.
   */
  authMode?: "subprotocol" | "bearer";
  /** WebSocket path. Default: `/`. */
  path?: string;
  /** Auto-reconnect config, or `false` to disable. */
  reconnect?: ReconnectOptions | false;
}

export interface TransportCloseEvent {
  code: number;
  reason: string;
  wasClean: boolean;
}

interface TransportEvents {
  open: void;
  close: TransportCloseEvent;
  message: string;
  error: Error;
  reconnecting: { attempt: number; delayMs: number };
  auth_error: AuthError;
}

const WS_SUBPROTOCOL = "minecraft-v1";

/**
 * Manages a single WebSocket connection to an MSMP endpoint: auth handshake,
 * TLS, framing of text messages, and auto-reconnect with exponential backoff.
 * It is transport-only; JSON-RPC semantics live in {@link JsonRpcPeer}.
 */
export class WsTransport extends Emitter<TransportEvents> {
  readonly options: Required<
    Omit<TransportOptions, "tlsOptions" | "reconnect">
  > & {
    tlsOptions: TransportTlsOptions;
    reconnect: Required<ReconnectOptions>;
  };

  #ws: WebSocket | null = null;
  #manualClose = false;
  #attempt = 0;
  #reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: TransportOptions) {
    super();
    const reconnect =
      options.reconnect === false
        ? { enabled: false }
        : (options.reconnect ?? {});
    this.options = {
      host: options.host,
      port: options.port,
      secret: options.secret,
      tls: options.tls ?? true,
      authMode: options.authMode ?? "bearer",
      path: options.path ?? "/",
      tlsOptions: options.tlsOptions ?? {},
      reconnect: {
        enabled: reconnect.enabled ?? options.reconnect !== false,
        maxRetries: reconnect.maxRetries ?? Number.POSITIVE_INFINITY,
        baseDelayMs: reconnect.baseDelayMs ?? 500,
        maxDelayMs: reconnect.maxDelayMs ?? 30_000,
      },
    };
  }

  /** The endpoint URL derived from options. */
  get url(): string {
    const scheme = this.options.tls ? "wss" : "ws";
    return `${scheme}://${this.options.host}:${this.options.port}${this.options.path}`;
  }

  get connected(): boolean {
    return this.#ws?.readyState === WebSocket.OPEN;
  }

  /** Open the connection. Resolves on `open`, rejects on the first failure. */
  connect(): Promise<void> {
    this.#manualClose = false;
    return new Promise((resolve, reject) => {
      let settled = false;
      const onOpen = () => {
        if (settled) return;
        settled = true;
        offAll();
        resolve();
      };
      const onError = (err: Error) => {
        if (settled) return;
        settled = true;
        offAll();
        reject(err);
      };
      const offOpen = this.on("open", onOpen);
      const offErr = this.on("error", onError);
      const offAuth = this.on("auth_error", onError);
      const offAll = () => {
        offOpen();
        offErr();
        offAuth();
      };
      this.#open();
    });
  }

  #buildClientOptions(): ClientOptions {
    const opts: ClientOptions = {};
    if (this.options.authMode === "bearer") {
      opts.headers = { Authorization: `Bearer ${this.options.secret}` };
    }
    if (this.options.tls) {
      opts.rejectUnauthorized =
        this.options.tlsOptions.rejectUnauthorized ?? false;
      if (this.options.tlsOptions.ca !== undefined)
        opts.ca = this.options.tlsOptions.ca;
    }
    return opts;
  }

  #open(): void {
    // In subprotocol mode the secret rides in `Sec-WebSocket-Protocol`
    // alongside the version token. In bearer mode we request no subprotocol so
    // the server is not required to echo one back.
    const protocols =
      this.options.authMode === "subprotocol"
        ? [WS_SUBPROTOCOL, this.options.secret]
        : [];

    const ws = new WebSocket(this.url, protocols, this.#buildClientOptions());
    this.#ws = ws;

    ws.on("open", () => {
      this.#attempt = 0;
      this.emit("open", undefined);
    });

    ws.on("message", (data: WebSocket.RawData, isBinary: boolean) => {
      if (isBinary) return; // MSMP is text JSON-RPC only.
      this.emit("message", data.toString());
    });

    ws.on("unexpected-response", (_req, res) => {
      const status = res.statusCode;
      if (status === 401) {
        this.emit(
          "auth_error",
          new AuthError("MSMP authentication failed", status),
        );
      } else {
        this.emit(
          "error",
          new TransportError(
            `Unexpected handshake response: ${String(status)}`,
          ),
        );
      }
      ws.terminate();
    });

    ws.on("error", (err: Error) => {
      this.emit(
        "error",
        err instanceof Error ? err : new TransportError(String(err)),
      );
    });

    ws.on("close", (code: number, reason: Buffer) => {
      this.#ws = null;
      this.emit("close", {
        code,
        reason: reason.toString(),
        wasClean: code === 1000,
      });
      if (!this.#manualClose && this.options.reconnect.enabled)
        this.#scheduleReconnect();
    });
  }

  #scheduleReconnect(): void {
    if (this.#attempt >= this.options.reconnect.maxRetries) return;
    const { baseDelayMs, maxDelayMs } = this.options.reconnect;
    const exp = Math.min(maxDelayMs, baseDelayMs * 2 ** this.#attempt);
    const delayMs = Math.round(exp / 2 + Math.random() * (exp / 2)); // full-ish jitter
    this.#attempt += 1;
    this.emit("reconnecting", { attempt: this.#attempt, delayMs });
    this.#reconnectTimer = setTimeout(() => {
      this.#reconnectTimer = null;
      if (!this.#manualClose) this.#open();
    }, delayMs);
  }

  /** Send a text frame. Throws {@link TransportError} if not open. */
  send(data: string): void {
    if (!this.#ws || this.#ws.readyState !== WebSocket.OPEN) {
      throw new TransportError("Cannot send: transport is not open");
    }
    this.#ws.send(data);
  }

  /** Close the connection and disable reconnection. */
  close(code = 1000, reason = "client closed"): void {
    this.#manualClose = true;
    if (this.#reconnectTimer) {
      clearTimeout(this.#reconnectTimer);
      this.#reconnectTimer = null;
    }
    this.#ws?.close(code, reason);
  }
}
