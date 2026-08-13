import { Discovery } from "./discover.js";
import { Emitter } from "./emitter.js";
import { RpcError, RpcErrorCode } from "./errors.js";
import type { AuthError } from "./errors.js";
import { JsonRpcPeer } from "./jsonrpc.js";
import type { NotificationEvent } from "./jsonrpc.js";
import { createMethods } from "./methods.js";
import type {
  AllowlistMethods,
  BansMethods,
  Caller,
  GamerulesMethods,
  IpBansMethods,
  Methods,
  OperatorsMethods,
  PlayersMethods,
  ServerMethods,
  ServerSettingsMethods,
} from "./methods.js";
import { ServerStore } from "./store.js";
import { WsTransport } from "./transport.js";
import type { TransportCloseEvent, TransportOptions } from "./transport.js";
import type {
  NotificationMap,
  NotificationName,
} from "./types/notifications.js";

export interface ClientOptions extends TransportOptions {
  /** Per-request timeout in ms. Default: 15000. */
  requestTimeoutMs?: number;
  /** Validate request params against `rpc.discover` before sending. Default: false. */
  validate?: boolean;
  /** Fetch initial state into the store on (re)connect. Default: true. */
  seedOnConnect?: boolean;
}

interface ClientEvents {
  open: void;
  close: TransportCloseEvent;
  error: Error;
  reconnecting: { attempt: number; delayMs: number };
  auth_error: AuthError;
  notification: NotificationEvent;
}

/**
 * High-level MSMP client: owns the transport, JSON-RPC peer, typed method
 * groups, `rpc.discover`, and a reactive {@link ServerStore} kept live by
 * notifications. Runtime target is Node/Nitro — the secret stays server-side.
 */
export class MinecraftManagementClient extends Emitter<ClientEvents> {
  readonly transport: WsTransport;
  readonly store: ServerStore;
  readonly discovery: Discovery;

  readonly players: PlayersMethods;
  readonly allowlist: AllowlistMethods;
  readonly bans: BansMethods;
  readonly ipBans: IpBansMethods;
  readonly operators: OperatorsMethods;
  readonly server: ServerMethods;
  readonly serverSettings: ServerSettingsMethods;
  readonly gamerules: GamerulesMethods;

  #peer: JsonRpcPeer;
  #validate: boolean;
  #seedOnConnect: boolean;
  #everConnected = false;

  constructor(options: ClientOptions) {
    super();
    this.#validate = options.validate ?? false;
    this.#seedOnConnect = options.seedOnConnect ?? true;

    this.transport = new WsTransport(options);
    this.#peer = new JsonRpcPeer(this.transport, {
      requestTimeoutMs: options.requestTimeoutMs ?? 15_000,
    });
    this.store = new ServerStore();
    this.discovery = new Discovery(this.call);

    const methods: Methods = createMethods(this.call);
    this.players = methods.players;
    this.allowlist = methods.allowlist;
    this.bans = methods.bans;
    this.ipBans = methods.ipBans;
    this.operators = methods.operators;
    this.server = methods.server;
    this.serverSettings = methods.serverSettings;
    this.gamerules = methods.gamerules;

    this.#wire();
  }

  #wire(): void {
    this.transport.on("open", () => this.#onOpen());
    this.transport.on("close", (ev) => {
      this.store.set(
        "connection",
        this.transport.options.reconnect.enabled
          ? "connecting"
          : "disconnected",
      );
      this.emit("close", ev);
    });
    this.transport.on("error", (err) => this.emit("error", err));
    this.transport.on("reconnecting", (ev) => {
      this.store.set("connection", "connecting");
      this.emit("reconnecting", ev);
    });
    this.transport.on("auth_error", (err) => this.emit("auth_error", err));

    this.#peer.on("notification", (ev) => {
      this.store.applyNotification(ev);
      this.emit("notification", ev);
    });
  }

  #onOpen(): void {
    const wasConnected = this.#everConnected;
    this.#everConnected = true;
    this.store.set("connection", "connected");
    this.emit("open", undefined);
    if (wasConnected) {
      // Reconnect: refresh cached state in the background.
      this.#refresh().catch((err) => this.emit("error", err as Error));
    }
  }

  /** Raw JSON-RPC call escape hatch. Applies validation when enabled. */
  call: Caller = async <T = unknown>(
    method: string,
    params: unknown[] = [],
  ): Promise<T> => {
    if (this.#validate) {
      const errors = await this.discovery.validateParams(method, params);
      if (errors) {
        throw new RpcError({
          code: RpcErrorCode.InvalidParams,
          message: `Params failed validation for ${method}`,
          data: errors,
        });
      }
    }
    return this.#peer.request<T>(method, params);
  };

  /** Connect, then (optionally) load discovery and seed the store. */
  async connect(): Promise<void> {
    this.store.set("connection", "connecting");
    await this.transport.connect();
    await this.#refresh();
  }

  async #refresh(): Promise<void> {
    if (this.#validate) {
      await this.discovery.load().catch(() => undefined);
    }
    if (!this.#seedOnConnect) return;
    const s = this.store;
    await Promise.allSettled([
      this.server.status().then((v) => s.set("status", v)),
      this.players.list().then((v) => s.set("players", v)),
      this.allowlist.get().then((v) => s.set("allowlist", v)),
      this.bans.get().then((v) => s.set("bans", v)),
      this.ipBans.get().then((v) => s.set("ipBans", v)),
      this.operators.get().then((v) => s.set("operators", v)),
      this.gamerules.get().then((v) => s.set("gamerules", v)),
    ]);
  }

  /** Load (or reload) the `rpc.discover` document. */
  discover(force = false) {
    return this.discovery.load(force);
  }

  /** Subscribe to a single notification type with a decoded payload. */
  onNotification<K extends NotificationName>(
    name: K,
    listener: (payload: NotificationMap[K]) => void,
  ): () => void {
    return this.on("notification", (ev) => {
      if (ev.name === name) listener(ev.payload as NotificationMap[K]);
    });
  }

  get connected(): boolean {
    return this.transport.connected;
  }

  /** Close the connection and release resources. */
  close(): void {
    this.transport.close();
    this.#peer.dispose();
    this.store.set("connection", "disconnected");
  }
}
